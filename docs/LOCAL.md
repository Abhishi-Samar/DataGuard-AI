# Laptop setup with Antigravity

For the current backend PR use the [2.0 upgrade and safe copy instructions](V2_LOCAL.md). The following documents the original v1 installation.

Keep the open frontend checkout on feature/frontend. Place a separate backend checkout in the same local Code folder. Only source, tests and public documentation go into Git. Private data stays on this device.

From the selected Code folder in PowerShell, use an unused destination directory. The clone command stops if the folder already contains files.

```powershell
git clone --single-branch --branch feature/ai-backend https://github.com/Abhishi-Samar/DataGuard-AI.git DataGuard-Backend
Set-Location DataGuard-Backend
.\scripts\windows-setup.ps1
```

On a subsequent run inside DataGuard-Backend use git pull --ff-only, then run the script again. It requires the Python 3.12 launcher. Add -Deep to install CPU PyTorch or -SetupOnly to prepare without serving. If the frontend already runs on a different port, start Vite on 5173 for this local mode.

By default the database and a generated access token live in the current user's .dataguard-ai directory outside the repository. For a private subfolder of Code, run the following from DataGuard-Backend only when Code itself is outside all Git repositories.

```powershell
.\scripts\windows-setup.ps1 -PrivateDir (Join-Path (Split-Path $PWD.Path -Parent) 'DataGuard-Private')
```

Keep that folder off shared drives. Use an account-private directory and disk encryption. Open local.token yourself and enter it into the frontend's runtime credential field or Swagger Authorize dialog. Never paste the token into chat, a model prompt or Vite configuration. Keep database, token and backups together. No frontend build secret is required.

Linux and macOS users can run python scripts/local.py with an activated Python 3.12 environment after installing backend/requirements.txt. Local mode binds 127.0.0.1, disables server-side imports and external LLMs, and disables HTTP access logging. The host administrator can enable additional services using the separate managed deployment procedure.
