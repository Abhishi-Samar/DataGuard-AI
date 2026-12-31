"""HTTP contract. The same factory produces the checked schema and the running API."""

from typing import Annotated, Literal

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Response, UploadFile
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from . import schemas as s


def create_api(service):
    api = FastAPI(
        title="DataGuard AI",
        version="1.0.0",
        responses={
            code: {"model": s.Error} for code in (400, 401, 404, 409, 413, 415, 422, 429, 503)
        },
    )
    bearer = HTTPBearer(auto_error=False)

    def authenticate(auth: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]):
        if not auth:
            raise HTTPException(401, "Bearer token required")
        return service.authenticate(auth.credentials)

    User = Annotated[str, Depends(authenticate)]
    path = "/api/v1/datasets"
    item = path + "/{dataset_id}"

    @api.get("/health")
    def health() -> s.Health:
        return service.health()

    @api.post("/api/v1/auth/signup", status_code=201)
    def signup(body: s.SignupRequest) -> s.AuthSession:
        return service.signup(body.name, body.email, body.password)

    @api.post("/api/v1/auth/login")
    def login(body: s.LoginRequest) -> s.AuthSession:
        return service.login(body.email, body.password)

    @api.post("/api/v1/auth/logout", status_code=204)
    def logout(auth: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]) -> Response:
        if not auth:
            raise HTTPException(401, "Bearer token required")
        service.logout(auth.credentials)
        return Response(status_code=204)

    @api.get("/api/v1/auth/me")
    def me(user: User) -> s.AuthUser:
        return service.me(user)

    @api.get(path)
    def datasets(user: User) -> list[s.Dataset]:
        return service.list_datasets(user)

    @api.post(path, status_code=201)
    def upload(
        user: User,
        file: Annotated[UploadFile, File()],
        sheet: Annotated[str | None, Form(max_length=128)] = None,
    ) -> s.Dataset:
        return service.upload(user, file, sheet)

    @api.post(path + "/postgres", status_code=201)
    def import_postgres(user: User, body: s.Import) -> s.Dataset:
        return service.postgres(user, body.source)

    @api.get(item)
    def dataset(user: User, dataset_id: str) -> s.Dataset:
        return service.dataset(user, dataset_id)

    @api.delete(item, status_code=204)
    def delete(user: User, dataset_id: str, version: int) -> Response:
        service.delete(user, dataset_id, version)
        return Response(status_code=204)

    @api.get(item + "/rows")
    def rows(
        user: User,
        dataset_id: str,
        offset: int = Query(0, ge=0),
        limit: int = Query(50, ge=1, le=500),
        q: str = Query("", max_length=128),
        sort: str | None = None,
        desc: bool = False,
        column: str | None = None,
        original: bool = False,
    ) -> s.Rows:
        return service.rows(user, dataset_id, offset, limit, q, sort, desc, column, original)

    @api.get(item + "/analysis")
    def analysis(user: User, dataset_id: str) -> s.Analysis:
        return service.analysis(user, dataset_id)

    @api.get(item + "/issues")
    def issues(
        user: User,
        dataset_id: str,
        offset: int = Query(0, ge=0),
        limit: int = Query(50, ge=1, le=500),
        category: str | None = None,
        severity: str | None = None,
        row_id: int | None = None,
        include_rejected: bool = False,
    ) -> s.Issues:
        return service.issues(
            user, dataset_id, offset, limit, category, severity, row_id, include_rejected
        )

    @api.put(item + "/settings")
    def configure(user: User, dataset_id: str, body: s.Configure) -> s.Dataset:
        return service.mutate(user, dataset_id, "configure", body)

    @api.post(item + "/changes")
    def change(user: User, dataset_id: str, body: s.Changes) -> s.Dataset:
        return service.mutate(user, dataset_id, "changes", body)

    @api.post(item + "/history/{operation}")
    def move(
        user: User, dataset_id: str, operation: Literal["undo", "redo", "restore"], body: s.Revision
    ) -> s.Dataset:
        return service.mutate(user, dataset_id, operation, body)

    @api.get(item + "/history")
    def history(user: User, dataset_id: str) -> list[s.Event]:
        return service.history(user, dataset_id)

    @api.post(item + "/readiness")
    def readiness(user: User, dataset_id: str, body: s.ReadinessRequest) -> s.Readiness:
        return service.readiness(user, dataset_id, body)

    @api.post(item + "/assistant")
    def assistant(user: User, dataset_id: str, body: s.Question) -> s.Answer:
        return service.assistant(user, dataset_id, body)

    @api.get(
        item + "/export",
        response_class=Response,
        responses={
            200: {
                "content": {
                    mime: {"schema": {"type": "string", "format": "binary"}}
                    for mime in [
                        "text/csv",
                        "application/json",
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                        "text/html",
                    ]
                }
            }
        },
    )
    def export(
        user: User,
        dataset_id: str,
        format: Literal["csv", "xlsx", "json", "report", "issues", "history"],
        original: bool = False,
        target: str | None = None,
        task: s.Task = "classification",
    ) -> Response:
        return service.export(user, dataset_id, format, original, target, task)

    return api
