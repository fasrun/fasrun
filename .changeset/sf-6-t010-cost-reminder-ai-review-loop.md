---
'@fasrun/plugin-orchestration-common': minor
'@fasrun/plugin-orchestration-node': minor
'@fasrun/plugin-orchestration-backend': minor
---

Emit non-blocking `orchestration.work.cost_estimated` reminders after the five execution-plan validations pass, register replaceable `review.ai_review@1.0.0` (COMMENT-only, never counting toward human approvals) with `Fasfile.review_rules` matching, and orchestrate the check pipeline + executor-chain repair loop (`SF-6 T010`, `R-orchestration-008`).
