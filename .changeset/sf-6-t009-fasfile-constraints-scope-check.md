---
'@fasrun/plugin-spec-common': minor
'@fasrun/plugin-spec-backend': minor
---

Extend `FasfileSchema` with `forbidden_paths` and `review_rules`, add `buildFasfileConstraintsSummary` / `matchFasfileReviewRules` / `readSharedFilesFromConfig`, expose `buildWorkExecutionConstraints` on `FasfileBaselineService`, and register deterministic system step `spec.check_execution_scope@1.0.0` (`SF-6 T009`, `R-spec-008`).
