# Frontend Delivery & Integration Notes

Branch: `feature/frontend` → PR into `develop`  
Date: 2026-12-26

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
