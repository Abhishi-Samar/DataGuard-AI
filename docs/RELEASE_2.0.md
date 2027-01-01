# DataGuard AI 2.0 release candidate

**1 January 2027 · Under review.** This candidate combines [backend #5](https://github.com/Abhishi-Samar/DataGuard-AI/pull/5) and [frontend #6](https://github.com/Abhishi-Samar/DataGuard-AI/pull/6) in [draft #7](https://github.com/Abhishi-Samar/DataGuard-AI/pull/7). No feature merge, main release or public deployment has been authorized.

| Input | Commit |
| --- | --- |
| develop after [contract #4](https://github.com/Abhishi-Samar/DataGuard-AI/pull/4) | `a206ce8e93923bfcbfc06b5e4bf2da3f27b59acf` |
| feature/v2-backend | `78057f5a7a565dd3ff653d9c1e45b4ea797322b0` |
| feature/v2-frontend | `1a55cc1124de3da8ba6cbf531770dc665235268e` |
| Combined source snapshot before fixes | `4b58f6c84cd42896cdbc6e2f3eb890ff6d03649d` |
| Intervening README update retained | `e4b87a8bebb06a601c30f0476b046425030f47c2` |
| Owner isolation, download handling and demo reference | [4c78229](https://github.com/Abhishi-Samar/DataGuard-AI/commit/4c7822939aa202c6f8cdd5193fbe295d1305ccd9) |
| Integrated workflows and browser regression | [41625af](https://github.com/Abhishi-Samar/DataGuard-AI/commit/41625af6dbc2b33220addc64ffb47a0eedfe1fab) |

The feature patches touched disjoint paths. The candidate overlays the frontend files on the backend tree. It contains a snapshot of the frontend changes, so merging this draft directly would duplicate the feature integration. After approval, integrate both reviewed feature heads and carry the commits **after** `4b58f6c` in order, including the README update. Compare the resulting tree to the reviewed candidate, resolve any intervening edits and rerun checks before release.

## Defects reproduced and addressed

| Observed with the real services | Candidate behavior |
| --- | --- |
| A token switch left a private question and prior results on screen. Old requests got 404. | The session owns its query cache, drafts and downloads. Switching accounts discards them. A direct second-owner read still returns 404. |
| Three assistant shortcuts received HTTP 422. The fuzzy evidence filter missed `fuzzy_candidate`. | All four shortcuts use supported questions. Evidence uses the returned kinds and source versions. |
| An unsaved pipeline could preview the previous saved definition. | Save before running or scheduling. The approval dialog targets the current source and preview. Paged proposed changes are visible before approval. |
| Required rule parameters and validation types were missing in the builder. | The editor checks typed parameters, composite keys, mappings and missing-value filters. The server retains final validation. |
| Browser download filenames were hidden by CORS. An external stylesheet was requested. | Authorized browser origins can read the attachment header. The UI uses local fonts and development servers bind to loopback. |
| Keyboard focus escaped dialogs, scrolling tables lacked focus, and some controls had low contrast or incomplete labels. | Named scroll regions, keyboard focus management, accessible progress and explicit labels cover the tested screens. |

No contract schema changed. The integration fixes add no database migration or runtime dependency. [Runtime limits](V2_RUNTIME.md), [API notes](V2_API_HANDOFF.md), [architecture](ARCHITECTURE.md) and [Windows installation](V2_LOCAL.md) describe operation and recovery.

## Reproduce one complete workflow

Use the [fictional fixtures](../datasets/README.md) and a fresh local account. Stay on the same running API for the entire walkthrough.

1. Upload `accounts.csv` and `orders.csv`. Create a group with orders as child and accounts as parent. Confirm `region,account_id` on both sides in fuzzy mode at 0.80. Run validation. Eight rows have exact references. Row 5 is an orphan with a separate fuzzy suggestion. Row 8 has an incomplete key. The candidate does not repair the orphan.
2. On orders, use **Review repeated orders**, enable removal of repeated order IDs and save. Preview shows one removal. Editing the name disables execution until saved or reverted. Explicitly approve the preview as a new dataset. Verify 9 derived rows and 10 original rows.
3. On the derived dataset inspect the arithmetic issue on row 2. The supplied total is 23 and the expected product is 20. Record true-positive feedback. Verify the export stays unchanged. Apply the reviewed fix, undo it and redo it. The working value becomes 20 at revision 3. The original export still contains 23.
4. Ask **What is the average revenue by city?** on the derived revision. North averages 40 from 10, 50 and 60. Compare the downloaded JSON to the job export. Select the original orders group and ask **Which dataset relationships contain orphan records?** to see row 5. Compare the complete original orders export to the initial copy.
5. Switch to a second disposable account. Check that the first account's question, results and dataset names disappear. The regression also attempts to read the previous job as the second account and requires HTTP 404.

## Repeat the checks

Follow the [installation and development instructions](../README.md) in a fresh checkout. Use an empty disposable PostgreSQL database for `DG_TEST_POSTGRES` and a private temporary SQLite file for `DG_DATABASE_URL`. Run migration tests only against disposable data. The 0002 downgrade discards v2 history.

```sh
python scripts/contract.py --check
python scripts/contract_v2.py --check
python -m pytest -q
python scripts/demo_v2.py
python -m training.evaluate_v2
cd frontend
npm ci
npm run typecheck
npm test
npm run lint
npm run build
cd ..
```

Run the optional browser test in a disposable environment with the API dependencies installed, no custom Vite configuration and free ports 8000 and 5173. The script starts the production bundle with Vite preview and creates a fresh loopback FastAPI process and two temporary accounts. It blocks external browser requests. For example, in a POSIX shell with Python 3.12 and Node 24 use the following commands.

```sh
python -m pip install playwright
python -m playwright install chromium
tools_dir=$(mktemp -d)
npm install --prefix "$tools_dir" --no-save --ignore-scripts axe-core@4.10.3
DG_AXE="$tools_dir/node_modules/axe-core/axe.min.js" python scripts/release_browser.py
```

Without `DG_AXE` the script skips the automated accessibility rules. Use `DG_BROWSER` to select a local Chromium executable and `DG_TEST_PYTHON` to run the API from a different environment. The separate v1 regression, `node scripts/integration.mjs PRIVATE_DIRECTORY`, requires a running local test API and the directory containing its disposable token. See the checks on [draft #7](https://github.com/Abhishi-Samar/DataGuard-AI/pull/7/checks) for Docker Compose and Windows verification.

## Recorded checks and limitations

| Area | Result from the combined candidate |
| --- | --- |
| Backend | 68 tests passed with two warnings. The suite included CPU PyTorch, 1, 5 and 10 MiB CSV uploads, cross-owner access, revision conflicts, cancellation, retry and competing approvals. Ruff lint and format checks passed. |
| Storage | SQLite upgraded to head, downgraded to 0001 and upgraded again with no schema drift. Temporary PostgreSQL passed upgrade, schema check, source import, worker calculation and queue concurrency checks. |
| API and dependencies | 16 v1 and 28 v2 operations validated. Both regenerated TypeScript files matched byte-for-byte. Python dependency checks and npm dependency tree checks passed. |
| Frontend | 20 tests passed across four files. TypeScript checked both referenced projects. Vite built the production bundle. ESLint reported zero errors and four React Fast Refresh warnings. |
| Live v1 | The Node check passed CORS, upload, evidence, approval, stale version rejection, export, readiness, score change and undo. |
| Integrated browser | Chromium ran the walkthrough against FastAPI and the database worker. All four assistant presets completed. Downloaded JSON matched the export API. Switching the token cleared prior session state. No unexpected API failures, uncaught page exceptions or external resource attempts were recorded. |
| Layout and accessibility | At 390 and 1366 CSS pixels, relationships, pipeline preview, explanation and exploration each had zero document overflow. Eight axe-core 4.10.3 scans with WCAG 2.0 and 2.1 A/AA tags reported zero violations. Keyboard checks covered dialog focus, Escape, the threshold control and scrolling the pipeline table. Narrow-screen navigation reached job history. |
| ML | The original nine-method experiment reproduced the recorded confusion matrices, precision, recall, F1 and average precision. TreeSHAP computed 13 feature effects for the fitted offline forest. The five-fold evaluation regenerated the committed v2 JSON byte-for-byte. |

The [five-fold synthetic evaluation](../evaluation/V2.md) measured hybrid F1 of 0.867 on spikes, 0.825 on decimal errors and 0.157 on plausible substitutions. Only 4 of 40 substitutions were detected. These results do not establish real-world accuracy or calibrated confidence. Keep human review and explicit relationship confirmation.

The integration exercise used synthetic datasets and local disposable credentials. No provider, personal dataset, production database or laptop was needed. The review covered observed application behavior, dependency compatibility, isolation and input boundaries. It does not certify production security or replace independent security, backup and restore testing. Physical phones, other browser engines, full assistive technology testing and real customer workloads remain unverified.
