---
"@fasrun/plugin-orchestration-backend": minor
---

Implement the five deterministic pre-execution control-flow plan validations (`validatePlan`: structure/DAG/ancestor input typing, permission/excluded dataScope, worst-case budget with `1 + maxRetries`, execution-phase bidirectional spec task coverage, and human gate role/timeout verification), the gated reference interpreter (`executeValidatedPlan`), and `fast-check@4.11.0` property-based tests (SF-5 T010, D-11, R-orchestration-003, TC-CF-006, TC-CF-007).
