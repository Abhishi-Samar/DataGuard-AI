# DataGuard AI 2.0 specification

Contract proposal 2.0.0 • 31 December 2026 • develop base ed6cb8f

The contract PR defines wire types only. It does not mount new routes in production. After review and merge, both teams branch from the approved develop snapshot. Coordinate changes in a new PR with dated release notes and updated examples. Keep [v1](../contracts/openapi.json) and its 16 operations unchanged.

## Gap analysis

| Area | Reuse from v1 | Required additions and risks |
| --- | --- | --- |
| Relationships | Parsed column roles, stable one-based row IDs, RapidFuzz, immutable originals | Version-pinned groups, composite indexes, mapping suggestions, confirmed checks. Prevent fan-out, heterogeneous key collisions and cross-owner links. |
| Pipelines | Rules, profiling, revisions, SQLAlchemy transactions, CSV safety | Immutable definitions and proposals, persisted jobs, explicit derivation. Guard against stale approvals, cycles, partial writes and orphaned worker leases. |
| Explanations | Existing issue IDs, statistical evidence, detector thresholds, held-out imputation errors | Retain per-row votes including negative votes and skipped models. Separate feedback from review decisions. V1 Wine has only eight synthetic positives and the supervised forest missed all eight. |
| Exploration | Local deterministic assistant, column metadata and quality scores | Constrained plans, typed results and chart metadata. Resolve ambiguities explicitly. No provider calls, arbitrary expressions or unrestricted joins. |
| UI | Existing in-memory token and session-scoped query keys, v1 issue workflow | Generate a second client, invalidate per revision, poll rather than assume completion. Keep a v1-only build usable before v2 rollout. |

## Acceptance tests

1. Create a group with 2–6 distinct owned sources. Suggest compatible fields and candidate keys using uniqueness, missingness, type, name and bounded coverage. Show the sample size. Confirm links explicitly. Index typed tuples of 1–3 fields. Distinguish incomplete keys from orphans. Report exact coverage, duplicates, conflicting identifiers, inconsistent fields and cardinality. Return graph edges and row-level evidence. Fuzzy candidates above a configurable 0.5–1 threshold never turn an orphan into a verified match. No automatic edits.
2. Save, revise, read old versions, copy and remove ordered pipelines. Reject duplicate IDs, forward references, cycles, unsupported operations and parameters. Execute 1–20 validated steps. Only a final export step may specify the downstream file format. Record times, rows, affected counts, findings, before and after quality and preview evidence. Preserve source IDs in previews. Approval creates one separate v1 dataset. Removal requires a second affirmative flag. Repeated approval and stale versions fail. Templates and JSON or Python recipes never execute user code. Scheduled work only previews a pinned revision.
3. Explain a v1 issue at its exact revision using observed values, detector thresholds and methods, score direction, contributing features and candidate rationale. Keep original candidate indices. Report uncertainty and distinguish suspicion from a rule violation. Store versioned owner feedback without changing a cell, triggering retraining or replacing v1 review. Evaluate independently with held-out labels, declared corruption process, precision, recall, F1, false-positive rate and limitations. Use SHAP only with a supported fitted model.
4. Resolve supported questions and explicit structured plans locally. Validate identifiers and restrict filtering, aggregation, sorting and top counts. Return reproducible calculations, bounded tables, chart specifications and exports. Orphan questions require a confirmed relationship. Reject ambiguous instructions, unsupported languages and ungrounded columns. Empty results have zero records. Never synthesize observations.

## Storage and execution

Migration 0002 is additive over 0001. Plan owner-indexed groups, pipelines with immutable version rows, jobs with inputs and result references, schedule deadlines, issue feedback and append-only audit events. Tie derived data and job artifacts to scoped owners. Invalidate dependent work when sources are deleted. Index queue state and creation time, owner history, due times and resource revisions. Use compare-and-swap updates and one transaction for publication, version increments and audit. Preserve v1 tables on rollback. Back up before downgrading because v2 history would be lost.

Use a local database-backed worker for SQLite or PostgreSQL. Claim work atomically, bound active jobs, execution time, input cells, candidate comparisons and output size. Check cancellation between steps and again before publishing. Recover interrupted jobs as failed and retry with a new ID. No paid broker is required. Jobs never authorize a write to the source. An owner must review a fresh proposal after a version conflict.

```mermaid
flowchart TD
  UI["React client"] --> API["FastAPI bearer authentication"]
  API --> V1["v1 snapshots and review"]
  API --> V2["v2 definitions and approvals"]
  V1 --> DB["SQLite or PostgreSQL"]
  V2 --> DB
  DB --> Worker["Local worker"]
  Worker --> Checks["Bounded analysis and transformations"]
  Checks --> DB
```

Apply ownership checks to every resource including nested sources, job results and downloads. Return 404 for inaccessible IDs. Never log file contents, bearer tokens, raw questions, SQL, cell values or filenames. Definitions, previews and audit feedback can be sensitive. Store them only on the private host. V1's optional aggregate-only external consent remains separate. V2 uses local execution only. See [integration guide](V2_API_HANDOFF.md) and [OpenAPI](../contracts/openapi-v2.json).
