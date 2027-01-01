# Test the integrated 2.0 candidate and update safely on Windows

Use Git, Python 3.12, Node 24 and PowerShell. Start in the existing DataGuard AI checkout. The review path creates an isolated sibling folder even if you have local edits. Keep private configuration, datasets and credentials outside the repository. Use free loopback ports 8000 and 5173. Leave any existing Antigravity session alone until its owner can stop it.

## Open localhost directly on Windows

This is an alternative to running two development terminals. Use an isolated working tree from step 1 below or open a dedicated copy of the integrated application. Keep it at a stable path. Stop the earlier frontend and API first. The installer checks ports 5173 and 8000 and leaves other processes alone.

Run once from the project root in PowerShell.

```powershell
.\scripts\windows-app.ps1 -Action Install
```

The installer looks for the account's existing `.dataguard-ai` folder and for `DataGuard-Private` beside the checkout. If both exist, select one explicitly. If neither exists it creates `.dataguard-ai` under your home directory. For another path, use the following form with your actual private directory. Keep that folder outside Git. For an older v1 database, first use the backup and copy procedure in step 3 and point the installer at the copy. Local setup applies migrations when needed.

```powershell
.\scripts\windows-app.ps1 -Action Install -PrivateDir "$HOME\Code\DataGuard-Private"
```

Open [http://localhost:5173](http://localhost:5173). Wait for **Ready** on first installation. After a Windows sign-in allow the local process time to start. Connect using your local.token. The shortcut contains the private directory path, never its contents. It starts the checkout's Python interpreter with `scripts/local.py --app` when you sign in. No npm, Vite, external provider, admin service or separate API terminal is needed for everyday use. The backend remains essential for private data and calculations. A URL alone cannot launch a stopped process.

- To start the installed app manually after an interruption, run `.\scripts\windows-app.ps1 -Action Start`. Supply the same private directory if using a custom location without a registered shortcut.
- To disable automatic startup, run `.\scripts\windows-app.ps1 -Action Disable` from that checkout. This removes only the matching per-user shortcut. Sign out to end the current process. Data, token and dependencies remain in place.
- To update, disable startup first, sign out and back in, then install from the reviewed new checkout using the same private directory. Do not run Vite on port 5173 at the same time.
- To diagnose a startup problem, use `.\.venv\Scripts\python.exe scripts\local.py --app` in the foreground. Add `--private-dir` with your configured path if needed. Check [health](http://localhost:5173/health) on the same port.

For manual single-process use on other platforms, install the backend dependencies, run `npm ci` and `npm run build:desktop` inside a fresh frontend folder, then run `python scripts/local.py --app` from the project root. This command does not register a login item.

## 1. Check the existing checkout

Confirm the displayed root and Git status. The guard accepts this repository's HTTPS or SSH origin. It leaves local changes and ignored files where they are.

```powershell
$ErrorActionPreference = "Stop"
$root = git rev-parse --show-toplevel
if ($LASTEXITCODE -ne 0) { throw "Open the existing DataGuard backend checkout" }
Set-Location -LiteralPath $root
$root
$origin = git remote get-url origin
if ($origin -notmatch '^(https://github\.com/|git@github\.com:)Abhishi-Samar/DataGuard-AI(\.git)?/?$') { throw "Unexpected origin" }
git status --short --branch
if ($LASTEXITCODE -ne 0) { throw "Status check failed" }
$branch = "integration/v2-rc"
git fetch --no-tags origin "refs/heads/$branch"
if ($LASTEXITCODE -ne 0) { throw "Fetch failed" }
$review = Join-Path (Split-Path $root -Parent) ("DataGuard-RC-" + [guid]::NewGuid())
git worktree add --detach $review FETCH_HEAD
if ($LASTEXITCODE -ne 0) { throw "Cannot create the isolated working tree" }
Set-Location -LiteralPath $review
git rev-parse HEAD
git status --short --branch
$review
```

## 2. Verify in isolation

This creates a fresh environment outside Git. Dependencies and test data stay separate from the installed app. Run the demo before migrating a private copy.

```powershell
$testRoot = Join-Path $HOME ("DataGuard-V2-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $testRoot -ErrorAction Stop | Out-Null
py -3.12 -m venv (Join-Path $testRoot "venv")
if ($LASTEXITCODE -ne 0) { throw "Python 3.12 required" }
$python = Join-Path $testRoot "venv\Scripts\python.exe"
& $python -m pip install -r backend/requirements.txt
if ($LASTEXITCODE -ne 0) { throw "Dependency install failed" }
& $python scripts/demo_v2.py
if ($LASTEXITCODE -ne 0) { throw "Demo failed" }
& $python scripts/local.py --private-dir (Join-Path $testRoot "fresh")
```

In a second PowerShell terminal, open the new folder printed as $review in step 1. Only run npm ci inside this fresh checkout because it replaces node_modules.

```powershell
Set-Location frontend
npm ci
if ($LASTEXITCODE -ne 0) { throw "Dependency install failed" }
npm run typecheck
if ($LASTEXITCODE -ne 0) { throw "Type checking failed" }
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open http://127.0.0.1:5173/dashboard and use the fresh local.token in the personal bearer field. The API listens on http://127.0.0.1:8000. Never paste a token into a command, an issue or a chat. Compare the [walkthrough](RELEASE_2.0.md) with your results.

## 3. Migrate a copy only when ready

Stop both APIs first. Keep the source folder, token, database and any SQLite sidecar files together. Use an account-private encrypted location outside Git and cloud sync. This block discovers the two previously documented private paths and refuses ambiguous cases. If your path differs, set $source to the verified private directory instead. These commands use the Python and testRoot variables from step 2.

```powershell
$locations = @((Join-Path $HOME ".dataguard-ai"), (Join-Path (Split-Path $root -Parent) "DataGuard-Private"))
$found = @($locations | Where-Object { (Test-Path (Join-Path $_ "local.sqlite")) -and (Test-Path (Join-Path $_ "local.token")) })
if ($found.Count -ne 1) { throw "Identify the correct private directory before copying" }
$source = $found[0]
$copy = Join-Path $testRoot "migrated"
if (Test-Path $copy) { throw "Use a fresh destination" }
Copy-Item -LiteralPath $source -Destination $copy -Recurse -ErrorAction Stop
& $python scripts/local.py --private-dir $copy
```

Startup upgrades the copy to 0002 and verifies the key pair. Retain the original folder for rollback and keep using the same copy to retain new work. Do not switch back to the original if you need new revisions. A downgrade drops v2 workflow history. PostgreSQL installations require their own database backup, a test restore and `alembic upgrade head` using the private DG_DATABASE_URL before running the API. Never point the test suite at a live database.

## 4. Update the existing folder only after integration approval

Wait for confirmation that the reviewed fixes are on develop. Stop the test servers and return to the first PowerShell session from step 1. This switches a clean existing folder to a new local branch at the integrated commit. The original branch stays intact. The command stops if files are dirty or would overwrite ignored paths. If it stops, keep using a separate working tree and resolve the local edits independently.

```powershell
Set-Location -LiteralPath $root
$origin = git remote get-url origin
if ($LASTEXITCODE -ne 0 -or $origin -notmatch '^(https://github\.com/|git@github\.com:)Abhishi-Samar/DataGuard-AI(\.git)?/?$') { throw "Unexpected origin" }
git status --short --branch
$dirty = git status --porcelain --untracked-files=all
if ($LASTEXITCODE -ne 0 -or $dirty) { throw "Leave this checkout unchanged" }
git fetch --no-tags origin refs/heads/develop
if ($LASTEXITCODE -ne 0) { throw "Fetch failed" }
$head = git rev-parse FETCH_HEAD
if ($LASTEXITCODE -ne 0 -or !(git ls-tree --name-only $head docs/RELEASE_2.0.md)) { throw "Integrated release notes missing" }
git switch --no-overwrite-ignore -c ("local/v2-" + [guid]::NewGuid()) $head
if ($LASTEXITCODE -ne 0) { throw "Local switch refused" }
git status --short --branch
git log -1 --oneline
```

Use the separate Python environment from step 2 and the migrated copy from step 3. Preserve existing frontend dependencies by running the UI in a fresh worktree at the same commit if the existing folder already contains node_modules. To repeat the isolated procedure after integration, use `develop` as the branch in step 1.
