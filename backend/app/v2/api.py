"""The contract and the deployed subapplication share this route factory."""

from typing import Annotated, Literal

from fastapi import Depends, FastAPI, Query, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from ..schemas import Dataset, Error, Revision
from . import types as t


def create_v2(service):
    app = FastAPI(
        title="DataGuard AI",
        version="2.0.0",
        servers=[{"url": "/api/v2"}],
        servers_in_root_path=False,
        docs_url=None,
        redoc_url=None,
        responses={
            code: {"model": Error} for code in (400, 401, 404, 409, 413, 422, 429, 500, 503)
        },
    )
    bearer = HTTPBearer(auto_error=False)

    def identify(auth: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]):
        from fastapi import HTTPException

        if not auth:
            raise HTTPException(401, "Bearer token required")
        return service.authenticate(auth.credentials)

    User = Annotated[str, Depends(identify)]
    Offset = Annotated[int, Query(ge=0)]
    Limit = Annotated[int, Query(ge=1, le=100)]
    Version = Annotated[int, Query(ge=0)]

    @app.post("/groups", status_code=201)
    def create_group(user: User, body: t.GroupSpec) -> t.Group:
        return service.save(user, "group", body)

    @app.get("/groups")
    def groups(user: User, offset: Offset = 0, limit: Limit = 25) -> t.Page[t.Group]:
        return service.list_resources(user, "group", offset, limit)

    @app.get("/groups/{id}")
    def group(user: User, id: t.Id) -> t.Group:
        return service.resource(user, "group", id)

    @app.put("/groups/{id}")
    def update_group(user: User, id: t.Id, body: t.GroupEdit) -> t.Group:
        return service.save(user, "group", body, id)

    @app.delete("/groups/{id}", status_code=204)
    def delete_group(user: User, id: t.Id, version: Version) -> Response:
        service.remove(user, "group", id, version)
        return Response(status_code=204)

    @app.post("/groups/{id}/analyze", status_code=202)
    def analyze_group(user: User, id: t.Id, body: Revision) -> t.Job:
        return service.submit(user, "relationships", body, id)

    @app.get("/templates")
    def templates(user: User) -> list[t.Definition]:
        return service.templates()

    @app.post("/pipelines", status_code=201)
    def create_pipeline(user: User, body: t.Definition) -> t.Pipeline:
        return service.save(user, "pipeline", body)

    @app.get("/pipelines")
    def pipelines(user: User, offset: Offset = 0, limit: Limit = 25) -> t.Page[t.Pipeline]:
        return service.list_resources(user, "pipeline", offset, limit)

    @app.get("/pipelines/{id}")
    def pipeline(user: User, id: t.Id, version: Version | None = None) -> t.Pipeline:
        return service.resource(user, "pipeline", id, version)

    @app.put("/pipelines/{id}")
    def update_pipeline(user: User, id: t.Id, body: t.PipelineEdit) -> t.Pipeline:
        return service.save(user, "pipeline", body, id)

    @app.post("/pipelines/{id}/duplicate", status_code=201)
    def duplicate(user: User, id: t.Id, body: t.Copy) -> t.Pipeline:
        return service.duplicate(user, id, body)

    @app.delete("/pipelines/{id}", status_code=204)
    def delete_pipeline(user: User, id: t.Id, version: Version) -> Response:
        service.remove(user, "pipeline", id, version)
        return Response(status_code=204)

    @app.post("/pipelines/{id}/preview", status_code=202)
    def preview(user: User, id: t.Id, body: t.Run) -> t.Job:
        return service.submit(user, "pipeline", body, id)

    @app.get(
        "/pipelines/{id}/export",
        response_class=Response,
        responses={
            200: {
                "content": {
                    "application/json": {"schema": {"type": "object"}},
                    "text/plain": {"schema": {"type": "string"}},
                }
            }
        },
    )
    def recipe(
        user: User, id: t.Id, version: Version, format: Literal["json", "python"] = "json"
    ) -> Response:
        return service.recipe(user, id, version, format)

    @app.post("/pipelines/{id}/schedules", status_code=201)
    def schedule(user: User, id: t.Id, body: t.ScheduleSpec) -> t.Schedule:
        return service.schedule(user, id, body)

    @app.get("/schedules")
    def schedules(user: User, offset: Offset = 0, limit: Limit = 25) -> t.Page[t.Schedule]:
        return service.schedules(user, offset, limit)

    @app.delete("/schedules/{id}", status_code=204)
    def unschedule(user: User, id: t.Id, version: Version) -> Response:
        service.remove(user, "schedule", id, version)
        return Response(status_code=204)

    @app.get("/datasets/{id}/issues/{issue}/explanation")
    def explain(user: User, id: t.Id, issue: t.Id, version: Version) -> t.Explanation:
        return service.explain(user, id, issue, version)

    @app.put("/datasets/{id}/issues/{issue}/feedback")
    def feedback(user: User, id: t.Id, issue: t.Id, body: t.FeedbackIn) -> t.Feedback:
        return service.feedback(user, id, issue, body)

    @app.post("/explorations", status_code=202)
    def explore(user: User, body: t.Explore) -> t.Job:
        return service.submit(user, "exploration", body)

    @app.get("/jobs")
    def jobs(
        user: User,
        offset: Offset = 0,
        limit: Limit = 25,
        pipeline_id: t.Id | None = None,
        state: t.State | None = None,
    ) -> t.Page[t.Job]:
        return service.jobs(user, offset, limit, pipeline_id, state)

    @app.get("/jobs/{id}")
    def job(user: User, id: t.Id) -> t.Job:
        return service.job(user, id)

    @app.get("/jobs/{id}/rows")
    def results(user: User, id: t.Id, offset: Offset = 0, limit: Limit = 25) -> t.Page[t.Record]:
        return service.records(user, id, offset, limit)

    @app.post("/jobs/{id}/cancel")
    def cancel(user: User, id: t.Id, body: Revision) -> t.Job:
        return service.cancel(user, id, body)

    @app.post("/jobs/{id}/retry", status_code=202)
    def retry(user: User, id: t.Id, body: Revision) -> t.Job:
        return service.retry(user, id, body)

    @app.post("/jobs/{id}/approve", status_code=201)
    def approve(user: User, id: t.Id, body: t.Approval) -> Dataset:
        return service.approve(user, id, body)

    @app.get(
        "/jobs/{id}/export",
        response_class=Response,
        responses={
            200: {
                "content": {
                    mime: {"schema": {"type": "string", "format": "binary"}}
                    for mime in ["application/json", "text/csv"]
                }
            }
        },
    )
    def export_result(user: User, id: t.Id, format: Literal["json", "csv"] = "csv") -> Response:
        return service.export_records(user, id, format)

    return app
