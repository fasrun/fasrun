---
"@fasrun/plugin-orchestration-common": minor
"@fasrun/plugin-orchestration-backend": minor
---

Implement real DBOS Transact + PostgreSQL (`dbos` schema) `DurableRuntime` with three-queue execution (`work_queue`, independent `message_queue`, unlimited orchestrator workflow), deterministic step definition hashes and `<work>:<phase>:<step>:<stepDefHash>` idempotency keys with replan reuse, persistent-deadline human gates with reminder/escalation and topic isolation, and real subprocess `SIGKILL` crash-recovery verification (`SF-5 T012`).
