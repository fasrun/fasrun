---
"@fasrun/plugin-orchestration-common": patch
"@fasrun/plugin-orchestration-backend": patch
---

Enforce M1 Vitest coverage thresholds (`>= 80%` lines on application layer, `>= 90%` branches on condition expressions, plan validator, and data-flow taint engine), add optional M1 control-plane & Keycloak environment variables to the Helm chart (`deploy/helm/fasrun`), and add full dual-host control-plane end-to-end acceptance test `TC-ORCHESTRATION-010` (`SF-5 T018`).
