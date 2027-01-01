# Explicit per-user installation. This does not require administrator privileges.
[CmdletBinding()]
param(
    [ValidateSet("Install", "Start", "Disable")]
    [string] $Action = "Start",
    [string] $PrivateDir,
    # Integration tests supply a temporary directory instead of Windows Startup.
    [string] $ShortcutDirectory = [Environment]::GetFolderPath("Startup")
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Python = Join-Path $Root ".venv\Scripts\pythonw.exe"
$Launcher = Join-Path $Root "scripts\local.py"
$Shortcut = Join-Path $ShortcutDirectory "DataGuard AI.lnk"
$Base = "http://127.0.0.1:5173"
$Url = "http://localhost:5173"
$Shell = New-Object -ComObject WScript.Shell
$Prefix = '"' + $Launcher + '" --app --private-dir "'

function Test-DataGuardReady {
    try {
        $Page = Invoke-WebRequest -UseBasicParsing -Uri "$Base/" -TimeoutSec 2 -MaximumRedirection 0
        if ($Page.Headers["X-DataGuard-App"] -ne "desktop") { return $false }
        $Health = Invoke-RestMethod -Uri "$Base/health" -TimeoutSec 2 -MaximumRedirection 0
        return $Health.status -eq "ok"
    } catch { return $false }
}

if (!(Test-Path -LiteralPath $ShortcutDirectory -PathType Container)) {
    throw "Windows Startup directory is missing. No changes made."
}
$Exists = Test-Path -LiteralPath $Shortcut
if ($Exists) {
    $Existing = $Shell.CreateShortcut($Shortcut)
    if ($Existing.TargetPath -ne $Python -or !$Existing.Arguments.StartsWith($Prefix)) {
        throw "This shortcut belongs to another installation. It has been left intact."
    }
}
if ($Action -eq "Disable") {
    if ($Exists) { Remove-Item -LiteralPath $Shortcut -ErrorAction Stop }
    Write-Host "Automatic startup disabled. Sign out to stop the current session. Data and token are unchanged."
    return
}

if (!$PrivateDir -and $Exists) {
    $PrivateDir = $Existing.Arguments.Substring($Prefix.Length).TrimEnd('"')
}
if (!$PrivateDir) {
    $Default = Join-Path $HOME ".dataguard-ai"
    $Sibling = Join-Path (Split-Path -Parent $Root) "DataGuard-Private"
    $Found = @(@($Default, $Sibling) | Where-Object {
        (Test-Path -LiteralPath (Join-Path $_ "local.sqlite")) -or
        (Test-Path -LiteralPath (Join-Path $_ "local.token"))
    })
    if ($Found.Count -gt 1) { throw "Two private folders found. Specify -PrivateDir with the intended folder." }
    if ($Found.Count -eq 1) { $PrivateDir = $Found[0] } else { $PrivateDir = $Default }
}
$PrivateDir = [IO.Path]::GetFullPath($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($PrivateDir)).TrimEnd('\')
if ($PrivateDir.Contains('"') -or $PrivateDir.Length -lt 4) { throw "Choose a private directory outside Git." }
$LaunchArgs = $Prefix + $PrivateDir + '"'
if ($Exists -and $Existing.Arguments -ne $LaunchArgs) {
    throw "Disable the existing shortcut before changing its private directory."
}

if (Test-DataGuardReady) {
    if ($Action -eq "Install" -and !$Exists) {
        throw "An app is already running on 5173. Stop it before installing."
    }
    Write-Host "DataGuard is already available at $Url"
    return
}
foreach ($Port in 5173, 8000) {
    $Probe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $Port)
    try { $Probe.Start() }
    catch { throw "Port $Port is busy. Close the old Vite or API terminal first. No process was stopped." }
    finally { $Probe.Stop() }
}

if ($Action -eq "Install") {
    Push-Location (Join-Path $Root "frontend")
    try {
        if (!(Test-Path -LiteralPath "node_modules")) {
            npm.cmd ci --ignore-scripts --no-audit --no-fund
            if ($LASTEXITCODE -ne 0) { throw "Frontend installation failed." }
        }
        npm.cmd run build:desktop
        if ($LASTEXITCODE -ne 0) { throw "Desktop build failed. Use a clean checkout with Node 24." }
    } finally {
        Pop-Location
    }
    & (Join-Path $PSScriptRoot "windows-setup.ps1") -PrivateDir $PrivateDir -SetupOnly
}

if (!(Test-Path -LiteralPath $Python) -or !(Test-Path -LiteralPath (Join-Path $Root "frontend\dist-desktop\index.html"))) {
    throw "Install the desktop app first with -Action Install."
}

# Start this session immediately. Register only after this process serves both pages and health.
$App = Start-Process -FilePath $Python -ArgumentList $LaunchArgs -WorkingDirectory $Root -PassThru
$Ready = $false
for ($Attempt = 0; $Attempt -lt 90; $Attempt++) {
    if ($App.HasExited) { break }
    if (Test-DataGuardReady) { $Ready = $true; break }
    Start-Sleep -Milliseconds 500
}
if (!$Ready -or $App.HasExited) {
    throw "Startup failed. Run .\.venv\Scripts\python.exe scripts\local.py --app --private-dir ""$PrivateDir"" to see the cause."
}
if ($Action -eq "Install" -and !$Exists) {
    if (Test-Path -LiteralPath $Shortcut) { throw "A shortcut has been added by another process. Leaving it unchanged." }
    $Link = $Shell.CreateShortcut($Shortcut)
    $Link.TargetPath = $Python
    $Link.Arguments = $LaunchArgs
    $Link.WorkingDirectory = $Root
    $Link.Description = "Start DataGuard AI on localhost at Windows sign-in"
    $Link.Save()
}
if ($Action -eq "Install") { Write-Host "Automatic startup enabled for your Windows account." }
Write-Host "Ready at $Url"
Write-Host "Use the private local.token file in $PrivateDir to connect."
