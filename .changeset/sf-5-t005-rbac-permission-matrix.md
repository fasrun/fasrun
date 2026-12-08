---
'@fasrun/plugin-identity-common': minor
'@fasrun/plugin-identity-node': minor
'@fasrun/plugin-identity-backend': minor
---

Implement SF-5 T005: scaffold `@fasrun/plugin-identity-node` (Apache-2.0) exporting `AuthzService` & `authzServiceRef`, define all 14 built-in roles and the complete 2.17 permission matrix (35 permission points) with versioned base-data sync, add `identity.role_assignment` & `identity.permission_rule` migrations with RLS, implement hierarchical inheritance + dynamic principal domains + separation of duties + condition-expression checks + `GET /api/identity/v1/effective-permissions` (`TC-SEC-002`, `TC-IDENTITY-007`–`009`).
