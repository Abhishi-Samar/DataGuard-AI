# DataGuard AI

Data quality, assisted correction and ML readiness for tabular data.

## Start here

- [Antigravity handoff](docs/FRONTEND.md) and [OpenAPI 3.1](contracts/openapi.json)
- [Product specification](docs/SPEC.md), [architecture](docs/ARCHITECTURE.md) and [database](docs/DATABASE.md)
- [Roadmap](ROADMAP.md), [status](STATUS.md) and [contributing](CONTRIBUTING.md)

The foundation defines the contract ahead of the runtime. Use Python 3.12 in a virtual environment and install with `python -m pip install -r backend/dev.txt`. Run `python scripts/contract.py --check`, then `alembic upgrade head` and `alembic check` from the repository root. SQLite is the default. Set DG_DATABASE_URL to a postgresql+psycopg URL for PostgreSQL.

## Backend development branch

Run the [local setup](docs/LOCAL.md) for a loopback-only API. Use the configured key in Swagger Authorize at http://127.0.0.1:8000/docs. Try datasets/demo.csv. Generated keys and local databases stay outside the Git checkout.
