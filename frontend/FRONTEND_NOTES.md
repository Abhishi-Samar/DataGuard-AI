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

## Backend Integration Findings for Astra
1. **Service entrypoint pending on `feature/ai-backend`**: The backend branch currently contains the domain modules (`analysis.py`, `detectors.py`, `impute.py`, `ingest.py`, `profile.py`, `readiness.py`, `revisions.py`, `db.py`, `api.py`, `schemas.py`) without a runnable FastAPI `main.py` wiring `service` into `create_api(service)`. Once that service entrypoint is live in `develop`, final end-to-end verification against genuine Python model outputs, real file uploads, stale-tab `409` races, and PostgreSQL sources should be executed.
2. **Optional `certainty` query param on `GET /api/v1/datasets/{id}/issues`**: Currently certainty (`observed` vs `suspected`) is filtered client-side within the returned page. Adding an optional server-side `certainty` filter in a coordinated contract update will make pagination totals exact across large datasets.
3. **CORS header exposure**: Ensure `CORSMiddleware` configures `allow_origins` for `http://localhost:5173` and `http://127.0.0.1:5173` and sets `expose_headers=["Content-Disposition"]` so browser export downloads preserve server-assigned filenames.
4. **Strict `Action.candidate` default**: Because Pydantic defines `candidate: int = Field(0, ge=0)`, `openapi-typescript` generates `candidate: number` as required. The frontend explicitly sends `candidate: 0` on `edit`, `reject`, and `merge` actions to satisfy both strict TypeScript and OpenAPI validation.
5. **No mocks shipped in `frontend/`**: Zero mock data or fallback metrics exist anywhere in `frontend/src/`. The app renders real API responses, honest empty states, or explicit error banners.
