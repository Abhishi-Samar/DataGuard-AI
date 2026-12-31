"""Tables and deployment settings. Only token digests are stored."""

import os

from sqlalchemy import (
    JSON,
    Column,
    ForeignKey,
    Integer,
    LargeBinary,
    MetaData,
    String,
    Table,
    create_engine,
    event,
)

from .v2.schema import tables

metadata = MetaData()
accounts = Table(
    "accounts",
    metadata,
    Column("id", String(64), primary_key=True),
    Column("digest", String(64), nullable=False, unique=True),
)
user_credentials = Table(
    "user_credentials",
    metadata,
    Column("owner", ForeignKey("accounts.id", ondelete="CASCADE"), primary_key=True),
    Column("email", String(254), nullable=False, unique=True, index=True),
    Column("display_name", String(120), nullable=False),
    Column("password_salt", String(64), nullable=False),
    Column("password_hash", String(128), nullable=False),
    Column("created_at", String(40), nullable=False),
)
sessions = Table(
    "sessions",
    metadata,
    Column("digest", String(64), primary_key=True),
    Column("owner", ForeignKey("accounts.id", ondelete="CASCADE"), nullable=False, index=True),
    Column("created_at", String(40), nullable=False),
    Column("expires_at", String(40), nullable=False, index=True),
)
datasets = Table(
    "datasets",
    metadata,
    Column("id", String(36), primary_key=True),
    Column("owner", ForeignKey("accounts.id", ondelete="CASCADE"), nullable=False, index=True),
    Column("name", String(255), nullable=False),
    Column("created_at", String(40), nullable=False, index=True),
    Column("columns", JSON, nullable=False),
    Column("sheets", JSON, nullable=False),
    Column("sheet", String(128)),
    Column("raw", LargeBinary, nullable=False),
    Column("original", JSON, nullable=False),
    Column("state", JSON, nullable=False),
    Column("version", Integer, nullable=False),
    Column("nrows", Integer, nullable=False),
)
events = Table(
    "events",
    metadata,
    Column("dataset", ForeignKey("datasets.id", ondelete="CASCADE"), primary_key=True),
    Column("version", Integer, primary_key=True),
    Column("at", String(40), nullable=False),
    Column("operation", String(32), nullable=False),
    Column("changes", JSON, nullable=False),
)


def engine():
    db = create_engine(
        os.getenv("DG_DATABASE_URL", "sqlite:///./dataguard.sqlite"),
        pool_pre_ping=True,
        hide_parameters=True,
    )
    if db.dialect.name == "sqlite":

        @event.listens_for(db, "connect")
        def enable_fk(conn, _):
            conn.execute("PRAGMA foreign_keys=ON")

    return db


resources, pipeline_versions, jobs, references, schedules, feedback, audit = tables(metadata)
