"""Parse a bounded table without executing workbook code or embedded metadata."""

import csv
import io
import json
import math
import os
import re
from datetime import date, time
from decimal import Decimal
from pathlib import Path
from zipfile import ZipFile

import openpyxl
import psycopg
import pyarrow.parquet as pq
from fastapi import HTTPException
from psycopg import sql

DEFAULT_MAX_BYTES = 10 * 1024**2
MAX_ROWS, MAX_COLUMNS, MAX_CELLS = 250_000, 100, 2_000_000
MAX_EXPANDED = 32 * 1024**2
# Worksheet XML includes tags and addresses in addition to the decoded cell values.
MAX_WORKBOOK_BYTES = 96 * 1024**2
INVALID = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]")


def budget():
    return int(os.getenv("DG_MAX_BYTES", DEFAULT_MAX_BYTES))


def upload_limit_message():
    return f"File exceeds the upload limit of {budget():,} bytes. Choose a smaller file."


def require(ok, message, status=422):
    if not ok:
        raise HTTPException(status, message)


def check_dimensions(rows, columns):
    """Check data rows, excluding headers, for both streamed and pre-sized tables."""
    if columns > MAX_COLUMNS:
        raise HTTPException(413, f"Table exceeds {MAX_COLUMNS:,} columns. Select fewer columns.")
    if rows > MAX_ROWS:
        raise HTTPException(
            413, f"Table exceeds {MAX_ROWS:,} data rows. Split the table into files."
        )
    if rows * columns > MAX_CELLS:
        raise HTTPException(
            413,
            f"Table exceeds {MAX_CELLS:,} cells. With {columns:,} columns, "
            f"keep at most {MAX_CELLS // columns:,} data rows per file.",
        )


def cell(value):
    if isinstance(value, (date, time)):
        value = value.isoformat()
    if isinstance(value, Decimal) or (type(value) is int and abs(value) > 2**53 - 1):
        value = str(value)
    require(
        value is None or isinstance(value, (str, float, int)), "Only scalar values are supported"
    )
    if isinstance(value, float):
        require(math.isfinite(value) and abs(value) <= 1e30, "Number outside supported range")
    if isinstance(value, str):
        require(len(value) <= 4096 and not INVALID.search(value), "Invalid or oversized cell")
    return value


def table(header, records):
    require(header, "Supply at least one named column")
    check_dimensions(0, len(header))
    require(
        all(isinstance(c, str) and c.strip() and len(c) <= 128 and cell(c) for c in header),
        "Invalid column name",
    )
    require(len({c.strip().casefold() for c in header}) == len(header), "Duplicate column name")
    rows = []
    size = 0
    for row in records:
        require(len(row) == len(header), "Row does not match header")
        check_dimensions(len(rows) + 1, len(header))
        values = [cell(x) for x in row]
        size += sum(len(str(x).encode()) for x in values)
        require(size <= MAX_EXPANDED, "Decoded cell values exceed 32 MiB. Split the table.", 413)
        rows.append(dict(zip(header, values, strict=True)))
    require(rows, "No data rows")
    return rows


def unique_object(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), "Repeated JSON key")
    return obj


def parse(name, raw, sheet=None):
    require(0 < len(raw), "Empty file")
    require(len(raw) <= budget(), upload_limit_message(), 413)
    ext = Path(name).suffix.lower()
    require(
        ext in {".csv", ".xlsx", ".json", ".parquet"}, "Expected CSV, XLSX, JSON or Parquet", 415
    )
    require(sheet is None or ext == ".xlsx", "Sheet only applies to XLSX")
    sheets = []
    try:
        if ext == ".csv":
            reader = csv.reader(io.StringIO(raw.decode("utf-8-sig"), newline=""), strict=True)
            data = table(next(reader), reader)
        elif ext == ".json":
            records = json.loads(raw.decode("utf-8-sig"), object_pairs_hook=unique_object)
            require(
                isinstance(records, list) and records and isinstance(records[0], dict),
                "Expected a nonempty list of objects",
            )
            names = list(records[0])
            check_dimensions(len(records), len(names))
            require(
                all(isinstance(row, dict) and row.keys() == records[0].keys() for row in records),
                "Inconsistent JSON schema",
            )
            data = table(names, ([row[c] for c in names] for row in records))
        elif ext == ".xlsx":
            with ZipFile(io.BytesIO(raw)) as archive:
                require(
                    len(archive.infolist()) <= 512, "Workbook exceeds 512 archive entries.", 413
                )
                require(
                    sum(i.file_size for i in archive.infolist()) <= MAX_WORKBOOK_BYTES,
                    "Workbook expands beyond 96 MiB. Export the selected sheet as CSV.",
                    413,
                )
                require(
                    not any(
                        "vbaproject" in n.lower() or "externallinks/" in n.lower()
                        for n in archive.namelist()
                    ),
                    "Remove macros and external links first",
                )
            book = openpyxl.load_workbook(
                io.BytesIO(raw), read_only=True, data_only=False, keep_links=False
            )
            try:
                sheets = book.sheetnames
                sheet = sheet or sheets[0]
                require(sheet in sheets, "Unknown sheet")
                ws = book[sheet]
                check_dimensions((ws.max_row or 1) - 1, ws.max_column or 1)
                ws.reset_dimensions()

                def values():
                    for row in ws.iter_rows():
                        require(
                            all(x.data_type != "f" for x in row), "Convert formulas to values first"
                        )
                        yield [x.value for x in row]

                reader = values()
                header = next(reader)
                data = table(header, (r + [None] * (len(header) - len(r)) for r in reader))
            finally:
                book.close()
        else:
            source = pq.ParquetFile(
                io.BytesIO(raw),
                thrift_string_size_limit=1048576,
                thrift_container_size_limit=100000,
                arrow_extensions_enabled=False,
            )
            meta = source.metadata
            check_dimensions(meta.num_rows, meta.num_columns)
            require(
                sum(meta.row_group(i).total_byte_size for i in range(meta.num_row_groups))
                <= MAX_EXPANDED,
                "Parquet expands beyond 32 MiB. Split the table.",
                413,
            )
            names = source.schema_arrow.names
            require(len(names) == meta.num_columns, "Nested fields unsupported")
            data = table(
                names,
                (
                    [row[k] for k in names]
                    for batch in source.iter_batches(256, use_threads=False)
                    for row in batch.to_pylist()
                ),
            )
        return data, sheets, sheet
    except HTTPException:
        raise
    except UnicodeDecodeError:
        raise HTTPException(422, "Use UTF-8 encoding") from None
    except Exception:
        raise HTTPException(422, "Malformed file or unsupported cell type") from None


def read_source(owner, alias):
    try:
        src = json.loads(os.getenv("DG_SOURCES", "{}")).get(alias)
        require(src and src["owner"] == owner, "Source not found", 404)
        with psycopg.connect(src["dsn"], connect_timeout=5) as con:
            con.read_only = True
            con.execute("SET LOCAL statement_timeout = '8s'")
            query = sql.SQL("SELECT * FROM {} LIMIT %s").format(
                sql.Identifier(src["schema"], src["table"])
            )
            with con.cursor(name="dataguard_import") as cur:
                cur.execute(query, (MAX_ROWS + 1,))
                first = cur.fetchone()
                require(first is not None, "No data rows")
                from itertools import chain

                rows = table([field.name for field in cur.description], chain([first], cur))
            raw = json.dumps(rows, ensure_ascii=False).encode()
            require(len(raw) <= budget(), "Source exceeds import limit", 413)
            return raw, rows
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(503, "Source unavailable. Check server configuration.") from None
