"""Create a local-only SQLite installation and start a loopback API."""

import argparse
import os
import sys
from pathlib import Path

import uvicorn
from alembic import command
from alembic.config import Config
from sqlalchemy import select

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))


def setup(folder):
    from app.db import accounts, engine
    from app.service import digest, issue_key

    os.chdir(ROOT)
    folder = folder.resolve()
    if folder.is_relative_to(ROOT) or any((p / ".git").exists() for p in [folder, *folder.parents]):
        raise SystemExit("Choose a private directory outside all Git working trees.")
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    keyfile = folder / "local.token"
    dbfile = folder / "local.sqlite"
    if any(p.is_symlink() for p in (dbfile, keyfile)):
        raise SystemExit("Refusing linked storage.")
    os.environ["DG_DATABASE_URL"] = "sqlite:///" + dbfile.as_posix()
    # Local mode never inherits cloud providers or administrator source credentials.
    for k in ["DG_SOURCES", "GROQ_API_KEY", "DG_GROQ_MODEL"]:
        os.environ.pop(k, None)
    os.environ["DG_ORIGINS"] = "http://localhost:5173,http://127.0.0.1:5173"
    command.upgrade(Config("alembic.ini"), "head")
    db = engine()
    with db.connect() as con:
        existing = con.scalar(select(accounts.c.digest).where(accounts.c.id == "local"))
    if not existing and not keyfile.exists():
        with keyfile.open("x", encoding="utf-8") as stream:
            if os.name != "nt":
                os.chmod(keyfile, 0o600)
            stream.write(issue_key(db, "local"))
    elif not keyfile.is_file() or existing != digest(keyfile.read_text().strip()):
        raise SystemExit(
            "Existing database and key do not match. Keep both files safe and use a fresh private directory."
        )
    db.dispose()
    print("Private directory:", folder)
    print(
        "Open local.token on this device for your personal bearer token. Never share or commit it."
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--private-dir", type=Path, default=Path.home() / ".dataguard-ai")
    parser.add_argument("--setup-only", action="store_true")
    args = parser.parse_args()
    os.umask(0o077)
    setup(args.private_dir)
    if not args.setup_only:
        uvicorn.run("app.main:app", host="127.0.0.1", port=8000, access_log=False)
