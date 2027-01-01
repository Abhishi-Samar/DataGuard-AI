"""Owner-scoped persistence. Changes are committed with one compare-and-swap."""

import hashlib
import secrets
from collections import Counter
from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import delete, insert, select, update

from . import analysis, ingest, outputs, revisions
from .db import accounts, events
from .db import datasets as ds
from .ingest import require
from .profile import missing, number
from .readiness import assess


def now():
    return datetime.now(UTC).isoformat()


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def issue_key(db, user, rotate=False):
    token = secrets.token_urlsafe(32)
    with db.begin() as con:
        if rotate:
            require(
                con.execute(
                    update(accounts).where(accounts.c.id == user).values(digest=digest(token))
                ).rowcount
                == 1,
                "User missing",
                404,
            )
        else:
            con.execute(insert(accounts).values(id=user, digest=digest(token)))
    return token


def summary(d):
    return dict(
        id=d["id"],
        name=d["name"],
        created_at=d["created_at"],
        columns=d["columns"],
        sheets=d["sheets"],
        sheet=d["sheet"],
        version=d["version"],
        rows=d["nrows"],
        can_undo=bool(d["state"]["undo"]),
        can_redo=bool(d["state"]["redo"]),
    )


def analyze(d):
    w = d["state"]["work"]
    a, issues = analysis.inspect(revisions.rows(d), w["settings"], set(w["rejected"]))
    active = [p for p in issues if not p["rejected"]]
    original = (
        analysis.inspect(revisions.rows(d, True), w["settings"], full=False)[0]["quality"]
        if w["edits"] or w["removed"]
        else a["quality"]
    )
    a.update(
        dataset=summary(d),
        original_quality=original,
        issue_count=len(active),
        rejected_count=len(issues) - len(active),
        categories=dict(Counter(i["category"] for i in active)),
        severities=dict(Counter(i["severity"] for i in active)),
    )
    return a, issues


def scope(user, id):
    return (ds.c.id == id) & (ds.c.owner == user)


class Service:
    def __init__(self, db):
        self.db = db

    def health(self):
        with self.db.connect() as con:
            con.execute(select(accounts.c.id).limit(1))
        return dict(status="ok")

    def authenticate(self, token):
        with self.db.connect() as con:
            user = con.scalar(select(accounts.c.id).where(accounts.c.digest == digest(token)))
        require(user, "Invalid bearer token", 401)
        return user

    def get(self, user, id):
        with self.db.connect() as con:
            record = (
                con.execute(select(*[c for c in ds.c if c.name != "raw"]).where(scope(user, id)))
                .mappings()
                .first()
            )
        require(record, "Dataset not found", 404)
        return dict(record)

    def list_datasets(self, user):
        with self.db.connect() as con:
            result = con.execute(
                select(*[c for c in ds.c if c.name not in {"original", "raw"}])
                .where(ds.c.owner == user)
                .order_by(ds.c.created_at.desc())
            )
            return [summary(d) for d in result.mappings()]

    def dataset(self, user, id):
        return summary(self.get(user, id))

    def store(self, user, name, raw, rows, sheets, sheet, *, connection=None):
        require(0 < len(name) <= 255 and not ingest.INVALID.search(name), "Invalid name")
        d = dict(
            id=str(uuid4()),
            owner=user,
            created_at=now(),
            name=name,
            raw=raw,
            columns=list(rows[0]),
            original=rows,
            sheets=sheets,
            sheet=sheet,
            version=0,
            nrows=len(rows),
            state=dict(work=revisions.initial(), undo=[], redo=[]),
        )
        if connection is None:
            with self.db.begin() as con:
                con.execute(insert(ds).values(**d))
        else:
            connection.execute(insert(ds).values(**d))
        return summary(d)

    def upload(self, user, file, sheet):
        name = (file.filename or "").replace("\\", "/").split("/")[-1]
        raw = file.file.read(ingest.budget() + 1)
        return self.store(user, name, raw, *ingest.parse(name, raw, sheet))

    def postgres(self, user, source):
        raw, records = ingest.read_source(user, source)
        return self.store(user, source, raw, records, [], None)

    def delete(self, user, id, version):
        from .v2.store import purge, transaction

        with transaction(self.db, user) as con:
            current = con.scalar(select(ds.c.version).where(scope(user, id)).with_for_update())
            require(current is not None, "Dataset not found", 404)
            require(current == version, "Refresh before deleting", 409)
            purge(con, [id])
            require(
                con.execute(delete(ds).where(scope(user, id), ds.c.version == version)).rowcount
                == 1,
                "Refresh before deleting",
                409,
            )

    def rows(self, user, id, offset, limit, q, sort, desc, column, original):
        d = self.get(user, id)
        require(all(k is None or k in d["columns"] for k in [sort, column]), "Unknown column")
        values = list(revisions.rows(d, original).items())
        if q:
            values = [
                (i, r)
                for i, r in values
                if any(
                    q.casefold() in str(v).casefold()
                    for v in ([r[column]] if column else r.values())
                    if v is not None
                )
            ]
        if sort:

            def order(pair):
                v = pair[1][sort]
                n = number(v)
                return missing(v), n is None, n if n is not None else str(v).casefold()

            values.sort(key=order, reverse=desc)
        return dict(
            version=d["version"],
            total=len(values),
            items=[
                dict(row_id=i, values=r, original=d["original"][i - 1])
                for i, r in values[offset : offset + limit]
            ],
        )

    def analysis(self, user, id):
        return analyze(self.get(user, id))[0]

    def issues(self, user, id, offset, limit, category, severity, row_id, include_rejected):
        d = self.get(user, id)
        issues = analyze(d)[1]
        selected = [
            i
            for i in issues
            if (not i["rejected"] or include_rejected)
            and all(
                value is None or i[key] == value
                for key, value in [
                    ("category", category),
                    ("severity", severity),
                    ("row_id", row_id),
                ]
            )
        ]
        return dict(
            version=d["version"], total=len(selected), items=selected[offset : offset + limit]
        )

    def mutate(self, user, id, operation, body):
        d = self.get(user, id)
        require(d["version"] == body.version, "Stale version. Refresh and review.", 409)
        details = revisions.apply(d, operation, body)
        d["version"] += 1
        with self.db.begin() as con:
            query = (
                update(ds)
                .where(scope(user, id), ds.c.version == body.version)
                .values(state=d["state"], nrows=d["nrows"], version=d["version"])
            )
            require(con.execute(query).rowcount == 1, "Concurrent update. Refresh and review.", 409)
            con.execute(
                insert(events).values(
                    dataset=id, version=d["version"], at=now(), operation=operation, changes=details
                )
            )
        return summary(d)

    def history(self, user, id, version=None):
        if version is None:
            version = self.get(user, id)["version"]
        with self.db.connect() as con:
            q = (
                select(events.c.version, events.c.at, events.c.operation, events.c.changes)
                .select_from(events.join(ds))
                .where(scope(user, id), events.c.version <= version)
                .order_by(events.c.version)
            )
            return [dict(r) for r in con.execute(q).mappings()]

    def readiness(self, user, id, body):
        return assess(self.get(user, id), body.target, body.task)

    def assistant(self, user, id, body):
        return outputs.answer(*analyze(self.get(user, id)), body)

    def export(self, user, id, fmt, original, target, task):
        d = self.get(user, id)
        if fmt == "history":
            return outputs.download(self.history(user, id, d["version"]), "json")
        if fmt == "issues":
            return outputs.download(analyze(d)[1], "json")
        if fmt == "report":
            return outputs.report(
                *analyze(d),
                self.history(user, id, d["version"]),
                assess(d, target, task) if target else None,
            )
        return outputs.download(list(revisions.rows(d, original).values()), fmt)
