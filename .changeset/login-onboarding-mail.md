---
'@fasrun/plugin-entry-backend': patch
'@fasrun/plugin-entry-common': patch
'@fasrun/plugin-entry-node': patch
'@fasrun/plugin-entry-web': patch
'@fasrun/plugin-identity-backend': patch
'@fasrun/plugin-identity-common': patch
'@fasrun/plugin-identity-node': patch
'@fasrun/plugin-identity-web': patch
---

支持登录会话续期和四角色启航向导，接入平台 SMTP 与 HTTP 发信、三语邮件、个人投递偏好和 Outbox 后台重试。部署前请应用 identity 的 0013_member_options 迁移。
