"""Typed composite indexes and bounded, advisory matching."""

from collections import Counter, defaultdict
from itertools import combinations, islice, permutations

from rapidfuzz.fuzz import ratio

from ..ingest import require
from ..profile import missing, profile, role


def typed(v):
    return ("n" if type(v) in (int, float) else type(v).__name__, v)


def key(row, cols):
    values = [row[c] for c in cols]
    if any(missing(x) for x in values):
        return None
    return tuple(map(typed, values))


def index(rows, cols):
    out = defaultdict(list)
    for i, r in rows.items():
        out[key(r, cols)].append(i)
    return out


def normalized(k):
    return tuple(" ".join(str(v).casefold().split())[:160] for _, v in k)


class Matcher:
    """At most 32 candidates per first-character block. Never a Cartesian join."""

    def __init__(self):
        self.buckets = defaultdict(list)

    def add(self, k, row):
        names = normalized(k)
        block = tuple(v[:1] for v in names)
        if len(self.buckets[block]) < 32:
            self.buckets[block].append((names, row))

    def best(self, k, threshold):
        names = normalized(k)
        bucket = self.buckets.get(tuple(v[:1] for v in names), [])
        score, i = max(
            (
                (sum(ratio(a, b) for a, b in zip(names, s, strict=True)) / (100 * len(s)), j)
                for s, j in bucket
            ),
            default=(0, None),
        )
        return (score, i) if score >= threshold else (None, None)


def validate_link(group, tables):
    for link in group["relationships"]:
        for name in ("child", "parent"):
            cols = link[name + "_key"] + [
                p["left" if name == "child" else "right"] for p in link["compare"]
            ]
            require(set(cols) <= set(tables[link[name]]), "Unknown relationship field")


def inspect_link(link, j, data, emit):
    a, b = link["child"], link["parent"]
    left, right = data[a], data[b]
    c, p = link["child_key"], link["parent_key"]
    li, ri = index(left, c), index(right, p)
    fuzzy = Matcher() if link["mode"] == "fuzzy" else None
    counts = Counter()

    def evidence(kind, d, i, cols, other, other_id=None, **more):
        emit(
            dict(
                dataset=d,
                row_id=i,
                column=cols[0],
                related_dataset=other,
                related_row=other_id,
                values={"kind": kind, "relationship": j, "fields": ", ".join(cols), **more},
            )
        )

    for d, ix, cols in [(b, ri, p), (a, li, c)]:
        for k, ids in ix.items():
            if k is None:
                if d == b:
                    for i in ids:
                        evidence("incomplete_parent", d, i, cols, d)
                continue
            if d == b and fuzzy:
                fuzzy.add(k, ids[0])
            for i in ids[1:]:
                conflict = data[d][i] != data[d][ids[0]]
                if d == b:
                    counts["parent_duplicates"] += 1
                    counts["conflicts"] += int(conflict)
                evidence(
                    ("conflict" if conflict else "duplicate") if d == b else "repeated_child",
                    d,
                    i,
                    cols,
                    d,
                    ids[0],
                )
    for k, ids in li.items():
        for i in ids:
            if k is None:
                counts["incomplete"] += 1
                evidence("incomplete", a, i, c, b)
            elif k not in ri:
                counts["orphans"] += 1
                evidence("orphan", a, i, c, b)
                if fuzzy:
                    score, match = fuzzy.best(k, link["threshold"])
                    if match is not None:
                        counts["fuzzy_candidates"] += 1
                        evidence("fuzzy_candidate", a, i, c, b, match, similarity=score)
            else:
                counts["exact"] += 1
                if len(ri[k]) > 1:
                    continue
                m = ri[k][0]
                for pair in link["compare"]:
                    x, y = pair["left"], pair["right"]
                    if typed(left[i][x]) != typed(right[m][y]):
                        counts["mismatches"] += 1
                        evidence("mismatch", a, i, [x], b, m, parent_column=y)
    common = (li.keys() & ri.keys()) - {None}
    card = "unknown"
    if common:
        card = "_to_".join(
            "many" if any(len(ix[k]) > 1 for k in common) else "one" for ix in (li, ri)
        )
    return dict(
        relationship=j,
        child=a,
        parent=b,
        cardinality=card,
        **{
            k: counts[k]
            for k in (
                "exact",
                "orphans",
                "incomplete",
                "parent_duplicates",
                "conflicts",
                "fuzzy_candidates",
                "mismatches",
            )
        },
    )


def analyze(group, data, tick):
    keys = []
    maps = []
    edges = []
    records = []
    warnings = [
        "Discovery examines at most 12 columns and 12 candidate pairs per table. Coverage uses up to 500 nonempty child rows. Confirm every link."
    ]
    if any(link["mode"] == "fuzzy" for link in group["relationships"]):
        warnings.append(
            "Fuzzy search compares up to 32 candidates sharing initial characters. It cannot verify identity."
        )
    profiles = {}
    for d, rows in data.items():
        fields = profile(rows)[0][:12]
        profiles[d] = {p["name"]: p["kind"] for p in fields}
        singles = list(profiles[d])
        combos = [[x] for x in singles] + [
            list(pair) for pair in islice(combinations(singles, 2), 12)
        ]
        for link in group["relationships"]:
            for side in ("child", "parent"):
                if link[side] == d and link[side + "_key"] not in combos:
                    combos.append(link[side + "_key"])
        for cols in combos:
            ix = index(rows, cols)
            miss = len(ix.pop(None, []))
            keys.append(
                dict(
                    dataset=d,
                    columns=cols,
                    unique=len(ix),
                    missing=miss,
                    primary_candidate=len(ix) == len(rows),
                )
            )
    tick(30)
    parents = {(k["dataset"], tuple(k["columns"])) for k in keys if k["primary_candidate"]}
    for a, b in permutations(data, 2):
        for y, ty in profiles[b].items():
            ix = index(data[b], [y])
            for x, tx in profiles[a].items():
                sample = [key(r, [x]) for r in islice(data[a].values(), 500) if not missing(r[x])]
                hit = sum(k in ix for k in sample) / max(1, len(sample))
                sim = ratio(role(x), role(y)) / 100
                compatible = tx == ty or bool(hit) or {tx, ty} <= {"category", "text", "identifier"}
                maps.append(
                    dict(
                        child=a,
                        parent=b,
                        child_key=[x],
                        parent_key=[y],
                        compatible=compatible,
                        name_similarity=sim,
                        coverage=hit,
                        checked=len(sample),
                        rank_score=(0.35 * sim + 0.65 * hit) if compatible else 0,
                        foreign_key_candidate=compatible and hit >= 0.7 and (b, (y,)) in parents,
                    )
                )
        # Reuse the profiled key budget for like-named composite candidates.
        for k in keys:
            pair = k["columns"]
            if k["dataset"] != b or len(pair) < 2 or not set(pair) <= profiles[a].keys():
                continue
            ix = index(data[b], pair)
            sample = [v for r in islice(data[a].values(), 500) if (v := key(r, pair)) is not None]
            hit = sum(v in ix for v in sample) / max(1, len(sample))
            compatible = bool(hit) or all(profiles[a].get(c) == profiles[b].get(c) for c in pair)
            maps.append(
                dict(
                    child=a,
                    parent=b,
                    child_key=pair,
                    parent_key=pair,
                    compatible=compatible,
                    name_similarity=1,
                    coverage=hit,
                    checked=len(sample),
                    rank_score=(0.35 + 0.65 * hit) if compatible else 0,
                    foreign_key_candidate=compatible and hit >= 0.7 and k["primary_candidate"],
                )
            )
    maps.sort(key=lambda x: -x["rank_score"])

    def emit(item):
        if len(records) < 5000:
            records.append(item)
        elif "Evidence capped at 5000 records." not in warnings:
            warnings.append("Evidence capped at 5000 records.")

    links = group["relationships"]
    for j, link in enumerate(links):
        tick(55 + int(j * 40 / len(links)))
        edges.append(inspect_link(link, j, data, emit))
    return (
        dict(kind="relationships", keys=keys, mappings=maps[:100], edges=edges, warnings=warnings),
        records,
        None,
    )
