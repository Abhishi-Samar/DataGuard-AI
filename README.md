# DataGuard AI

**Review and correct tabular data with evidence for every recommendation.** The API keeps an immutable source, profiles the table, flags possible issues, and applies only approved changes. It also measures ML readiness and exports the reviewed data, audit history and an HTML report.

This branch delivers the backend. Antigravity owns feature/frontend. The integration base is develop. See [status](STATUS.md), [roadmap](ROADMAP.md) and [contributing](CONTRIBUTING.md).

## Run locally

Use Python 3.12 and Git. From your selected workspace, clone the backend into an unused folder alongside the frontend checkout.

```sh
git clone --single-branch --branch feature/ai-backend https://github.com/Abhishi-Samar/DataGuard-AI.git DataGuard-Backend
cd DataGuard-Backend
```

On Windows use PowerShell.

```powershell
.\scripts\windows-setup.ps1
```

On Linux or macOS use a virtual environment.

```sh
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements.txt
python scripts/local.py
```

Open [local Swagger](http://127.0.0.1:8000/docs) and click **Authorize**. Use the contents of local.token from the private directory printed during setup. The access token and SQLite database default to .dataguard-ai under your home directory, outside the repository. Never put private files into the checkout. [Laptop setup](docs/LOCAL.md) covers choosing a private sibling folder and using an existing frontend workspace.

## Verify a real correction

1. Upload [demo.csv](datasets/demo.csv) with POST /api/v1/datasets and copy the returned ID.
2. Read analysis and issues with that ID. Find the arithmetic issue on row 2. The recorded total is 155 and the suggested product is 150.
3. Submit a changes request with the current version, the issue ID and the accept operation.
4. Verify the score moves from 95.45 to 96.45 and the original export still contains 155. Undo the approval and verify the score returns to 95.45.

With Node 20+ run `node scripts/integration.mjs` in a second terminal from the checkout. Pass the private directory as its first argument if you changed it. It performs this workflow, checks CORS and stale edits, and removes only the test dataset.

## How the service works

| Component | Responsibility |
| --- | --- |
| FastAPI, Pydantic | [16 operations](contracts/openapi.json), bearer authentication, validation and stable error bodies |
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
```

This writes autoencoder.pt, detectors.joblib and three synthetic order tables to .dataguard-ai/models in your home directory. Use the --output option to select a different directory outside Git. Only the metrics summary belongs in version control. Never load untrusted serialized models. Production uploads fit their own diagnostics and never load the benchmark forest.

The [Wine holdout](evaluation/README.md) used 36 test rows with eight synthetic positives. LOF, the autoencoder and their detector ensemble tied at 0.941 F1. Random Forest had zero recall at the fixed decision threshold. [Full measurements](evaluation/wine.json) and [provenance](datasets/README.md) document what was measured. These are synthetic results.

## Development checks

```sh
python -m pip install -r backend/dev.txt
python scripts/contract.py --check
ruff check backend training scripts
ruff format --check backend training scripts
python -m pytest -q
```

Two tests require optional dependencies. Install CPU PyTorch and set DG_TEST_POSTGRES to a fresh disposable PostgreSQL database to run both. Never use a production database for tests. CI also checks migrations and container startup.

## Docker and deployment

Run `docker compose up --build -d --wait` and create an account with `docker compose exec api python -m app.admin create analyst` in a private terminal. Use the [operations guide](docs/OPERATIONS.md) for environment variables, key rotation, retention, remote database access and deployment boundaries. The API and database run locally without a paid service.

## Limits

Uploads accept up to 10 MiB by default. Each table can have up to 250,000 data rows, 100 columns and 2,000,000 cells. These limits apply independently. A file can also exceed the expansion limits for compressed data. See [upload limits and HTTP 413 troubleshooting](docs/OPERATIONS.md#data-boundaries).

Analysis is synchronous. Similarity checks use lexical blocking, and domain constraints need an explicit reference or human review. Grouped holdouts cannot establish that manually edited data is free of leakage. Large-scale jobs, independently labeled error benchmarks and live external LLM testing remain separate milestones.
