---
'@fasrun/backend-defaults': patch
'@fasrun/plugin-identity-backend': patch
'@fasrun/plugin-insight-backend': patch
'@fasrun/plugin-orchestration-backend': patch
---

迁移时初始化 DBOS 系统表并为运行账号授予所需的模式权限。首任管理员遇到 Keycloak 故障时可用邀请链接恢复设密。首次部署读取遥测级别，保留已保存的策略与数据协议校验。
