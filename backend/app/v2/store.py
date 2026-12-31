"""Private transactional resources. SQLite reserves the writer before validation."""

import json
import logging
from contextlib import contextmanager
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import and_, delete, func, insert, select, update

from ..db import accounts, audit, datasets, jobs, pipeline_versions, references, resources
from ..ingest import require
from ..service import now

STALE = "Stale version. Refresh and review."
logger = logging.getLogger("dataguard.audit")


def uid():
    return str(uuid4())


@contextmanager
def transaction(db, owner=None):
    with db.begin() as c:
        if c.dialect.name == "sqlite":
            c.exec_driver_sql("BEGIN IMMEDIATE")
        elif owner is not None:
            # Serialize short metadata changes per owner, including count-then-insert quotas.
            require(
                c.scalar(
                    select(accounts.c.id)
                    .where(accounts.c.id == owner)
                    .with_for_update(key_share=True)
                ),
                "Account missing",
                404,
            )
        yield c


def log(c, owner, id, event, version):
    c.execute(
        insert(audit).values(
            id=uid(), owner=owner, object_id=id, event=event, at=now(), version=version
        )
    )
    logger.info(json.dumps({"event": event, "version": version}, separators=(",", ":")))


def scope(table, user, id):
    return and_(table.c.id == id, table.c.owner == user)


def get(c, table, user, id, version=None, lock=False):
    q = select(table).where(scope(table, user, id))
    row = c.execute(q.with_for_update() if lock else q).mappings().first()
    require(row is not None, "Resource not found", 404)
    require(version is None or row["version"] == version, STALE, 409)
    return dict(row)


def obj(c, user, kind, id, version=None, lock=False):
    row = get(c, resources, user, id, lock=lock)
    require(row["kind"] == kind, "Resource not found", 404)
    if version is not None and row["version"] != version:
        if kind == "pipeline" and not lock:
            prev = c.scalar(
                select(pipeline_versions.c.body).where(
                    pipeline_versions.c.pipeline == id, pipeline_versions.c.version == version
                )
            )
            require(prev, "Pipeline version not found", 404)
            return prev
        raise HTTPException(409, STALE)
    return row["body"]


def change(c, table, row, **values):
    result = c.execute(
        update(table)
        .where(scope(table, row["owner"], row["id"]), table.c.version == row["version"])
        .values(**values)
    )
    require(result.rowcount == 1, STALE, 409)


def page(c, q, offset, limit, mapper):
    total = c.scalar(select(func.count()).select_from(q.order_by(None).subquery()))
    items = [mapper(r) for r in c.execute(q.offset(offset).limit(limit)).mappings()]
    return dict(total=total, offset=offset, limit=limit, items=items)


def check_sources(c, user, refs, lock=True):
    cols = {}
    cells = 0
    for ref in sorted(refs, key=lambda r: r["id"]):
        q = select(datasets.c.version, datasets.c.nrows, datasets.c.columns).where(
            scope(datasets, user, ref["id"])
        )
        row = c.execute(q.with_for_update() if lock else q).mappings().first()
        require(row, "Dataset not found", 404)
        require(row["version"] == ref["version"], STALE, 409)
        cols[ref["id"]] = row["columns"]
        cells += row["nrows"] * len(row["columns"])
        require(
            row["nrows"] <= 25000 and cells <= 100000,
            "V2 limit is 25,000 rows per table and 100,000 cells per request.",
            413,
        )
    return cols


def reference(c, id, refs):
    c.execute(delete(references).where(references.c.object_id == id))
    c.execute(insert(references), [dict(object_id=id, dataset=x["id"]) for x in refs])


def remove_links(c, ids):
    if ids:
        c.execute(delete(references).where(references.c.object_id.in_(ids)))


def purge(c, ids):
    """Delete stored proposals and results when a source expires or is deleted."""
    targets = select(references.c.object_id).where(references.c.dataset.in_(ids))
    c.execute(delete(jobs).where(jobs.c.id.in_(targets)))
    c.execute(delete(resources).where(resources.c.id.in_(targets)))
    c.execute(delete(references).where(references.c.object_id.in_(targets)))
