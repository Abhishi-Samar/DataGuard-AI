# Architecture and decisions

A React + TypeScript Vite client calls a single versioned FastAPI service. The client owns display, navigation and workspace state. The server owns validation, identifiers, analysis, model fitting, decisions, audit and export. SQLAlchemy Core transacts against PostgreSQL or SQLite. Alembic controls schema changes.

1. Authenticate an opaque, randomly generated owner token. Enforce request and dataset budgets before analysis. Accept administrator-configured data sources only.
2. Parse scalar records with stable 1-based row IDs. Store original bytes separately from parsed rows. A working state records corrections, exclusions, review decisions, settings and a bounded undo history.
3. Profile working values and infer roles. Combine domain rules, statistical evidence, duplicate candidates and numeric models. Return auditable evidence and ranked options. Suspicions alone never authorize edits.
4. Check dataset ownership and expected version before applying one transaction. Update only if the version still matches. Append the audit event in that transaction. Refresh all derived results after mutation.
5. Generate report and export from the same revision. Run supervised evaluation independently with split-before-fit preprocessing and distinct labels for synthetic experiments.

This first release targets bounded local datasets and synchronous requests. Prefer a single API worker with CPU limits. Larger workloads require isolated workers, durable jobs and external object storage before raising limits. Treat XLSX/Parquet parsers as untrusted input boundaries. No uploaded model files or executable user expressions.

## 2.0 processing path

FastAPI mounts the v2 router separately so the v1 schema and client remain stable. Short resource writes and feedback are synchronous. Slow workflows persist a typed request before returning HTTP 202. Workers execute outside the write transaction and use fresh version checks before publishing.

```mermaid
sequenceDiagram
  participant UI as Client
  participant API as FastAPI
  participant DB as SQL database
  participant W as Worker
  UI->>API: Submit pinned preview
  API->>DB: Check ownership and enqueue
  API-->>UI: Job ID and version
  W->>DB: Claim and read source versions
  loop Ordered operations
    W->>DB: Check cancellation and save progress
  end
  W->>DB: Recheck revisions and publish proposal
  UI->>API: Read result and evidence
  API-->>UI: Counts and proposed changes
  UI->>API: Send explicit approval
  API->>DB: Verify current versions
  alt Still current
    API->>DB: Insert derived dataset and audit
    API-->>UI: New dataset ID
  else Obsolete proposal
    API-->>UI: Conflict and refresh
  end
```

One polling thread per process keeps installation local. A single process is preferable for SQLite. PostgreSQL permits multiple workers to skip locked jobs. The deadline and cancellation are cooperative. Native operations must return before the worker can stop them. Interrupted work is marked failed on lease expiry. This design provides no hard process memory sandbox. See [limits and recovery](V2_RUNTIME.md).
