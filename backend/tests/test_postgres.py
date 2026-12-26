"""Opt in with a disposable, empty database only."""

import json
import os

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from app.db import engine
from app.main import make_app
from app.service import issue_key
from fastapi.testclient import TestClient


@pytest.mark.skipif(
    not os.getenv("DG_TEST_POSTGRES"), reason="Disposable PostgreSQL URL not supplied"
)
def test_postgres(monkeypatch):
    url = os.environ["DG_TEST_POSTGRES"]
    monkeypatch.setenv("DG_DATABASE_URL", url.replace("postgresql://", "postgresql+psycopg://", 1))
    cfg = Config("alembic.ini")
    command.upgrade(cfg, "head")
    command.check(cfg)
    db = engine()
    with psycopg.connect(url) as con:
        con.execute("create table sample (city text, price numeric(8,2))")
        con.execute("insert into sample values ('A', 23.40), ('B', 34.50)")
    monkeypatch.setenv(
        "DG_SOURCES",
        json.dumps(dict(example=dict(owner="pgowner", dsn=url, schema="public", table="sample"))),
    )
    try:
        with TestClient(make_app(db)) as client:
            base = "/api/v1/datasets"
            client.headers["Authorization"] = "Bearer " + issue_key(db, "pgother")
            assert client.post(base + "/postgres", json={"source": "example"}).status_code == 404
            client.headers["Authorization"] = "Bearer " + issue_key(db, "pgowner")
            r = client.post(base + "/postgres", json={"source": "example"})
            assert r.status_code == 201, r.text
            path = base + "/" + r.json()["id"]
            assert client.get(path + "/analysis").json()["profile"][1]["stats"][
                "mean"
            ] == pytest.approx(28.95)
            assert (
                client.post(
                    path + "/changes",
                    json=dict(
                        version=0,
                        actions=[dict(op="edit", row_id=1, column="city", value="Jaipur")],
                    ),
                ).status_code
                == 200
            )
            assert client.get(path + "/history").json()[0]["changes"][0]["before"] == "A"
            assert client.delete(path + "?version=1").status_code == 204
    finally:
        db.dispose()
        with psycopg.connect(url) as con:
            con.execute("DROP TABLE sample")
