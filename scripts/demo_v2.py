"""Run all four features against a fresh loopback server and disposable SQLite DB."""

import json
import os
import socket
import sys
import tempfile
import threading
import time
from pathlib import Path

import httpx
import uvicorn
from alembic import command
from alembic.config import Config

ROOT = Path(__file__).resolve().parents[1]
V = "/api/v2"
D = "/api/v1/datasets"


def demo(client):
    def request(method, path, status=200, **kwargs):
        response = client.request(method, path, **kwargs)
        if response.status_code != status:
            raise RuntimeError(f"{method} {path} returned {response.status_code}")
        return response.json()

    def ref(item):
        return dict(id=item["id"], version=item["version"])

    def upload(name):
        file = ROOT / "datasets" / "v2" / (name + ".csv")
        return ref(request("POST", D, 201, files={"file": (file.name, file.read_bytes())}))

    def run(path, **payload):
        job = request("POST", V + path, 202, json=payload)
        url = V + "/jobs/" + job["id"]
        deadline = time.monotonic() + 35
        while job["state"] in ("queued", "running", "cancelling") and time.monotonic() < deadline:
            time.sleep(0.4)
            job = request("GET", url)
        assert job["state"] == "succeeded" and job["progress"] == 100, job["error"]
        return job, request("GET", url + "/rows?limit=100")["items"]

    assert request("GET", V + "/openapi.json") == json.loads(
        (ROOT / "contracts/openapi-v2.json").read_text(encoding="utf-8")
    )
    orders, accounts = upload("orders"), upload("accounts")
    ds = D + "/" + orders["id"]
    original = request("GET", ds + "/export?format=json")
    group = request(
        "POST",
        V + "/groups",
        201,
        json=dict(
            name="Regional accounts",
            sources=[orders, accounts],
            relationships=[
                dict(
                    child=orders["id"],
                    parent=accounts["id"],
                    child_key=["region", "account_id"],
                    parent_key=["region", "account_id"],
                    mode="fuzzy",
                    threshold=0.8,
                    confirmed=True,
                    compare=[dict(left="city", right="city")],
                )
            ],
        ),
    )
    report, evidence = run("/groups/" + group["id"] + "/analyze", version=0)
    edge = report["result"]["edges"][0]
    assert edge["exact"] == 8 and edge["orphans"] == 1 and edge["fuzzy_candidates"] == 1
    assert any(r["values"]["kind"] == "orphan" and r["row_id"] == 5 for r in evidence)
    print("Relationships", edge["cardinality"], edge["orphans"], "orphan")
    pipe = request(
        "POST",
        V + "/pipelines",
        201,
        json=dict(
            name="Order preview",
            steps=[
                dict(id="fill", op="fill", column="revenue", method="median"),
                dict(id="dedup", op="duplicates", keys=["order_id"], remove=True),
                dict(id="score", op="score"),
                dict(id="download", op="export", format="json"),
            ],
        ),
    )
    job, changes = run("/pipelines/" + pipe["id"] + "/preview", source=orders, version=0)
    assert job["result"]["removed"] == 1 and changes
    new = request(
        "POST",
        V + "/jobs/" + job["id"] + "/approve",
        201,
        json=dict(
            version=job["version"], approve=True, approve_removals=True, name="Reviewed orders"
        ),
    )
    cleaned = request("GET", D + "/" + new["id"] + "/export?format=json")
    assert len(cleaned) == 9 and cleaned[6]["revenue"] == 50
    assert request("GET", ds + "/export?format=json") == original
    print("Pipeline", len(original), "original rows,", len(cleaned), "derived rows")
    issue = request("GET", ds + "/issues?category=arithmetic")["items"][0]
    api = V + "/datasets/" + orders["id"] + "/issues/" + issue["id"]
    explanation = request("GET", api + "/explanation?version=0")
    expected = explanation["issue"]["evidence"]["expected"]
    assert expected == 20 and explanation["ranking"]
    feedback = request(
        "PUT", api + "/feedback", json=dict(version=0, feedback_version=0, label="true_positive")
    )
    print("Review", original[1]["total"], "vs", expected, feedback["label"])
    q, table = run("/explorations", source=orders, question="What is the average revenue by city?")
    north = next(r["values"]["mean"] for r in table if r["values"]["city"] == "North")
    assert north == 40 and request("GET", V + "/jobs/" + q["id"] + "/export?format=json") == [
        r["values"] for r in table
    ]
    _, missing = run(
        "/explorations",
        source=orders,
        group=ref(group),
        question="Which dataset relationships contain orphan records?",
    )
    assert [r["row_id"] for r in missing] == [5]
    print(
        "Exploration",
        q["result"]["chart"]["type"],
        "North mean",
        north,
        "orphan row",
        missing[0]["row_id"],
    )


def main():
    if not __debug__:
        raise SystemExit("Run without Python optimization to enable assertions.")
    sys.path.insert(0, str(ROOT / "backend"))
    os.chdir(ROOT)
    for name in list(os.environ):
        if name.startswith(("DG_", "GROQ_")):
            os.environ.pop(name)
    with tempfile.TemporaryDirectory(prefix="dg-demo-") as folder, socket.socket() as sock:
        os.environ["DG_DATABASE_URL"] = "sqlite:///" + (Path(folder) / "demo.sqlite").as_posix()
        from app.db import engine
        from app.main import make_app
        from app.service import issue_key

        command.upgrade(Config("alembic.ini"), "head")
        db = engine()
        key = issue_key(db, "demo")
        sock.bind(("127.0.0.1", 0))
        base = f"http://127.0.0.1:{sock.getsockname()[1]}"
        server = uvicorn.Server(uvicorn.Config(make_app(db), access_log=False, log_level="error"))
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            for _ in range(200):
                if server.started:
                    break
                time.sleep(0.05)
            with httpx.Client(
                base_url=base,
                trust_env=False,
                timeout=30,
                headers={"Authorization": "Bearer " + key},
            ) as client:
                demo(client)
        finally:
            server.should_exit = True
            thread.join(timeout=10)
            db.dispose()


if __name__ == "__main__":
    main()
