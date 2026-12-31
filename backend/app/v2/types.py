"""DataGuard 2.0.0 public wire models. Keep independent of the database."""

from typing import Annotated, Generic, Literal, TypeVar

from pydantic import Field, model_validator

from ..schemas import Body, Cell, Issue, Name, Quality, Revision, Rule

Id = Annotated[str, Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")]
Columns = Annotated[list[Name], Field(min_length=1, max_length=100)]
Key = Annotated[list[Name], Field(min_length=1, max_length=3)]
Threshold = Annotated[float, Field(ge=0.5, le=1)]
T = TypeVar("T")


class Page(Body, Generic[T]):
    items: list[T]
    offset: int
    limit: int
    total: int


class Ref(Revision):
    id: Id


class Pair(Body):
    left: Name
    right: Name


class Link(Body):
    child: Id
    parent: Id
    child_key: Key
    parent_key: Key
    mode: Literal["exact", "fuzzy"] = "exact"
    threshold: Threshold = 0.9
    compare: list[Pair] = Field(default_factory=list, max_length=6)
    confirmed: Literal[True]

    @model_validator(mode="after")
    def aligned(self):
        if self.child == self.parent or len(self.child_key) != len(self.parent_key):
            raise ValueError("Use different tables and equal key widths")
        for key in (self.child_key, self.parent_key):
            if len(set(key)) != len(key):
                raise ValueError("Repeated key part")
        return self


class GroupSpec(Body):
    name: Name
    sources: list[Ref] = Field(min_length=2, max_length=6)
    relationships: list[Link] = Field(default_factory=list, max_length=12)

    @model_validator(mode="after")
    def members(self):
        ids = {r.id for r in self.sources}
        if len(ids) != len(self.sources) or any(
            {x.child, x.parent} - ids for x in self.relationships
        ):
            raise ValueError("Distinct member datasets are required")
        return self


class Group(GroupSpec, Ref):
    pass


class GroupEdit(GroupSpec, Revision):
    pass


class SuggestedKey(Body):
    dataset: Id
    columns: Key
    unique: int
    missing: int
    primary_candidate: bool


class Mapping(Body):
    child: Id
    parent: Id
    child_key: Key
    parent_key: Key
    compatible: bool
    name_similarity: float
    coverage: float
    checked: int
    rank_score: float
    foreign_key_candidate: bool


class Edge(Body):
    relationship: int
    child: Id
    parent: Id
    cardinality: Literal["one_to_one", "one_to_many", "many_to_one", "many_to_many", "unknown"]
    exact: int
    orphans: int
    incomplete: int
    parent_duplicates: int
    conflicts: int
    fuzzy_candidates: int
    mismatches: int


class GroupReport(Body):
    kind: Literal["relationships"] = "relationships"
    keys: list[SuggestedKey]
    mappings: list[Mapping]
    edges: list[Edge]
    warnings: list[str]


class Predicate(Body):
    column: Name
    operator: Literal["eq", "ne", "lt", "le", "gt", "ge", "contains", "missing"]
    value: Cell = None


class StepBase(Body):
    id: Id
    after: list[Id] = Field(default_factory=list, max_length=19)


class Validate(StepBase):
    op: Literal["validate"]
    columns: Columns
    types: dict[Name, Literal["text", "number", "date", "boolean"]] = Field(
        default_factory=dict, max_length=100
    )


class Convert(StepBase):
    op: Literal["convert"]
    column: Name
    to: Literal["text", "number", "date", "boolean"]


class Normalize(StepBase):
    op: Literal["normalize"]
    columns: Columns
    method: Literal["strip", "lower", "upper", "casefold"] = "strip"


class Fill(StepBase):
    op: Literal["fill"]
    column: Name
    method: Literal["constant", "median", "mean", "mode"]
    value: Cell = None


class Duplicates(StepBase):
    op: Literal["duplicates"]
    keys: Columns
    remove: bool = False


class Entity(StepBase):
    op: Literal["match"]
    column: Name
    threshold: Threshold = 0.9


class Inspect(StepBase):
    op: Literal["anomalies", "score"]


class Rules(StepBase):
    op: Literal["rules"]
    rules: list[Rule] = Field(min_length=1, max_length=20)


class Select(StepBase):
    op: Literal["select"]
    columns: Columns


class Filter(StepBase):
    op: Literal["filter"]
    where: Predicate


class Rename(StepBase):
    op: Literal["rename"]
    column: Name
    to: Name


class Export(StepBase):
    op: Literal["export"]
    format: Literal["csv", "json", "xlsx"]


Step = Annotated[
    Validate
    | Convert
    | Normalize
    | Fill
    | Duplicates
    | Entity
    | Inspect
    | Rules
    | Select
    | Filter
    | Rename
    | Export,
    Field(discriminator="op"),
]


class Definition(Body):
    name: Name
    steps: list[Step] = Field(min_length=1, max_length=20)

    @model_validator(mode="after")
    def ordered(self):
        seen = set()
        for i, step in enumerate(self.steps):
            if step.id in seen or set(step.after) - seen or len(set(step.after)) != len(step.after):
                raise ValueError("Use distinct IDs and depend only on preceding steps")
            if step.op == "export" and i != len(self.steps) - 1:
                raise ValueError("Export must be last")
            if isinstance(step, Fill) and (step.method == "constant") != (step.value is not None):
                raise ValueError("Only constant fill requires a value")
            seen.add(step.id)
        return self


class Pipeline(Definition, Ref):
    pass


class PipelineEdit(Definition, Revision):
    pass


class Copy(Revision):
    name: Name


class Run(Revision):
    source: Ref


class ScheduleSpec(Run):
    interval_minutes: int = Field(ge=15, le=43200)


class Schedule(Ref):
    pipeline: Ref
    source: Ref
    interval_minutes: int
    next_at: str
    enabled: bool


class Approval(Revision):
    name: Name
    approve: Literal[True]
    approve_removals: bool = False


class StepResult(Body):
    id: Id
    op: str
    started_at: str
    finished_at: str
    rows_before: int
    rows_after: int
    affected: int
    findings: int
    score: float | None = None


class PipelineReport(Body):
    kind: Literal["pipeline"] = "pipeline"
    steps: list[StepResult]
    before: Quality
    after: Quality
    columns: list[str]
    removed: int
    export_format: Literal["csv", "json", "xlsx"] | None
    warnings: list[str]


class FeedbackIn(Revision):
    feedback_version: int = Field(ge=0)
    label: Literal["true_positive", "false_positive"]


class Feedback(Body):
    label: Literal["true_positive", "false_positive"]
    feedback_version: int


class DetectorEvidence(Body):
    name: str
    status: Literal["fitted", "skipped"]
    flagged: bool | None
    score: float | None
    threshold: float | None
    method: str
    feature_effects: dict[str, float]


class Option(Body):
    candidate: int
    rationale: str
    uncertainty: str


class Explanation(Body):
    source: Ref
    issue: Issue
    features: dict[str, float]
    detectors: list[DetectorEvidence]
    votes: int
    evaluated: int
    ranking: list[Option]
    uncertainty: list[str]
    feedback: Feedback | None


class Plan(Body):
    intent: Literal[
        "missing",
        "aggregate",
        "describe",
        "trend",
        "correlation",
        "violations",
        "quality",
        "orphans",
        "scatter",
        "histogram",
        "records",
    ]
    measure: Name | None = None
    group_by: Name | None = None
    aggregate: Literal["mean", "sum", "min", "max", "count"] = "count"
    filters: list[Predicate] = Field(default_factory=list, max_length=5)
    order_by: Name | None = None
    descending: bool = False
    top: int | None = Field(None, ge=1, le=1000)


class Explore(Body):
    source: Ref
    group: Ref | None = None
    question: str | None = Field(None, min_length=1, max_length=500)
    plan: Plan | None = None

    @model_validator(mode="after")
    def one_input(self):
        if (self.question is None) == (self.plan is None):
            raise ValueError("Choose a question or a structured plan")
        return self


class Chart(Body):
    type: Literal["bar", "line", "scatter", "histogram"]
    x: str
    y: str


class Answer(Body):
    kind: Literal["exploration"] = "exploration"
    plan: Plan
    columns: list[str]
    chart: Chart | None
    explanation: str
    matched: int
    warnings: list[str]


class Record(Body):
    values: dict[str, Cell]
    dataset: Id | None = None
    row_id: int | None = None
    column: str | None = None
    related_dataset: Id | None = None
    related_row: int | None = None


class Log(Body):
    at: str
    event: str
    step: int | None = None


State = Literal["queued", "running", "cancelling", "cancelled", "succeeded", "failed"]
Kind = Literal["relationships", "pipeline", "exploration"]


class Job(Ref):
    kind: Kind
    state: State
    progress: int = Field(ge=0, le=100)
    sources: list[Ref]
    pipeline: Ref | None
    group: Ref | None
    created_at: str
    started_at: str | None
    finished_at: str | None
    retry_of: Id | None
    logs: list[Log]
    error: str | None
    total: int
    result: GroupReport | PipelineReport | Answer | None
    derived: Ref | None
