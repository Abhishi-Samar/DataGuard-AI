import ast
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
from app.db import audit, engine, metadata, schedules
from app.main import make_app
from app.service import issue_key
from app.v2.jobs import Workflows
from app.v2.pipeline import transform
from app.v2.worker import claim, execute, once
from fastapi.testclient import TestClient
from sqlalchemy import select, update

V = "/api/v2"
D = "/api/v1/datasets"


def ref(o):
    return dict(id=o["id"], version=o["version"])


def ok(resp, code=200):
    assert resp.status_code == code, resp.text[:300]
    return resp.json()


def upload(c, name):
    p = Path(f"datasets/v2/{name}.csv")
    return ref(ok(c.post(D, files={"file": (p.name, p.read_bytes())}), 201))


@pytest.fixture()
def ctx(tmp_path, monkeypatch):
    monkeypatch.setenv("DG_DATABASE_URL", "sqlite:///" + str(tmp_path / "v2.sqlite"))
    monkeypatch.setenv("DG_RPM", "900")
    db = engine()
    metadata.create_all(db)
    with TestClient(make_app(db, background=False)) as c:
        c.headers["Authorization"] = "Bearer " + issue_key(db, "a")
        c.other = {"Authorization": "Bearer " + issue_key(db, "b")}
        c.service = Workflows(db)
        c.orders = upload(c, "orders")
        c.accounts = upload(c, "accounts")
        yield c
    db.dispose()


def complete(c, endpoint, body):
    task = ok(c.post(V + endpoint, json=body), 202)
    assert task["state"] == "queued" and task["progress"] == 0
    assert once(c.service)
    job = ok(c.get(V + "/jobs/" + task["id"]))
    assert job["state"] == "succeeded", job
    assert job["progress"] == 100 and job["finished_at"] and job["started_at"]
    records = ok(c.get(V + "/jobs/" + task["id"] + "/rows?limit=100"))["items"]
    return job, records


def group(c):
    return ok(
        c.post(
            V + "/groups",
            json=dict(
                name="demo",
                sources=[c.orders, c.accounts],
                relationships=[
                    dict(
                        child=c.orders["id"],
                        parent=c.accounts["id"],
                        child_key=["region", "account_id"],
                        parent_key=["region", "account_id"],
                        mode="fuzzy",
                        threshold=0.8,
                        compare=[dict(left="city", right="city")],
                        confirmed=True,
                    )
                ],
            ),
        ),
        201,
    )


def make_pipe(c):
    steps = [
        dict(id="normal", op="normalize", columns=["city"], method="upper"),
        dict(id="fill", op="fill", column="revenue", method="median", after=["normal"]),
        dict(id="dedup", op="duplicates", keys=["order_id"], remove=True),
        dict(id="score", op="score"),
        dict(id="out", op="export", format="json"),
    ]
    return ok(c.post(V + "/pipelines", json=dict(name="review", steps=steps)), 201)


def test_cross_dataset(ctx):
    c = ctx
    g = group(c)
    job, records = complete(c, "/groups/" + g["id"] + "/analyze", {"version": 0})
    r = job["result"]
    e = r["edges"][0]
    assert e["cardinality"] == "many_to_many"
    assert (
        e["exact"],
        e["orphans"],
        e["incomplete"],
        e["parent_duplicates"],
        e["conflicts"],
        e["mismatches"],
    ) == (8, 1, 1, 1, 1, 1)
    assert e["fuzzy_candidates"] == 1
    assert r["keys"] and r["mappings"]
    assert any(
        rec["row_id"] == 5
        and rec["related_row"] == 3
        and rec["values"]["kind"] == "fuzzy_candidate"
        for rec in records
    )
    answer, orphans = complete(
        c,
        "/explorations",
        dict(
            source=c.orders,
            group=ref(g),
            question="Which dataset relationships contain orphan records?",
        ),
    )
    assert answer["total"] == 1 and orphans[0]["row_id"] == 5
    assert c.get(V + "/groups/" + g["id"], headers=c.other).status_code == 404
    assert (
        c.post(
            V + "/groups", json={"name": "g", "sources": [c.orders, c.accounts]}, headers=c.other
        ).status_code
        == 404
    )
    assert c.get(V + "/jobs/" + job["id"] + "/export", headers=c.other).status_code == 404
    assert c.get(V + "/jobs/" + job["id"] + "/rows", headers=c.other).status_code == 404
    assert c.delete(D + "/" + c.accounts["id"] + "?version=0").status_code == 204
    assert (
        c.get(V + "/jobs/" + job["id"]).status_code == 404
        and c.get(V + "/groups/" + g["id"]).status_code == 404
    )


def test_preview_and_approve(ctx):
    c = ctx
    p = make_pipe(c)
    url = "/pipelines/" + p["id"]
    before = ok(c.get(D + "/" + c.orders["id"] + "/export?format=json"))
    job, changes = complete(c, url + "/preview", dict(version=0, source=c.orders))
    assert changes and job["result"]["removed"] == 1
    assert job["result"]["steps"][1]["affected"] == 1
    assert ok(c.get(D + "/" + c.orders["id"] + "/export?format=json")) == before
    req = dict(version=job["version"], name="clean", approve=True)
    approve = V + "/jobs/" + job["id"] + "/approve"
    assert c.post(approve, json=req).status_code == 422
    req["approve_removals"] = True
    assert c.post(approve, json=req, headers=c.other).status_code == 404
    with ThreadPoolExecutor(max_workers=2) as pool:
        attempts = list(pool.map(lambda _: c.post(approve, json=req), range(2)))
    assert sorted(r.status_code for r in attempts) == [201, 409]
    record = next(r.json() for r in attempts if r.status_code == 201)
    assert record["rows"] == 9 and record["id"] != c.orders["id"]
    working = ok(c.get(D + "/" + record["id"] + "/export?format=json"))
    assert working[0]["city"] == "NORTH" and working[6]["revenue"] == 50
    assert ok(c.get(D + "/" + c.orders["id"] + "/export?format=json&original=true")) == before
    pfile = V + url + "/export?version=0&format="
    py = c.get(pfile + "python")
    assert py.status_code == 200 and ast.parse(py.text)
    assert transform(before, ok(c.get(pfile + "json"))) == working
    assert len(ok(c.get(V + "/jobs?pipeline_id=" + p["id"]))["items"]) == 1


def test_immutable_versions_and_cancel(ctx):
    c = ctx
    p = make_pipe(c)
    path = V + "/pipelines/" + p["id"]
    run = dict(version=0, source=c.orders)
    task = ok(c.post(path + "/preview", json=run), 202)
    url = V + "/jobs/" + task["id"]
    cancelled = ok(c.post(url + "/cancel", json={"version": 0}))
    assert cancelled["state"] == "cancelled"
    retried = ok(c.post(url + "/retry", json={"version": cancelled["version"]}), 202)
    assert retried["id"] != task["id"]
    assert c.post(url + "/retry", json={"version": cancelled["version"]}).status_code == 409
    user, jid = claim(c.service)
    u2 = V + "/jobs/" + jid
    assert ok(c.post(u2 + "/cancel", json={"version": 1}))["state"] == "cancelling"
    execute(c.service, user, jid)
    assert ok(c.get(u2))["state"] == "cancelled"
    sched = ok(c.post(path + "/schedules", json=run | {"interval_minutes": 15}), 201)
    with c.service.db.begin() as con:
        con.execute(update(schedules).values(next_at="2000-01-01"))
    assert once(c.service)
    assert ok(c.get(V + "/jobs?state=succeeded"))["total"] == 1
    deletion = V + "/schedules/" + sched["id"]
    assert c.delete(deletion + "?version=0").status_code == 409
    assert c.delete(deletion + "?version=1").status_code == 204
    edit = dict(version=0, name="changed", steps=p["steps"])
    assert ok(c.put(path, json=edit))["version"] == 1
    assert c.put(path, json=edit).status_code == 409
    assert ok(c.get(path + "?version=0"))["name"] == "review"
    assert ok(c.post(path + "/duplicate", json=dict(version=1, name="new")), 201)["id"] != p["id"]
    assert c.delete(path + "?version=1").status_code == 204


@pytest.mark.parametrize(
    "question,field,expected",
    [
        ("Which columns have the highest missing-value percentages?", "percent", 10),
        ("What is the average revenue by city?", "mean", 40),
        ("Show the five highest-selling products.", "sum", 220),
        ("Compare sales across months.", "sum", 30),
        ("average revenue by city where city = North", "mean", 40),
        ("describe revenue", "median", 50),
        ("Compare quality before and after cleaning.", "revision", "original"),
        ("Which records violate quality rules?", "category", "duplicate"),
        ("Identify correlations between numerical variables.", "pairs", 9),
    ],
)
def test_analytics(ctx, question, field, expected):
    c = ctx
    job, records = complete(c, "/explorations", dict(source=c.orders, question=question))
    if field == "mean":
        assert (
            next(r["values"][field] for r in records if r["values"]["city"] == "North") == expected
        )
    else:
        assert records[0]["values"][field] == expected
    assert job["result"]["columns"] and job["result"]["explanation"]
    assert ok(c.get(V + "/jobs/" + job["id"] + "/export?format=json"))[0] == records[0]["values"]


def test_rejections_and_stale(ctx):
    c = ctx
    for bad in [
        "SELECT * FROM orders",
        "drop table",
        "__import__('os')",
        "https://host",
        "average absent",
        "top 9999 products",
        "show /etc/passwd",
    ]:
        assert (
            c.post(V + "/explorations", json=dict(source=c.orders, question=bad)).status_code == 422
        )
    assert (
        c.post(
            V + "/explorations", json=dict(source=c.orders, plan=dict(intent="records", top=9999))
        ).status_code
        == 422
    )
    assert c.get(V + "/jobs?limit=101").status_code == 422
    assert (
        c.post(V + "/pipelines", json=dict(name="bad", steps=[dict(id="x", op="sql")])).status_code
        == 422
    )
    p = make_pipe(c)
    job, _ = complete(c, "/pipelines/" + p["id"] + "/preview", dict(source=c.orders, version=0))
    ok(
        c.post(
            D + "/" + c.orders["id"] + "/changes",
            json=dict(version=0, actions=[dict(op="edit", row_id=2, column="total", value=20)]),
        )
    )
    assert (
        c.post(
            V + "/jobs/" + job["id"] + "/approve",
            json=dict(version=job["version"], name="copy", approve=True, approve_removals=True),
        ).status_code
        == 409
    )
    assert (
        c.post(V + "/explorations", json=dict(source=c.orders, question="missing")).status_code
        == 409
    )
    assert (
        c.post(
            V + "/explorations", json=dict(source=c.orders, question="missing"), headers=c.other
        ).status_code
        == 404
    )


def test_explain(ctx):
    c = ctx
    ref = c.orders
    path = D + "/" + ref["id"]
    issue = ok(c.get(path + "/issues?category=arithmetic"))["items"][0]
    endpoint = V + "/datasets/" + ref["id"] + "/issues/" + issue["id"]
    exp = ok(c.get(endpoint + "/explanation?version=0"))
    assert exp["issue"]["evidence"]["expected"] == 20 and exp["issue"]["certainty"] == "suspected"
    assert exp["ranking"][0]["candidate"] == 0 and exp["evaluated"] == 0
    data = dict(version=0, feedback_version=0, label="false_positive")
    assert ok(c.put(endpoint + "/feedback", json=data))["feedback_version"] == 1
    assert c.put(endpoint + "/feedback", json=data).status_code == 409
    assert c.put(endpoint + "/feedback", json=data, headers=c.other).status_code == 404
    assert ok(c.get(endpoint + "/explanation?version=0"))["feedback"]["label"] == "false_positive"
    assert (
        ok(c.get(path))["version"] == 0
        and ok(c.get(path + "/rows"))["items"][1]["values"]["total"] == "23"
    )
    with c.service.db.connect() as con:
        assert con.scalar(select(audit.c.event).where(audit.c.event == "feedback"))


def test_exact_join_and_ambiguous_parent(ctx):
    c = ctx
    g = group(c)
    request = dict(group=ref(g), source=c.orders, question="sum revenue by city")
    assert c.post(V + "/explorations", json=request).status_code == 422
    link = g["relationships"][0]
    link["mode"] = "exact"
    edit = dict(name="exact", relationships=[link], sources=g["sources"], version=0)
    path = V + "/groups/" + g["id"]
    g = ok(c.put(path, json=edit))
    request["group"] = ref(g)
    pending = ok(c.post(V + "/explorations", json=request), 202)
    assert once(c.service)
    failed = ok(c.get(V + "/jobs/" + pending["id"]))
    assert failed["state"] == "failed" and "unique" in failed["error"]
    parent = upload(c, "verified_accounts")
    link["parent"] = parent["id"]
    g = ok(c.put(path, json=edit | dict(version=1, sources=[c.orders, parent])))
    request["group"] = ref(g)
    job, rows = complete(c, "/explorations", request)
    assert {i["values"]["city"]: i["values"]["sum"] for i in rows} == {
        "North": 60,
        "South": 20,
        "East": 90,
        "West": 160,
    }
    report, evidence = complete(c, "/groups/" + g["id"] + "/analyze", dict(version=2))
    assert report["result"]["edges"][0]["cardinality"] == "many_to_one"
    assert not any(r["values"]["kind"] == "fuzzy_candidate" for r in evidence)
    assert any(
        r["foreign_key_candidate"] and len(r["child_key"]) == 2
        for r in report["result"]["mappings"]
    )


def test_operations_and_validation(ctx):
    c = ctx
    steps = [
        dict(
            id="schema",
            op="validate",
            columns=["order_date", "revenue"],
            types={"order_date": "date", "revenue": "number"},
        ),
        dict(id="amount", op="convert", column="revenue", to="number"),
        dict(id="names", op="match", column="account_id", threshold=0.7),
        dict(
            id="limits",
            op="rules",
            rules=[
                dict(column="revenue", op="max", value=60),
                dict(column="total", op="equals_product", other="quantity", factor="price"),
            ],
        ),
        dict(id="outliers", op="anomalies"),
        dict(id="only", op="filter", where=dict(column="revenue", operator="gt", value=45)),
        dict(id="keep", op="select", columns=["city", "revenue"]),
        dict(id="sales", op="rename", column="revenue", to="sales"),
    ]
    p = ok(c.post(V + "/pipelines", json=dict(name="example", steps=steps)), 201)
    j, rows = complete(c, "/pipelines/" + p["id"] + "/preview", dict(version=0, source=c.orders))
    report = j["result"]
    assert report["columns"] == ["city", "sales"] and report["removed"] == 5
    assert report["steps"][2]["findings"] >= 1 and report["steps"][3]["findings"] == 4
    assert any(r["values"]["kind"] == "filtered" for r in rows)
    assert (
        c.post(
            V + "/pipelines",
            json=dict(
                name="cycle",
                steps=[steps[0] | dict(after=["amount"]), steps[1] | dict(after=["schema"])],
            ),
        ).status_code
        == 422
    )
    assert c.get(V + "/templates", headers={"Authorization": "Bearer invalid"}).status_code == 401
    assert len(ok(c.get(V + "/templates"))) >= 2
    assert c.get(V + "/pipelines/" + p["id"], headers=c.other).status_code == 404
    assert ok(c.get(V + "/pipelines", headers=c.other))["total"] == 0


def test_plans_and_empty_results(ctx):
    c = ctx
    for intent in ["scatter", "histogram"]:
        plan = dict(
            intent=intent, measure="revenue", group_by="quantity" if intent == "scatter" else None
        )
        job, rows = complete(c, "/explorations", dict(source=c.orders, plan=plan))
        assert job["result"]["chart"]["type"] == intent
        assert (len(rows) if intent == "scatter" else sum(r["values"]["count"] for r in rows)) == 9
    job, rows = complete(
        c,
        "/explorations",
        dict(source=c.orders, question="average revenue by city where revenue > 1000"),
    )
    assert not rows and job["result"]["chart"] is None
    job, rows = complete(
        c,
        "/explorations",
        dict(
            source=c.orders,
            plan=dict(intent="records", order_by="quantity", descending=True, top=2),
        ),
    )
    assert rows[0]["row_id"] == 8 and len(rows) == 2
    page = ok(c.get(V + "/jobs/" + job["id"] + "/rows?offset=1&limit=1"))
    assert page["total"] == 2 and page["items"] == rows[1:]


def test_worker_recovery_and_quota(ctx):
    from app.db import jobs

    c = ctx
    payload = dict(source=c.orders, question="missing")
    for _ in range(4):
        ok(c.post(V + "/explorations", json=payload), 202)
    assert c.post(V + "/explorations", json=payload).status_code == 429
    _, jid = claim(c.service)
    with c.service.db.begin() as con:
        con.execute(update(jobs).where(jobs.c.id == jid).values(updated="2000-01-01"))
    assert not claim(c.service)
    stale = ok(c.get(V + "/jobs/" + jid))
    assert stale["state"] == "failed" and "interrupted" in stale["error"]
    assert (
        ok(c.post(V + "/jobs/" + jid + "/retry", json={"version": stale["version"]}), 202)[
            "retry_of"
        ]
        == jid
    )


def test_fitted_explanations(ctx):
    c = ctx
    raw = "x,y,z\n" + "".join(f"{i},{i % 17},{i * i}\n" for i in range(1, 150)) + "999999,200,5\n"
    ds = ok(c.post(D, files={"file": ("measurements.csv", raw.encode())}), 201)
    issue = ok(c.get(D + "/" + ds["id"] + "/issues?category=outlier"))["items"][0]
    obj = ok(
        c.get(V + "/datasets/" + ds["id"] + "/issues/" + issue["id"] + "/explanation?version=0")
    )
    assert obj["evaluated"] >= 2
    active = [v for v in obj["detectors"] if v["flagged"] is not None]
    assert obj["votes"] == sum(v["score"] > v["threshold"] for v in active)
    assert all("x" in v["feature_effects"] for v in active)
    assert "uncalibrated" in obj["uncertainty"][0] and obj["features"]["x"] > 3


def test_upgrade_preserves_v1(tmp_path, monkeypatch):
    from alembic import command
    from alembic.config import Config
    from app.service import Service

    monkeypatch.setenv("DG_DATABASE_URL", "sqlite:///" + str(tmp_path / "migration.sqlite"))
    cfg = Config("alembic.ini")
    command.upgrade(cfg, "0001")
    db = engine()
    token = issue_key(db, "test")
    s = Service(db)
    old = s.store("test", "safe.csv", b"x\n1\n", [{"x": "1"}], [], None)
    command.upgrade(cfg, "head")
    command.check(cfg)
    assert s.authenticate(token) == "test"
    assert s.get("test", old["id"])["original"] == [{"x": "1"}]
    db.dispose()


def test_query_grounding_and_rate_boundaries(ctx):
    c = ctx
    task, rows = complete(
        c, "/explorations", dict(source=c.orders, question="count rows where revenue > -50")
    )
    assert rows[0]["values"]["count"] == 9
    assert task["result"]["plan"]["filters"][0]["value"] == "-50"
    for bad in (
        dict(intent="records", order_by="unknown"),
        dict(intent="scatter", measure="revenue", group_by="revenue"),
    ):
        assert c.post(V + "/explorations", json=dict(source=c.orders, plan=bad)).status_code == 422
    assert c.post(V + "/explorations", content=b"x" * 262145).status_code == 413
    assert c.get(V + "/openapi.json", headers={"Authorization": "Bearer wrong"}).status_code == 401
    # A table inside v1's upload limit can still exceed the smaller analytical budget.
    source = ref(ok(c.post(D, files={"file": ("big.csv", b"label\n" + b"x\n" * 25001)}), 201))
    rejection = c.post(V + "/explorations", json=dict(source=source, question="missing"))
    assert rejection.status_code == 413 and "25,000" in rejection.json()["detail"]


def test_exact_cardinality():
    from app.v2.relationships import inspect_link

    data = {"x": {1: {"id": "a"}, 2: {"id": "b"}}, "y": {1: {"id": "a"}, 2: {"id": "b"}}}
    link = dict(
        child="x", parent="y", child_key=["id"], parent_key=["id"], mode="exact", compare=[]
    )
    assert inspect_link(link, 0, data, lambda _: None)["cardinality"] == "one_to_one"
    data["y"][3] = {"id": "a"}
    assert inspect_link(link, 0, data, lambda _: None)["cardinality"] == "one_to_many"


def test_export_safety_and_proposal_size(ctx, monkeypatch):
    c = ctx
    src = ref(ok(c.post(D, files={"file": ("safe.csv", b"field,price\n=123,1\nsample,\n")}), 201))
    job, _ = complete(c, "/explorations", dict(source=src, question="records"))
    path = V + "/jobs/" + job["id"] + "/export"
    assert "'=123" in c.get(path).text
    assert ok(c.get(path + "?format=json"))[0]["field"] == "=123"
    p = ok(
        c.post(
            V + "/pipelines",
            json=dict(
                name="Expansion",
                steps=[
                    dict(
                        id="constant", op="fill", method="constant", column="price", value="x" * 100
                    )
                ],
            ),
        ),
        201,
    )
    task = ok(
        c.post(V + "/pipelines/" + p["id"] + "/preview", json=dict(source=src, version=0)), 202
    )
    from app import ingest

    monkeypatch.setattr(ingest, "MAX_EXPANDED", 50)
    assert once(c.service)
    failure = ok(c.get(V + "/jobs/" + task["id"]))
    assert failure["state"] == "failed" and "memory limit" in failure["error"]
    assert c.get(V + "/jobs/" + task["id"] + "/rows").status_code == 409


def test_browser_exports_and_origin_privacy(ctx):
    c = ctx
    origin = {"Origin": "http://127.0.0.1:5173"}
    result, _ = complete(
        c, "/explorations", dict(source=c.orders, question="Which records violate quality rules?")
    )
    for path in [
        D + "/" + c.orders["id"] + "/export?format=csv",
        V + "/jobs/" + result["id"] + "/export?format=csv",
    ]:
        response = c.get(path, headers=origin)
        assert response.status_code == 200
        assert response.headers["access-control-expose-headers"].lower() == "content-disposition"
        assert response.headers["content-disposition"].startswith("attachment;")
        assert response.headers["cache-control"] == "no-store"
        assert (
            "access-control-allow-origin"
            not in c.get(path, headers={"Origin": "https://invalid.example"}).headers
        )
        assert c.get(path, headers=c.other).status_code == 404
