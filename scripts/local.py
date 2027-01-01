"""Create a local-only SQLite installation and start a loopback API."""

import argparse
import os
import socket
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


def serve_desktop(folder):
    from app.desktop import attach_ui, read_bundle

    bundle = ROOT / "frontend" / "dist-desktop"
    index = read_bundle(bundle)
    # Claim the port before changing a database or starting a worker.
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        if os.name == "nt":
            listener.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        else:
            listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            listener.bind(("127.0.0.1", 5173))
        except OSError as exc:
            raise SystemExit("Cannot use port 5173. Close the previous app or Vite first.") from exc
        setup(folder)
        # Import only after setup selected the private database and disabled providers.
        from app.main import app

        config = uvicorn.Config(
            attach_ui(app, bundle, index),
            host="127.0.0.1",
            port=5173,
            proxy_headers=False,
            access_log=False,
            log_config=None,
        )
        print("DataGuard AI is starting at http://localhost:5173")
        uvicorn.Server(config).run(sockets=[listener])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--private-dir", type=Path, default=Path.home() / ".dataguard-ai")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--setup-only", action="store_true")
    mode.add_argument("--app", action="store_true", help="Serve the built UI and API on 5173")
    args = parser.parse_args()
    os.umask(0o077)
    if args.app:
        serve_desktop(args.private_dir)
    else:
        setup(args.private_dir)
        if not args.setup_only:
            uvicorn.run("app.main:app", host="127.0.0.1", port=8000, access_log=False)
