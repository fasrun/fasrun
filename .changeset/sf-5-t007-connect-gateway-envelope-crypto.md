---
"@fasrun/plugin-connect-common": minor
"@fasrun/plugin-connect-node": minor
"@fasrun/plugin-connect-backend": minor
"@fasrun/plugin-connect-backend-module-github": minor
---

Implement external system integration registration, local AES-256-GCM envelope credential encryption with multi-key rotation, and the dual-host gateway/store split (`connectPlugin` on `fasrun-connect-svc` with zero database dependency and `connectStorePlugin` on `fasrun-core-svc` persisting opaque ciphertext envelopes in `connect.external_integration` and `connect.integration_secret`), plus scaffold `@fasrun/plugin-connect-node` and `@fasrun/plugin-connect-backend-module-github` (SF-5 T007, D-7, R-connect-001).
