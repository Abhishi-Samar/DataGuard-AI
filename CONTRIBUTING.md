# Working together

- main holds releases. develop is the integration base. Use feature/ai-backend for Python, training, schema and deployment, and feature/frontend for Antigravity UI and browser tests. Submit reviewable PRs into develop. Never force push shared branches.
- Backend maintains ROADMAP.md and STATUS.md. Coordinate contract changes with Antigravity in a PR before switching consumers. Add a dated note in contracts/CHANGELOG.md, regenerate the schema, provide migration examples and retain v1 for breaking changes.
- Run `ruff check backend scripts training`, `python scripts/contract.py --check`, `alembic check` after upgrade and `python -m pytest` for runtime changes. Frontend PRs should include lint, typecheck, production build and browser evidence. Use fixtures only in tests.
- Never commit private data, tokens, local databases or fitted model files. Include dataset rights, split strategy, seeds and measured results with training changes.
