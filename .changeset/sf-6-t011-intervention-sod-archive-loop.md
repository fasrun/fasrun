---
'@fasrun/plugin-entry-backend': minor
'@fasrun/plugin-orchestration-backend': minor
'@fasrun/plugin-spec-backend': minor
---

Add `spec.archive@1.0.0` deterministic archival step, register M2 runtime work-intervention and question-answer HTTP contracts in OpenAPI 3.1 (`/api/orchestration/v1/works/:id/{pause,resume,cancel,takeover,answer-question}`), and implement `ExecutionClosureCoordinator` for message-queue question resume, RBAC-audited runtime interventions, SoD code PR approval, merge execution, and automatic archival closure (`SF-6 T011`, `R-orchestration-009`).
