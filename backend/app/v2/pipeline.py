"""Allow-listed, deterministic pipeline previews. No source mutations or evaluation."""

import json
from collections import Counter
from statistics import mean, median

from fastapi import Response

from .. import analysis, ingest
from ..ingest import require
from ..profile import missing, number, timestamp
from ..schemas import Settings
from ..service import now
from .explore import matches, validate_filter
from .relationships import Matcher, key
from .types import Definition

TEMPLATES = [
    {
        "name": "Audit only",
        "steps": [
            {"id": "outliers", "op": "anomalies"},
            {"id": "review", "op": "score", "after": ["outliers"]},
        ],
    },
    {
        "name": "City cleanup",
        "steps": [
            {"id": "clean", "op": "normalize", "columns": ["city"]},
            {"id": "summary", "op": "score"},
        ],
    },
    {
        "name": "Review repeated orders",
        "steps": [{"id": "repeats", "op": "duplicates", "keys": ["order_id"], "remove": False}],
    },
]


def schema(definition, columns):
    names = list(columns)
    for step in definition["steps"]:
        op = step["op"]
        needed = step.get("columns", step.get("keys", []))
        require(
            len(needed) == len(set(needed)) and set(needed) <= set(names),
            "Missing or repeated fields",
        )
        if "column" in step:
            require(step["column"] in names, "Unknown step field")
        if op == "validate":
            require(set(step["types"]) <= set(names), "Unknown schema field")
        if op == "rename":
            names = [step["to"] if col == step["column"] else col for col in names]
            require(
                len({col.strip().casefold() for col in names}) == len(names) and step["to"].strip(),
                "Name conflict",
            )
            ingest.cell(step["to"])
        if op == "select":
            names = needed
        if op == "filter":
            validate_filter(step["where"], names)
        if op == "fill":
            ingest.cell(step["value"])
        if op == "rules":
            analysis.validate(Settings(rules=step["rules"]).model_dump(), names)
    return names


def convert(v, target):
    if missing(v):
        return None
    if target == "text":
        return str(v)
    if target == "number":
        n = number(v)
        require(n is not None and abs(n) <= 2**53 - 1, "Cannot convert to a safe number")
        return n
    if target == "date":
        require(timestamp(v) is not None, "Expected an ISO date")
        return v[:10]
    b = str(v).casefold()
    require(b in {"true", "false", "1", "0"}, "Cannot convert to boolean")
    return b in {"true", "1"}


def fill(rows, col, step):
    if step["method"] == "constant":
        return step["value"]
    values = [r[col] for r in rows.values() if not missing(r[col])]
    require(values, "No observed values to fill from")
    if step["method"] == "mode":
        return Counter(values).most_common(1)[0][0]
    nums = [number(v) for v in values]
    require(None not in nums, "Fill needs a numeric column")
    return (mean if step["method"] == "mean" else median)(nums)


def execute(definition, source, tick, settings=None):
    rows = {i: dict(r) for i, r in source.items()}
    schema(definition, list(next(iter(rows.values()))))
    weights = (settings or {}).get("weights", {})

    def inspect(rules=None):
        config = Settings(weights=weights, rules=rules or []).model_dump()
        return analysis.inspect(rows, config, full=False)

    def size(v):
        return len(str(v).encode("utf-8"))

    decoded = sum(size(v) for row in rows.values() for v in row.values())
    before = inspect()[0]["quality"]
    steps = []
    records = []
    warnings = [
        "Both scores use the same weights and built-in checks. Custom rule findings are listed separately."
    ]
    fmt = None
    for n, s in enumerate(definition["steps"]):
        tick(10 + int(80 * n / len(definition["steps"])), n + 1)
        op = s["op"]
        start = now()
        count = len(rows)
        changed = set()
        findings = 0
        score = None
        col = s.get("column")

        def note(i, field, kind, before=None, after=None, other=None, similarity=None):
            if len(records) >= 1000:
                if len(warnings) == 1:
                    warnings.append(
                        "Evidence limited to 1000 entries. Verify full output before use."
                    )
                return
            records.append(
                dict(
                    row_id=i,
                    column=field,
                    related_row=other,
                    values=dict(
                        step=s["id"], kind=kind, before=before, after=after, similarity=similarity
                    ),
                )
            )

        def write(i, c, v):
            nonlocal decoded
            old = rows[i][c]
            if type(old) is not type(v) or old != v:
                rows[i][c] = ingest.cell(v)
                decoded += size(rows[i][c]) - size(old)
                require(
                    decoded <= ingest.MAX_EXPANDED, "Decoded preview exceeds the memory limit", 413
                )
                note(i, c, "change", old, v)
                changed.add(i)

        if op == "validate":
            for r in rows.values():
                for c, target in s["types"].items():
                    if not missing(r[c]):
                        if target == "text":
                            require(isinstance(r[c], str), "Expected text")
                        else:
                            convert(r[c], target)
        elif op == "normalize":
            transforms = {
                "strip": str.strip,
                "upper": str.upper,
                "lower": str.lower,
                "casefold": str.casefold,
            }
            for i, r in rows.items():
                for c in s["columns"]:
                    if isinstance(r[c], str):
                        write(i, c, transforms[s["method"]](r[c]))
        elif op == "convert":
            for i, r in rows.items():
                write(i, col, convert(r[col], s["to"]))
        elif op == "fill":
            v = fill(rows, col, s)
            for i, r in rows.items():
                if missing(r[col]):
                    write(i, col, v)
        elif op == "duplicates":
            seen = {}
            for i, r in list(rows.items()):
                k = key(r, s["keys"])
                if k is None:
                    continue
                if k in seen:
                    findings += 1
                    note(
                        i,
                        s["keys"][0],
                        "remove_duplicate" if s["remove"] else "duplicate",
                        other=seen[k],
                    )
                    if s["remove"]:
                        decoded -= sum(map(size, rows[i].values()))
                        del rows[i]
                        changed.add(i)
                else:
                    seen[k] = i
        elif op == "match":
            matcher = Matcher()
            for i, r in rows.items():
                k = key(r, [col])
                if k is None:
                    continue
                score0, j = matcher.best(k, s["threshold"])
                if j is not None:
                    findings += 1
                    note(i, col, "candidate", other=j, similarity=score0)
                matcher.add(k, i)
        elif op == "filter":
            for i, r in list(rows.items()):
                if not matches(r, s["where"]):
                    decoded -= sum(map(size, rows[i].values()))
                    del rows[i]
                    changed.add(i)
                    note(i, s["where"]["column"], "filtered")
        elif op in ("rename", "select"):
            names = list(next(iter(rows.values())))
            keep = s.get("columns", names)
            rows = {i: {s["to"] if c == col else c: r[c] for c in keep} for i, r in rows.items()}
            decoded = sum(size(v) for row in rows.values() for v in row.values())
            if names != list(next(iter(rows.values()))):
                changed = set(rows)
                note(None, col, "schema", ", ".join(names), ", ".join(next(iter(rows.values()))))
        elif op in ("score", "anomalies", "rules"):
            require(
                len(rows) * len(s.get("rules", [])) <= 100000,
                "Split this rule set into smaller steps",
                413,
            )
            stats, issues = inspect(s.get("rules"))
            if op == "score":
                score = stats["quality"]["score"]
            for issue in issues:
                if op == "anomalies" and issue["category"] != "outlier":
                    continue
                if op == "rules" and (
                    issue["category"] not in {"rule", "mapping", "chronology", "arithmetic"}
                    or issue["certainty"] != "observed"
                ):
                    continue
                findings += 1
                note(issue["row_id"], issue["column"], issue["category"], issue["value"])
        elif op == "export":
            fmt = s["format"]
        else:
            require(False, "Unknown operation")
        require(rows, "An operation removed every row")
        steps.append(
            dict(
                id=s["id"],
                op=op,
                started_at=start,
                finished_at=now(),
                rows_before=count,
                rows_after=len(rows),
                affected=len(changed),
                findings=findings,
                score=score,
            )
        )
    tick(92)
    after = inspect()[0]["quality"]
    proposal = list(rows.values())
    # Count separators and stop before allocating a second full copy.
    encoded = 0
    limit = ingest.budget()
    for record in proposal:
        encoded += len(json.dumps(record, ensure_ascii=False).encode()) + 2
        require(encoded <= limit, "Result exceeds export limit", 413)
    report = dict(
        kind="pipeline",
        steps=steps,
        before=before,
        after=after,
        columns=list(proposal[0]),
        removed=len(source) - len(rows),
        export_format=fmt,
        warnings=warnings,
    )
    return report, records, proposal


def transform(records, definition):
    """Offline recipe entry point. No database or file access."""
    require(
        records and len(records) <= 25000 and len(records) * len(records[0]) <= 100000,
        "Recipe capacity exceeded",
    )
    values = ingest.table(list(records[0]), ([r[k] for k in records[0]] for r in records))
    return execute(
        Definition.model_validate(definition).model_dump(),
        dict(enumerate(values, 1)),
        lambda *args: None,
    )[2]


def download(definition, format):
    raw = Definition.model_validate({k: definition[k] for k in ("name", "steps")}).model_dump_json()
    if format == "python":
        text = (
            "import json\nfrom app.v2.pipeline import transform\n\n"
            "def clean(records):\n    return transform(records, json.loads(" + ascii(raw) + "))\n"
        )
        return Response(
            text,
            media_type="text/plain",
            headers={"Content-Disposition": 'attachment; filename="recipe.py"'},
        )
    return Response(
        raw,
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="pipeline.json"'},
    )
