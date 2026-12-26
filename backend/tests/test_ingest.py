import io

import pandas as pd
import pytest
from app.ingest import parse
from app.profile import profile
from fastapi import HTTPException


@pytest.mark.parametrize(
    "name,raw",
    [
        ("a.csv", b""),
        ("a.csv", b"x,x\n1,2"),
        ("a.csv", b"x,y\n1"),
        ("a.csv", b"x\n\xff"),
        ("a.json", b'[{"a":1},{"b":2}]'),
        ("a.json", b'[{"a":1,"a":2}]'),
        ("a.parquet", b"bad"),
        ("a.xlsx", b"bad"),
        ("x.py", b"12"),
    ],
)
def test_reject(name, raw):
    with pytest.raises(HTTPException):
        parse(name, raw)


def test_formats():
    frame = pd.DataFrame([{"id": "001", "value": 1}, {"id": "002", "value": 4}])
    buf = io.BytesIO()
    with pd.ExcelWriter(buf, engine="openpyxl") as file:
        frame.iloc[:1].to_excel(file, sheet_name="one", index=False)
        frame.to_excel(file, sheet_name="two", index=False)
    rows, sheets, sheet = parse("x.xlsx", buf.getvalue(), "two")
    assert sheets == ["one", "two"] and sheet == "two"
    assert (
        rows
        == parse("x.parquet", frame.to_parquet(index=False))[0]
        == parse("x.json", frame.to_json(orient="records").encode())[0]
    )
    cols, numeric, _ = profile(dict(enumerate(rows, 1)))
    assert cols[0]["kind"] == "identifier" and cols[1]["stats"]["mean"] == 2.5
