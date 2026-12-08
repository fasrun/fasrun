---
"@fasrun/plugin-spec-common": minor
"@fasrun/plugin-spec-node": minor
"@fasrun/plugin-spec-backend": minor
---

Scaffold `@fasrun/plugin-spec-node` (Apache-2.0) exporting the replaceable `SpecDrafter` agent contract and `specDrafterExtensionPoint`, add `spec.{spec_layer,change_proposal,current_spec_index}` migrations with RLS and comments, register deterministic `spec.validate@1.0.0` and `spec.open_pr@1.0.0` steps into `orchestration`'s `stepCatalogExtensionPoint`, and enforce PR-review-only spec approval (`SF-5 T014`).
