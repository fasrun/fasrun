---
"@fasrun/plugin-spec-common": minor
"@fasrun/plugin-spec-backend": minor
---

Extend `Fasfile` schema with `pre_confirm_domains` and `security_overrides` non-loosening validation (`parseAndValidateFasfile`, `matchPreConfirmDomains`), add immutable baseline-commit `Fasfile` snapshotting (`createFasfileBaselineService`) isolating in-flight works from main-branch updates, and wire automatic domain confirmer routing into `spec.open_pr` and PR approval gates (`SF-5 T015`).
