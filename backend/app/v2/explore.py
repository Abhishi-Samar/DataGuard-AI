"""Local intent grammar. Only typed plans reach the analytical functions."""

import re
from collections import defaultdict
from statistics import mean

import numpy as np

from .. import analysis, revisions
from ..ingest import require
from ..profile import missing, number, role, timestamp
from . import types as t
from .relationships import index, inspect_link, key


def matches(row, condition):
    x = row[condition["column"]]
    op = condition["operator"]
    y = condition.get("value")
    if op == "missing":
        return missing(x)
    if missing(x):
        return False
    if op == "contains":
        return str(y).casefold() in str(x).casefold()
    if op in {"eq", "ne"}:
        equal = (
            number(x) == number(y)
            if type(y) in {float, int}
            else str(x).casefold() == str(y).casefold()
        )
        return equal if op == "eq" else not equal
    a, b = number(x), number(y)
    return (
        a is not None
        and b is not None
        and {"gt": a > b, "ge": a >= b, "le": a <= b, "lt": a < b}[op]
    )


def validate_filter(p, cols):
    require(p["column"] in cols, "Unknown filter column")
    if p["operator"] != "missing":
        require(
            p["value"] is not None and len(str(p["value"])) <= 256, "Missing or long filter value"
        )
    if p["operator"] in ("gt", "ge", "lt", "le"):
        require(number(p["value"]) is not None, "Numeric comparison required")


def parse_question(text, cols):
    q = " ".join(text.strip().rstrip("?.").lower().split())
    require(
        re.fullmatch(r"[\w ,.<>!=-]+", q)
        and not re.search(
            r"\b(sql|select|drop|insert|delete|update|execute|eval|script|python|union|shell|import|http|file)\b",
            q,
        ),
        "Unsupported question. Use a structured plan.",
    )

    def resolve(name):
        key = role(name)
        found = [c for c in cols if role(c) == key]
        if not found and key.endswith("s"):
            found = [c for c in cols if role(c) == key[:-1]]
        if not found and key == "sales":
            found = [c for c in cols if role(c) in {"revenue", "sales_amount"}]
            if not found:
                found = [
                    c
                    for c in cols
                    if role(c) in {"quantity_sold", "units_sold", "quantity", "total"}
                ]
        require(len(found) == 1, "Ambiguous or unknown field. Use exact column names.")
        return found[0]

    filters = []
    if " where " in q:
        q, clause = q.split(" where ", 1)
        m = re.fullmatch(r"([\w ]+?)\s*(>=|<=|!=|=|<|>| is )\s*([\w .-]+)", clause)
        require(m, "Use a simple field comparison")
        col, op, val = m.groups()
        operator = {
            ">": "gt",
            ">=": "ge",
            "<": "lt",
            "<=": "le",
            "!=": "ne",
            "=": "eq",
            " is ": "eq",
        }[op]
        filters = [dict(column=resolve(col), operator=operator, value=val.strip())]
    q = q.replace("-", " ")
    q = re.sub(
        r"^(what is |show (?:me )?(?:the )?|list (?:the )?|identify |give me (?:the )?|compare )",
        "",
        q,
    )
    q = q.removeprefix("the ")

    def plan(intent, **args):
        return t.Plan(intent=intent, filters=filters, **args)

    if re.fullmatch(
        r"(which columns have (the )?(highest )?)?missing[ ]?values?( percentages?| by column)?", q
    ) or q in {"missing", "missingness"}:
        return plan("missing", descending=True)
    if q in {
        "correlations between numerical variables",
        "correlations",
        "correlations between numeric columns",
    }:
        return plan("correlation")
    if q in {"quality before and after cleaning", "quality", "quality before and after"}:
        return plan("quality")
    if q in {
        "which records violate quality rules",
        "violations",
        "rule violations",
        "records that violate quality rules",
    }:
        return plan("violations")
    if q in {"which dataset relationships contain orphan records", "orphan records", "orphans"}:
        return plan("orphans")
    if q in {"rows", "records"}:
        return plan("records")
    m = re.fullmatch(
        r"(?:top )?(\d{1,4}|five|ten) (?:highest selling |top selling )?([\w ]+?)(?: by ([\w ]+))?",
        q,
    )
    if m:
        n, field, metric = m.groups()
        require(
            1 <= int({"five": 5, "ten": 10}.get(n, n)) <= 1000, "Top must be between 1 and 1000"
        )
        return plan(
            "aggregate",
            group_by=resolve(field),
            measure=resolve(metric or "sales"),
            aggregate="sum",
            descending=True,
            top=int({"five": 5, "ten": 10}.get(n, n)),
        )
    m = re.fullmatch(r"(?:monthly )?([\w ]+?) (?:across months|by month|per month)", q)
    if m:
        dates = [c for c in cols if role(c).endswith("date") or role(c) in {"month", "timestamp"}]
        require(len(dates) == 1, "Provide one date column using group_by")
        return plan("trend", measure=resolve(m[1]), group_by=dates[0], aggregate="sum")
    m = re.fullmatch(r"(average|avg|mean|count|total|sum|min|max) ([\w ]+?)(?: by ([\w ]+))?", q)
    if m:
        op, x, g = m.groups()
        op = {"average": "mean", "avg": "mean", "total": "sum"}.get(op, op)
        return plan(
            "aggregate",
            measure=None if op == "count" and x in ("rows", "records") else resolve(x),
            group_by=resolve(g) if g else None,
            aggregate=op,
        )
    m = re.fullmatch(r"(describe|histogram of|distribution of) ([\w ]+)", q)
    if m:
        return plan("describe" if m[1] == "describe" else "histogram", measure=resolve(m[2]))
    m = re.fullmatch(r"(scatter|correlation) (?:of |between )?([\w ]+?) (?:and|vs) ([\w ]+)", q)
    if m:
        return plan(m[1], measure=resolve(m[2]), group_by=resolve(m[3]))
    require(False, "Unsupported question. Use a structured plan.")


def ground(request, tables, group):
    cols = tables[request.source.id]
    links = (
        [link for link in group["relationships"] if link["child"] == request.source.id]
        if group
        else []
    )
    parent = tables[links[0]["parent"]] if len(links) == 1 else []
    p = request.plan or parse_question(request.question, list(dict.fromkeys(cols + parent)))
    require(p.measure is None or p.measure in cols, "Unknown measure")
    if group and p.intent == "aggregate":
        require(
            len(links) == 1 and links[0]["mode"] == "exact" and p.group_by in parent,
            "Choose one confirmed exact link and a parent grouping field.",
        )
    else:
        require((group is not None) == (p.intent == "orphans"), "Orphans require a confirmed group")
        require(p.group_by is None or p.group_by in cols, "Unknown column")
    for f in p.filters:
        validate_filter(f.model_dump(), cols)
    if p.intent in ("trend", "scatter"):
        require(p.measure and p.group_by, "Two columns required")
    if p.intent in ("describe", "histogram") or (
        p.intent == "aggregate" and p.aggregate != "count"
    ):
        require(p.measure, "Measure required")
    if p.intent in ("correlation", "scatter") and p.measure:
        require(p.measure != p.group_by, "Choose two different fields")
    if p.intent == "correlation":
        require(bool(p.measure) == bool(p.group_by), "Choose two features or none")
    require(
        not (p.filters and p.intent in ("quality", "orphans", "violations")),
        "This intent requires an unfiltered revision",
    )
    allowed_sort = {
        "records": cols,
        "missing": ["column", "missing", "percent"],
        "aggregate": [p.aggregate, "group" if p.group_by == p.aggregate else p.group_by],
        "trend": ["month", p.aggregate],
        "histogram": ["left", "right", "count"],
        "describe": ["count", "mean", "min", "max", "median", "std"],
        "quality": ["revision", "score"],
        "correlation": ["feature", "other", "pearson", "pairs"],
        "orphans": ["relationship", "parent", "row", "fields"],
        "scatter": ["x", "y"],
        "violations": ["row", "field", "category", "reason"],
    }
    require(not p.order_by or p.order_by in allowed_sort[p.intent], "Unknown output sort field")
    return p.model_dump()


def query(p, source, group, data, tick):
    sid = source["id"]
    rows = data[sid]
    selected = {i: r for i, r in rows.items() if all(matches(r, f) for f in p["filters"])}
    tick(25)
    intent = p["intent"]
    x = p["measure"]
    y = p["group_by"]
    op = p["aggregate"]
    result = []
    chart = None
    warnings = []

    def add(values, i=None, column=None, other=None):
        result.append(
            dict(values=values, dataset=sid, row_id=i, column=column, related_dataset=other)
        )

    def plot(kind, a, b):
        return dict(type=kind, x=a, y=b)

    cols = source["columns"]
    if intent == "missing":
        fields = ["column", "missing", "percent"]
        for col in cols:
            count = sum(missing(r[col]) for r in selected.values())
            if selected:
                add(
                    dict(column=col, missing=count, percent=100 * count / len(selected)), column=col
                )
        chart = plot("bar", "column", "percent")
    elif intent in ("aggregate", "trend"):
        label = "month" if intent == "trend" else y
        if label == op:
            label = "group"
        fields = ([label] if label else []) + [op]
        groups = defaultdict(list)
        skipped = 0
        if group:
            link = next(link for link in group["relationships"] if link["child"] == sid)
            parent = data[link["parent"]]
            lookup = index(parent, link["parent_key"])
            lookup.pop(None, None)
            require(
                all(len(ids) == 1 for ids in lookup.values()),
                "Parent keys must be unique for aggregation.",
            )
            warnings.append("Grouped using exact parent keys. Unmatched source rows are excluded.")
        for r in selected.values():
            if group:
                ids = lookup.get(key(r, link["child_key"]))
                if not ids:
                    skipped += 1
                    continue
                v = parent[ids[0]][y]
            else:
                v = r[y] if y else None
            if intent == "trend":
                if timestamp(v) is None:
                    skipped += 1
                    continue
                v = v[:7]
            elif y and missing(v):
                skipped += 1
                continue
            if op == "count":
                if x and missing(r[x]):
                    continue
                value = 1
            else:
                value = number(r[x])
                if value is None:
                    skipped += 1
                    continue
            groups[v].append(value)
            require(len(groups) <= 5000, "Too many distinct groups. Narrow filters.", 413)
        if skipped:
            warnings.append(f"Skipped {skipped} rows with missing or invalid inputs.")
        for k, vals in groups.items():
            add(
                ({label: k} if label else {})
                | {op: {"mean": mean, "sum": sum, "count": len, "min": min, "max": max}[op](vals)}
            )
        if label:
            chart = plot("line" if intent == "trend" else "bar", label, op)
    elif intent in ("describe", "histogram"):
        nums = [n for r in selected.values() if (n := number(r[x])) is not None]
        fields = (
            ["count", "mean", "min", "max", "median", "std"]
            if intent == "describe"
            else ["left", "right", "count"]
        )
        if nums and intent == "describe":
            add(
                dict(
                    count=len(nums),
                    mean=mean(nums),
                    min=min(nums),
                    max=max(nums),
                    median=float(np.median(nums)),
                    std=float(np.std(nums)),
                )
            )
        if nums and intent == "histogram":
            counts, edges = np.histogram(nums, bins=min(12, len(set(nums))))
            for i, n in enumerate(counts):
                add(dict(left=float(edges[i]), right=float(edges[i + 1]), count=int(n)))
            chart = plot("histogram", "left", "count")
    elif intent == "correlation":
        fields = ["feature", "other", "pearson", "pairs"]
        if selected:
            _, numeric, corr = analysis.profile(selected)
            for j, a in enumerate(numeric):
                for b in list(numeric)[:j]:
                    if x and {a, b} != {x, y}:
                        continue
                    if b in corr.get(a, {}):
                        add(
                            dict(
                                feature=a,
                                other=b,
                                pearson=corr[a][b],
                                pairs=len(numeric[[a, b]].dropna()),
                            )
                        )
    elif intent == "quality":
        fields = ["revision", "score"]
        for original in [True, False]:
            quality = analysis.inspect(
                revisions.rows(source, original), source["state"]["work"]["settings"], full=False
            )[0]["quality"]
            add(dict(revision="original" if original else "working", score=quality["score"]))
        chart = plot("bar", "revision", "score")
    elif intent == "violations":
        fields = ["row", "field", "category", "reason"]
        work = source["state"]["work"]
        for issue in analysis.inspect(rows, work["settings"], work["rejected"], full=False)[1]:
            if issue["certainty"] == "observed" and not issue["rejected"]:
                add(
                    dict(
                        row=issue["row_id"],
                        field=issue["column"],
                        category=issue["category"],
                        reason=issue["explanation"],
                    ),
                    issue["row_id"],
                    issue["column"],
                )
    elif intent == "orphans":
        fields = ["relationship", "parent", "row", "fields"]
        links = [(j, link) for j, link in enumerate(group["relationships"]) if link["child"] == sid]
        require(links, "No confirmed outgoing links")

        def accept(item):
            v = item["values"]
            if v["kind"] == "orphan":
                add(
                    dict(
                        relationship=v["relationship"],
                        parent=item["related_dataset"],
                        row=item["row_id"],
                        fields=v["fields"],
                    ),
                    item["row_id"],
                    item["column"],
                    item["related_dataset"],
                )

        for j, link in links:
            inspect_link(link, j, data, accept)
    elif intent == "scatter":
        fields = ["x", "y"]
        for i, r in selected.items():
            a, b = number(r[x]), number(r[y])
            if a is not None and b is not None:
                add(dict(x=a, y=b), i)
        chart = plot("scatter", "x", "y")
    elif intent == "records":
        fields = cols
        for i, r in selected.items():
            add(r, i)
    else:
        require(False, "Unsupported plan")
    tick(85)
    order = p["order_by"] or {"missing": "percent", "aggregate": op, "trend": "month"}.get(intent)
    if order:
        require(order in fields, "Unknown output sort field")

        def sort_key(rec):
            value = rec["values"][order]
            n = number(value)
            return (n is None, n if n is not None else str(value).casefold())

        result.sort(key=sort_key, reverse=p["descending"])
        result.sort(key=lambda r: missing(r["values"][order]))
    size = len(result)
    if not p["top"] and size > 1000:
        warnings.append("Showing the first 1000 results. Narrow the query.")
    result = result[: p["top"] or 1000]
    explanation = f"{intent} used {len(selected)} of {len(rows)} source rows at revision {source['version']}. {size} results before display limits."
    return (
        dict(
            kind="exploration",
            plan=p,
            columns=fields,
            chart=chart if result else None,
            matched=len(selected),
            explanation=explanation,
            warnings=warnings,
        ),
        result,
        None,
    )
