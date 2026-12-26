# Architecture and decisions

A React + TypeScript Vite client calls a single versioned FastAPI service. The client owns display, navigation and workspace state. The server owns validation, identifiers, analysis, model fitting, decisions, audit and export. SQLAlchemy Core transacts against PostgreSQL or SQLite. Alembic controls schema changes.

1. Authenticate an opaque, randomly generated owner token. Enforce request and dataset budgets before analysis. Accept administrator-configured data sources only.
2. Parse scalar records with stable 1-based row IDs. Store original bytes separately from parsed rows. A working state records corrections, exclusions, review decisions, settings and a bounded undo history.
3. Profile working values and infer roles. Combine domain rules, statistical evidence, duplicate candidates and numeric models. Return auditable evidence and ranked options. Suspicions alone never authorize edits.
4. Check dataset ownership and expected version before applying one transaction. Update only if the version still matches. Append the audit event in that transaction. Refresh all derived results after mutation.
5. Generate report and export from the same revision. Run supervised evaluation independently with split-before-fit preprocessing and distinct labels for synthetic experiments.

This first release targets bounded local datasets and synchronous requests. Prefer a single API worker with CPU limits. Larger workloads require isolated workers, durable jobs and external object storage before raising limits. Treat XLSX/Parquet parsers as untrusted input boundaries. No uploaded model files or executable user expressions.
