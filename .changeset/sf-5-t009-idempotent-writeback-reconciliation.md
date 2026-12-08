---
"@fasrun/plugin-connect-common": minor
"@fasrun/plugin-connect-node": minor
"@fasrun/plugin-connect-backend": minor
"@fasrun/plugin-connect-backend-module-github": minor
---

Implement idempotent outbound writeback receipts (`connect.writeback_receipt`) with GitHub query-before-write crash-recovery fallback (hidden `<!-- fasrun-idempotency:<key> -->` markers and deterministic PR branch lookup) plus 15-minute periodic and on-demand repository reconciliation (`connect.reconciliation_cursor`) feeding the atomic webhook inbox deduplication pipeline (SF-5 T009, D-9, R-connect-003, R-connect-004).
