---
'@fasrun/plugin-orchestration-common': minor
'@fasrun/plugin-orchestration-node': minor
'@fasrun/plugin-orchestration-backend': minor
---

Implement SF-9 T003 (R-orchestration-011, D-3): proactive work rules (`proactive_rule`), three-tier reception mode policies (`proactive_policy`: off/observe/auto with team<=org ceiling and org_admin confirmation + audit), observation triage closure (`proactive_observation`: convert with human auth record / ignore), pending-decision limit pause, explicit human request bypass, PostgreSQL RLS migrations, and HTTP routes wired into `fasrun-core-svc`.
