---
"@fasrun/plugin-entry-common": minor
"@fasrun/plugin-entry-node": minor
"@fasrun/plugin-entry-backend": minor
"@fasrun/plugin-orchestration-backend": minor
"@fasrun/plugin-spec-backend": minor
"@fasrun/plugin-connect-backend": minor
"@fasrun/plugin-identity-backend": minor
---

Add cross-domain `SearchProvider` extension point (`entry.searchProviders`), PostgreSQL `pg_trgm` metadata-only search index (`entry.search_document` & `entry.user_search_history` with RLS), domain search providers (`orchestration`, `spec`, `connect`, `identity`), unified permission-filtered HTTP routes (`/api/entry/v1/search`, `/api/entry/v1/search/recent`), and MCP `entry.search` tool (SF-7 T005, R-entry-005).
