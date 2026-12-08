---
"@fasrun/plugin-entry-common": minor
"@fasrun/plugin-entry-node": minor
"@fasrun/plugin-entry-backend": minor
---

Scaffold `@fasrun/plugin-entry-node` (Apache-2.0) exporting `httpContractExtensionPoint` and `mcpToolExtensionPoint`, add Zod-backed resourceful HTTP contracts across `identity`, `connect`, `orchestration`, `spec`, and `entry` with mandatory startup permission & risk checks, unified 401/403/cross-org isolation, RFC 9457 Problem Details, `Idempotency-Key`, `ETag`/`If-Match`, cursor pagination, and OpenAPI 3.1.0 aggregation at `GET /api/entry/v1/openapi.json` (`SF-5 T016`).
