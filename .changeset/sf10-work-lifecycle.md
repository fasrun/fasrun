---
'@fasrun/fasrun-core-svc': patch
'@fasrun/fasrun-dev-cli': patch
'@fasrun/fasrun-node-svc': patch
'@fasrun/fasrun-portal-web': patch
'@fasrun/plugin-connect-backend': patch
'@fasrun/plugin-entry-backend': patch
'@fasrun/plugin-environment-backend': patch
'@fasrun/plugin-environment-backend-module-agy': patch
'@fasrun/plugin-environment-backend-module-claude-code': patch
'@fasrun/plugin-environment-backend-module-codex': patch
'@fasrun/plugin-environment-common': patch
'@fasrun/plugin-environment-web': patch
'@fasrun/plugin-identity-backend': patch
'@fasrun/plugin-insight-backend': patch
'@fasrun/plugin-insight-common': patch
'@fasrun/plugin-insight-node': patch
'@fasrun/plugin-insight-web': patch
'@fasrun/plugin-knowledge-backend': patch
'@fasrun/plugin-orchestration-backend': patch
'@fasrun/plugin-orchestration-common': patch
'@fasrun/plugin-orchestration-web': patch
---

工作受理和规格确认后自动调度节点，支持排队唤醒、人工介入、执行日志、验收与 GitHub 回写。节点重连时更新运行时标签和个人订阅状态，工作详情可按执行 ID 和 Trace ID 下钻到跨度、日志和审计。修正预算权限检查，迁移旧流程默认绑定，未配置 OAuth 的组织可用健康连接器验证 GitHub 账号。
