"""Owner-scoped durable proposals and versioned job transitions."""

import json

from sqlalchemy import func, insert, select

from .. import outputs
from ..db import jobs
from ..ingest import budget, require
from ..service import now
from . import explore, pipeline
from . import types as t
from .resources import Resources
from .store import (
    change,
    check_sources,
    get,
    log,
    obj,
    page,
    reference,
    scope,
    transaction,
    uid,
)

ACTIVE = ("queued", "running", "cancelling")


def validate_refs(c, user, summary):
    check_sources(c, user, summary["sources"])
    for field in ("group", "pipeline"):
        ref = summary[field]
        if ref:
            obj(c, user, field, ref["id"], ref["version"], lock=True)


def transition(c, r, state, progress=None, step=None, **fields):
    s = r["summary"]
    ts = now()
    s["state"] = state
    s["version"] += 1
    if progress is not None:
        s["progress"] = progress
    if state == "running" and not s["started_at"]:
        s["started_at"] = ts
    if state not in ACTIVE:
        s["finished_at"] = ts
    event = "step" if step is not None else state
    s["logs"].append(dict(at=ts, event=event, step=step))
    change(c, jobs, r, state=state, summary=s, updated=ts, version=s["version"], **fields)
    log(c, r["owner"], r["id"], "job." + event, s["version"])
    return s


class Workflows(Resources):
    def submit(self, user, kind, body, id=None):
        with transaction(self.db, user) as c:
            return self.enqueue(c, user, kind, body.model_dump(), id)

    def enqueue(self, c, user, kind, request, id=None, retry_of=None):
        user_jobs = select(func.count()).select_from(jobs).where(jobs.c.owner == user)
        require(
            c.scalar(user_jobs.where(jobs.c.state.in_(ACTIVE))) < 4, "Active job quota reached", 429
        )
        group = None
        pipe = None
        if kind == "relationships":
            group = dict(id=id, version=request["version"])
        elif kind == "pipeline":
            pipe = dict(id=id, version=request["version"])
        else:
            group = request["group"]
        if group:
            g = obj(c, user, "group", group["id"], group["version"], lock=True)
            refs = g["sources"]
        else:
            refs = [request["source"]]
        columns = check_sources(c, user, refs)
        if kind == "exploration":
            require(request["source"] in refs, "Dataset must be a pinned group member", 409)
            query = t.Explore.model_validate(request)
            request = dict(
                source=query.source.model_dump(),
                group=group,
                plan=explore.ground(query, columns, g if group else None),
            )
            if group:
                require(
                    any(r["child"] == query.source.id for r in g["relationships"]),
                    "No confirmed outgoing links",
                )
        if pipe:
            spec = obj(c, user, "pipeline", id, pipe["version"], lock=True)
            pipeline.schema(spec, columns[request["source"]["id"]])
        ts = now()
        s = t.Job(
            id=uid(),
            version=0,
            kind=kind,
            state="queued",
            progress=0,
            sources=refs,
            pipeline=pipe,
            group=group,
            created_at=ts,
            started_at=None,
            finished_at=None,
            retry_of=retry_of,
            logs=[],
            error=None,
            total=0,
            result=None,
            derived=None,
        ).model_dump()
        c.execute(
            insert(jobs).values(
                id=s["id"],
                state="queued",
                version=0,
                owner=user,
                created=ts,
                updated=ts,
                pipeline=pipe and pipe["id"],
                group_id=group and group["id"],
                summary=s,
                request=request,
                proposal=None,
                records=[],
            )
        )
        reference(c, s["id"], refs)
        log(c, user, s["id"], "job.queued", 0)
        return s

    def job(self, user, id):
        with self.db.connect() as c:
            result = c.scalar(select(jobs.c.summary).where(scope(jobs, user, id)))
            require(result, "Resource not found", 404)
            return result

    def jobs(self, user, offset, limit, pipeline_id, state):
        q = (
            select(jobs.c.summary)
            .where(jobs.c.owner == user)
            .order_by(jobs.c.created.desc(), jobs.c.id)
        )
        if pipeline_id:
            q = q.where(jobs.c.pipeline == pipeline_id)
        if state:
            q = q.where(jobs.c.state == state)
        with self.db.connect() as c:
            return page(c, q, offset, limit, lambda r: r.summary)

    def _read(self, user, id):
        with self.db.connect() as c:
            row = (
                c.execute(
                    select(jobs.c.state, jobs.c.summary, jobs.c.records).where(
                        scope(jobs, user, id)
                    )
                )
                .mappings()
                .first()
            )
            require(row is not None, "Resource not found", 404)
            require(row["state"] == "succeeded", "Job has no completed results", 409)
            return row

    def records(self, user, id, offset, limit):
        rows = self._read(user, id)["records"]
        return dict(
            total=len(rows), offset=offset, limit=limit, items=rows[offset : offset + limit]
        )

    def export_records(self, user, id, format):
        row = self._read(user, id)
        records = row["records"]
        if row["summary"]["kind"] == "exploration":
            data = [r["values"] for r in records]
        else:
            data = [{k: v for k, v in r.items() if k != "values"} | r["values"] for r in records]
        if format == "csv":
            if not data:
                return outputs.attachment(b"", "csv")
            keys = dict.fromkeys(k for r in data for k in r)
            data = [keys | r for r in data]
        return outputs.download(data, format)

    def cancel(self, user, id, body):
        with transaction(self.db, user) as c:
            r = get(c, jobs, user, id, body.version, True)
            require(r["state"] in ("queued", "running"), "Job cannot be cancelled", 409)
            return transition(c, r, "cancelled" if r["state"] == "queued" else "cancelling")

    def retry(self, user, id, body):
        with transaction(self.db, user) as c:
            r = get(c, jobs, user, id, body.version, True)
            require(
                r["state"] in ("failed", "cancelled") and not r["summary"]["retry_of"] == id,
                "Job cannot be retried",
                409,
            )
            require(
                not c.scalar(
                    select(func.count())
                    .select_from(jobs)
                    .where(jobs.c.owner == user, jobs.c.summary["retry_of"].as_string() == id)
                ),
                "Already retried",
                409,
            )
            return self.enqueue(
                c, user, r["summary"]["kind"], r["request"], r["pipeline"] or r["group_id"], id
            )

    def approve(self, user, id, body):
        with transaction(self.db, user) as c:
            r = get(c, jobs, user, id, body.version, True)
            s = r["summary"]
            require(
                s["kind"] == "pipeline"
                and s["state"] == "succeeded"
                and not s["derived"]
                and r["proposal"],
                "No pending proposal",
                409,
            )
            validate_refs(c, user, s)
            require(not s["result"]["removed"] or body.approve_removals, "Confirm all row removals")
            raw = json.dumps(r["proposal"], ensure_ascii=False, allow_nan=False).encode()
            require(len(raw) <= budget(), "Table exceeds the file limit", 413)
            new = self.store(user, body.name, raw, r["proposal"], [], None, connection=c)
            s["derived"] = dict(id=new["id"], version=0)
            s["version"] += 1
            s["logs"].append(dict(at=now(), event="approved", step=None))
            change(c, jobs, r, summary=s, version=s["version"], proposal=None, updated=now())
            log(c, user, id, "job.approved", s["version"])
            return new
