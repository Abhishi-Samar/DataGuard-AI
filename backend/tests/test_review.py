from pathlib import Path

import pytest
from app.analysis import inspect, validate
from app.ingest import parse
from app.readiness import assess
from app.revisions import apply, initial, rows
from app.schemas import Changes, Readiness, Settings
from fastapi import HTTPException

from training.corrupt import orders


def make(table):
    return dict(
        state=dict(work=initial(), undo=[], redo=[]),
        original=table,
        columns=list(table[0]),
        version=0,
    )


def test_review():
    d = make(parse("demo.csv", Path("datasets/demo.csv").read_bytes())[0])
    a, issues = inspect(rows(d), initial()["settings"])
    assert a["duplicates"] == 1 and a["missing"] == 1
    assert {"outlier", "near_duplicate", "arithmetic", "chronology", "dependency"} <= {
        i["category"] for i in issues
    }
    options = {i["category"]: i["id"] for i in issues}
    apply(
        d,
        "changes",
        Changes(
            version=0,
            actions=[
                dict(op="accept", issue_id=options["arithmetic"]),
                dict(op="merge", issue_id=options["duplicate"]),
                dict(op="reject", issue_id=options["outlier"]),
            ],
        ),
    )
    assert rows(d)[2]["total"] == 150 and rows(d, True)[2]["total"] == "155"
    assert len(rows(d)) == 9 and len(rows(d, True)) == 10
    assert inspect(rows(d), initial()["settings"])[0]["quality"]["score"] > a["quality"]["score"]
    apply(d, "undo", None)
    assert rows(d) == rows(d, True)
    apply(d, "redo", None)
    assert len(rows(d)) == 9
    apply(d, "restore", None)
    assert rows(d) == rows(d, True)


def test_rules():
    table = {1: {"city": "X", "state": "A", "n": "bad"}}
    settings = Settings(
        rules=[
            dict(column="city", op="maps_to", other="state", value={"X": "B"}),
            dict(column="n", op="min", value=2),
        ]
    ).model_dump()
    validate(settings, table[1])
    assert [x["category"] for x in inspect(table, settings)[1]] == ["mapping", "rule"]
    with pytest.raises(HTTPException):
        validate(settings, ["missing"])


def test_readiness():
    d = make(orders()[0].to_dict("records"))
    for name, task, key in [
        ("total", "regression", "rmse"),
        ("status", "classification", "macro_f1"),
    ]:
        r = Readiness(**assess(d, name, task))
        assert key in r.baseline and r.original_baseline == r.baseline
    d["state"]["work"]["estimated"] = True
    assert not assess(d, "status", "classification")["baseline"]
