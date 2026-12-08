---
"@fasrun/plugin-orchestration-common": minor
"@fasrun/plugin-orchestration-backend": minor
---

Add `orchestration.plan_cache` (`plc_`) schema and migrations with RLS and comments, plan cache service keyed by `(workflowVersion, specStructureHash, envTemplateVersion, policyVersion)`, system-step determinism conformance harness, full deterministic replay engine (`replayMode: true` with zero external side effects and agent output reuse), and version-pinned draining step executor (`SF-5 T013`).
