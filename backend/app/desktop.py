"""Local browser entry points. The normal API and its contracts stay unchanged."""

from pathlib import Path

from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.responses import HTMLResponse
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles

SCREENS = (
    "/",
    "/dashboard",
    "/relationships",
    "/pipelines",
    "/assistant",
    "/history",
    "/settings",
    "/datasets/{rest:path}",
)


def read_bundle(directory: Path) -> bytes:
    assets = directory / "assets"
    index = directory / "index.html"
    if not index.is_file() or not any(assets.glob("*.js")) or not any(assets.glob("*.css")):
        raise SystemExit("Desktop build missing. In frontend run npm run build:desktop.")
    return index.read_bytes()


def attach_ui(api, directory: Path, index: bytes):
    async def screen(request):
        return HTMLResponse(
            index,
            headers={
                "X-DataGuard-App": "desktop",
                "Content-Security-Policy": (
                    "default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; "
                    "style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; "
                    "base-uri 'none'; object-src 'none'; form-action 'self'"
                ),
            },
        )

    # Only declared browser routes can fall back to index.html. Preserve JSON
    # failures for unknown API paths and never expose the project or private folder.
    api.router.routes.extend(Route(path, screen, include_in_schema=False) for path in SCREENS)
    api.router.routes.append(Mount("/assets", app=StaticFiles(directory=directory / "assets")))
    api.add_middleware(
        TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"], www_redirect=False
    )
    return api
