---
"@fasrun/plugin-insight-common": minor
"@fasrun/plugin-insight-node": minor
"@fasrun/plugin-insight-backend": minor
"@fasrun/test-utils": minor
---

Implement SF-9 T007: M5 usage habits & adoption (8-channel entry distribution, team/role usage intensity, 7/30-day activation retention, 5-stage conversion funnel), 5-dimension output attribution with count-only personal subscriptions (`personalSubscriptionCostUsd: null`), lightweight post-completion work feedback (`insight.work_feedback` + enum-only `work_feedback_submitted` in `insight.product_event`), and scope-isolated personal workbench B13-B15 insight APIs (`GET /api/insight/v1/me/{analytics,costs,activity}`) (`TC-INS-003`, `TC-INS-004`).
