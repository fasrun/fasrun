---
'@fasrun/plugin-connect-common': minor
'@fasrun/plugin-orchestration-common': minor
'@fasrun/plugin-orchestration-node': minor
'@fasrun/plugin-orchestration-backend': minor
---

Implement SF-9 T004 (R-orchestration-012, D-4): risk-graded auto-merge engine with pure deterministic risk floor (`orchestration.risk_score@1.0.0`), non-negative AI review delta clamping (`ai_delta >= 0`, `counts_as_human_approval = false`), blocking AI review repair loop, `Fasfile` review rule matching, observation-before-auto guard, 5 unconditional mandatory manual PR guards (high-risk path, spec PR, CI config, upstream fork, multi-repo ineligible group), platform auto-approval comment renderer, PostgreSQL RLS migrations (0008/0009), and HTTP routes wired into `fasrun-core-svc`.
