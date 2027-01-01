# Frontend Delivery & Integration Notes

Branch: `feature/v2-frontend` (based on `feature/v2-contract` @ `7c2f97a`) → PR into `develop`  
Date: 2026-12-31

## DataGuard AI 2.0 Scope Delivered
Generated a dedicated v2 client directly from `../contracts/openapi-v2.json` via `npm run api:types:v2` → `src/api/generated-v2.ts` (all 28 `/api/v2` operations, zero invented API schemas, v1 `src/api/generated.ts` untouched). All v1 routes and dataset workspace tabs remain intact and usable against a v1-only backend (v2 pages gracefully display `V2UnavailableNotice` when `/api/v2` returns `404`).

### Navigation Structure
- **Dashboard** (`/dashboard`)
- **Relationships** (`/relationships`) — Feature 1
- **Pipelines** (`/pipelines`) — Feature 2
- **Analytics Assistant** (`/assistant`) — Feature 4
- **Reports & History** (`/history`) — Unified v2 job history + dataset audit/report links
- **Settings** (`/settings`) — Live v1 `/health` + v2 `/api/v2` status, light/dark toggle, in-memory token session management
- **Dataset Workspace** (`/datasets/:id/*`) — Preserves all 9 v1 tabs, with **Feature 3** integrated inside **Review** (`ExplainabilityDrawer`)

### Four New Features Implemented
1. **Cross-Dataset Validation & Relationship Analysis** (`src/pages/RelationshipsPage.tsx`)
   - Multi-dataset group creation (2–6 distinct version-pinned sources), deletion, and side-by-side schema comparison matrix
   - Interactive React Flow (`@xyflow/react`) relationship diagram: **solid teal** edges for confirmed links with cardinality (`1:1`, `1:N`, `N:1`, `N:M`, `unknown`) and **dashed amber** edges for unconfirmed suggestions
   - Suggested candidate keys table and mapping cards with descriptive coverage/similarity/rank metrics (not probabilities) and one-click confirmation
   - Manual composite key link builder (1–3 columns, `exact` or `fuzzy` threshold `0.50–1.00`, optional compare pair, explicit `confirmed: true` checkbox)
   - Async `POST /groups/{id}/analyze` job tracking, filterable validation evidence table (orphans, incomplete keys, duplicates, conflicts, fuzzy candidates, mismatches) linking directly to v1 Review, and CSV/JSON export
2. **Visual Data Cleaning Pipeline Builder** (`src/pages/PipelinesPage.tsx`)
   - Drag-and-drop operation palette covering all 13 contract ops (`validate`, `rules`, `anomalies`, `score`, `normalize`, `convert`, `fill`, `duplicates`, `match`, `select`, `filter`, `rename`, `export`)
   - Dual editor: **React Flow connectable DAG canvas** + **accessible/mobile Step List** with reorder up/down and dependency checkboxes
   - Client-side validator (`src/lib/pipelineValidation.ts`) mirroring backend `Definition` rules (distinct IDs, backward-only deps, `export` last, constant fill value rules, 1–20 steps)
   - Saved pipelines, templates (`GET /templates`), duplicate, delete confirmation, JSON/Python recipe export, preview-only schedules (`15–43200` min)
   - Dry-run preview (`POST /pipelines/{id}/preview`) with `JobTrackerBanner` polling (progress `0–100`, sanitized logs, Cancel, Retry), Before vs After quality dimension chart, step execution table, and explicit **Approve as new dataset** modal requiring affirmative `approve_removals` checkbox when `removed > 0`
3. **Explainable AI & Intelligent Error Resolution** (`src/components/v2/ExplainabilityDrawer.tsx`, wired into `ReviewTab.tsx`)
   - Full-viewport slide-over drawer (React portal to `document.body`) calling `GET /api/v2/datasets/{id}/issues/{issue}/explanation?version=N`
   - Detector agreement bar (`votes / evaluated`, raw votes — not probability), per-detector table including `skipped`/abstained models, raw scores vs thresholds, signed feature contribution Recharts chart, uncertainty disclosures, and ranked candidate rationale mapped to v1 candidate index
   - Versioned owner feedback (`true_positive` / `false_positive` via `PUT .../feedback` with `feedback_version`), clearly separate from edits/review decisions
4. **Natural Language Dataset Exploration** (`src/pages/ExplorePage.tsx`)
   - Dataset/revision selector + optional confirmed Group selector for orphan queries
   - Dual input: natural language question OR structured `Plan` builder (all 11 contract intents, aggregate functions, top N, descending)
   - Conversation thread with exact dataset/revision badges, plan JSON inspector, warnings, paginated result tables, safe allow-listed Recharts `StructuredChart` (`bar`, `line`, `scatter`, `histogram`) with accessible data-table toggle, and CSV/JSON result downloads
   - Zero untrusted HTML, `eval`, or external provider calls

### Cache Isolation & Security
- Every v2 query key is prefixed with `['v2', sessionEpoch, ...]`
- `SessionCacheGuard` now calls `queryClient.cancelQueries()` and `queryClient.clear()` on every sign-out or token change, immediately stopping in-flight requests and job polling
- `StructuredChart` explicitly treats `null`/blank values as `NaN` so missing observations are never plotted as fabricated zeros
- Zero mock data or fallback metrics in `frontend/src/`

## Verification Run (2026-12-31)
- `npm run api:types:v2` — passed (`../contracts/openapi-v2.json` → `src/api/generated-v2.ts`)
- `npm run typecheck` — passed (`0` errors)
- `npm test` (Vitest + Testing Library) — **`3/3` test files, `16/16` tests passed** (caught and fixed a `Number(null) === 0` chart bug in `StructuredChart`)
- `npm run lint` — passed (`0` errors, `4` non-blocking `react-refresh/only-export-components` warnings)
- `npm run build` — passed (`dist/` cleanly built)
- Live browser QA (`1440×900`, `768×1024`, `390×844`, light & dark modes) against an ephemeral out-of-repo v1+v2 contract server (`scratch/v2_qa_server.py`, never committed): **7/7 checks passed**, zero console errors
  - Fixed during QA:
    1. Changed `.animate-fade-in` fill-mode from `both` → `backwards` so `position: fixed` modals/drawers never clip under a transformed ancestor
    2. Portaled `ExplainabilityDrawer` to `document.body`
    3. Sized React Flow pipeline nodes (`width: 196`) and added `fitViewOptions={{ padding: 0.28 }}`
    4. Wired active route names (`Relationships`, `Pipelines`, `Analytics Assistant`, `Reports & History`, `Settings`) into the top header breadcrumb

## Integration update · 1 January 2027

[Candidate verification](../docs/RELEASE_2.0.md) supersedes the coordination notes below. Contract #4 has merged. The isolated candidate runs the actual backend worker from #5 and screens from #6 with follow-up fixes. The API now exposes Content-Disposition to allowed origins. The two feature branches remain separate pending approval.

## Earlier coordination notes · 31 December 2026
1. **v2 backend runtime not mounted yet**: PR #4 (`feature/v2-contract` @ `7c2f97a`) defines the approved 2.0.0 OpenAPI contract only. Live browser verification against Astra's real v2 Python services (real composite indexing, async database worker, real SHAP/feature effects, real deterministic exploration engine) must run once Astra's `feature/v2-backend` PR merges into `develop`.
2. **PR #4 dependency**: `feature/v2-frontend` branches from `feature/v2-contract` (`7c2f97a`); merge PR #4 into `develop` before merging this PR so the contract and frontend land cleanly together.
3. **v1 `CORSMiddleware` header exposure**: `backend/app/main.py` still omits `expose_headers=["Content-Disposition"]`; frontend gracefully uses safe fallback filenames on both v1 and v2 downloads.
4. **No secrets in Git**: Only `frontend/.env.example` is tracked; tokens stay strictly in memory.

---

## Previous v1 Delivery Summary (2026-12-26 / 2026-12-29)

## Stack & Contract Alignment
- React 19 + TypeScript 5.7 + Vite 6 + Tailwind CSS v4
- TanStack Query v5 (version-scoped keys + `sessionEpoch` cache isolation across owner tokens)
- TanStack Table v8 (server-paged/sorted/searched interactive grid)
- Recharts v2 (dimension comparisons, category counts, histograms, ML baseline & coefficient charts)
- `openapi-typescript` v7 pinned in `package.json` / `package-lock.json`
  - Generated directly from `../contracts/openapi.json` via `npm run api:types` → `src/api/generated.ts`
- Runtime configuration: `VITE_API_BASE_URL` only (defaults to `http://127.0.0.1:8000`). No tokens or secrets in build config or browser storage.

## Implemented Surfaces
- Accessible Landing Page with live `/health` status pill and light/dark mode toggle
- Runtime in-memory Bearer Token Gate modal (verifies against `GET /api/v1/datasets`, never persisted to `localStorage`/cookies, purges React Query cache on every sign-in/switch/sign-out)
- Owner-scoped Dashboard with KPIs, search filter, version badges, import modal (CSV/XLSX sheet/JSON/Parquet + PostgreSQL source name) and version-checked delete confirmation
- Dataset Shell with header revision badge, Undo, Redo, Restore confirmation, Delete confirmation and 9 navigable tabs:
  1. **Overview**: Observable quality gauge (vs v0), 4 KPI cards, 6-dimension comparison bar chart, issues-by-category chart, anomaly detector status cards (flag counts distinct from precision/confidence), penalty table
  2. **Workspace**: TanStack Table with stable 1-based `#ID` column, search, column filter, sort, Compare original toggle, observed/suspected cell highlighting, inline scalar/`null` edits
  3. **Profile & EDA**: Column inventory, inferred roles, moments/quartiles, Recharts histogram (with row-sample label), frequent values bar chart, Pearson correlation heatmap
  4. **Issue Review**: Observed vs Suspected distinction, severity/category filters, rejected toggle, evidence inspector, ranked candidate options with metrics, custom edits, reject (keep row), explicit duplicate merge, atomic batch queue (up to 100 actions)
  5. **ML Readiness**: Target & task selector, matched holdout baseline vs original v0, feature coefficient chart, diagnostic findings, recommendations, and methodological limitations (displayed even when baseline is empty)
  6. **Assistant**: Local-only by default, explicit per-request consent checkbox for Groq (resets after each request), source citations, read-only guardrails
  7. **Audit History**: Immutable event log with timestamps, change diffs, and Restore original confirmation
  8. **Rules & Weights**: 6 dimension weight sliders (normalized), deep scan toggle, full rule builder for all 7 contract ops (`min`, `max`, `one_of`, `before`, `equals_product`, `maps_to`, `unique`)
  9. **Reports & Export**: Authenticated `fetch` + object URL downloads for `csv`, `xlsx`, `json`, `report` (with optional task/target readiness), `issues`, and `history`, plus untouched v0 toggle
- Explicit error banners for `401`, `404`, `409`, `413`, `415`, `422`, `429`, `503`, and network/CORS failures.

## Verification Run
- `npm run api:types` — passed (`../contracts/openapi.json` → `src/api/generated.ts`)
- `npm run typecheck` — passed (0 errors)
- `npm run lint` — passed (0 errors, 4 `react-refresh/only-export-components` warnings)
- `npm run build` — passed (`dist/` built cleanly with manual chunking)
- Live browser verification (Desktop `1440×900`, Tablet `768×1024`, Mobile `390×844`, light & dark modes) against an ephemeral out-of-repo OpenAPI v1 contract test server: **15/15 steps passed** with zero console errors.
  - Caught & fixed during QA:
    1. In-place token switching now increments `sessionEpoch` and runs `queryClient.clear()` to strictly prevent cross-owner cached dataset leakage.
    2. Mobile sticky header (`390px`) adjusted so right-side controls never overlap the brand/breadcrumb.
    3. Review tab counter clarifies filtered visible count (`X shown (Y on page query)`) when client-side certainty filtering is active.
- **Live `feature/ai-backend` (commit `15d76ac`) integration verification (2026-12-29):**
  - Ran the real Python 3.12 FastAPI backend via `scripts/local.py` (private SQLite + token outside Git).
  - Astra's `node scripts/integration.mjs` passed (`CORS, upload, evidence, approval, conflict, export, readiness and undo passed.`).
  - Verified **28/28** exact frontend API payloads (`demo.csv` upload, analysis, search/sort rows, issues, `accept`/`edit` null/`merge`/`reject` with `candidate: 0`, `409` stale conflict, undo/redo/restore, all 7 rule ops in `PUT /settings`, `POST /readiness`, `POST /assistant` local + Groq `422`/`503`, all 6 export formats, `POST /postgres` unconfigured `404`, `DELETE` cleanup).
  - Verified `POST /readiness` on a 60-row synthetic CSV returning real `sklearn` `train_rows`/`test_rows`, `accuracy`, `macro_f1`, feature coefficients, and limitations.
  - Aligned `formatScore` / `formatDelta` to 2 decimal places (`95.45` → `96.45`, `+1.00`) to match backend reports verbatim, and clarified the Groq consent text to reflect that only aggregate numeric diagnostics (no raw rows) leave the server.

## Backend Integration Findings for Astra
1. **Live backend verified on `feature/ai-backend` (`15d76ac`)**: Contract diff against `develop` is empty, and all 16 endpoints interoperate cleanly with `feature/frontend`. Once PR #2 merges into `develop`, final browser E2E walkthrough against the merged `develop` server can be run with the user's own local token.
2. **Missing `expose_headers=["Content-Disposition"]` in `backend/app/main.py`**: Confirmed live — export responses return `Content-Disposition: attachment; filename="dataguard.<ext>"`, but `Access-Control-Expose-Headers` is omitted, so browsers cannot read the server filename. The frontend gracefully falls back to a safe client-generated filename; adding `expose_headers=["Content-Disposition"]` to `CORSMiddleware` will preserve server filenames.
3. **Optional `certainty` query param on `GET /api/v1/datasets/{id}/issues`**: Currently certainty (`observed` vs `suspected`) is filtered client-side within the returned page. Adding an optional server-side `certainty` filter in a coordinated contract update will make pagination totals exact across large datasets.
4. **Strict `Action.candidate` default**: Because Pydantic defines `candidate: int = Field(0, ge=0)`, `openapi-typescript` generates `candidate: number` as required. The frontend explicitly sends `candidate: 0` on `edit`, `reject`, and `merge` actions, verified accepted by the live backend.
5. **No mocks shipped in `frontend/`**: Zero mock data or fallback metrics exist anywhere in `frontend/src/`. The app renders real API responses, honest empty states, or explicit error banners.
