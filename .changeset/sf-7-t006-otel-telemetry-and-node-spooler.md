---
"@fasrun/backend-defaults": minor
"@fasrun/plugin-insight-common": minor
"@fasrun/plugin-insight-node": minor
"@fasrun/plugin-environment-backend": minor
---

Add OpenTelemetry minimal observability set (`@opentelemetry/api@1.10.0`, `FasrunTelemetryRecorder`, `fasrun.gate.wait_duration`, GenAI attributes), sanitized structured pino logger (`createSanitizedLogger`), and disk-backed `NodeTelemetrySpooler` with priority eviction (evicting debug/info first while preserving error logs and spans) replaying over the existing mTLS gRPC node stream (SF-7 T006, R-insight-001).
