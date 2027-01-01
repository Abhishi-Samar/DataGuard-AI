# 2.0 backend integration notes

Use the [approved contract](../contracts/openapi-v2.json) and [endpoint handoff](V2_API_HANDOFF.md) from PR #4. PR #5 makes the existing paths executable with no changes to either schema. The [combined candidate](RELEASE_2.0.md) includes the frontend from PR #6 and integration fixes. Antigravity owns the UI, client generation and screen tests. The backend team owns this supplement, the database and server tests. Report a proposed schema change in a separate reviewed contract PR.

## Try the backend

Run `python scripts/demo_v2.py` from the root with backend dependencies installed. It creates its own temporary SQLite file, local bearer token and loopback port, runs both migrations, verifies the served contract, checks actual HTTP responses and removes its temporary directory. No real dataset or provider credentials are required. Existing local installations can also use v1 upload with accounts.csv and orders.csv under datasets/v2. Use verified_accounts.csv only for the separate unique-parent join check. The v1 Swagger page describes v1 only. GET /api/v2/openapi.json requires a valid bearer token.

## Client behavior

- Send the exact source and resource versions visible to the user. Every job is pinned to them. Show the latest job version separately. Poll every 2–5 seconds. On a conflict, reload, show the changes and require a fresh decision. Completed historical results remain labeled with their source versions.
- A discovery group can have zero relationships. Offer compatible field mappings and show name similarity, checked count and sample coverage. Only analyze links after explicit confirmation. Use the source IDs for graph nodes and edge indexes for drill-down. Exact keys are typed and case-sensitive. Null or blank parts are incomplete. Multiple matches on the parent side preclude a unique consistency comparison.
- Show orphan, fuzzy candidate and conflict findings separately. A suggested fuzzy match leaves the orphan count unchanged. Names use RapidFuzz ratio. A composite fuzzy score averages component similarities after case and whitespace normalization. Candidates share initial characters and only the first 32 per block are considered. Discovery looks at up to 12 columns and 12 pairs per table plus confirmed keys. Mapping coverage samples the first 500 child rows and omits missing keys from the denominator. Rank combines 35% name similarity and 65% exact coverage. A parent must be unique and complete with at least 70% sampled coverage for a foreign key suggestion. Low sample counts require particular caution.
- Render step results, changes, warnings, new schema and removal count. Rules report configured violations. The two preview scores use identical weights and built-in checks, excluding custom rules for schema comparability. Duplicates keep the first complete key. Entity matches and anomaly flags are advisory. Export is a final format choice. Use the new v1 dataset export only after explicit approval and separate consent for row removal. An original remains independently reviewable. A recipe imports the same registry and exposes clean(records). Read the configuration and recipe before running them offline. Do not evaluate user text as code.
- Show original issue certainty, candidate indexes, masked MAE where available and model-specific methods. A positive score change means reverting that field toward the training mean lowered the anomaly score. A null flag is an abstention. Feedback records a label only. V1 remains the sole path for accepting, editing, rejecting or merging an issue.
- Keep typed questions and rows on the device and private server. V2 persists the validated plan including filter values, never the original free-text question. No external provider is called. Protect previews, exports, audit logs and backups. CSV protects spreadsheet formulas. JSON retains the actual scalar values. Do not store a token in Vite variables or persistent browser storage.

## Questions and charts

POST /api/v2/explorations resolves a supported English phrase or a structured plan. Show the returned plan so the user can verify the field, aggregate and filters. Unsupported requests return 422. A question is independent of earlier turns. Use explicit plans to carry context between questions and clear them whenever the session, dataset or version changes.

| Question | Calculation |
| --- | --- |
| Which columns have the highest missing-value percentages? | Missing count divided by matching rows for each column |
| What is the average revenue by city? | Mean of nonmissing numeric observations per nonblank city |
| Show the five highest-selling products. | Sum sales per product and sort descending. With the demo headers, sales resolves to revenue. Use an explicit measure for quantity. |
| Compare sales across months. | Sum over the YYYY-MM prefix of a valid ISO date. Specify the date field when multiple dates exist. |
| Identify correlations between numerical variables. | Pairwise complete Pearson coefficients with counts |
| Which records violate quality rules? | Observed findings excluding rejected entries, with row and field |
| Compare quality before and after cleaning. | Original and working scores under the current settings |
| Which dataset relationships contain orphan records? | Exact orphan rows from the selected child and its confirmed outgoing links. Supply a group reference. |

Use `describe revenue`, `histogram of revenue` or `scatter revenue and quantity` for additional analyses. An optional simple comparison such as `where revenue > 30` narrows compatible requests. Structured plans allow up to five AND filters. The output order_by field must exist in the result. Missing sort values follow populated values. A chart is metadata for rendering the returned table. Null chart and zero rows are valid.

For cross-table aggregation supply both source and group. The measure and filters apply to the child. The group_by field comes from the parent. For example, after obtaining a unique reviewed account table and explicitly confirming one exact outgoing relationship, use

```json
{"source":{"id":"orders","version":0},"group":{"id":"approved","version":1},"plan":{"intent":"aggregate","measure":"revenue","group_by":"city","aggregate":"sum","descending":true}}
```

Replace example IDs with server IDs. Fuzzy and ambiguous links are rejected. Duplicate complete parent keys fail the job. Missing or unmatched references are excluded and reported. This prevents a many-to-many join from inflating totals. The uncorrected accounts demo intentionally contains duplicate parent keys.

## Operational limits and recovery

| Boundary | Behavior |
| --- | --- |
| Ingestion | V1 defaults to 10 MiB. V2 accepts up to 25,000 rows per source and 100,000 combined cells. A successful upload can still exceed an analysis budget. |
| Workflow definitions | 256 KiB request, 200 groups and pipelines per owner, 2–6 group members, 12 confirmed links, 1–3 fields per key, 1–20 sequential steps. A rule step evaluates at most 100,000 row-rule pairs. |
| Work | Four active jobs per owner. A worker polls while the app is running. Soft execution deadline 150 seconds at checkpoints. A 240-second expired lease ends in failed or cancelled. A retry creates a new job using the same pins. |
| Scheduling | Ten schedules per owner. Local preview only at 15–43,200 minute intervals. A stale reference disables the schedule. An active-job quota skips that interval. Scheduling stops at 100 retained jobs for that pipeline. No catch-up burst after downtime. |
| Output | 5,000 relationship evidence rows, 1,000 pipeline evidence rows, 5,000 analytical groups and 1,000 analytical results. Page limit 100. The result including evidence is limited to 8 MiB. Derived JSON must fit the upload budget. |
| Retention | Manual job history consumes local storage until source deletion or expiry. Monitor disk use and configure retention. The system does not offer independent user deletion of individual job snapshots. |

For troubleshooting start with Job.error and result.warnings. Reduce filters, columns or group size before retrying a limit failure. Do not repeatedly retry a stale plan. Supply a new version and review it. Record a separate linked issue for frontend changes. No backend screen substitutes, example analytics or private test artifacts belong in the UI.
