# DataGuard database

## V1 snapshot storage

Source of truth is migration 0001 under backend/migrations/versions. Run alembic upgrade head before serving. Back up production data before migrations. The initial downgrade drops all three tables.

| Relation | Key and constraints | Contents |
| --- | --- | --- |
| accounts | id, unique digest | Owner ID and SHA-256 digest of a high-entropy access token |
| datasets | UUID id, indexed owner FK and creation time | Name, column names, sheet metadata, raw source bytes, immutable original records, working state, row count and version |
| events | composite dataset FK + version | UTC timestamp, operation and action details |

Both foreign keys cascade deletes. A dataset version starts at zero. Events are immutable during the dataset lifetime. The primary key prevents two writes for the same revision. The server scopes all reads and conditional updates by owner. The bearer credential is never a dataset field. Original rows, working state and events may contain sensitive data. Restrict database access and encrypt storage and backups at the host. No cross-owner cache.

## V2 workflow storage

Migration 0002 adds the following tables without rewriting v1 snapshots. Upgrade with `alembic upgrade head` and compare metadata with `alembic check`. Test upgrades on a copy. A downgrade to 0001 removes all v2 state, including feedback.

| Relation | Constraints and purpose |
| --- | --- |
| v2_resources | Owner, kind and creation index for groups and current pipelines. Versioned JSON validated by public models. |
| v2_pipeline_versions | Composite key of pipeline and version. Immutable while the definition exists. Deleting the pipeline removes versions and schedules. |
| v2_jobs | Indexed by state and creation time, owner history and pipeline. Keeps the typed plan, progress, bounded evidence and private proposal. Approval clears the proposal and records a separate v1 ID. |
| v2_references | Object and dataset key plus reverse dataset index. Enables cleanup of multi-source jobs and groups. |
| v2_schedules | Source and pipeline foreign keys, due-time and owner indexes. Each tick advances its version. |
| v2_feedback | Dataset, revision and issue key with owner, label and separate feedback version. |
| v2_audit | Append-only application events with owner, opaque object ID, event, UTC time and version. No query text, values, filenames or credentials. |

SQLite reserves the writer before validation. PostgreSQL serializes short owner-scoped workflow mutations on the account row and locks relevant source rows. Resource writes check versions again in the update predicate. Database job records persist across restarts. A failed transaction rolls back both changes and audit. Diagnostic logs do not establish that a transaction committed.

Deleting or expiring a source through the service purges dependent job snapshots and groups. Feedback and schedules cascade. A derived dataset is independent and must be deleted separately. Deleting a definition alone retains historical job evidence while the source exists. Treat configuration, outputs and database backups as private data. Avoid direct table deletes that bypass cleanup.
