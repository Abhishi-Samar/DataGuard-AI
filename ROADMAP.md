# Delivery roadmap

- [x] Establish project boundaries, v1 contract, SQL migration and frontend handoff.
- [x] Validate bounded ingestion, profile inference, anomaly statistics and record linkage.
- [x] Support 5 MiB uploads across all four file formats and distinguish byte, row, cell and expansion limits.
- [x] Train and compare statistical, classical and neural detectors. Document dataset rights and holdouts.
- [x] Implement reviewed corrections, history, configurable scoring and readiness.
- [x] Connect authenticated API, source imports, reports, exports and local assistant.
- [x] Test clean installs, migrations, performance, isolation, CI and deployment configuration.
- [x] Integrate v1 frontend and check sign-in, upload, review and undo in Chromium against the v2 server.
- [x] Approve the additive 2.0.0 contract in PR #4.
- [x] Implement relationships, preview pipelines, issue explanations and local analytical queries in PR #5.
- [x] Verify database upgrades, durable jobs and concurrency. Publish the reproducible evaluation and loopback demo.
- [ ] Review backend PR #5 and integrate after approval.
- [ ] Antigravity implements the v2 screens using [the handoff](docs/V2_API_HANDOFF.md). Exercise every v2 screen against authenticated real responses, including error and empty states, at desktop and mobile widths.
- [ ] Validate on independently labeled data, especially plausible substitutions and identity matches. Measure worker memory on deployment hardware before considering higher limits.
- [ ] Complete privacy review, backup restore and release checks before deployment.
