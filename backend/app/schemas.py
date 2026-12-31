"""Versioned wire types. Coordinate changes with both owners before release."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, FiniteFloat

Cell = str | int | FiniteFloat | bool | None
Name = Annotated[str, Field(min_length=1, max_length=128)]
Task = Literal["classification", "regression"]


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Error(Body):
    detail: str


class Health(Body):
    status: Literal["ok"]


class Import(Body):
    source: Name


class Dataset(Body):
    id: str
    name: str
    version: int
    rows: int
    columns: list[str]
    sheets: list[str]
    sheet: str | None
    created_at: str
    can_undo: bool
    can_redo: bool


class Row(Body):
    row_id: int
    values: dict[str, Cell]
    original: dict[str, Cell]


class Rows(Body):
    version: int
    total: int
    items: list[Row]


class Column(Body):
    name: str
    kind: Literal["number", "date", "category", "text", "identifier", "empty"]
    missing: int
    distinct: int
    stats: dict[str, float]
    histogram: list[dict[str, float]]
    top: dict[str, int]


class Quality(Body):
    score: float
    dimensions: dict[str, float]
    weights: dict[str, float]
    penalties: dict[str, float]


class Model(Body):
    name: str
    status: Literal["fitted", "skipped"]
    flagged: int
    metrics: dict[str, float]
    note: str


class Rule(Body):
    column: Name
    op: Literal["min", "max", "one_of", "before", "equals_product", "maps_to", "unique"]
    value: float | list[str] | dict[str, str] | None = None
    other: Name | None = None
    factor: Name | None = None


class Settings(Body):
    weights: dict[str, Annotated[float, Field(ge=0, le=100)]] = Field(
        default_factory=dict, max_length=6
    )
    rules: list[Rule] = Field(default_factory=list, max_length=20)
    deep: bool = False


class Analysis(Body):
    dataset: Dataset
    profile: list[Column]
    missing: int
    duplicates: int
    correlations: dict[str, dict[str, float]]
    categories: dict[str, int]
    severities: dict[str, int]
    issue_count: int
    rejected_count: int
    quality: Quality
    original_quality: Quality
    models: list[Model]
    settings: Settings
    warnings: list[str]


class Candidate(Body):
    method: str
    value: Cell
    kind: Literal["deterministic", "estimate", "merge"]
    explanation: str
    metrics: dict[str, float] = Field(default_factory=dict)


class Issue(Body):
    id: str
    row_id: int
    column: str | None
    value: Cell
    category: str
    severity: Literal["low", "medium", "high"]
    certainty: Literal["observed", "suspected"]
    explanation: str
    evidence: dict[str, Cell]
    related_row: int | None = None
    candidates: list[Candidate] = Field(default_factory=list)
    rejected: bool = False


class Issues(Body):
    version: int
    total: int
    items: list[Issue]


class Action(Body):
    op: Literal["accept", "reject", "edit", "merge"]
    issue_id: str | None = Field(None, max_length=64)
    candidate: int = Field(0, ge=0)
    row_id: int | None = Field(None, ge=1)
    column: Name | None = None
    value: Cell = None


class Revision(Body):
    version: int = Field(ge=0)


class Changes(Revision):
    actions: list[Action] = Field(min_length=1, max_length=100)


class Configure(Revision):
    settings: Settings


class Event(Body):
    version: int
    at: str
    operation: str
    changes: list[dict[str, Cell]]


class ReadinessRequest(Body):
    task: Task
    target: Name


class Readiness(Body):
    version: int
    task: Task
    target: str
    findings: list[str]
    recommendations: list[str]
    baseline: dict[str, float]
    original_baseline: dict[str, float]
    importance: dict[str, float]
    limitations: list[str]


class Question(Body):
    question: str = Field(min_length=1, max_length=500)
    provider: Literal["local", "groq"] = "local"
    consent: bool = False


class Answer(Body):
    version: int
    provider: str
    answer: str
    sources: list[str]


class SignupRequest(Body):
    name: str = Field(min_length=1, max_length=120)
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(Body):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class AuthUser(Body):
    id: str
    email: str | None = None
    name: str
    kind: Literal["account", "api_token"]


class AuthSession(Body):
    token: str
    expires_at: str
    user: AuthUser
