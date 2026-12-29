/**
 * Test the browser-facing HTTP contract from Node 20+ with real data.
 * Run from this checkout after starting scripts/local.py.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const origin = "http://localhost:5173";
const base = "http://127.0.0.1:8000/api/v1/datasets";
const keyPath = join(process.argv[2] ?? join(homedir(), ".dataguard-ai"), "local.token");
const token = (await readFile(keyPath, "utf8")).trim();
const fixture = await readFile("datasets/demo.csv");
const preflight = await fetch(base, {
  method: "OPTIONS",
  headers: { Origin: origin, "Access-Control-Request-Method": "POST",
    "Access-Control-Request-Headers": "authorization,content-type" }
});
assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
let path = "";
let version = 0;
async function call(endpoint, method = "GET", data, expected = 200) {
  const headers = { Origin: origin, Authorization: "Bearer " + token };
  let body = data;
  if (data && !(data instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(data);
  }
  const response = await fetch(base + path + endpoint, { method, headers, body, redirect: "error" });
  assert.equal(response.status, expected, method + " " + endpoint + " returned " + response.status);
  assert.equal(response.headers.get("access-control-allow-origin"), origin);
  if (expected !== 204) return response.json();
}
const form = new FormData();
form.append("file", new Blob([fixture], { type: "text/csv" }), "demo.csv");
const dataset = await call("", "POST", form, 201);
path = "/" + dataset.id;
try {
  const initial = await call("/analysis");
  const { items } = await call("/issues?category=arithmetic");
  assert.equal(items.length, 1);
  const request = { version, actions: [{op:"accept", issue_id:items[0].id}] };
  ({version} = await call("/changes", "POST", request));
  await call("/changes", "POST", request, 409);
  const updated = await call("/analysis");
  const target = items[0].candidates[0].value;
  assert.equal(updated.version ?? updated.dataset.version, version);
  assert.ok(initial.quality.score < updated.quality.score);
  assert.equal((await call("/export?format=json"))[1].total, target);
  assert.equal((await call("/export?format=json&original=true"))[1].total, "155");
  const assessment = await call("/readiness", "POST", {target:"total",task:"regression"});
  assert.ok(assessment.limitations.length > 0);
  ({version} = await call("/history/undo", "POST", {version}));
  assert.equal((await call("/analysis")).quality.score, initial.quality.score);
  console.log("CORS, upload, evidence, approval, conflict, export, readiness and undo passed.");
} finally {
  await call("?version="+version,"DELETE",undefined,204);
}
