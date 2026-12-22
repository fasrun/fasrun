## ADDED Requirements

### Requirement: R-identity-010 初装 startup 引导初始化、Keycloak 真实飞书 SSO 编排与门户登录跳转闭环
系统必须支持按用户首次安装部署顺序完成端到端身份初始化与真实登录跳转闭环：（1）**初装 `fasrun startup` 幂等引导**：通过 CLI 命令与身份后端幂等引导服务，默认初始化首装真实组织「灵控智能」（支持参数覆盖名称与 slug）、默认团队（如「核心研发组」）、超级管理员（平台管理员 `platform_admin` 及带强制 TOTP MFA 的应急本地账号，严格遵守职责分离绝不同时授予 `platform_auditor`）、首位组织管理员（`org_admin`）及初始团队角色成员（`team_lead` / `member` / `viewer`）与 2.17 内置权限矩阵同步；初始化过程严格经 `withOrg` 写入受 RLS 保护表、记入只追加审计链，且重复执行保持幂等不产生重复组织/成员；（2）**Keycloak 26 Realm 与真实飞书组织登录（Feishu IdP）配置**：生成并可幂等应用标准 Keycloak 26 Realm 配置（Realm 显示名为当前初始化组织名如「灵控智能」、绑定 `fasrun` Team 登录主题、`fasrun-web` OIDC PKCE `S256` 客户端、输出 `org_id` / `member_id` / `roles` 协议映射、直接配置 `alias: "feishu"` 接入真实飞书开放平台 `https://open.feishu.cn` 的「灵控智能」企业自建应用，App ID 与 App Secret 仅通过环境变量/外部 Secret 注入，严禁明文凭据入 Git 或日志），同步记录平台身份提供方状态并支持本机一键启动真实 Keycloak 26 联调编排（仅绑定 `127.0.0.1`）；（3）**门户 BFF OIDC 登录会话与跳转个人工作台**：`FASRUN-PORTAL-WEB` 在启用 OIDC 认证模式时必须实现 Authorization Code + PKCE (`S256`) 会话层（`GET /auth/login`、`GET /auth/callback`、`GET /auth/session`、`POST /auth/logout`）：未登录访问门户自动 302 跳转至 Keycloak「登录到 灵控智能」登录页（主 CTA「使用飞书登录」直连真实飞书开放平台 + 平台管理员应急登录），回调校验 `state`/`nonce`/ID Token 签名后签发 `HttpOnly; SameSite=Lax` 会话 Cookie、防 Open Redirect 校验并 302 跳转至个人工作台，前端加载真实会话展示「灵控智能」组织、登录成员身份与按服务端有效权限裁剪的导航与能力；代理 `/api/*` 自动附加当前会话访问令牌；登出销毁当前会话并经 Keycloak 登出，且绝不影响该成员的 PAT 与已授权客户端；未启用 OIDC 时保持既有本地演示模式完全兼容。
#### Scenario: R-identity-010.S1 初装 startup 幂等初始化「灵控智能」组织、超管/成员权限与真实飞书 Keycloak 配置
- GIVEN 一个全新空库与未初始化的 Keycloak 配置目录
- WHEN 执行 `fasrun startup --confirm`（使用默认组织「灵控智能」或自定义组织参数，并传入真实飞书 App ID 与 Secret 环境变量引用）及再次重复执行
- THEN 首次执行创建组织「灵控智能」、默认团队、超级管理员（满足职责分离、不与平台审计员冲突）、组织管理员与初始成员权限映射，并产出绑定 `fasrun` 登录主题与真实飞书开放平台 `feishu` 身份提供方的 Keycloak 26 Realm 清单（零明文密钥入盘/入日志）；二次重复执行幂等跳过且不产生重复记录
#### Scenario: R-identity-010.S2 未登录访问门户经 Keycloak 真实飞书登录跳转个人工作台并按真实权限裁剪
- GIVEN 已完成「灵控智能」初装引导、在 Keycloak 配置真实飞书应用凭据并启用 `FASRUN-PORTAL-WEB` 的 OIDC 登录模式
- WHEN 未登录浏览器访问门户 `/`、在登录页点击「使用飞书登录」完成真实飞书 OAuth2/OIDC 授权回调、尝试恶意跨站 `returnTo` 重定向、随后执行退出登录
- THEN 未登录请求 302 跳转至展示「登录到 灵控智能」与「使用飞书登录」的 Keycloak 登录页；非法 `state` 与跨站 `returnTo` 被拒绝或安全回落至 `/`；飞书授权回调成功后签发 `HttpOnly` 会话并自动跳转进入个人工作台，页面准确展示「灵控智能」组织、登录成员信息与服务端权限边界（无管理权限角色不显示管理控制台）；退出登录使当前会话立即失效回到登录页，且原有 PAT 仍有效
