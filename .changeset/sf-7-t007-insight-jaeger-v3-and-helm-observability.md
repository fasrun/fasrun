---
"@fasrun/plugin-insight-common": minor
"@fasrun/plugin-insight-node": minor
"@fasrun/plugin-insight-backend": minor
"@fasrun/plugin-entry-backend": minor
---

Add PostgreSQL RLS telemetry storage tables (`insight.trace_span`, `insight.telemetry_log`, `insight.metric_sample`), pluggable Jaeger v2 `/api/v3` + VictoriaLogs adapter, permission-filtered trace/span/log/gate-metric HTTP routes (`/api/insight/v1/traces`, `/api/insight/v1/traces/:traceId`, `/api/insight/v1/metrics/gates`) with governance audit usage reconciliation, and optional ClusterIP-only Helm observability backend (`observability.enabled: false` default) (SF-7 T007, R-insight-002).
