import io
import json
from pathlib import Path

import openpyxl
import pytest
from app.admin import expire
from app.db import engine, events, metadata
from app.main import make_app
from app.outputs import answer
from app.schemas import Question
from app.service import issue_key
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import func, select

base = "/api/v1/datasets"
demo = Path("datasets/demo.csv").read_bytes()


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DG_DATABASE_URL", "sqlite:///" + str(tmp_path / "test.db"))
    monkeypatch.setenv("DG_RPM", "120")
    monkeypatch.setenv("DG_SOURCES", "{}")
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    db = engine()
    metadata.create_all(db)
    with TestClient(make_app(db)) as c:
        c.headers["Authorization"] = "Bearer " + issue_key(db, "owner")
        c.other = {"Authorization": "Bearer " + issue_key(db, "other")}
        c.db = db
        yield c
    db.dispose()


def upload(c, raw=demo):
    r = c.post(base, files={"file": ("orders.csv", raw)})
    assert r.status_code == 201, r.text
    return base + "/" + r.json()["id"]


@pytest.mark.parametrize("mib", [1, 5, 10])
def test_large_csv_upload(client, monkeypatch, mib):
    """Exercise multipart spooling, storage and paging past the former row and cell limits."""
    monkeypatch.delenv("DG_MAX_BYTES", raising=False)
    count = 16_384
    header = b"id,a,b,c,d,e,notes\n"
    width, extra = divmod(mib * 1024**2 - len(header), count)
    raw = bytearray(header)
    for i in range(count):
        line = f"{i:05d},a,b,c,d,e,".encode()
        raw.extend(line.ljust(width + (i < extra) - 1, b"x") + b"\n")
    assert len(raw) == mib * 1024**2
    path = upload(client, bytes(raw))
    page = client.get(path + "/rows", params={"offset": count - 1, "limit": 1}).json()
    assert page["total"] == count
    assert page["items"][0]["values"]["id"] == str(count - 1)


def test_upload_limits_explain_rejection(client, monkeypatch):
    monkeypatch.setenv("DG_MAX_BYTES", "1024")
    # Check both file validation and the request envelope, including multipart overhead.
    for size in (1025, 1024 + 65536 + 1):
        r = client.post(base, files={"file": ("upload.csv", b"x" * size)})
        assert r.status_code == 413 and "1,024 bytes" in r.json()["detail"]
    monkeypatch.setattr("app.ingest.MAX_ROWS", 2)
    monkeypatch.setattr("app.ingest.MAX_CELLS", 3)
    for raw, reason in [(b"a\n1\n2\n3", "2 data rows"), (b"a,b\n1,2\n3,4", "3 cells")]:
        r = client.post(base, files={"file": ("upload.csv", raw)})
        assert r.status_code == 413 and reason in r.json()["detail"]
    assert client.get(base).json() == []


def test_journey(client):
    c = client
    assert c.get("/health").json() == {"status": "ok"}
    p = upload(c)
    assert len(c.get(base).json()) == 1
    a = c.get(p + "/analysis").json()
    assert a["issue_count"] == 10
    assert a["missing"] == 1 and a["duplicates"] == 1
    assert a["quality"] == a["original_quality"]
    issue = c.get(p + "/issues?category=arithmetic").json()["items"][0]
    assert issue["row_id"] == 2 and issue["candidates"][0]["value"] == 150
    request = dict(version=0, actions=[dict(op="accept", issue_id=issue["id"])])
    assert c.post(p + "/changes", json=request).json()["version"] == 1
    assert c.post(p + "/changes", json=request).status_code == 409
    rows = c.get(p + "/rows?column=customer&q=kiran&limit=1").json()["items"]
    assert rows[0]["values"]["total"] == 150 and rows[0]["original"]["total"] == "155"
    assert c.get(p + "/analysis").json()["quality"]["score"] > a["quality"]["score"]
    assert c.post(p + "/assistant", json={"question": "Why row 3?"}).json()["provider"] == "local"
    assert c.post(p + "/readiness", json={"target": "total", "task": "regression"}).json()[
        "limitations"
    ]
    assert c.get(p + "/export?format=json").json()[1]["total"] == 150
    assert c.get(p + "/export?format=json&original=true").json()[1]["total"] == "155"
    assert c.get(p + "/export?format=issues").json()
    assert "ML readiness" in c.get(p + "/export?format=report&target=total&task=regression").text
    for v, op in enumerate(["undo", "redo", "restore"], 1):
        assert c.post(p + "/history/" + op, json=dict(version=v)).json()["version"] == v + 1
    assert len(c.get(p + "/history").json()) == 4
    assert c.get(p + "/export?format=history").json()[0]["changes"][0]["after"] == 150
    assert c.delete(p + "?version=3").status_code == 409
    assert c.delete(p + "?version=4").status_code == 204
    with c.db.connect() as conn:
        assert conn.scalar(select(func.count()).select_from(events)) == 0


def test_isolation(client):
    c = client
    p = upload(c)
    assert c.get(base, headers=c.other).json() == []
    for url in ["", "/analysis", "/issues", "/history", "/rows", "/export?format=json"]:
        assert c.get(p + url, headers=c.other).status_code == 404
    assert c.post(p + "/history/restore", headers=c.other, json={"version": 0}).status_code == 404
    assert c.delete(p + "?version=0", headers=c.other).status_code == 404
    assert c.post(base + "/postgres", json={"source": "arbitrary sql"}).status_code == 404
    c.headers.pop("authorization")
    assert c.get(base).status_code == 401
    assert c.get(base, headers={"Authorization": "Bearer bad"}).status_code == 401
    assert expire(c.db, 30) == 0


def test_safety(client, monkeypatch):
    p = upload(client, b'=header,note\n"=1+2",<script>\n"  @x",+5')
    csv = client.get(p + "/export?format=csv").text
    assert "'=header" in csv and "'=1+2" in csv and "'  @x" in csv
    book = openpyxl.load_workbook(io.BytesIO(client.get(p + "/export?format=xlsx").content))
    assert book.active["A2"].data_type == "s" and book.active["A2"].value == "'=1+2"
    assert "<script>" not in client.get(p + "/export?format=report").text
    assert (
        client.post(p + "/assistant", json={"question": "q", "provider": "groq"}).status_code == 422
    )
    assert (
        client.post(
            p + "/assistant", json={"question": "q", "provider": "groq", "consent": True}
        ).status_code
        == 503
    )
    assert client.post(base, files={"file": ("x.exe", b"data")}).status_code == 415
    monkeypatch.setenv("DG_MAX_BYTES", "5")
    assert client.post(base, files={"file": ("x.csv", demo)}).status_code == 413
    assert client.get(p + "/rows?limit=501").status_code == 422
    monkeypatch.setenv("DG_RPM", "1")
    assert client.get(base).status_code == 429


def test_batch_and_rules(client):
    p = upload(client)
    edit = dict(op="edit", row_id=1, column="quantity", value=6)
    assert (
        client.post(p + "/changes", json={"version": 0, "actions": [edit, edit]}).status_code == 409
    )
    assert client.get(p).json()["version"] == 0
    assert client.post(p + "/changes", json={"version": 0, "actions": [edit]}).status_code == 200
    rules = [dict(column="quantity", op="max", value=4)]
    assert (
        client.put(p + "/settings", json=dict(version=1, settings={"rules": rules})).status_code
        == 200
    )
    issue = client.get(p + "/issues?category=rule").json()["items"][0]
    reject = dict(op="reject", issue_id=issue["id"])
    assert client.post(p + "/changes", json={"version": 2, "actions": [reject]}).status_code == 200
    assert client.get(p + "/analysis").json()["rejected_count"] == 1
    assert client.get(p + "/issues?include_rejected=true&category=rule").json()["items"][0][
        "rejected"
    ]


def test_aggregate_boundary(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-only")
    monkeypatch.setenv("DG_GROQ_MODEL", "example")

    def intercept(url, **kwargs):
        assert "SECRET" not in json.dumps(kwargs["json"])
        raise ValueError

    monkeypatch.setattr("app.outputs.httpx.post", intercept)
    with pytest.raises(HTTPException) as exc:
        answer(
            dict(
                missing=1,
                duplicates=0,
                categories={},
                issue_count=1,
                quality=dict(score=90),
                dataset={"name": "SECRET"},
            ),
            [],
            Question(question="SECRET", provider="groq", consent=True),
        )
    assert exc.value.status_code == 503


def test_real_model_response(client):
    from training.corrupt import orders

    clean = orders(160)[0]
    clean.loc[1, "price"] = None
    url = upload(client, clean.to_csv(index=False).encode())
    assert (
        client.put(url + "/settings", json={"version": 0, "settings": {"deep": True}}).status_code
        == 200
    )
    a = client.get(url + "/analysis").json()
    assert a["missing"] == 1
    models = {m["name"]: m for m in a["models"]}
    assert models["LOF"]["status"] == "fitted" and models["DBSCAN"]["status"] == "fitted"
    import importlib.util

    if importlib.util.find_spec("torch"):
        assert models["Autoencoder"]["metrics"]["validation_mse"] > 0
    else:
        assert models["Autoencoder"]["status"] == "skipped"
    page = client.get(url + "/issues?category=missing").json()
    assert page["items"][0]["candidates"][0]["metrics"]["masked"] > 0


def test_private_errors_and_rotation(client):
    c = client
    secret = "do-not-echo"
    r = c.post(base, files={"file": ("x.csv", demo)}, headers={"Authorization": "Bearer " + secret})
    assert r.status_code == 401 and secret not in r.text
    r = c.post(base + "/postgres", json={"dsn": secret})
    assert r.status_code == 422 and secret not in r.text
    new_key = issue_key(c.db, "owner", rotate=True)
    assert c.get(base).status_code == 401
    assert c.get(base, headers={"Authorization": "Bearer " + new_key}).status_code == 200
    assert (
        c.options(
            base, headers={"Origin": "https://example.org", "Access-Control-Request-Method": "POST"}
        ).status_code
        == 400
    )
