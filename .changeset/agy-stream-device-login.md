---
'@fasrun/plugin-environment-backend-module-agy': patch
'@fasrun/plugin-environment-backend-module-codex': patch
'@fasrun/plugin-environment-backend': patch
'@fasrun/plugin-environment-common': patch
'@fasrun/plugin-identity-backend': patch
---

兼容 agy 1.6.4 的沙箱启动和流式响应，隔离 MCP 凭据，区分工作流模型来源，并修复 OIDC 设备登录后的授权判断。保留 Codex 推理强度的兼容参数。
