"""Deliver the reviewed table, read-only summaries and escaped analytical reports."""

import csv
import io
import json
import os
import re
from html import escape

import httpx
from fastapi import HTTPException, Response
from openpyxl import Workbook

from .ingest import require


def safe(value):
    if isinstance(value, str) and (
        value.lstrip().startswith(("=", "+", "-", "@", "＝", "＋", "－", "＠"))
        or value.startswith(("\r", "\t", "\n"))
    ):
        return "'" + value
    return value


def attachment(data, kind):
    mime = {
        "json": "application/json",
        "csv": "text/csv",
        "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "html": "text/html",
    }
    return Response(
        data,
        media_type=mime[kind],
        headers={
            "Content-Disposition": f'attachment; filename="dataguard.{kind}"',
            "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        },
    )


def download(data, fmt):
    if fmt == "json":
        return attachment(json.dumps(data, ensure_ascii=False, allow_nan=False), "json")
    table = iter(data)
    headers = list(data[0])

    def output():
        yield list(map(safe, headers))
        for r in table:
            yield [safe(r[c]) for c in headers]

    if fmt == "csv":
        buf = io.StringIO(newline="")
        csv.writer(buf, quoting=csv.QUOTE_ALL).writerows(output())
        return attachment(buf.getvalue().encode("utf-8-sig"), "csv")
    book = Workbook(write_only=True)
    ws = book.create_sheet("Reviewed")
    for r in output():
        ws.append(r)
    buf = io.BytesIO()
    book.save(buf)
    return attachment(buf.getvalue(), "xlsx")


def report(a, issues, history, readiness):
    d = a["dataset"]

    def esc(x):
        return escape(str(x))

    def grid(header, rows):
        return (
            "<table><thead><tr>"
            + "".join(f"<th>{esc(c)}</th>" for c in header)
            + "</tr></thead><tbody>"
            + "".join("<tr>" + "".join(f"<td>{esc(x)}</td>" for x in row) + "</tr>" for row in rows)
            + "</tbody></table>"
        )

    def details(title, body):
        return (
            f"<h2>{esc(title)}</h2><pre>"
            + esc(json.dumps(body, indent=2, ensure_ascii=False))
            + "</pre>"
        )

    html = """<!doctype html><html lang="en"><meta charset="utf-8"><title>DataGuard AI quality report</title>
<style>body{margin:4% auto;padding:0 2%;max-width:960px;font:16px/1.5 system-ui;color:#17234b}
h1{border-top:5px solid #4f46e5;padding-top:20px}h2{margin-top:32px}table{width:100%;border-collapse:collapse}
th,td{padding:8px;text-align:left;border-bottom:1px solid #ddd;overflow-wrap:anywhere}th{background:#eef2ff}pre{white-space:pre-wrap;overflow-wrap:anywhere}strong{color:#115e59}</style>"""
    html += f"<h1>{esc(d['name'])}</h1><p>Revision {d['version']} · {d['rows']} rows · {a['issue_count']} active findings · {a['rejected_count']} dismissed</p>"
    html += f"<h2>Quality</h2><strong>{a['original_quality']['score']:.2f} → {a['quality']['score']:.2f} / 100</strong><p>Observable quality indicators cannot establish factual accuracy. Dismissals do not improve the score.</p>"
    html += grid(
        ["Dimension", "Weight", "Original", "Current", "Points lost"],
        [
            (
                k,
                a["quality"]["weights"][k],
                round(a["original_quality"]["dimensions"][k], 2),
                round(v, 2),
                round(a["quality"]["penalties"][k], 2),
            )
            for k, v in a["quality"]["dimensions"].items()
        ],
    )
    html += "<h2>Profile</h2>" + grid(
        ["Field", "Inferred role", "Missing", "Distinct"],
        [(c["name"], c["kind"], c["missing"], c["distinct"]) for c in a["profile"]],
    )
    html += details("Detector diagnostics", a["models"])
    if readiness:
        html += details("ML readiness", readiness)
    html += "<h2>Review queue</h2>" + grid(
        ["Row", "Field", "Category", "Status", "Explanation"],
        [
            (
                i["row_id"],
                i["column"] or "Row",
                i["category"],
                "Rejected" if i["rejected"] else i["certainty"],
                i["explanation"],
            )
            for i in issues
        ],
    )
    html += details("Change history", history)
    return attachment(html + "</html>", "html")


def answer(a, issues, body):
    q = body.question.casefold()
    summary = {k: a[k] for k in ("missing", "duplicates", "categories", "issue_count")}
    summary["score"] = a["quality"]["score"]
    message = f"Quality {summary['score']:.2f}/100. There are {a['issue_count']} active findings, {a['missing']} missing cells and {a['duplicates']} duplicate rows."
    sources = ["analysis.quality", "analysis.categories"]
    intent = "Summarize the leading data quality concerns."
    if "miss" in q or "imput" in q:
        message += " Compare masked MAE for estimates. Keep genuinely unknown values missing and fit imputers within training folds."
        intent = "Describe cautious missing value treatment."
    elif "model" in q or "train" in q:
        message += " Check identifiers, leakage, duplicate groups and class balance in the readiness assessment."
        intent = "Suggest preprocessing checks."
    elif match := re.search(r"row\s*#?(\d+)", q):
        selected = [i for i in issues if str(i["row_id"]) == match[1] and not i["rejected"]]
        message += (
            " " + " ".join(i["explanation"] for i in selected[:5])
            if selected
            else " No active finding for that row."
        )
        sources.append("issues")
    elif a["categories"]:
        message += (
            " Most frequent concern is " + max(a["categories"], key=a["categories"].get) + "."
        )
    if body.provider == "groq":
        require(body.consent, "Explicit per-request consent required")
        key, model = os.getenv("GROQ_API_KEY"), os.getenv("DG_GROQ_MODEL")
        require(key and model, "External provider is disabled", 503)
        # Only an allow-listed task and server-derived numeric summaries leave this process.
        payload = {
            "model": model,
            "messages": [
                {
                    "role": "system",
                    "content": "Explain only these aggregate measurements. Never prescribe specific corrected values. Mention uncertainty.",
                },
                {"role": "user", "content": intent + " " + json.dumps(summary)},
            ],
            "temperature": 0,
            "max_tokens": 300,
        }
        try:
            result = httpx.post(
                "https://api.groq.com/openai/v1/chat/completions",
                json=payload,
                headers={"Authorization": f"Bearer {key}"},
                timeout=15,
            )
            result.raise_for_status()
            message = result.json()["choices"][0]["message"]["content"]
            if not isinstance(message, str) or not message.strip():
                raise ValueError
        except (httpx.HTTPError, ValueError, KeyError, TypeError, IndexError):
            raise HTTPException(503, "External provider unavailable") from None
    return dict(
        provider=body.provider, answer=message, sources=sources, version=a["dataset"]["version"]
    )
