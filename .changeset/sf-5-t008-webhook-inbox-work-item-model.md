---
"@fasrun/plugin-connect-common": minor
"@fasrun/plugin-connect-node": minor
"@fasrun/plugin-connect-backend": minor
"@fasrun/plugin-connect-backend-module-github": minor
---

Implement the unified work item and discussion data model (`connect.webhook_inbox`, `connect.work_item`, `connect.discussion`, `connect.discussion_message` with RLS and comments), raw-body GitHub `X-Hub-Signature-256` HMAC-SHA256 verification on `fasrun-connect-svc`, atomic `ON CONFLICT DO NOTHING` inbox deduplication on `fasrun-core-svc`, `untrusted` dataRef persistence for all external bodies/comments/reviews, and normalized connect domain event dispatch (SF-5 T008, D-8, R-connect-002).
