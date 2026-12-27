---
'@fasrun/backend-defaults': patch
'@fasrun/backend-plugin-api': patch
'@fasrun/plugin-entry-backend': patch
'@fasrun/plugin-environment-backend': patch
'@fasrun/plugin-governance-backend': patch
'@fasrun/plugin-identity-backend': patch
'@fasrun/plugin-identity-common': patch
'@fasrun/plugin-insight-backend': patch
---

隔离平台角色与租户权限，限制组织绑定凭证的作用域，校验组织状态、节点证书登记及外部请求身份。生产启动时拒绝可绕过行级安全策略的数据库角色。
