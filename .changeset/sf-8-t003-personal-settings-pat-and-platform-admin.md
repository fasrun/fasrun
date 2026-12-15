---
'@fasrun/plugin-identity-common': minor
'@fasrun/plugin-identity-node': minor
'@fasrun/plugin-identity-backend': minor
---

Implement SF-8 T003 (`R-identity-008`, `R-identity-009`, `D-3`): B19 four-tab personal settings APIs, <= 90-day SHA-256 hashed personal access tokens (PAT) with one-time CLI usage hints, interactive session logout isolated from PAT/authorized OAuth clients, platform-level (`platformLevel: true`) tables and `migration-check` guard preventing `org_id` RLS bypass, organization provisioning with initial budget cap & platform audit chain, mandatory data retention floors, staging acceptance gate for minor/major releases, WAL backup health alerts, and strict platform_admin/operator/org_admin role isolation.
