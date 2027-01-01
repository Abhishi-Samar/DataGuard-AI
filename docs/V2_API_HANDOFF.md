# Antigravity integration guide · 2.0.0

Use the merged contract revision on develop. The contract PR alone does not enable the server. Generate a distinct client from [openapi-v2.json](../contracts/openapi-v2.json) in the frontend checkout.

```sh
npx --no-install openapi-typescript ../contracts/openapi-v2.json -o src/api/generated-v2.ts
```

Prepend /api/v2 exactly once to every path below. The OpenAPI servers entry already includes it. Send Authorization Bearer from memory. Prefix cache keys with session epoch, resource ID, revision and query options. On sign-out cancel requests, polling and pending downloads and discard cached data. Do not log tokens or request bodies. On an unupgraded backend hide v2 controls and retain all v1 functionality.

## Requests

| Method and path | Purpose and successful body |
| --- | --- |
| POST /groups · GET /groups | Create Group (201) or list Page of Group |
| GET, PUT, DELETE /groups/{id} | Read Group, replace with GroupEdit or delete with ?version=N (204) |
| POST /groups/{id}/analyze | Revision to queued Job (202) |
| GET /templates | Array of reusable definitions |
| POST /pipelines · GET /pipelines | Create Pipeline (201) or list Page of Pipeline |
| GET /pipelines/{id} | Current Pipeline or historical ?version=N |
| PUT, DELETE /pipelines/{id} | PipelineEdit to new version or ?version=N to 204 |
| POST /pipelines/{id}/duplicate | Version and name to new Pipeline (201) |
| POST /pipelines/{id}/preview | Run to queued Job (202) |
| GET /pipelines/{id}/export | Required version plus format=json or python. Authenticated attachment. |
| POST /pipelines/{id}/schedules | Run plus interval_minutes (15–43200) to preview Schedule (201) |
| GET /schedules · DELETE /schedules/{id} | Page of Schedule or ?version=N to 204 |
| GET /datasets/{id}/issues/{issue}/explanation | Supply ?version=N to receive Explanation |
| PUT /datasets/{id}/issues/{issue}/feedback | Dataset version, feedback_version and label to Feedback |
| POST /explorations | Explore to queued Job (202) |
| GET /jobs · GET /jobs/{id} | Page filtered by optional pipeline_id and state, or one Job |
| GET /jobs/{id}/rows | Page of Record containing result fields or preview evidence |
| POST /jobs/{id}/cancel · POST /jobs/{id}/retry | Revision to updated Job (200) or new queued Job (202) |
| POST /jobs/{id}/approve | Approval to derived v1 Dataset (201). Use v1 export on that ID. |
| GET /jobs/{id}/export | Authenticated result rows, format=csv or json |

Every paged collection accepts offset ≥ 0 and limit 1–100, default 0 and 25. Example empty response is `{"items":[],"total":0,"offset":0,"limit":25}`. Stop when offset plus items.length reaches total. Keep current results distinct from the job history. Re-fetch on successful writes.

## Examples

Replace sample IDs with server IDs. New resource versions start at zero. A reference carries both id and version. For discovery send an empty relationships list. For validation PUT the complete group plus its version and the links a user confirmed. Example POST /groups

```json
{"name":"Orders and accounts","sources":[{"id":"orders","version":0},{"id":"accounts","version":0}],"relationships":[{"child":"orders","parent":"accounts","child_key":["region","account_id"],"parent_key":["region","account_id"],"mode":"fuzzy","threshold":0.92,"compare":[{"left":"city","right":"city"}],"confirmed":true}]}
```

POST /groups/{id}/analyze with `{"version":0}`. Use Job.sources as graph nodes and GroupReport.edges as links. Relationship is the zero-based index in the confirmed list. Keep coverage, rank and fuzzy similarity separate from probabilities. Example evidence record

```json
{"dataset":"orders","row_id":7,"column":"account_id","related_dataset":"accounts","related_row":null,"values":{"kind":"orphan","relationship":0}}
```

POST /pipelines with an ordered Definition. Supported op values are validate, convert, normalize, fill, duplicates, anomalies, match, rules, select, filter, rename, score and export. Use the discriminated schemas for their parameters. Dependencies must point backward.

```json
{"name":"Clean cities","steps":[{"id":"trim","op":"normalize","columns":["city"],"method":"strip"},{"id":"check","op":"score","after":["trim"]}]}
```

POST /pipelines/{id}/preview with `{"version":0,"source":{"id":"orders","version":0}}`. Example 202 job response

```json
{"id":"job1","version":0,"kind":"pipeline","state":"queued","progress":0,"sources":[{"id":"orders","version":0}],"pipeline":{"id":"pipe1","version":0},"group":null,"created_at":"2026-12-31T09:00:00+00:00","started_at":null,"finished_at":null,"retry_of":null,"logs":[],"error":null,"total":0,"result":null,"derived":null}
```

Poll GET /jobs/{id} every 2–5 seconds while queued, running or cancelling, and stop on succeeded, failed or cancelled. Display server progress 0–100 and sanitized logs. Use result.kind to switch between relationships, pipeline and exploration. Only a successful job has readable results. Cancel a queued or running job. Retry failed or cancelled jobs only. Send the latest job version for both. A retry creates a different job and preserves the original. Never auto-retry approval.

Render the proposed changes and quantities removed before asking for approval. POST /jobs/{id}/approve with `{"version":4,"name":"Reviewed orders","approve":true,"approve_removals":false}` using the actual current job version. Require explicit removal consent for a reduced row count. Use the returned Dataset.id for v1 editing, undo and downloads. Never replace the original ID.

For an explanation use the stable v1 issue ID and dataset revision, then render the original certainty, statistical evidence, detector flags, abstentions, rationale and limitations. The ranked option's candidate index maps back to v1's candidates array. PUT feedback with `{"version":0,"feedback_version":0,"label":"false_positive"}` returns `{"label":"false_positive","feedback_version":1}` on first submission. Use true_positive or false_positive. Feedback does not apply an edit.

POST /explorations accepts exactly one input mode.

```json
{"source":{"id":"orders","version":0},"question":"What is the average revenue by city?"}
```

```json
{"source":{"id":"orders","version":0},"plan":{"intent":"aggregate","measure":"revenue","group_by":"city","aggregate":"mean","filters":[{"column":"revenue","operator":"gt","value":0}],"descending":true,"top":5}}
```

Use a group reference for orphan queries. Table fields live under Record.values. For example, two revenues 10 and 20 in city A give `{"values":{"city":"A","mean":15.0}}` with chart `{"type":"bar","x":"city","y":"mean"}`. Bind only fields returned by the server. Omit the chart on a null specification. No arbitrary code, provider keys or URLs in a chart.

## Recovery and privacy

Errors have a string detail, for example `{"detail":"Stale version. Refresh and review."}`. On 401 reopen the token gate. On 404 clear the unavailable resource. On 409 discard obsolete decisions and reload before resubmitting. On 400 or 422 correct the request, on 413 reduce input size and on 429 back off. For 500 or 503 show a service error. A failed asynchronous job returns HTTP 200 on polling and a safe error string. Keep prior results labeled by revision. Render an empty table when total is zero. Do not substitute example data or expose questions to external providers. See [acceptance criteria](V2_SPEC.md).

## Client integration findings · 1 January 2027

The candidate uses both approved JSON documents unchanged. The transport now exposes `Content-Disposition` to allowed browser origins for v1 and v2 downloads. Existing clients can continue using their fallback filenames. There are no new request fields, response fields, status codes or migration requirements in the integration fixes.

- Filter relationship evidence on `values.kind`. Use `fuzzy_candidate` for approximate suggestions and `orphan` for missing exact references. A child can have both findings. Keep the selected group version and its source revisions with the job.
- Block preview and scheduling while a pipeline has unsaved edits. Display the actual preview rows and per-step counts. Changing the source invalidates the approval context. Require deliberate approval of the reviewed job, including any removals.
- Keep explanation feedback separate from v1 decisions. After a review, undo or redo, reload the revision before asking a new question. Treat votes as uncalibrated observations.
- Use supported prompts such as `Which columns have missing values?` and `What is the average revenue by city?`. Keep history scoped to the dataset revision. Supply an approved group reference for orphan analysis. Use an exact, unique parent for joined aggregates. Label a chart based on one page as such. Use the job export for the bounded result set.
- Reset page state, polling and pending downloads on owner change. Stop polling deleted jobs. Render empty or rejected results without synthesizing records. The [release walkthrough](RELEASE_2.0.md) gives expected values and reproducible checks.
