param(
    [string] $PrivateDir = (Join-Path $HOME ".dataguard-ai"),
    [switch] $SetupOnly,
    [switch] $Deep
)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Push-Location $Root
try {
    $Python = Join-Path $Root ".venv\Scripts\python.exe"
    if (-not (Test-Path $Python)) {
        if ((Get-Command python -ErrorAction SilentlyContinue) -and ((python -c "import sys; print(sys.version_info[:2] == (3, 12))") -eq "True")) {
            python -m venv .venv
        } else {
            py -3.12 -m venv .venv
        }
        if ($LASTEXITCODE -ne 0) { throw "Python 3.12 with py launcher is required." }
    }
    & $Python -m pip install -r backend/requirements.txt
    if ($LASTEXITCODE -ne 0) { throw "Dependency installation failed." }
    if ($Deep) {
        & $Python -m pip install torch==2.8.0 --index-url https://download.pytorch.org/whl/cpu
        if ($LASTEXITCODE -ne 0) { throw "CPU PyTorch installation failed." }
    }
    $LocalArgs = @("--private-dir", $PrivateDir)
    if ($SetupOnly) { $LocalArgs += "--setup-only" }
    & $Python scripts/local.py @LocalArgs
    if ($LASTEXITCODE -ne 0) { throw "DataGuard failed to start." }
} finally {
    Pop-Location
}
