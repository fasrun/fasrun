---
'@fasrun/backend-defaults': minor
'@fasrun/test-utils': minor
---

Implement the plugin migration runner (`runMigrations`, `discoverPluginMigrations`) with PostgreSQL advisory locking, `fasrun_app` privilege grants, forward-only checksum validation, and versioned base-data sync (`<schema>.base_data_sync`), plus example base-data fixtures in `@fasrun/test-utils` and the `fasrun migrate` CLI command (SF-1 T012).
