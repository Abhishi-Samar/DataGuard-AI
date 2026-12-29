# Local operation and managed deployments

## Local use

Follow [LOCAL.md](LOCAL.md) first. Do not put account credentials in Git or frontend environment variables. Use the token in the Swagger Authorize dialog without the Bearer prefix. The JavaScript check reads local.token directly on this device, tests only the included fixture against 127.0.0.1 and deletes the test dataset.

## Configuration

Use a private environment provided by the operating system or deployment secret manager. .env.example documents names. Python entry points consume environment variables. They do not load a file automatically. scripts/local.py fixes the SQLite location under private storage, restricts CORS to loopback Vite and disables external providers. Docker Compose reads host variables and passes only the listed settings.

| Variable | Purpose |
| --- | --- |
| DG_DATABASE_URL | SQLite URL for local use or postgresql+psycopg URL for PostgreSQL |
| DG_ORIGINS | Exact comma-separated allowed origins. Wildcards discarded. Local default is localhost and 127.0.0.1 on port 5173. |
| DG_MAX_BYTES | Upload and serialized PostgreSQL import limit in bytes. Default 10 MiB (10,485,760 bytes). |
| DG_RPM | Fixed-window request limit per peer IP, per process. Default 120 per minute. |
| DG_RETENTION_DAYS | Expiry cutoff based on creation time. Default 30 when the maintenance command runs. |
| DG_SOURCES | JSON object of aliases. Each entry has owner, dsn, schema and table. Server-managed mode only. |
| GROQ_API_KEY, DG_GROQ_MODEL | Optional external chat credentials and model. Both and explicit per-request consent are required. |
| DG_DEEP | Set to 1 when building Compose to install optional CPU PyTorch. Each dataset must still enable deep. |

## Managed host

Use a private network and a persistent database. Create a Python 3.12 environment and install backend/requirements.txt. From the repository root with PYTHONPATH set to backend, run

```sh
alembic upgrade head
alembic check
python -m app.admin create analyst
uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-access-log --limit-concurrency 8
```

The create command displays a token once. Use a protected local terminal. Never run it in CI or log output to a shared destination. The token grants the owner's entire workspace. Rotate with python -m app.admin rotate analyst and deliver the replacement privately. Only a digest is stored in the accounts table. Use separate owners for separate users.

For PostgreSQL imports, give the source role SELECT only on the required schema and table or view. Require authenticated TLS for remote databases. Supply a dedicated DSN to the administrator, outside the repository. Queries use a quoted schema/table identifier and bound row limit in a read-only transaction. A client can submit only an alias assigned to its owner. Arbitrary connection strings and SQL are not exposed.

Schedule python -m app.admin expire daily only after reviewing the retention policy. It permanently deletes datasets older than the configured window, including associated history. Configure independent backup expiration. User deletion requires the latest version. The application does not encrypt database contents itself. Use protected volumes, private backups, encrypted transport, strict host permissions and access logging that omits tokens, request bodies and query values.

The optional Groq request is limited to numeric aggregates, category counts and a server-selected intent. It excludes uploaded headers, cells, filenames and free-text questions. No remote response can mutate a dataset. Render output as plain text. Local responses are deterministic summaries. The remote provider was tested at the outbound boundary with no live credentials.

## Container

```sh
docker compose up --build -d --wait
docker compose exec api python -m app.admin create analyst
docker compose logs --tail 20 api
docker compose down
```

The Compose default publishes only the loopback API and persists SQLite in a named volume. Leave DG_DATABASE_URL unset to keep that default. The image runs unprivileged with a writable data volume and temporary space. The image includes no frontend or private fixtures. For network deployment use a trusted reverse proxy, TLS, strict request limits, private PostgreSQL and a separate release migration job. Replace local per-IP throttling with a shared limiter before scaling workers. Run migrations once per release and verify /health before traffic. Use a platform-supplied secret manager. No hosted database, billing or public endpoint is provisioned by this repository.

## Data boundaries

UTF-8 CSV, flat JSON arrays with identical keys, one selected XLSX sheet and flat Parquet are accepted. Numeric-looking CSV strings and original decimal text survive round trips. XLSX formulas, macros and external links are rejected. Dates are analyzed as ISO strings. Spreadsheet exports prefix formula-like text with an apostrophe. Use JSON for lossless scalar comparisons.

| Limit | Default |
| --- | --- |
| Uploaded file | 10 MiB plus a separate 64 KiB allowance for the multipart request |
| Data rows and columns | 250,000 rows, excluding the header, and 100 columns |
| Cells | 2,000,000 per table and 4,096 characters per cell |
| Decoded values | 32 MiB in total |
| XLSX archive | 512 entries and 96 MiB of uncompressed workbook content across all sheets |
| Parquet row groups | 32 MiB of uncompressed data in total |
| JSON mutation requests and revision state | 256 KiB per request and 8 MiB of revision state |

For HTTP 413, read the response detail. A 20-column table reaches the cell limit at 100,000 rows even when the file is small. Split the rows or select fewer columns. For a byte error, check the backend process's DG_MAX_BYTES setting and restart it after changes. A reverse proxy must also allow the file plus multipart overhead. With the defaults, allow a request body of at least 10,551,296 bytes. A proxy that blocks a request before FastAPI receives it may return its own error page.

Never load exported joblib files from untrusted sources. Keep training artifacts separate from uploads. Native parsers and memory-heavy workloads require sandboxing and resource monitoring on any shared deployment. These safeguards alone do not establish production security.
