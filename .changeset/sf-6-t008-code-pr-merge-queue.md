---
'@fasrun/test-utils': minor
'@fasrun/plugin-connect-common': minor
'@fasrun/plugin-connect-node': minor
'@fasrun/plugin-connect-backend': minor
'@fasrun/plugin-connect-backend-module-github': minor
---

Add code PR creation with E2E evidence and multi-repo `Depends-On` / merge-order tables, idempotent platform merge-queue enqueue, per-repo serialized rebase-merge with conflict repair-loop handoff, and topological `MultiRepoMergeCoordinator` without rollback on partial failure (`SF-6 T008`, `R-connect-006`).
