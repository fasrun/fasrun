---
"@fasrun/plugin-orchestration-common": minor
"@fasrun/plugin-orchestration-backend": minor
---

Implement the orchestration core schema (`orchestration.work`, `work_discussion_link`, append-only `control_flow_version` and `data_object` with `BEFORE UPDATE OR DELETE` triggers and RLS, and `step_run`), two-layer work intake (`createWorkIntakeService`), two-phase control flow with physical isolation of untrusted inputs from the planner (`createTwoPhaseController`), replan-limit escalation to `needs_human`, late message forwarding, and the data-flow label/taint/exclusion engine (`createDataFlowEngine`) (SF-5 T011, D-12, R-orchestration-001, R-orchestration-004, R-orchestration-005).
