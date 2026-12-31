"""Explain existing issue IDs and collect revision-local review feedback."""

from sqlalchemy import and_, insert, select, update

from .. import analysis, revisions
from ..db import feedback
from ..ingest import require
from ..profile import number
from .store import STALE, check_sources, log, transaction


def condition(user, id, issue, version):
    return and_(
        feedback.c.dataset == id,
        feedback.c.revision == version,
        feedback.c.issue == issue,
        feedback.c.owner == user,
    )


def locate(service, user, id, issue, version, trace=None):
    with service.db.connect() as c:
        check_sources(c, user, [dict(id=id, version=version)], lock=False)
    d = service.get(user, id)
    require(d["version"] == version, STALE, 409)
    work = d["state"]["work"]
    info, issues = analysis.inspect(
        revisions.rows(d), work["settings"], work["rejected"], trace=trace
    )
    entry = next((item for item in issues if item["id"] == issue), None)
    require(entry, "Issue not found", 404)
    return entry, d, info


def explanation(service, user, id, issue, version):
    # A keyed lookup identifies the stable row, then the instrumented fit records all votes.
    item, _, _ = locate(service, user, id, issue, version)
    trace = {"row_id": item["row_id"], "detectors": {}}
    item, d, info = locate(service, user, id, issue, version, trace)
    row = revisions.rows(d)[item["row_id"]]
    features = {}
    for field in info["profile"]:
        st = field["stats"]
        x = number(row[field["name"]])
        if x is not None and st.get("std"):
            features[field["name"]] = (x - st["mean"]) / st["std"]
    detectors = []
    for m in info["models"]:
        fit = trace["detectors"].get(m["name"])
        if not fit:
            fit = dict(
                flagged=None,
                score=None,
                threshold=None,
                method=m["note"] if m["status"] == "skipped" else "Row missing required features",
                feature_effects={},
            )
        detectors.append(dict(name=m["name"], status=m["status"], **fit))

    def rank(pair):
        i, v = pair
        return (v["kind"] != "deterministic", v.get("metrics", {}).get("mae", float("inf")), i)

    ranking = []
    for i, v in sorted(enumerate(item["candidates"]), key=rank):
        metrics = v.get("metrics", {})
        why = v["explanation"]
        if "mae" in metrics:
            why += f" Masked column MAE {metrics['mae']:.5g} over {int(metrics['masked'])} observations."
        caution = {
            "merge": "Check both records. A similar name may refer to another entity.",
            "deterministic": "Check the rule and its assumptions before applying.",
            "estimate": "The hidden value is unknown. Masked errors may differ from real errors.",
        }
        ranking.append(dict(candidate=i, rationale=why, uncertainty=caution[v["kind"]]))
    with service.db.connect() as c:
        entry = (
            c.execute(select(feedback).where(condition(user, id, issue, version)))
            .mappings()
            .first()
        )
    return dict(
        source=dict(id=id, version=version),
        issue=item,
        features=features,
        detectors=detectors,
        votes=sum(r["flagged"] is True for r in detectors),
        evaluated=sum(r["flagged"] is not None for r in detectors),
        ranking=ranking,
        uncertainty=[
            "Features are sample z-scores. Scores, sensitivities and votes are uncalibrated.",
            "Detectors assess a row and may disagree with individual rules. Null means no vote.",
        ],
        feedback=dict(label=entry["label"], feedback_version=entry["version"]) if entry else None,
    )


def record_feedback(service, user, id, issue, body):
    locate(service, user, id, issue, body.version)
    with transaction(service.db, user) as c:
        check_sources(c, user, [dict(id=id, version=body.version)])
        where = condition(user, id, issue, body.version)
        current = c.scalar(select(feedback.c.version).where(where))
        require((current or 0) == body.feedback_version, STALE, 409)
        v = body.feedback_version + 1
        if current:
            require(
                c.execute(
                    update(feedback)
                    .where(where, feedback.c.version == current)
                    .values(version=v, label=body.label)
                ).rowcount
                == 1,
                STALE,
                409,
            )
        else:
            c.execute(
                insert(feedback).values(
                    dataset=id,
                    revision=body.version,
                    issue=issue,
                    owner=user,
                    version=v,
                    label=body.label,
                )
            )
        log(c, user, id, "feedback", v)
        return dict(label=body.label, feedback_version=v)
