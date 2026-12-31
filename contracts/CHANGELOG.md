# API history

2026-12-26 • v1.0.0 • Initial coordinated contract. All 16 operations are described by openapi.json. Version-checked mutations, opaque bearer authentication and stable row identifiers are required.

2026-12-31 • v2.0.0 proposal • Separate /api/v2 server, 28 new operations in openapi-v2.json. No v1 schema changes. See docs/V2_API_HANDOFF.md.

2027-01-01 • v1.1.0 auth addition (feature/auth) • Added POST /api/v1/auth/signup, POST /api/v1/auth/login, POST /api/v1/auth/logout, and GET /api/v1/auth/me with scrypt password hashing, expiring opaque sessions, and migration 0003. Existing static owner tokens remain supported.
