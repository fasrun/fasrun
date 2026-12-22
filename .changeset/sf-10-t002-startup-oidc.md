---
'@fasrun/plugin-identity-backend': minor
'@fasrun/plugin-identity-common': patch
'@fasrun/plugin-identity-web': patch
---

新增幂等的组织、团队和账号初始化服务，支持独立创建系统账号、可选关联飞书或 Slack 成员、应急管理员 TOTP 与权限审计，并为当前会话提供兼容的退出接口。

初装和平台开通组织时支持大小写混合的组织标识，保留首次创建时的写法，忽略大小写检查重复。

重复初始化时校验已有组织、系统账号和登录绑定，拦截冲突配置，保留已撤销的权限状态。

校验 OIDC 主体与组织成员的绑定关系，拒绝未绑定或已停用的账号，并区分门户的身份声明与 API 授权范围。
