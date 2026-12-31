"""Host-only account management and scheduled data expiry."""

import argparse
import os
import re
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError

from .db import datasets, engine
from .service import issue_key


def expire(db, days):
    if days < 1:
        raise ValueError("Retention must be at least one day")
    cutoff = (datetime.now(UTC) - timedelta(days=days)).isoformat()
    from .v2.store import purge, transaction

    with transaction(db) as con:
        expired = select(datasets.c.id).where(datasets.c.created_at < cutoff)
        # Lock sources before removing dependent snapshots.
        list(con.scalars(expired.with_for_update()))
        purge(con, expired)
        return con.execute(delete(datasets).where(datasets.c.created_at < cutoff)).rowcount


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["create", "rotate", "expire"])
    parser.add_argument("owner", nargs="?")
    args = parser.parse_args()
    db = engine()
    if args.command == "expire":
        print("Expired datasets", expire(db, int(os.getenv("DG_RETENTION_DAYS", "30"))))
        return
    if not args.owner or not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", args.owner):
        parser.error("Provide a short alphanumeric owner name")
    try:
        print(issue_key(db, args.owner, args.command == "rotate"))
    except IntegrityError:
        parser.error("Owner already exists. Rotate only to revoke the existing credential.")


if __name__ == "__main__":
    main()
