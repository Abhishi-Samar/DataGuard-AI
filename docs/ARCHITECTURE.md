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

## Integrated browser and trust boundaries

The approved v1 and v2 specifications generate separate TypeScript types. React renders API evidence and uses the supplied chart description with a page of job rows. The worker resolves the column names and computes each result on owner-scoped snapshots. The browser never evaluates a recipe or executes query text.

```mermaid
flowchart TD
    A["Verified bearer session"] --> B["Fresh query cache and page state"]
    B --> C["FastAPI ownership and revision checks"]
    C --> D["v1 source snapshot and working revision"]
    C --> E["v2 group or pipeline version"]
    D --> F["Bounded worker job"]
    E --> F
    F --> G["Results and paged evidence"]
    G --> H{"Explicit approval of current preview?"}
    H -->|Yes| I["Derived dataset and audit event"]
    H -->|No| J["Read-only result"]
    I --> K["Review, feedback, undo and redo"]
    K --> L["Explore a specific revision"]
    L --> C
```

A token switch remounts the workspace, clears the previous query cache, aborts pending downloads and discards drafts, toasts and dialogs. Authorization remains server-side. A second owner requesting the previous job ID receives HTTP 404. Only approved origins can read cross-origin attachment filenames. Imported data and bearer tokens stay out of the build and external font requests are removed.

[Browser regression](../scripts/release_browser.py) builds on the [local API checks](../scripts/integration.mjs). Use a fresh checkout for tests to keep production configuration separate.

## Desktop startup

An optional desktop build uses the current page origin for every request. The Windows installer starts the built app and registers the same command for the current user's next sign-in. The shortcut carries no bearer credential. The server binds only IPv4 loopback on port 5173 and accepts localhost and 127.0.0.1 as hostnames. A single FastAPI process serves the declared client routes and public bundle assets and runs the existing authenticated API and workflow worker. API errors remain JSON. The UI policy restricts network connections to its own origin. The regular API-only launcher on 8000 and the Vite development workflow remain available separately.

To exercise this mode with [the browser regression](RELEASE_2.0.md), build with `npm run build:desktop`, set `DG_DESKTOP_TEST=1` and run `python scripts/release_browser.py`. The test starts only the combined process in a temporary private directory and checks localhost navigation and refresh before the standard workflow.
