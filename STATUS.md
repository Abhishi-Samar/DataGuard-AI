# DataGuard AI 2.0 status

## 1 January 2027 · Integration candidate

[Draft PR #7](https://github.com/Abhishi-Samar/DataGuard-AI/pull/7) combines backend #5 at `78057f5` and frontend #6 at `1a55cc1` on the approved contract. [Release notes and reproduction steps](docs/RELEASE_2.0.md) supersede the earlier backend-only status. The [Windows guide](docs/V2_LOCAL.md) preserves uncommitted work and private configuration.

- 68 backend and 20 frontend tests passed. Both contracts, generated clients, SQLite and temporary PostgreSQL checks, type checks, production build, Ruff and both ML evaluations passed. ESLint had four Fast Refresh warnings and no errors.
- The combined browser run confirmed exact and fuzzy evidence, a 10-row original and 9-row approved copy, a reviewed correction with undo and redo, mean North revenue of 40 and a matching JSON download. The old draft disappeared on account change. A direct cross-owner job request returned 404.
- Four views at two widths passed the automated accessibility and overflow checks. Physical devices and manual screen-reader testing remain outstanding.
- Docker Compose and Windows setup run in [GitHub Actions](https://github.com/Abhishi-Samar/DataGuard-AI/pull/7/checks). Review the checks at the current head before any merge.
- Integration still requires approval. No release to main, public deployment or laptop synchronization.

## 31 December 2026 · Backend milestone

[Contract PR #4](https://github.com/Abhishi-Samar/DataGuard-AI/pull/4) merged into develop at a206ce8. [Backend PR #5](https://github.com/Abhishi-Samar/DataGuard-AI/pull/5) implements that baseline on feature/v2-backend. Both published schemas and frontend files are unchanged by the backend PR. Check the PR for live CI status.

| Check | Evidence |
| --- | --- |
| Local regression | 67 passed with SQLite, temporary PostgreSQL and CPU PyTorch. Two dependency deprecation warnings. One of two concurrent approvals succeeded. Four of six concurrent PostgreSQL submissions entered the queue. |
| API | 16 v1 and 28 v2 operations validated. The [HTTP demo](scripts/demo_v2.py) compared the runtime v2 schema to the contract and exercised all four features. |
| Existing client | Vite production build and local Node integration passed. Chromium signed in, uploaded synthetic orders, applied the product correction and undid it. No horizontal page overflow at the two tested widths of 390 and 1366 pixels. |
| Browser v2 | An authenticated cross-origin request from the client page returned the North mean of 40 and a bar specification. This used browser fetch. End-to-end v2 UI work awaits Antigravity. |
| Evaluation | [Five-fold experiment](evaluation/V2.md) reproduced byte-for-byte twice here. Hybrid missed 36 of 40 donor substitutions. |
| Delivery | [Windows copy and test instructions](docs/V2_LOCAL.md) supplied. No laptop synchronization, public deployment or backend merge. |

## Historical v1 baseline · 29 December 2026

## Delivered on feature/ai-backend

[Foundation PR #1](https://github.com/Abhishi-Samar/DataGuard-AI/pull/1) established the v1 contract on develop. [Backend PR #2](https://github.com/Abhishi-Samar/DataGuard-AI/pull/2) implements the 16 operations. No changes to the frontend directory or the shared contract.

| Verification | Observed result |
| --- | --- |
| OpenAPI 3.1 | Validator passed and live schema equaled the checked-in file |
| Database | SQLite upgrade, downgrade, re-upgrade and schema check passed. Disposable PostgreSQL migration, import and mutation passed. |
| Python tests | 36 passed with CPU PyTorch and disposable PostgreSQL enabled, including upload boundary tests |
| Clean install | Python 3.12 virtual environment installed backend/dev.txt and served the HTTP workflow |
| Node integration | Live CORS, upload, issue retrieval, approval, stale edit, export, readiness, undo and cleanup passed |
| Demo workflow | 155 became 150 only after approval. Source remained 155. Quality moved 95.45 to 96.45. |
| Bounded profiling | One local 10,000-row, four-column synthetic analysis completed in about 0.45 seconds. No concurrency or service-level claim. |
| Upload capacity | Local HTTP tests imported synthetic 1, 5 and 10 MiB CSV files. The 5 MiB table returned all 60,000 rows in the analysis count. A file one byte over 10 MiB returned 413. |
| Other formats | Imported synthetic XLSX, JSON and Parquet files each larger than 5 MiB. Verified the last row of each through the rows API. |
| Benchmark | [Measured synthetic errors](evaluation/wine.json) with a supervised detector failure retained |
| Linux CI | [GitHub run](https://github.com/Abhishi-Samar/DataGuard-AI/actions/runs/51948080000) passed tests, Docker build, Compose startup and health check |

## Historical v1 verification notes

Windows setup and the JavaScript smoke test have a dedicated CI job. See the latest PR checks. The user's own laptop is outside this remote environment. [Local setup](docs/LOCAL.md) keeps private files outside Git. No live third-party inference, public deployment or production security certification is claimed.

Antigravity owns the UI in [frontend PR #3](https://github.com/Abhishi-Samar/DataGuard-AI/pull/3). The upload change was verified through the API. The client should show the server's 413 detail because a small file can exceed the row or cell limit. Verify the combined release candidate before release.
