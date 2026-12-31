"""One local polling thread per API process. Database claims coordinate processes."""

import json
import logging
import time
from datetime import UTC, datetime, timedelta
from threading import Event, Thread

from fastapi import HTTPException
from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import SQLAlchemyError

from .. import revisions
from ..db import jobs, schedules
from ..ingest import require
from ..service import now
from . import explore, pipeline, relationships
from . import types as t
from .jobs import transition, validate_refs
from .resources import next_at
from .store import STALE, change, get, log, transaction

LEASE = 240
DEADLINE = 150
logger = logging.getLogger("dataguard.worker")


def due(service):
    with service.db.connect() as c:
        pending = c.execute(
            select(schedules.c.id, schedules.c.owner)
            .where(schedules.c.enabled.is_(True), schedules.c.next_at <= now())
            .limit(1)
        ).first()
    if not pending:
        return
    with transaction(service.db, pending.owner) as c:
        row = (
            c.execute(
                select(schedules)
                .where(
                    schedules.c.id == pending.id,
                    schedules.c.enabled.is_(True),
                    schedules.c.next_at <= now(),
                )
                .with_for_update(skip_locked=True)
            )
            .mappings()
            .first()
        )
        if not row:
            return
        request = row["request"]
        enabled = True
        try:
            # A schedule must not produce unbounded copies of private tables.
            count = c.scalar(
                select(func.count())
                .select_from(jobs)
                .where(jobs.c.owner == row["owner"], jobs.c.pipeline == row["pipeline"])
            )
            require(count < 100, "Schedule history limit reached", 413)
            service.enqueue(
                c,
                row["owner"],
                "pipeline",
                dict(version=request["version"], source=request["source"]),
                row["pipeline"],
            )
        except HTTPException as error:
            enabled = error.status_code == 429
        change(
            c,
            schedules,
            row,
            enabled=enabled,
            version=row["version"] + 1,
            next_at=next_at(request["interval_minutes"]),
        )
        log(
            c,
            row["owner"],
            row["id"],
            "schedule.tick" if enabled else "schedule.disabled",
            row["version"] + 1,
        )


def claim(service):
    cutoff = (datetime.now(UTC) - timedelta(seconds=LEASE)).isoformat()
    candidate = or_(
        jobs.c.state == "queued",
        and_(jobs.c.state.in_(["running", "cancelling"]), jobs.c.updated < cutoff),
    )
    with service.db.connect() as c:
        if not c.scalar(select(jobs.c.id).where(candidate).limit(1)):
            return None
    with transaction(service.db) as c:
        r = (
            c.execute(
                select(jobs)
                .where(candidate)
                .order_by(jobs.c.created, jobs.c.id)
                .limit(1)
                .with_for_update(skip_locked=True)
            )
            .mappings()
            .first()
        )
        if not r:
            return None
        if r.state == "queued":
            transition(c, r, "running", 1)
            return r.owner, r.id
        if r.state == "cancelling":
            transition(c, r, "cancelled")
        else:
            r.summary["error"] = "Worker interrupted. Retry from the pinned revisions."
            transition(c, r, "failed")
    return None


def execute(service, user, id):
    start = time.monotonic()

    def current(c):
        r = get(c, jobs, user, id, lock=True)
        require(r["state"] == "running", "Job stopped", 409)
        require(time.monotonic() - start < DEADLINE, "Execution time exceeded", 413)
        return r

    def tick(progress, step=None):
        with transaction(service.db, user) as c:
            r = current(c)
            transition(c, r, "running", progress, step)

    try:
        with transaction(service.db, user) as c:
            r = current(c)
            s = r["summary"]
            req = r["request"]
            validate_refs(c, user, s)
        docs = {v["id"]: service.get(user, v["id"]) for v in s["sources"]}
        for ref in s["sources"]:
            require(docs[ref["id"]]["version"] == ref["version"], STALE, 409)
        data = {k: revisions.rows(d) for k, d in docs.items()}
        group = (
            service.resource(user, "group", s["group"]["id"], s["group"]["version"])
            if s["group"]
            else None
        )
        if s["kind"] == "pipeline":
            pipe = service.resource(user, "pipeline", s["pipeline"]["id"], s["pipeline"]["version"])
            src = req["source"]["id"]
            result, rows, proposal = pipeline.execute(
                pipe, data[src], tick, docs[src]["state"]["work"]["settings"]
            )
            for row in rows:
                row["dataset"] = src
        elif s["kind"] == "relationships":
            result, rows, proposal = relationships.analyze(group, data, tick)
        else:
            result, rows, proposal = explore.query(
                req["plan"], docs[req["source"]["id"]], group, data, tick
            )
        rows = [t.Record.model_validate(row).model_dump() for row in rows]
        require(
            len(json.dumps([result, rows], allow_nan=False).encode()) <= 8 * 1024**2,
            "Result exceeds 8 MiB. Narrow the request.",
            413,
        )
        with transaction(service.db, user) as c:
            r = current(c)
            validate_refs(c, user, r["summary"])
            r["summary"].update(result=result, total=len(rows))
            r["summary"] = t.Job.model_validate(r["summary"]).model_dump()
            transition(c, r, "succeeded", 100, records=rows, proposal=proposal)
    except Exception as exc:
        with transaction(service.db, user) as c:
            try:
                r = get(c, jobs, user, id, lock=True)
            except HTTPException:
                return
            if r["state"] == "cancelling":
                transition(c, r, "cancelled")
            elif r["state"] == "running":
                msg = (
                    exc.detail
                    if isinstance(exc, HTTPException)
                    else "Execution failed. Check data types and operation parameters."
                )
                r["summary"]["error"] = msg
                transition(c, r, "failed")
                logger.warning(json.dumps({"event": "job.failed", "type": type(exc).__name__}))


def once(service):
    due(service)
    work = claim(service)
    if work:
        execute(service, *work)
    return bool(work)


def start(service):
    stop = Event()

    def poll():
        while not stop.is_set():
            try:
                if not once(service):
                    stop.wait(0.75)
            except (SQLAlchemyError, HTTPException):
                logger.warning('{"event":"queue.storage_unavailable"}')
                stop.wait(3)

    thread = Thread(target=poll, daemon=True, name="dataguard-worker")
    thread.start()

    def close():
        stop.set()
        thread.join(timeout=5)

    return close
