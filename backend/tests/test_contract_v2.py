import json
from pathlib import Path

import pytest
from app.v2.api import create_v2
from app.v2.types import Approval, Definition, Explore, GroupSpec
from pydantic import ValidationError


def test_frozen_schema():
    app = create_v2(None)
    spec = app.openapi()
    assert spec == json.loads(Path("contracts/openapi-v2.json").read_bytes())
    operations = [op for item in spec["paths"].values() for op in item.values()]
    assert len(operations) == 28
    assert all(op["security"] == [{"HTTPBearer": []}] for op in operations)
    assert all("409" in op["responses"] for op in operations)


@pytest.mark.parametrize(
    "steps",
    [
        [{"id": "x", "op": "python", "code": "pass"}],
        [{"id": "x", "op": "score", "after": ["y"]}, {"id": "y", "op": "score", "after": ["x"]}],
        [{"id": "x", "op": "export", "format": "csv"}, {"id": "y", "op": "score"}],
        [{"id": "x", "op": "normalize", "columns": ["a"], "script": "unknown"}],
    ],
)
def test_forbidden_definitions(steps):
    with pytest.raises(ValidationError):
        Definition(name="Check", steps=steps)


def test_explicit_decisions():
    a = {"id": "a", "version": 0}
    b = {"id": "b", "version": 2}
    link = {"child": "a", "parent": "b", "child_key": ["key"], "parent_key": ["key"]}
    with pytest.raises(ValidationError):
        GroupSpec(name="Orders", sources=[a, b], relationships=[link])
    assert GroupSpec(name="Orders", sources=[a, b], relationships=[dict(link, confirmed=True)])
    with pytest.raises(ValidationError):
        Approval(version=0, name="copy", approve=False)
    with pytest.raises(ValidationError):
        Explore(source=a, question="average", plan={"intent": "describe"})
