"""One loopback app for the installed frontend and the authenticated API."""

from pathlib import Path

import pytest
from app.db import engine, metadata
from app.desktop import attach_ui, read_bundle
from app.main import make_app
from app.service import issue_key
from fastapi.testclient import TestClient


def test_missing_build_fails_before_startup(tmp_path):
    with pytest.raises(SystemExit, match="build:desktop"):
        read_bundle(tmp_path)
    (tmp_path / "index.html").write_text("incomplete")
    with pytest.raises(SystemExit, match="build:desktop"):
        read_bundle(tmp_path)


def test_desktop_routes_and_isolation(tmp_path, monkeypatch):
    monkeypatch.setenv("DG_DATABASE_URL", "sqlite:///" + str(tmp_path / "db.sqlite"))
    bundle = tmp_path / "bundle"
    assets = bundle / "assets"
    assets.mkdir(parents=True)
    (assets / "app.js").write_text("// public")
    (assets / "app.css").write_text("body {}")
    (bundle / "index.html").write_text("<title>DataGuard</title>")
    (bundle / "local.token").write_text("never public")
    db = engine()
    try:
        metadata.create_all(db)
        key = issue_key(db, "local")
        api = attach_ui(make_app(db), bundle, read_bundle(bundle))
        with TestClient(api, base_url="http://localhost:5173") as client:
            for page in ("/", "/dashboard", "/datasets/example/review", "/pipelines"):
                res = client.get(page)
                assert res.status_code == 200
                assert res.headers["x-dataguard-app"] == "desktop"
                assert "connect-src 'self'" in res.headers["content-security-policy"]
                assert res.headers["cache-control"] == "no-store"
                assert res.content == read_bundle(bundle)
            assert client.get("/assets/app.js").content == b"// public"
            assert client.get("/assets/missing.js").status_code == 404
            assert client.get("/local.token").status_code == 404
            assert client.get("/assets/%2e%2e/local.token").status_code == 404
            assert client.get("/", headers={"Host": "external.invalid"}).status_code == 400
            assert client.get("http://127.0.0.1:5173/health").json()["status"] == "ok"
            assert client.get("/api/v1/datasets").status_code == 401
            assert client.get("/api/v2/groups").status_code == 401
            client.headers["Authorization"] = "Bearer " + key
            assert client.get("/api/v1/datasets").json() == []
            assert client.get("/api/v2/groups").json()["items"] == []
            assert client.get("/api/v1/missing").status_code == 404
            assert "/dashboard" not in client.get("/openapi.json").json()["paths"]
            csv = Path("datasets/v2/orders.csv").read_bytes()
            result = client.post("/api/v1/datasets", files={"file": ("orders.csv", csv)})
            assert result.status_code == 201 and result.json()["rows"] == 10
    finally:
        db.dispose()
