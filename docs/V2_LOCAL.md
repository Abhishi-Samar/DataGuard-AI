# Test the 2.0 backend safely on Windows

Use the integrated PR checkout while #5 is open. After integration and approval replace the feature branch in the first block with develop. Leave Antigravity's frontend folder and any running frontend edits alone. These steps need Git, Python 3.12 and PowerShell. Stop the previous local API before starting the new one. Do not send the token to anyone.

## 1. Check the existing checkout

Open PowerShell **inside the existing backend checkout**, usually Code\DataGuard-Backend. Confirm that the printed root is the intended folder. The guard accepts the repository's HTTPS or SSH origin. It stops on tracked changes and untracked files. It never stashes, resets or overwrites ignored files. Do not run it in a frontend checkout.

```powershell
$ErrorActionPreference = "Stop"
$root = git rev-parse --show-toplevel
if ($LASTEXITCODE -ne 0) { throw "Open the existing DataGuard backend checkout" }
Set-Location -LiteralPath $root
$root
$origin = git remote get-url origin
if ($origin -notmatch '^(https://github\.com/|git@github\.com:)Abhishi-Samar/DataGuard-AI(\.git)?/?$') { throw "Unexpected origin" }
git status --short --branch
$dirty = git status --porcelain --untracked-files=all
if ($LASTEXITCODE -ne 0 -or $dirty) { throw "Keep this checkout intact. Use a clean checkout for testing." }
$branch = "feature/v2-backend"
git fetch --no-tags origin "refs/heads/$branch"
if ($LASTEXITCODE -ne 0) { throw "Fetch failed" }
$review = "local/v2-" + (Get-Date -Format "yyyyMMdd-HHmmss")
git switch --no-overwrite-ignore -c $review FETCH_HEAD
if ($LASTEXITCODE -ne 0) { throw "Switch failed. Keep existing files in place." }
git log -1 --oneline
git status --short --branch
```

If this folder has edits, use a new sibling working tree instead of switching. After verifying the remote in step 1, run the following from the backend root. Git stops if the destination is in use.

```powershell
git fetch --no-tags origin refs/heads/feature/v2-backend
if ($LASTEXITCODE -ne 0) { throw "Fetch failed" }
git worktree add --detach ..\DataGuard-V2 FETCH_HEAD
if ($LASTEXITCODE -ne 0) { throw "Choose an unused sibling path" }
Set-Location ..\DataGuard-V2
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

The API listens on http://127.0.0.1:8000. Use the newly generated local.token only in the personal token field. For the existing UI use its own terminal on port 5173. For the integrated checkout, in a separate terminal at the same root, run `cd frontend`, `npm ci` and `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` only in a clean, unused frontend dependency directory. Leave an existing Antigravity session running if it already serves that port. The v1 screens do not expose the new workflows. See [handoff](V2_API_HANDOFF.md).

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
