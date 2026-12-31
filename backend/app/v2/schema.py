# Migration 0002 metadata. Keep the original table definitions stable for Alembic.
from sqlalchemy import JSON, Boolean, Column, ForeignKey, Index, Integer, String, Table


def tables(metadata):
    def owner():
        return Column(
            "owner", String(64), ForeignKey("accounts.id", ondelete="CASCADE"), nullable=False
        )

    def source():
        return Column(
            "dataset",
            String(36),
            ForeignKey("datasets.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        )

    def ident():
        return Column("id", String(36), primary_key=True)

    def version():
        return Column("version", Integer, nullable=False)

    def timestamp(name):
        return Column(name, String(40), nullable=False)

    def data(name):
        return Column(name, JSON, nullable=False)

    objects = Table(
        "v2_resources",
        metadata,
        ident(),
        owner(),
        Column("kind", String(16), nullable=False),
        version(),
        timestamp("created"),
        data("body"),
        Index("ix_v2_resources_owner", "owner", "kind", "created"),
    )
    versions = Table(
        "v2_pipeline_versions",
        metadata,
        Column(
            "pipeline", String(36), ForeignKey(objects.c.id, ondelete="CASCADE"), primary_key=True
        ),
        Column("version", Integer, primary_key=True),
        data("body"),
    )
    jobs = Table(
        "v2_jobs",
        metadata,
        ident(),
        owner(),
        version(),
        Column("state", String(16), nullable=False),
        Column("pipeline", String(36)),
        Column("group_id", String(36)),
        timestamp("created"),
        timestamp("updated"),
        data("summary"),
        data("request"),
        data("records"),
        data("proposal"),
        Index("ix_v2_queue", "state", "created"),
        Index("ix_v2_jobs_owner", "owner", "created"),
        Index("ix_v2_history", "owner", "pipeline", "created"),
    )
    refs = Table(
        "v2_references",
        metadata,
        Column("object_id", String(36), primary_key=True),
        Column(
            "dataset",
            String(36),
            ForeignKey("datasets.id", ondelete="CASCADE"),
            primary_key=True,
            index=True,
        ),
    )
    schedules = Table(
        "v2_schedules",
        metadata,
        ident(),
        owner(),
        version(),
        source(),
        Column(
            "pipeline",
            String(36),
            ForeignKey(objects.c.id, ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        Column("enabled", Boolean, nullable=False),
        timestamp("next_at"),
        data("request"),
        Index("ix_v2_due", "enabled", "next_at"),
        Index("ix_v2_schedules_owner", "owner", "next_at"),
    )
    feedback = Table(
        "v2_feedback",
        metadata,
        Column(
            "dataset", String(36), ForeignKey("datasets.id", ondelete="CASCADE"), primary_key=True
        ),
        Column("revision", Integer, primary_key=True),
        Column("issue", String(64), primary_key=True),
        owner(),
        version(),
        Column("label", String(16), nullable=False),
    )
    events = Table(
        "v2_audit",
        metadata,
        ident(),
        owner(),
        timestamp("at"),
        Column("object_id", String(36), nullable=False),
        Column("event", String(48), nullable=False),
        version(),
        Index("ix_v2_audit", "owner", "object_id", "at"),
    )
    return objects, versions, jobs, refs, schedules, feedback, events
