"""FastAPI runtime. Run <alembic upgrade head> before starting."""

import os
import time
from collections import OrderedDict
from contextlib import asynccontextmanager
from threading import Lock

from fastapi import HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import Headers
from starlette.exceptions import HTTPException as StarletteError

from .api import create_api
from .db import engine
from .ingest import budget, upload_limit_message
from .v2.api import create_v2
from .v2.jobs import Workflows
from .v2.worker import start


class Limits:
    """Per-process fixed windows and bounded request bodies, including chunked uploads."""

    def __init__(self, app, service):
        self.service = service
        self.app = app
        self.counts = OrderedDict()
        self.lock = Lock()

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        headers = Headers(scope=scope)
        ip = (scope.get("client") or ["local"])[0]
        minute = int(time.monotonic() // 60)
        with self.lock:
            key = (ip, minute)
            count = self.counts.get(key, 0) + 1
            self.counts[key] = count
            if len(self.counts) > 4096:
                self.counts.popitem(last=False)

        async def error(status, message):
            return await JSONResponse({"detail": message}, status_code=status)(scope, receive, send)

        if count > int(os.getenv("DG_RPM", "120")):
            return await error(429, "Too many requests. Retry next minute.")
        is_public_auth = scope["method"] == "POST" and scope["path"] in {
            "/api/v1/auth/signup",
            "/api/v1/auth/login",
        }
        if is_public_auth:
            with self.lock:
                akey = (ip, minute, "auth")
                acount = self.counts.get(akey, 0) + 1
                self.counts[akey] = acount
                if len(self.counts) > 4096:
                    self.counts.popitem(last=False)
            if acount > int(os.getenv("DG_AUTH_RPM", "20")):
                return await error(429, "Too many authentication attempts. Retry next minute.")
        if (
            scope["path"].startswith("/api/")
            and not is_public_auth
            and not headers.get("authorization", "").lower().startswith("bearer ")
        ):
            return await error(401, "Authentication required")
        upload = scope["method"] == "POST" and scope["path"] == "/api/v1/datasets"
        if upload or scope["path"] == "/api/v2/openapi.json":
            # Reject invalid upload credentials before multipart parsing and spooling.
            try:
                await run_in_threadpool(self.service.authenticate, headers["authorization"][7:])
            except HTTPException:
                return await error(401, "Invalid bearer token")
        limit = budget() + 65536 if upload else 16384 if is_public_auth else 262144
        detail = upload_limit_message() if upload else "Request exceeds 256 KiB."
        length = headers.get("content-length", "0")
        if len(length) > 16 or not length.isascii() or not length.isdigit() or int(length) > limit:
            return await error(413, detail)
        received = 0

        async def bounded():
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > limit:
                raise HTTPException(413, detail)
            return message

        async def secure(message):
            if message["type"] == "http.response.start":
                message["headers"].extend(
                    [
                        (b"cache-control", b"no-store"),
                        (b"x-content-type-options", b"nosniff"),
                        (b"referrer-policy", b"no-referrer"),
                    ]
                )
            await send(message)

        await self.app(scope, bounded, secure)


def make_app(db, *, background=True):
    service = Workflows(db)
    api = create_api(service)
    api.add_middleware(Limits, service=service)
    api.add_middleware(
        CORSMiddleware,
        allow_origins=[
            o.strip()
            for o in os.getenv("DG_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(
                ","
            )
            if o.strip() != "*"
        ],
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @api.exception_handler(RequestValidationError)
    async def invalid(request, exc):
        version = "v2" if request.url.path.startswith("/api/v2/") else "v1"
        return JSONResponse(
            {"detail": f"Invalid request. Check the {version} schema."}, status_code=422
        )

    @api.exception_handler(StarletteError)
    async def safe_error(_, exc):
        message = exc.detail if isinstance(exc, HTTPException) else "Request could not be processed"
        return JSONResponse({"detail": message}, status_code=exc.status_code)

    @api.exception_handler(Exception)
    async def unavailable(_, exc):
        return JSONResponse({"detail": "Service unavailable"}, status_code=503)

    workflows = create_v2(service)
    workflows.add_exception_handler(RequestValidationError, invalid)
    workflows.add_exception_handler(StarletteError, safe_error)
    workflows.add_exception_handler(Exception, unavailable)
    api.mount("/api/v2", workflows)

    @asynccontextmanager
    async def lifespan(app):
        close = start(service) if background else None
        try:
            yield
        finally:
            if close:
                close()

    api.router.lifespan_context = lifespan
    return api


app = make_app(engine())
