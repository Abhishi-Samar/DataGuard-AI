# Database v1

Source of truth is migration 0001 under backend/migrations/versions. Run alembic upgrade head before serving. Back up production data before migrations. The initial downgrade drops all three tables.

| Relation | Key and constraints | Contents |
| --- | --- | --- |
| accounts | id, unique digest | Owner ID and SHA-256 digest of a high-entropy access token |
| datasets | UUID id, indexed owner FK and creation time | Name, column names, sheet metadata, raw source bytes, immutable original records, working state, row count and version |
| events | composite dataset FK + version | UTC timestamp, operation and action details |

Both foreign keys cascade deletes. A dataset version starts at zero. Events are immutable during the dataset lifetime. The primary key prevents two writes for the same revision. The server scopes all reads and conditional updates by owner. The bearer credential is never a dataset field. Original rows, working state and events may contain sensitive data. Restrict database access and encrypt storage and backups at the host. No cross-owner cache.
