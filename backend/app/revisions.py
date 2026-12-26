"""Sparse overlays with transactional review actions."""

import json
from copy import deepcopy

from .analysis import inspect, validate
from .ingest import cell, require
from .profile import missing
from .schemas import Settings


def initial():
    return dict(
        edits={}, removed=[], rejected=[], settings=Settings().model_dump(), estimated=False
    )


def rows(d, original=False):
    state = d["state"]["work"]
    removed = set(state["removed"])
    return {
        i: r if original else r | state["edits"].get(str(i), {})
        for i, r in enumerate(d["original"], 1)
        if original or i not in removed
    }


def apply(d, operation, body):
    state = d["state"]
    w = state["work"]
    before = deepcopy(w)
    details = []
    if operation in {"undo", "redo"}:
        reverse = "redo" if operation == "undo" else "undo"
        require(state[operation], "History is empty", 409)
        target = state[operation].pop()
        state[reverse].append(dict(work=w, origin=target["origin"]))
        state["work"] = target["work"]
        details = [dict(origin_version=target["origin"])]
    else:
        if operation == "restore":
            state["work"] = initial()
            details = [dict(source_version=0)]
        if operation == "configure":
            settings = body.settings.model_dump()
            validate(settings, d["columns"])
            details = [dict(before=json.dumps(w["settings"]), after=json.dumps(settings))]
            w["settings"] = settings
        if operation == "changes":
            active = rows(d)
            issues = {}
            if any(a.op != "edit" for a in body.actions):
                _, all_issues = inspect(active, w["settings"], set(w["rejected"]))
                issues = {p["id"]: p for p in all_issues if not p["rejected"]}
            touched = set()
            decided = set()
            merged = set()
            for a in body.actions:
                i, c, x = a.row_id, a.column, a.value
                method = "manual"
                if a.op != "edit":
                    issue = issues.get(a.issue_id)
                    require(
                        issue and a.issue_id not in decided, "Refresh issues before applying", 409
                    )
                    decided.add(a.issue_id)
                    i, c = issue["row_id"], issue["column"]
                    require(i not in merged, "Overlapping merge", 409)
                    if a.op == "reject":
                        w["rejected"].append(a.issue_id)
                        details.append(
                            dict(
                                op="reject",
                                issue_id=a.issue_id,
                                row_id=i,
                                column=c,
                                category=issue["category"],
                            )
                        )
                        continue
                    require(a.candidate < len(issue["candidates"]), "No such recommendation")
                    option = issue["candidates"][a.candidate]
                    require(
                        (a.op == "merge") == (option["kind"] == "merge"),
                        "Explicit merge required for duplicate recommendations",
                    )
                    if a.op == "merge":
                        j = issue["related_row"]
                        require(
                            j in active
                            and i != j
                            and j not in merged
                            and not any(row in (i, j) for row, _ in touched),
                            "Overlapping merge",
                            409,
                        )
                        merged.update([i, j])
                        w["removed"].append(i)
                        details.append(
                            dict(
                                op="merge",
                                row_id=i,
                                kept=j,
                                issue_id=a.issue_id,
                                removed_values=json.dumps(active[i]),
                            )
                        )
                        for col, val in active[i].items():
                            if missing(active[j][col]) and not missing(val):
                                w["edits"].setdefault(str(j), {})[col] = val
                                details.append(
                                    dict(
                                        op="fill",
                                        row_id=j,
                                        column=col,
                                        before=active[j][col],
                                        after=val,
                                    )
                                )
                        continue
                    x = option["value"]
                    method = option["method"]
                    w["estimated"] |= option["kind"] == "estimate"
                else:
                    require("value" in a.model_fields_set, "Provide a value or explicit null")
                require(i in active and c in d["columns"], "Unknown row or column")
                require((i, c) not in touched and i not in merged, "Overlapping actions", 409)
                touched.add((i, c))
                w["edits"].setdefault(str(i), {})[c] = cell(x)
                details.append(
                    dict(
                        op=a.op,
                        issue_id=a.issue_id,
                        row_id=i,
                        column=c,
                        method=method,
                        before=active[i][c],
                        after=x,
                    )
                )
        state["redo"] = []
        state["undo"] = (state["undo"] + [dict(work=before, origin=d["version"] + 1)])[-20:]
    require(
        len(json.dumps(state, ensure_ascii=False).encode()) <= 8 * 1024**2,
        "Revision history exceeds storage budget",
        413,
    )
    d["nrows"] = len(d["original"]) - len(state["work"]["removed"])
    return details
