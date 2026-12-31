"""Service layer for versioned groups, recipes, feedback and schedules."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, func, insert, select

from ..db import pipeline_versions, resources, schedules
from ..ingest import cell, require
from ..service import Service, now
from . import explain, pipeline, relationships
from . import types as t
from .store import (
    STALE,
    change,
    check_sources,
    get,
    log,
    obj,
    page,
    reference,
    remove_links,
    scope,
    transaction,
    uid,
)


def next_at(minutes):
    return (datetime.now(UTC) + timedelta(minutes=minutes)).isoformat()


def schedule_info(row):
    p = row["request"]
    return dict(
        id=row["id"],
        version=row["version"],
        source=p["source"],
        pipeline=dict(id=row["pipeline"], version=p["version"]),
        interval_minutes=p["interval_minutes"],
        next_at=row["next_at"],
        enabled=row["enabled"],
    )


class Resources(Service):
    def save(self, user, kind, body, id=None):
        with transaction(self.db, user) as c:
            return self._save(c, user, kind, body, id)

    def _save(self, c, user, kind, body, id=None):
        data = body.model_dump(exclude={"version"})
        require(cell(body.name).strip(), "Blank name")
        if kind == "group":
            cols = check_sources(c, user, data["sources"])
            relationships.validate_link(data, cols)
        else:
            for step in data["steps"]:
                if step["op"] == "fill":
                    cell(step["value"])
                for k in ("keys", "columns", "after"):
                    if k in step:
                        require(len(set(step[k])) == len(step[k]), "Repeated parameter")
                if step["op"] == "rules":
                    from ..analysis import validate
                    from ..schemas import Settings

                    names = {
                        r[k] for r in step["rules"] for k in ("column", "other", "factor") if r[k]
                    }
                    validate(Settings(rules=step["rules"]).model_dump(), names)
        if id is None:
            id = uid()
            require(
                c.scalar(
                    select(func.count()).select_from(resources).where(resources.c.owner == user)
                )
                < 200,
                "Resource quota reached",
                429,
            )
            data.update(id=id, version=0)
            c.execute(
                insert(resources).values(
                    id=id, kind=kind, owner=user, body=data, version=0, created=now()
                )
            )
        else:
            prior = obj(c, user, kind, id, body.version, lock=True)
            data.update(id=id, version=prior["version"] + 1)
            change(
                c,
                resources,
                dict(owner=user, id=id, version=prior["version"]),
                body=data,
                version=data["version"],
            )
        if kind == "pipeline":
            c.execute(
                insert(pipeline_versions).values(pipeline=id, version=data["version"], body=data)
            )
        else:
            reference(c, id, data["sources"])
        log(c, user, id, kind + ".saved", data["version"])
        return data

    def duplicate(self, user, id, body):
        with transaction(self.db, user) as c:
            prior = obj(c, user, "pipeline", id, body.version, lock=True)
            return self._save(
                c, user, "pipeline", t.Definition(name=body.name, steps=prior["steps"])
            )

    def resource(self, user, kind, id, version=None):
        with self.db.connect() as c:
            return obj(c, user, kind, id, version)

    def list_resources(self, user, kind, offset, limit):
        q = (
            select(resources.c.body)
            .where(resources.c.owner == user, resources.c.kind == kind)
            .order_by(resources.c.created.desc(), resources.c.id)
        )
        with self.db.connect() as c:
            return page(c, q, offset, limit, lambda r: r.body)

    def remove(self, user, kind, id, version):
        table = schedules if kind == "schedule" else resources
        with transaction(self.db, user) as c:
            row = get(c, table, user, id, version, lock=True)
            require(kind == "schedule" or row["kind"] == kind, "Resource not found", 404)
            require(
                c.execute(
                    delete(table).where(scope(table, user, id), table.c.version == version)
                ).rowcount
                == 1,
                STALE,
                409,
            )
            remove_links(c, [id])
            log(c, user, id, kind + ".deleted", version)

    def templates(self):
        return pipeline.TEMPLATES

    def recipe(self, user, id, version, format):
        return pipeline.download(self.resource(user, "pipeline", id, version), format)

    def schedule(self, user, id, body):
        payload = body.model_dump()
        with transaction(self.db, user) as c:
            cols = check_sources(c, user, [payload["source"]])
            spec = obj(c, user, "pipeline", id, body.version, lock=True)
            pipeline.schema(spec, cols[body.source.id])
            require(
                c.scalar(
                    select(func.count()).select_from(schedules).where(schedules.c.owner == user)
                )
                < 10,
                "Schedule quota reached",
                429,
            )
            record = dict(
                id=uid(),
                version=0,
                owner=user,
                pipeline=id,
                dataset=body.source.id,
                enabled=True,
                next_at=next_at(body.interval_minutes),
                request=payload,
            )
            c.execute(insert(schedules).values(**record))
            log(c, user, record["id"], "schedule.created", 0)
            return schedule_info(record)

    def schedules(self, user, offset, limit):
        q = (
            select(schedules)
            .where(schedules.c.owner == user)
            .order_by(schedules.c.next_at, schedules.c.id)
        )
        with self.db.connect() as c:
            return page(c, q, offset, limit, schedule_info)

    def explain(self, user, id, issue, version):
        return explain.explanation(self, user, id, issue, version)

    def feedback(self, user, id, issue, body):
        return explain.record_feedback(self, user, id, issue, body)
