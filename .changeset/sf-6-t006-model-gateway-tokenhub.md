---
"@fasrun/test-utils": minor
"@fasrun/plugin-connect-common": minor
"@fasrun/plugin-connect-node": minor
"@fasrun/plugin-connect-backend": minor
---

Add SF-6 T006 `ModelGatewayHttpStub` loopback TokenHub simulator, `ModelGatewayService` contracts, `connect.model_call_record` (`mcr_`) PostgreSQL schema/RLS migration, `ModelCallRepository`, and zero-DB gateway-side `createTokenHubAdapter` enforcing provider allowlists, content-exclusion blocks, model-scoped short-lived key issuance, guaranteed revocation on finish/cancel, and usage writeback (`TC-CONNECT-010`, `TC-CONNECT-011`).
