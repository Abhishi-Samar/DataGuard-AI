"""Evidence-producing checks. All recommendations require explicit approval."""

import hashlib
import json
from collections import Counter, defaultdict, deque

import numpy as np
from rapidfuzz import fuzz

from .detectors import detect
from .impute import estimates
from .ingest import cell, require
from .profile import missing, number, profile, role, timestamp

WEIGHTS = dict(
    completeness=25, validity=20, consistency=15, uniqueness=15, accuracy_proxy=10, integrity=15
)
DIMENSIONS = {
    "missing": "completeness",
    "type": "validity",
    "rule": "validity",
    "format": "consistency",
    "category": "consistency",
    "duplicate": "uniqueness",
    "identifier": "integrity",
    "chronology": "integrity",
    "arithmetic": "accuracy_proxy",
    "mapping": "integrity",
}


def validate(settings, columns):
    weights = WEIGHTS | settings["weights"]
    require(
        weights.keys() == WEIGHTS.keys() and sum(weights.values()) > 0, "Invalid quality weights"
    )
    for rule in settings["rules"]:
        k, v = rule["op"], rule["value"]
        require(rule["column"] in columns, "Unknown rule column")
        if k in {"min", "max"}:
            require(isinstance(v, float) and abs(v) <= 1e30, "Expected numeric limit")
        if k == "one_of":
            require(isinstance(v, list) and 0 < len(v) <= 500, "Provide allowed strings")
            for value in v:
                cell(value)
        if k in {"before", "equals_product", "maps_to"}:
            require(rule["other"] in columns, "Specify a second column")
        if k == "maps_to":
            require(isinstance(v, dict) and 0 < len(v) <= 500, "Supply a mapping")
            for key, value in v.items():
                cell(key)
                cell(value)
        if k == "equals_product":
            require(rule["factor"] in columns, "Specify factor column")


def quality(issues, rows, columns, weights):
    weights = WEIGHTS | weights
    units = defaultdict(set)
    for issue in issues:
        dim = DIMENSIONS.get(issue["category"])
        if dim:
            units[dim].add(
                (issue["row_id"], issue["column"])
                if dim in {"completeness", "validity", "consistency"}
                else issue["row_id"]
            )
    dimensions = {
        k: 100
        * (
            1
            - len(units[k])
            / (rows * columns if k in {"completeness", "validity", "consistency"} else rows)
        )
        for k in weights
    }
    penalties = {k: (100 - v) * weights[k] / sum(weights.values()) for k, v in dimensions.items()}
    return dict(
        score=round(100 - sum(penalties.values()), 4),
        dimensions=dimensions,
        weights=weights,
        penalties=penalties,
    )


def candidate(method, value, reason, kind="deterministic"):
    return dict(method=method, value=value, explanation=reason, kind=kind)


def inspect(rows, settings, rejections=(), full=True, *, trace=None):
    columns, numeric, corr = profile(rows)
    names = {role(c["name"]): c["name"] for c in columns}
    issues = []
    seen = set()
    warnings = [
        "Quality measures observable proxies. Suspected outliers and near matches carry no score penalty."
    ]

    def add(
        i,
        c,
        category,
        why,
        evidence=None,
        options=None,
        related=None,
        suspect=False,
        severity="medium",
    ):
        value = rows[i].get(c)
        evidence = evidence or {}
        identity = json.dumps([i, c, category, value, why, evidence, related], sort_keys=True)
        key = hashlib.sha256(identity.encode()).hexdigest()[:24]
        if key in seen:
            return
        seen.add(key)
        issues.append(
            dict(
                id=key,
                row_id=i,
                column=c,
                value=value,
                category=category,
                explanation=why,
                evidence=evidence,
                candidates=options or [],
                related_row=related,
                certainty="suspected" if suspect else "observed",
                severity=severity,
                rejected=key in rejections,
            )
        )

    dates = [p["name"] for p in columns if p["kind"] == "date"]
    ordered = False
    if len(dates) == 1:
        times = [timestamp(r[dates[0]]) for r in rows.values()]
        ordered = (
            None not in times
            and len(times) > 2
            and min(np.diff(times)) > 0
            and np.allclose(np.diff(times), np.diff(times)[0])
        )
    merge = [
        candidate(
            "retain_first",
            None,
            "Keep the earlier record. Fill its blanks only and remove the later row after confirmation.",
            "merge",
        )
    ]
    exact = {}
    for i, row in rows.items():
        key = tuple((type(x), x) for x in row.values())
        if key in exact:
            add(
                i,
                None,
                "duplicate",
                "All fields match an earlier row.",
                {"similarity": 1.0},
                merge,
                exact[key],
            )
        else:
            exact[key] = i
    for p in columns:
        c, kind = p["name"], p["kind"]
        freq = Counter(r[c] for r in rows.values() if not missing(r[c]))
        lookup = defaultdict(Counter)
        for value, n in freq.items():
            if isinstance(value, str):
                lookup[value.strip().casefold()][value.strip()] += n
        values = {}
        if full and kind == "number" and p["missing"] and p["missing"] <= 0.65 * len(rows):
            values = estimates(numeric, c, ordered)
        ids = {}
        blocks = defaultdict(lambda: deque(maxlen=12))
        for i, row in rows.items():
            x = row[c]
            if missing(x):
                options = values.get(i, [])
                if full and kind == "category" and freq and len(freq) <= 20:
                    most, n = freq.most_common(1)[0]
                    if n >= 3 and n > sum(freq.values()) / 2:
                        options = [
                            candidate(
                                "mode",
                                most,
                                "Majority value only. May inflate the dominant category.",
                                "estimate",
                            )
                        ]
                add(
                    i,
                    c,
                    "missing",
                    "No value supplied. Consider retaining missingness or excluding sparse fields.",
                    {"fraction_missing": p["missing"] / len(rows)},
                    options,
                )
                continue
            if (kind == "number" and number(x) is None) or (
                kind == "date" and timestamp(x) is None
            ):
                add(
                    i,
                    c,
                    "type",
                    "Value does not match the inferred column type.",
                    {"expected": kind},
                    suspect=True,
                )
            if isinstance(x, str) and x != x.strip():
                add(
                    i,
                    c,
                    "format",
                    "Leading or trailing whitespace.",
                    options=[candidate("trim", x.strip(), "Remove outer whitespace.")],
                    severity="low",
                )
            if isinstance(x, str) and kind in {"category", "text"}:
                normalized = x.strip().casefold()
                counter = lookup[normalized]
                common, n = counter.most_common(1)[0]
                if common != x.strip() and n > counter[x.strip()]:
                    add(
                        i,
                        c,
                        "category",
                        "Same case-insensitive label with a more frequent spelling.",
                        {"frequency": n},
                        [
                            candidate(
                                "canonical_case",
                                common,
                                "Review capitalization before accepting.",
                                "estimate",
                            )
                        ],
                        suspect=True,
                    )
                if (
                    role(c)
                    in {"customer", "name", "full_name", "company", "customer_name", "product"}
                    and 4 <= len(normalized) <= 150
                ):
                    block = blocks[normalized[:2]]
                    if block:
                        sim, related = max(
                            (fuzz.token_sort_ratio(normalized, s) / 100, j) for s, j in block
                        )
                        if sim >= 0.85 and rows[related] != row:
                            add(
                                i,
                                c,
                                "near_duplicate",
                                "Similar name in the same prefix block. Check the whole record before merging.",
                                {"similarity": sim, "method": "RapidFuzz token sort"},
                                merge,
                                related,
                                True,
                            )
                    block.append((normalized, i))
            if kind == "identifier" and role(c).endswith("id"):
                if x in ids and rows[ids[x]] != row:
                    add(
                        i,
                        c,
                        "identifier",
                        "Identifier repeats with different fields. It may be a foreign key.",
                        related=ids[x],
                        suspect=True,
                    )
                ids.setdefault(x, i)
        if kind == "number" and numeric[c].count() >= 6:
            series = numeric[c]
            st = p["stats"]
            mad = (series - st["median"]).abs().median()
            span = st["q3"] - st["q1"]
            for i, x in series.dropna().items():
                ev = {}
                if st.get("std") and abs(z := (x - st["mean"]) / st["std"]) > 3:
                    ev["z_score"] = float(z)
                if mad and abs(m := 0.67449 * (x - st["median"]) / mad) > 3.5:
                    ev["modified_z_mad"] = float(m)
                if x < st["q1"] - 1.5 * span or x > st["q3"] + 1.5 * span:
                    ev.update(iqr_lower=st["q1"] - 1.5 * span, iqr_upper=st["q3"] + 1.5 * span)
                if ev:
                    add(
                        i,
                        c,
                        "outlier",
                        "Outside one or more statistical fences. A rare value can be legitimate.",
                        ev,
                        suspect=True,
                    )
    checks = list(settings["rules"])
    if {"quantity", "price", "total"} <= names.keys():
        checks.append(
            dict(
                op="equals_product",
                column=names["total"],
                other=names["quantity"],
                factor=names["price"],
                auto=True,
            )
        )
    for a, b in [
        ("start_date", "end_date"),
        ("order_date", "delivery_date"),
        ("birth_date", "death_date"),
    ]:
        if a in names and b in names:
            checks.append(dict(op="before", column=names[a], other=names[b], auto=True))
    for rule in checks:
        c, op, v = rule["column"], rule["op"], rule.get("value")
        unique = {}
        for i, row in rows.items():
            x, y = row[c], row.get(rule.get("other"))
            if missing(x):
                continue
            auto = rule.get("auto", False)
            if op == "unique":
                if x in unique:
                    add(i, c, "rule", "Configured unique constraint violated.", related=unique[x])
                unique.setdefault(x, i)
            elif op == "one_of" and str(x) not in v:
                add(i, c, "rule", "Outside configured allowed set.", {"allowed_count": len(v)})
            elif op in {"min", "max"} and (
                number(x) is None or (number(x) < v if op == "min" else number(x) > v)
            ):
                add(i, c, "rule", "Outside configured numeric bound.", {op: v})
            elif (
                op == "before"
                and timestamp(x) is not None
                and timestamp(y) is not None
                and (timestamp(x) > timestamp(y) or (not auto and timestamp(x) == timestamp(y)))
            ):
                add(
                    i,
                    c,
                    "chronology",
                    "Date order conflicts with the paired date.",
                    {"other": rule["other"], "paired_date": y},
                    suspect=auto,
                    severity="high",
                )
            elif op == "maps_to" and str(x) in v and str(y) != v[str(x)]:
                add(
                    i,
                    rule["other"],
                    "mapping",
                    "Conflicts with the supplied mapping.",
                    {"source_column": c, "key": x},
                    [candidate("mapping", v[str(x)], "From your configured reference mapping.")],
                    severity="high",
                )
            elif op == "equals_product":
                z = row[rule["factor"]]
                if all(number(t) is not None for t in [x, y, z]):
                    expected = round(number(y) * number(z), 8)
                    if abs(expected) <= 1e30 and not np.isclose(
                        expected, number(x), rtol=1e-9, atol=0.005
                    ):
                        add(
                            i,
                            c,
                            "arithmetic",
                            "Total differs from product. Check taxes, discounts and units.",
                            {"expected": expected, "factor_a": y, "factor_b": z},
                            [
                                candidate(
                                    "product",
                                    expected,
                                    "Recompute the product if both inputs and the relationship are correct.",
                                )
                            ],
                            suspect=auto,
                            severity="high",
                        )
    if {"city", "state"} <= names.keys():
        mapping = defaultdict(Counter)
        a, b = names["city"], names["state"]
        for i in exact.values():
            if not missing(rows[i][a]) and not missing(rows[i][b]):
                mapping[rows[i][a]][rows[i][b]] += 1
        for i, row in rows.items():
            group = mapping[row[a]]
            if group and not missing(row[b]):
                top, n = group.most_common(1)[0]
                if n >= 3 and n / sum(group.values()) >= 0.75 and row[b] != top:
                    add(
                        i,
                        b,
                        "dependency",
                        "City usually appears with a different state in this table. Verify externally.",
                        {"majority_count": n, "group_size": sum(group.values())},
                        suspect=True,
                    )
    models = []
    if full:
        for j, c in enumerate(list(numeric)[:12]):
            for other in list(numeric)[:j]:
                r = corr.get(c, {}).get(other, 0)
                pair = numeric[[c, other]].dropna()
                if abs(r) < 0.85 or len(pair) < 15:
                    continue
                residual = (pair[c] - pair[c].mean()) / pair[c].std() - r * (
                    pair[other] - pair[other].mean()
                ) / pair[other].std()
                sd = residual.std()
                if sd > 1e-8:
                    for i, v in residual[abs(residual) > 3 * sd].items():
                        add(
                            i,
                            c,
                            "correlation",
                            "Large standardized residual against a correlated feature.",
                            {"feature": other, "pearson": r, "residual_z": float(v / sd)},
                            suspect=True,
                        )
        models, flags = detect(numeric, settings["deep"], trace=trace)
        for i, evidence in flags.items():
            add(
                i,
                None,
                "multivariate",
                "At least two fitted detectors flag the row. Largest z-score is descriptive context.",
                evidence,
                suspect=True,
            )
    return dict(
        profile=columns,
        missing=sum(p["missing"] for p in columns),
        duplicates=sum(i["category"] == "duplicate" for i in issues),
        correlations=corr,
        quality=quality(issues, len(rows), len(columns), settings["weights"]),
        models=models,
        settings=settings,
        warnings=warnings,
    ), issues
