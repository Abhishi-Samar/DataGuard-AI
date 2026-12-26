# Product specification v1

The unit of work is a private, versioned table. A user imports one sheet or table, reviews a profile, inspects evidence and approves changes. Only the user decides whether an unusual observation is wrong. The service preserves a separate source snapshot and records reversible decisions.

| Surface | Acceptance criterion |
| --- | --- |
| Dashboard and history | Owner-scoped datasets, active counts, six weighted quality dimensions and original comparison. A score estimates observable issues. It cannot establish factual accuracy. |
| Import and workspace | CSV, XLSX by sheet, JSON records, Parquet or administrator-defined PostgreSQL source. Search, sort and page rows, inspect originals, highlight issues and edit scalar cells. |
| Profile and EDA | Missingness, inferred types, distinct counts, moments, quartiles, distributions and numeric correlations. Use rows for plots with a visible sampling label. |
| Review | Observations and suspicions have separate labels. Show methods, evidence and candidate uncertainty. Reject, edit, accept or explicitly merge. Support atomic selection, undo, redo and restore. |
| ML and explanations | Only fit suitable data. Report in-sample flags separately from measured evaluation. Show reasons for skipped models and leakage caveats. |
| Assistant | Local summaries by default. No remote processing without specific consent. No automatic changes. |
| Exports | Current or original table, issues, audit history and a downloadable report. Spreadsheet-safe text. |
| Privacy | Require a per-user credential. Separate owners on every operation. Delete by version with confirmation and expire old datasets through a maintenance command. |

Frontend scope includes an accessible landing page, sidebar navigation, responsive workspace, dark mode and all above routes. Test keyboard use, empty/error/loading states and real API requests on mobile, tablet and desktop. No simulated production values.
