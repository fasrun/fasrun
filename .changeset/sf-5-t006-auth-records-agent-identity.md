---
"@fasrun/plugin-identity-common": minor
"@fasrun/plugin-identity-node": minor
"@fasrun/plugin-identity-backend": minor
---

Implement append-only immutable authorization records (`identity.authorization_record` and `identity.authorization_revocation` with `BEFORE UPDATE OR DELETE` PostgreSQL triggers and RLS), instant revocation checkpoints integrated into `AuthzService`, and short-lived HS256 per-execution Agent identity tokens (`identity.agent_identity`) enforcing strict 3-way permission intersection minus approval/merge permissions (SF-5 T006, D-5, D-6, R-identity-004, R-identity-005).
