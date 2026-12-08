---
'@fasrun/backend-defaults': patch
'@fasrun/plugin-identity-common': minor
'@fasrun/plugin-identity-backend': minor
---

Implement SF-5 T003: Keycloak OIDC/JWKS verifier (`jose@6.2.18`, MIT), RFC 8414 `/.well-known/oauth-authorization-server` metadata endpoint on `fasrun-core-svc`, emergency local platform-admin login with scrypt + AES-256-GCM encrypted TOTP MFA, and PostgreSQL RLS-enforced `team`, `member`, `team_member`, `external_account_link`, and `local_admin_account` directory models (`TC-IDENTITY-001`–`006`).
