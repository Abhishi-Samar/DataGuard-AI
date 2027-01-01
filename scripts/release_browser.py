"""Exercise a local production frontend against a temporary API. No external data."""

import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import time
from contextlib import ExitStack
from pathlib import Path
from urllib.request import ProxyHandler, build_opener

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DESKTOP = os.getenv("DG_DESKTOP_TEST") == "1"
BASE = "http://127.0.0.1:5173" if DESKTOP else "http://127.0.0.1:8000"
UI = "http://localhost:5173" if DESKTOP else "http://127.0.0.1:5173"


def stop(proc):
    proc.terminate()
    try:
        proc.wait(timeout=8)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait()


def start(stack, cmd, folder, url, env):
    proc = subprocess.Popen(cmd, cwd=folder, env=env, stdout=subprocess.DEVNULL)
    stack.callback(stop, proc)
    for _ in range(180):
        if proc.poll() is not None:
            raise RuntimeError("Local service exited before readiness")
        try:
            with build_opener(ProxyHandler({})).open(url, timeout=1) as response:
                if response.status == 200:
                    return
        except OSError:
            time.sleep(0.25)
    raise RuntimeError("Local startup timed out")


def exercise(page, token, other):
    errors = []
    failures = []
    violations = []
    blocked = []

    def observe(r):
        if r.status >= 400 and r.url.startswith((BASE, UI)):
            failures.append((r.request.method, r.url.split("?")[0].split("/api/")[-1], r.status))

    def restrict(route):
        if route.request.url.startswith((BASE + "/", UI + "/", "blob:", "data:")):
            route.continue_()
        else:
            blocked.append(route.request.resource_type)
            route.abort()

    page.route("**/*", restrict)
    if axe := os.getenv("DG_AXE"):
        page.add_init_script(path=axe)
    page.set_default_timeout(12000)
    page.on("pageerror", lambda e: errors.append(str(e)[:100]))
    page.on("response", observe)

    def btn(name):
        return page.get_by_role("button", name=name, exact=True).first

    def click(name):
        btn(name).click()

    def link(path):
        page.locator(f'a[href="{path}"]:visible').first.click()

    def call(suffix, action, method="POST", expected=200):
        with page.expect_response(
            lambda r: r.url.split("?")[0].endswith(suffix) and r.request.method == method
        ) as info:
            action()
        res = info.value
        assert res.status == expected, (suffix, res.status)
        return res.json()

    def fetch(path):
        r = page.request.get(BASE + "/api/" + path, headers={"Authorization": "Bearer " + token})
        assert r.ok, (path, r.status)
        return r.json()

    def shown(text):
        page.get_by_text(text, exact=False).first.wait_for()

    def audit(name):
        for width in (390, 1366):
            page.set_viewport_size(dict(width=width, height=850))
            page.wait_for_timeout(450)
            overflow = page.evaluate("document.documentElement.scrollWidth-innerWidth")
            print(name, width, "overflow", overflow)
            if overflow > 1:
                violations.append((name, width, "overflow", overflow))
            if width == 390 and name == "pipelines":
                steps = page.get_by_role("region", name="Pipeline step results")
                steps.focus()
                steps.press("ArrowRight")
                page.wait_for_function(
                    """() => document.activeElement?.getAttribute('aria-label') === 'Pipeline step results'
                    && document.activeElement.scrollLeft > 0"""
                )
                steps.press("Home")
            if axe:
                result = page.evaluate(
                    """async()=> (await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>[v.id,v.nodes.length,v.nodes.map(m=>[m.html.slice(0,145),m.failureSummary?.slice(0,160)])])"""
                )
                print(name, width, "axe", [(v[0], v[1]) for v in result])
                if os.getenv("DG_AUDIT"):
                    Path(os.environ["DG_AUDIT"], f"{name}-{width}.json").write_text(
                        json.dumps(result), encoding="utf-8"
                    )
                violations.extend((name, width, v) for v in result)

    def login(key):
        page.get_by_placeholder("Paste your opaque owner token").fill(key)
        click("Verify & connect")
        page.get_by_placeholder("Paste your opaque owner token").wait_for(state="hidden")

    def upload(name):
        click("Import dataset")
        page.locator("input[type=file]").first.set_input_files(
            ROOT / "datasets" / "v2" / (name + ".csv")
        )
        ds = call("/api/v1/datasets", lambda: click("Upload & profile"), expected=201)
        page.wait_for_url("**/datasets/" + ds["id"])
        shown("Observable Quality Score")
        return ds["id"]

    try:
        if DESKTOP:
            response = page.goto(UI + "/")
            assert response.headers["x-dataguard-app"] == "desktop"
            shown("API Online")
            page.reload()
            shown("API Online")
            print("localhost home and reload ready")
        page.goto(UI + "/dashboard")
        click("Enter bearer token")
        login(token)
        accounts = upload("accounts")
        link("/dashboard")
        orders = upload("orders")
        src = "v1/datasets/" + orders
        export = "/export?format=json"
        before = fetch(src + export)
        assert len(before) == 10
        print("uploads ok")
        link("/relationships")
        click("New dataset group")
        assert page.locator("#dg-group-name").evaluate("(el) => document.activeElement === el")
        page.keyboard.press("Shift+Tab")
        assert page.get_by_role("dialog").evaluate("(el) => el.contains(document.activeElement)")
        page.keyboard.press("Escape")
        page.get_by_role("dialog").wait_for(state="hidden")
        click("New dataset group")
        page.locator("#dg-group-name").fill("Regional accounts")
        for name in ["orders.csv", "accounts.csv"]:
            page.get_by_role("dialog").locator("label").filter(has_text=name).locator(
                "input"
            ).check()
        group = call("/groups", lambda: click("Create group"), expected=201)
        for side, ref in (("Child", orders), ("Parent", accounts)):
            page.get_by_label(side + " dataset", exact=True).select_option(ref)
            page.get_by_label(side + " key columns").fill("region,account_id")
        page.get_by_label("Match mode").select_option("fuzzy")
        slider = page.locator("input[type=range]").first
        slider.press("Home")
        for _ in range(30):
            slider.press("ArrowRight")
        page.get_by_label(re.compile("I confirm this relationship")).check()
        updated = call("/groups/" + group["id"], lambda: click("Save confirmed link"), "PUT")
        assert updated["version"] == 1 and updated["relationships"][0]["threshold"] == 0.8
        task = call("/analyze", lambda: click("Run validation"), expected=202)
        shown("Validation Evidence (")
        job = fetch("v2/jobs/" + task["id"])
        edge = job["result"]["edges"][0]
        assert edge["orphans"] == 1 and edge["exact"] == 8 and edge["fuzzy_candidates"] == 1
        shown("orphans: 1")
        select = page.get_by_label("Filter evidence type")
        select.select_option(label="Fuzzy candidates")
        page.wait_for_timeout(300)
        page.locator("tr").filter(has_text="fuzzy_candidate").first.wait_for()
        select.select_option(label="Orphans")
        orphan = page.locator("tr").filter(has_text="kind: orphan").first
        assert "5" in orphan.inner_text()
        print("group validated")
        audit("relationships")
        link("/pipelines")
        page.get_by_label("Input dataset").select_option(orders)
        click("Review repeated orders")
        page.get_by_label("Pipeline name").fill("Unique orders")
        page.get_by_label(re.compile("Remove duplicate rows")).check()
        pipe = call("/pipelines", lambda: click("Save"), expected=201)
        preview = call("/preview", lambda: click("Dry-run preview"), expected=202)
        shown("Dry-Run Preview Comparison")
        assert fetch(src + export) == before
        assert fetch("v2/jobs/" + preview["id"])["result"]["removed"] == 1
        page.get_by_label("Pipeline name").fill("Changed local draft")
        assert btn("Dry-run preview").is_disabled()
        assert btn("Add schedule").is_disabled()
        assert not btn("Approve as new dataset").is_visible()
        page.get_by_label("Pipeline name").fill(pipe["name"])
        shown("remove_duplicate")
        audit("pipelines")
        click("Approve as new dataset")
        page.get_by_label("New derived dataset name").fill("Reviewed orders")
        assert btn("Create derived dataset").is_disabled()
        page.get_by_label(re.compile("I explicitly approve")).check()
        derived = call("/approve", lambda: click("Create derived dataset"), expected=201)
        assert derived["rows"] == 9 and derived["id"] != orders
        page.wait_for_url("**/datasets/" + derived["id"])
        shown("Observable Quality Score")
        path = "/datasets/" + derived["id"]
        api = "v1" + path
        clean = fetch(api + export)
        assert len(clean) == 9 and clean[1]["total"] == "23"
        print("approved copy preserved source")
        link(path + "/review")
        page.get_by_label("Filter category").select_option("arithmetic")
        shown("expected: 20")
        exp = call("/explanation", lambda: click("Explain & feedback"), "GET")
        assert exp["issue"]["evidence"]["expected"] == 20
        shown("True positive")
        audit("explanation")
        fb = call("/feedback", lambda: click("True positive"), "PUT")
        assert fb["label"] == "true_positive"
        click("Close explanation drawer")
        assert fetch(api + export) == clean
        change = call("/changes", lambda: click("Apply"))
        assert change["version"] == 1 and fetch(api + export)[1]["total"] == 20
        link(path + "/history")
        call("/history/undo", lambda: click("Undo"))
        assert fetch(api + export) == clean
        call("/history/redo", lambda: click("Redo"))
        assert fetch(api + export)[1]["total"] == 20
        assert fetch(api + export + "&original=true") == clean
        print("feedback, apply, undo and redo ok")
        link("/assistant")
        page.locator("#dg-exp-ds").select_option(derived["id"])
        for label in [
            "Compare quality before and after cleaning.",
            "Which records violate quality rules?",
            "Identify correlations between numerical variables.",
            "Which columns have missing values?",
        ]:
            test = call("/explorations", lambda label=label: click(label), expected=202)
            shown("results before display limits.")
            assert fetch("v2/jobs/" + test["id"])["state"] == "succeeded"
            link("/dashboard")
            link("/assistant")
            page.locator("#dg-exp-ds").select_option(derived["id"])
        print("All four assistant presets completed")
        page.get_by_label("Exploration question").fill("What is the average revenue by city?")
        q = call("/explorations", lambda: click("Run"), expected=202)
        page.locator("tr").filter(has_text="North").first.wait_for()
        assert q["sources"][0]["version"] == 3
        result = fetch("v2/jobs/" + q["id"] + "/export?format=json")
        assert next(r["mean"] for r in result if r["city"] == "North") == 40
        with page.expect_download() as download:
            click("JSON")
        assert json.loads(download.value.path().read_bytes()) == result
        print("Mean revenue and downloaded results agree")
        audit("exploration")
        page.locator("#dg-exp-ds").select_option(orders)
        page.locator("#dg-exp-grp").select_option(group["id"])
        page.get_by_label("Exploration question").fill(
            "Which dataset relationships contain orphan records?"
        )
        o = call("/explorations", lambda: click("Run"), expected=202)
        page.locator("tbody tr").filter(has_text="region, account_id").first.wait_for()
        assert fetch("v2/jobs/" + o["id"] + "/rows")["items"][0]["row_id"] == 5
        assert fetch(src + export) == before
        page.set_viewport_size({"width": 390, "height": 840})
        click("Open navigation menu")
        page.locator('a[href="/history"]:visible').first.click()
        shown("Background Jobs")
        page.set_viewport_size({"width": 1366, "height": 850})
        link("/assistant")
        page.locator("#dg-exp-ds").select_option(orders)
        page.get_by_label("Exploration question").fill("describe revenue")
        call("/explorations", lambda: click("Run"), expected=202)
        shown("results before display limits.")
        page.get_by_label("Exploration question").fill("private draft 196")
        click("Manage bearer token")
        login(other)
        shown("Conversation (0)")
        leak = (
            "private draft 196" in page.locator("body").inner_text()
            or "orders.csv" in page.locator("body").inner_text()
            or page.get_by_label("Exploration question").input_value() == "private draft 196"
        )
        assert not leak, "Prior session state survived token switch"
        denied = page.request.get(
            BASE + "/api/v2/jobs/" + q["id"], headers={"Authorization": "Bearer " + other}
        )
        assert denied.status == 404
        print("Old draft and query cleared, cross-owner read denied")
        print("browser errors", errors, failures, blocked, "violations", len(violations))
        assert not errors and not failures and not blocked and not violations
    except Exception:
        print("errors", errors, failures, blocked)
        print("Stopped at", page.url.split("?")[0])
        raise


def main():
    if not __debug__:
        raise SystemExit("Enable assertions")
    for port in (5173,) if DESKTOP else (5173, 8000):
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", port))
    python = os.environ.get("DG_TEST_PYTHON", sys.executable)
    env = {k: v for k, v in os.environ.items() if not k.startswith(("DG_", "GROQ_", "VITE_"))}
    env.update(
        DG_RPM="900",
        PYTHONPATH=str(ROOT / "backend"),
        OMP_NUM_THREADS="1",
        OPENBLAS_NUM_THREADS="1",
    )
    with tempfile.TemporaryDirectory(prefix="dg-ui-") as tmp, ExitStack() as stack:
        folder = Path(tmp)
        command = [python, "scripts/local.py", "--private-dir", tmp]
        if DESKTOP:
            command.append("--app")
        start(stack, command, ROOT, BASE + "/health", env)
        env["DG_DATABASE_URL"] = "sqlite:///" + (folder / "local.sqlite").as_posix()
        other = subprocess.check_output(
            [
                python,
                "-c",
                "from app.service import issue_key; from app.db import engine; print(issue_key(engine(),'other'))",
            ],
            env=env,
            cwd=ROOT,
            text=True,
        ).strip()
        if not DESKTOP:
            start(
                stack,
                [
                    "node",
                    "node_modules/vite/bin/vite.js",
                    "preview",
                    "--host",
                    "127.0.0.1",
                    "--strictPort",
                ],
                ROOT / "frontend",
                UI,
                env,
            )
        f = stack.enter_context(sync_playwright())
        browser = f.chromium.launch(executable_path=os.getenv("DG_BROWSER"), args=["--disable-gpu"])
        stack.callback(browser.close)
        page = browser.new_page(viewport={"width": 1366, "height": 850})
        exercise(page, (folder / "local.token").read_text().strip(), other)


if __name__ == "__main__":
    main()
