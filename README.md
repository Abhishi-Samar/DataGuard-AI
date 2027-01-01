# DataGuard AI

**Review and correct tabular data with evidence for every recommendation.** The API keeps an immutable source, profiles the table, flags possible issues, and applies only approved changes. It also measures ML readiness and exports the reviewed data, audit history and an HTML report.

The 2.0 backend is in [PR #5](https://github.com/Abhishi-Samar/DataGuard-AI/pull/5), the 2.0 frontend is in [PR #6](https://github.com/Abhishi-Samar/DataGuard-AI/pull/6), and the combined release candidate is in [PR #7](https://github.com/Abhishi-Samar/DataGuard-AI/pull/7) against `develop`. See [status](STATUS.md), [roadmap](ROADMAP.md), [contributing](CONTRIBUTING.md) and [frontend notes](frontend/FRONTEND_NOTES.md).

## DataGuard AI 2.0

Run `python scripts/demo_v2.py` after installing backend requirements. The demo launches a disposable loopback API, verifies the live schema and exercises [two fictional CSVs](datasets/README.md). It needs no token from your installation. Expect eight exact references, one orphan, one incomplete key, a separately approved nine-row table, a 23 versus 20 review and mean North revenue of 40.

- Compare datasets with confirmed relationships and review exact matches separately from fuzzy candidates.
- Save versioned pipelines, schedule previews and approve a new dataset explicitly.
- Inspect detector votes and feature effects on existing issues. Submit feedback independently of review decisions.
- Ask supported questions or send typed plans. Retrieve grounded result tables, local charts and CSV or JSON exports.

See [acceptance criteria](docs/V2_SPEC.md), [v2 API handoff](docs/V2_API_HANDOFF.md), [operating limits and examples](docs/V2_RUNTIME.md), [measured results](evaluation/V2.md) and [Windows upgrade](docs/V2_LOCAL.md). See the [2.0 release candidate notes](docs/RELEASE_2.0.md) for the integrated browser workflow, fixes, test scope and remaining release gates. The combined build is under review.

## Open localhost directly on Windows

For everyday use, install once in a dedicated checkout with Python 3.12, Node 24 and Git. Stop the old Vite and API terminals first. Run the following from the project root in PowerShell.

```powershell
.\scripts\windows-app.ps1 -Action Install
```

Bookmark [http://localhost:5173](http://localhost:5173). The installer starts the combined app now and adds a shortcut to the current user's Startup folder. On subsequent Windows sign-ins, one local Python process serves both the built frontend and authenticated API. You can close PowerShell after setup. Continue using your personal token. No browser token is saved. See [private folder selection, disabling startup and troubleshooting](docs/V2_LOCAL.md#open-localhost-directly-on-windows).

## Frontend (React + TypeScript)

The web app lives in `frontend/` and connects to both `/api/v1` (16 operations) and `/api/v2` (28 operations) using generated OpenAPI TypeScript clients (`src/api/generated.ts` and `src/api/generated-v2.ts`).

| Stack | Role |
| --- | --- |
| React 19, TypeScript 5.7, Vite 6, Tailwind CSS v4 | Responsive SPA with light/dark mode and accessible focus states |
| TanStack Query v5 & Table v8 | Owner-isolated caching (`sessionEpoch`), 2.5s async job polling, server-paged grid |
| Recharts v2 & React Flow (`@xyflow/react`) | Quality charts, histograms, structured NL charts, relationship graphs, pipeline DAG canvas |
| `openapi-typescript` v7 & Vitest | Generated contract types and unit/component tests |

### Run the frontend for development with a separate API

```sh
cd frontend
npm ci
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Run these commands in a fresh working tree with Node 24 and the API running on loopback. No environment file is required. Open `http://127.0.0.1:5173/dashboard`, click **Enter bearer token**, and paste your personal bearer token from `local.token` (kept strictly in browser memory — never stored in `localStorage`, cookies, or Git).

### Application routes

- **`/`** — Landing page with live `/health` status and theme toggle
- **`/dashboard`** — Owner-scoped dataset list, KPIs, file/PostgreSQL import modal, delete confirmations
- **`/datasets/:id/*`** — Full v1 workspace: Overview, Workspace, Profile & EDA, Issue Review (with v2 **Explain & feedback** drawer), ML Readiness, Assistant, Audit History, Rules & Weights, Reports & Export
- **`/relationships`** — Cross-dataset groups (2–6 tables), schema comparison matrix, React Flow graph (confirmed vs suggested), composite keys, fuzzy threshold, evidence inspector, CSV/JSON export
- **`/pipelines`** — Drag-and-drop palette (all 13 ops), React Flow DAG canvas + accessible Step List, templates, versioned saves, dry-run preview, before/after quality chart, schedules, JSON/Python recipes, explicit approval modal
- **`/assistant`** — Local natural language exploration and structured query plan builder with safe dynamic charts (`bar`, `line`, `scatter`, `histogram`), data-table toggle, and CSV/JSON downloads
- **`/history`** — Unified v2 job history with live polling, cancel/retry controls, and dataset audit/export links
- **`/settings`** — API connectivity (`/health` and `/api/v2`), light/dark mode, and in-memory token session controls

### Frontend checks

```sh
cd frontend
npm run api:types      # regenerate v1 types from ../contracts/openapi.json
npm run api:types:v2   # regenerate v2 types from ../contracts/openapi-v2.json
npm run typecheck
npm test
npm run lint
npm run build
```

If connected to a v1-only backend, all v1 features remain fully usable and v2 screens show a graceful notice instead of failing. See [frontend/FRONTEND_NOTES.md](frontend/FRONTEND_NOTES.md) for implementation details and verification notes.

## Run locally

Use Python 3.12 and Git. For an existing installation follow the [safe worktree and upgrade steps](docs/V2_LOCAL.md). For an isolated test, clone the integrated candidate into an unused folder and start its API first.

```sh
git clone --single-branch --branch integration/v2-rc https://github.com/Abhishi-Samar/DataGuard-AI.git DataGuard-RC
cd DataGuard-RC
```

On Windows use PowerShell.

```powershell
.\scripts\windows-setup.ps1 -PrivateDir (Join-Path $HOME ("DataGuard-RC-" + [guid]::NewGuid()))
```

On Linux or macOS use a virtual environment.

```sh
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements.txt
python scripts/local.py --private-dir "$(mktemp -d "$HOME/DataGuard-RC.XXXXXXXX")"
```

Open [local Swagger](http://127.0.0.1:8000/docs) and click **Authorize**. Use the contents of local.token from the private directory printed during setup. The access token and SQLite database default to .dataguard-ai under your home directory, outside the repository. Never put private files into the checkout. [Laptop setup](docs/LOCAL.md) covers choosing a private sibling folder and using an existing frontend workspace.

## Verify a real correction

1. Upload [demo.csv](datasets/demo.csv) with POST /api/v1/datasets and copy the returned ID.
2. Read analysis and issues with that ID. Find the arithmetic issue on row 2. The recorded total is 155 and the suggested product is 150.
3. Submit a changes request with the current version, the issue ID and the accept operation.
4. Verify the score moves from 95.45 to 96.45 and the original export still contains 155. Undo the approval and verify the score returns to 95.45.

With Node 20+ run `node scripts/integration.mjs PRIVATE_DIRECTORY` in a second terminal from the checkout. Replace `PRIVATE_DIRECTORY` with the path printed by your disposable test server. It performs this workflow, checks CORS and stale edits, and removes only the test dataset.

## How the service works

| Component | Responsibility |
| --- | --- |
| FastAPI, Pydantic | [16 v1 operations](contracts/openapi.json) and [28 v2 operations](contracts/openapi-v2.json), bearer authentication, validation and stable error bodies |
| SQLAlchemy, Alembic | [Schema](docs/DATABASE.md), owner isolation, optimistic versioning, audit events, SQLite or PostgreSQL |
| pandas, NumPy, OpenPyXL, PyArrow | Bounded CSV, Excel, JSON, Parquet and allow-listed PostgreSQL imports, profiling and EDA data |
| RapidFuzz and explicit rules | Exact and near matches, repeated identifiers, label casing, dates, product checks and configured mappings |
| scikit-learn and optional CPU PyTorch | Isolation Forest, LOF, DBSCAN, autoencoder, masked imputation comparison, grouped ML readiness baselines |
| Local summaries or optional Groq | Read-only guidance. The external provider receives only aggregate diagnostics after explicit consent. |

Read the [specification](docs/SPEC.md), [architecture](docs/ARCHITECTURE.md), [quality formula](docs/QUALITY.md), [client handoff](docs/FRONTEND.md) and [interview guide](docs/INTERVIEW.md).

## Reproduce training and evaluation

Activate the virtual environment. Set PYTHONPATH to backend using `export PYTHONPATH=backend` on Linux and macOS or `$env:PYTHONPATH = "backend"` on Windows. On Windows and Linux install CPU PyTorch first with `python -m pip install torch==2.8.0 --index-url https://download.pytorch.org/whl/cpu`. On macOS use the default package index.

```sh
python -m pip install -r backend/training.txt
python -m training.benchmark
python -m training.evaluate_v2
```

The original benchmark writes autoencoder.pt, detectors.joblib and three synthetic order tables to .dataguard-ai/models in your home directory. Use the --output option to select a different directory outside Git. Only the metrics summary belongs in version control. Never load untrusted serialized models. Production uploads fit their own diagnostics and never load the benchmark forest.

The [Wine holdout](evaluation/README.md) used 36 test rows with eight synthetic positives. LOF, the autoencoder and their detector ensemble tied at 0.941 F1. Random Forest had zero recall at the fixed decision threshold. [Full measurements](evaluation/wine.json) and [provenance](datasets/README.md) document what was measured. These are synthetic results.

## Development checks

```sh
python -m pip install -r backend/dev.txt
python scripts/contract.py --check
python scripts/contract_v2.py --check
ruff check backend training scripts
ruff format --check backend training scripts
python -m pytest -q
```

For the complete suite install CPU PyTorch and set DG_TEST_POSTGRES to a fresh disposable PostgreSQL database. Never use a production database for tests. CI also checks migrations and container startup.

## Docker and deployment

Run `docker compose up --build -d --wait` and create an account with `docker compose exec api python -m app.admin create analyst` in a private terminal. Use the [operations guide](docs/OPERATIONS.md) for environment variables, key rotation, retention, remote database access and deployment boundaries. The API and database run locally without a paid service.

## Environment configuration

Keep secrets and real credentials strictly in local files outside Git (or gitignored `.env` files). Only template keys are committed in `.env.example` and `frontend/.env.example`.

| Variable | Scope | Default | Purpose |
| --- | --- | --- | --- |
| `DG_DATABASE_URL` | Backend | `sqlite:///./dataguard.sqlite` | SQLite path or `postgresql+psycopg://` DSN |
| `DG_ORIGINS` | Backend | `http://localhost:5173,http://127.0.0.1:5173` | Allowed CORS origins |
| `DG_MAX_BYTES` | Backend | `10485760` (10 MiB) | Maximum upload file size |
| `DG_RPM` | Backend | `120` | Per-minute rate limit |
| `DG_RETENTION_DAYS` | Backend | `30` | Dataset retention period |
| `DG_SOURCES` | Backend | `{}` | Allow-listed owner-scoped PostgreSQL sources |
| `GROQ_API_KEY` | Backend | *(empty)* | Optional external LLM key (disabled in local mode) |
| `DG_GROQ_MODEL` | Backend | *(empty)* | Optional Groq model name |
| `VITE_API_BASE_URL` | Frontend | `http://127.0.0.1:8000` | API base URL (never put tokens or server keys in Vite) |

## Limits

Uploads accept up to 10 MiB by default. Each table can have up to 250,000 data rows, 100 columns and 2,000,000 cells. These limits apply independently. A file can also exceed the expansion limits for compressed data. See [upload limits and HTTP 413 troubleshooting](docs/OPERATIONS.md#data-boundaries).

V1 inspection is synchronous. V2 queues relationship, pipeline and exploration jobs with smaller limits of 25,000 rows per source and 100,000 combined cells. Similarity checks use lexical blocking, and domain constraints need an explicit reference or human review. Grouped holdouts cannot establish that manually edited data is free of leakage. Large-scale jobs, independently labeled error benchmarks and live external LLM testing remain separate milestones.
