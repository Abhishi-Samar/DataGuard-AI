# Antigravity integration guide

Start from develop on feature/frontend. Own frontend/ and frontend-specific tests. Implement React, TypeScript, Vite, Tailwind, accessible UI controls, Recharts, TanStack Query and Table. Use a navy/indigo palette, teal successes and accessible dark mode. Do not edit shared schemas. Read contracts/openapi.json before writing the client. From frontend/ generate types with `npx openapi-typescript ../contracts/openapi.json -o src/api/generated.ts`. Pin the generator in your lockfile.

Base URL is http://127.0.0.1:8000 with Vite origin http://localhost:5173. Set only VITE_API_BASE_URL in build config. Ask for a personal token at runtime and keep it in memory. Send Authorization Bearer on every request except GET /health. Never embed server secrets or tokens in Vite. Download via authenticated fetch and object URLs.

All paths below are relative to /api/v1/datasets. Use the exact JSON field names in the specification.

| Action | Request | UI behavior |
| --- | --- | --- |
| List or import | GET collection, POST multipart file and optional sheet, POST /postgres with source | 201 Dataset on import. XLSX defaults to first sheet. Re-upload with a sheet name to import another. Do not set multipart Content-Type manually. |
| Inspect | GET /{id}, /{id}/analysis, /{id}/rows, /{id}/issues | Fetch analysis after import. Show real progress only where measured. Use limit and offset. Row IDs start at 1 and survive edits, filtering and sorting. |
| Configure | PUT /{id}/settings | Send version and complete settings. Weights use completeness, validity, consistency, uniqueness, accuracy_proxy, integrity. Supply partial weight overrides or defaults. |
| Decide | POST /{id}/changes | Send one version and up to 100 actions. For accept send issue_id and zero-based candidate. Merge requires explicit merge and issue_id. Reject keeps the row. Edit requires row_id, column and value including null for missing. |
| Undo | POST /{id}/history/undo, /redo or /restore under history | Send version. GET /{id}/history lists audit events. Confirm restore. DELETE /{id}?version=N permanently removes the dataset. |
| Explore ML | POST /{id}/readiness with target and task | Show limitations even if baseline is empty. Model flag rates are not precision or confidence. |
| Ask | POST /{id}/assistant | Local by default. Groq requires consent per request. |
| Download | GET /{id}/export?format=csv | Other formats are xlsx, json, report, issues, history. Pass task and target for readiness in report. |

Example transaction, where IDs and version come from the current responses

```json
{"version":0,"actions":[{"op":"edit","row_id":1,"column":"quantity","value":3}]}
```

On success invalidate rows, analysis, issues, history, readiness and list. Include version in query keys. Discard late responses for stale versions. A 409 requires fresh data and user review. Other errors use a string detail. Handle 401, 404, 413, 415, 422, 429 and 503 explicitly. Never replace errors or empty results with example metrics. Current rules use column plus min/max with numeric value, one_of with a list, before with other, equals_product with other and factor, maps_to with other and an explicit mapping, or unique.

Integration gate: run a real upload, assert the displayed evidence matches the JSON, approve one change, verify a new score and export, undo and delete. Repeat with two users and a stale tab. Attach browser traces and desktop/mobile captures to your PR into develop.
