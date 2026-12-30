# Fasrun Team 初装与登录方式

从仓库根目录运行已安装的 `fasrun`。源码环境构建 CLI 后可用 `node apps/fasrun-dev-cli/bin/run.js` 代替 `fasrun`。运行 `fasrun startup` 或加 `--plan-only` 只看计划，不启动向导，不写文件或数据库。

## 在本机解锁

若要在初始化时自动写入「组织配置 → 账号集成」，请在运行 `fasrun startup --web --confirm` 前注入 `FASRUN_CONNECT_MASTER_KEY`。向导、`fasrun-core-svc` 和 `fasrun-connect-svc` 必须使用同一把随机生成的 32 字节主密钥（Base64 编码）。它与保护本机安装文件的 `FASRUN_STARTUP_MASTER_KEY` 用途不同。使用 Lark 国际版时，在向导和 Core 环境中设置 `FASRUN_FEISHU_API_BASE_URL=https://open.larksuite.com`。

1. 首次创建数据库账号前，准备已完成现有迁移的数据库。通过环境变量注入 `FASRUN_DATABASE_URL`（`fasrun_app` 用户）及 `FASRUN_TOTP_MASTER_KEY`（32 字节随机密钥的 Base64 编码，妥善保管）。Web 向导需要数据库连接。仅导出配置时，使用未设置数据库地址的命令行环境运行 `fasrun startup --confirm`，不加 `--web`。
2. 运行 `fasrun startup --web --confirm`。打开终端提示的 `127.0.0.1` 地址。在安装机上读取终端提示的 `initialAdminPassword` 文件，把一次性解锁码粘贴到解锁页。文件权限为 `0600`，解锁成功后立即删除。向导在 15 分钟后、5 次解锁失败或提交成功后关闭。
3. 设置系统超级管理员用户名（默认 `fasrun-admin`）、邮箱和初始密码。单租户首装默认勾选「同时将首个组织管理员设为平台超级管理员」。勾选后，首组织管理员的第三方登录也拥有平台管理权限。需要职责隔离时请取消勾选。默认创建「灵控智能」和「核心研发组」，并为组织管理员、团队负责人、成员、只读成员预设显示名称。每个账号有固定的成员 ID，权限归属系统账号。门户地址、组织标识与签发地址在高级设置中。
4. 选择飞书或 Slack，授权后按姓名选择关联人员。也可点「稍后关联」，直接创建系统账号。未关联的成员没有登录凭据，系统超级管理员可以独立登录。确认前可逐步返回，修改后再确认。切换身份来源会清除上一个来源的候选人。
5. 预览并确认。未提供密码时，向导自动生成高强度临时密码，仅在完成页显示一次，请立即保存。自填与生成的初始密码均需在首次登录 Keycloak 时修改。重复初始化保留已安装的账号、兼任关系和密码。本地认证继续要求 TOTP。

再次执行同一命令会发放新解锁码，解锁后加载同一输出目录的 `startup.json` 供修改。不要更改已初始化组织的标识或替换已绑定的 Open ID。非交互方式可运行 `fasrun startup --confirm`，分别用 `FASRUN_FEISHU_ORG_ADMIN_SUBJECT`、`FASRUN_FEISHU_TEAM_LEAD_SUBJECT`、`FASRUN_FEISHU_MEMBER_SUBJECT` 与 `FASRUN_FEISHU_VIEWER_SUBJECT` 指定 Open ID。

## 初始化与找回系统超级管理员密码

交互式命令可使用以下写法。`--admin-password` 会在终端隐藏输入并要求确认，请勿把密码写在命令行中。

```sh
fasrun startup --confirm --admin-username admin --admin-email ops@example.org --admin-password
```

- 无人值守安装通过密钥管理系统注入 `FASRUN_STARTUP_ADMIN_PASSWORD`，也可用 `--admin-password-env <变量名>` 指定其他变量。密码长度为 16 至 256 个字符，首尾不能有空白，任何位置都不能含控制字符。自动生成的密码仅在交互终端或向导完成页显示，JSON 输出不含密码。
- 独立部署使用 `--no-first-admin-platform-admin`。兼任时两个成员共享登录主体，平台角色只授予平台组织中的成员。组织权限按成员所在租户单独计算，平台管理员与平台审计员互斥。
- 升级老安装时，使用原安装目录、组织标识与原参数重跑初始化。系统补建缺失的平台组织，停用可识别的旧租户平台预设并回收其权限，保留用户自行修改的显示名。旧安装不会自动开启兼任。

### 重置密码并解除登录锁定

在安装机上使用原 `startup.json`、加密文件和初始化主密钥，配置 `FASRUN_DATABASE_URL`（用户 `fasrun_app`），确认 Keycloak 正在运行。自定义目录用 `--output-dir` 或 `FASRUN_STARTUP_DIR` 指定。默认读取加密的 `keycloak-admin-sync.enc` 或环境变量 `FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET`。管理客户端需要 `realm-management` 的 `manage-users`、`view-users`、`query-users` 角色。

```sh
# 默认用户名 fasrun-admin，终端隐藏输入两次新密码
fasrun admin reset-password
# 自定义用户名，下次登录时强制修改密码
fasrun admin reset-password --username admin --temporary
```

自动化可注入 `FASRUN_ADMIN_NEW_PASSWORD` 或用 `--password-env <变量名>` 指定密钥变量，使用后立即清除。命令校验初始化身份和平台角色，通过 [Keycloak Admin API](https://www.keycloak.org/docs-api/latest/rest-api/index.html) 重置密码、注销该用户的 Keycloak SSO 会话并解除登录锁定，同步现有本地账号的密码哈希与 `keycloak-admin.enc`，写入平台审计事件 `identity.super_admin_password_reset`。TOTP 保持不变。若加密文件存在但初始化主密钥丢失，操作会中止。请先恢复原密钥。之后用户在 Keycloak 自行改密不会回写独立的本地认证密码。跨系统更新期间如遇中断，请排除故障后用同一新密码重试。

[Keycloak 启动导入](https://www.keycloak.org/server/importExport) 会跳过已有 Realm。请保留原数据卷，通过上述命令恢复访问。若旧管理客户端请求返回 401，按 [Keycloak 升级指南](https://www.keycloak.org/docs/26.8.3/upgrading/) 核对令牌受众。在管理控制台进入 Clients → fasrun-admin-sync → Client scopes → Add client scope，把 `kc-admin-api` 添加为 Default。也可仅为本次重置注入已授权的短期 `FASRUN_KEYCLOAK_ADMIN_ACCESS_TOKEN`，完成后立即清除。

## 飞书

在飞书开放平台为企业自建应用开通登录和用户信息访问权限，确保成员在可用范围内。将输出目录中 `feishu.txt` 的地址加入重定向 URL，默认值为 `http://127.0.0.1:8080/realms/fasrun/broker/feishu/endpoint`。门户回调 `/auth/callback` 已单独登记在 Realm 中。

- 遇到 [20029](https://open.feishu.cn/document/faq/trouble-shooting/how-to-resolve-the-authorization-page-20029-error) 时，请复制向导第 3 步或 `feishu.txt` 中的完整地址，核对应用、协议、主机、端口与路径。每套环境单独登记，保留其他环境的地址。
- 遇到 20043 且提示 `email openid profile` 时，请重新构建并部署本目录的 Keycloak 镜像，再从工作台发起新登录。飞书适配器会移除 Keycloak 自动添加的通用 OIDC scope，已有 Realm 无需重新导入。Slack 和门户的 OIDC scope 保持不变。

向导通过企业应用凭据获取租户令牌。授权应用以应用身份读取通讯录、部门及用户基础信息并发布，设置可访问的部门或成员。支持按授权部门及单独授权的用户同步，只有用户组授权时请补充部门或人员范围。可以预设 `FASRUN_FEISHU_APP_ID` 与 `FASRUN_FEISHU_APP_SECRET`。

同步失败时，先看向导提示的步骤。验证凭证失败时，检查 App ID 和 App Secret 是否来自同一个企业自建应用。读取通讯录时若出现 [飞书错误码 99991672](https://open.feishu.cn/document/faq/trouble-shooting/how-to-fix-the-99991672-error?lang=zh-CN)，从向导打开「飞书权限管理」，按需要开通提示中的应用身份权限，检查通讯录数据范围并发布。权限生效后，在同一向导中点击「重试同步」。已通过验证的密钥在确认前仅保留在当前向导进程内，无需重复粘贴。

## Slack

[Slack 应用安装授权](https://docs.slack.dev/authentication/installing-with-oauth/)与[个人登录](https://docs.slack.dev/authentication/sign-in-with-slack/)分开进行。先在 Slack 应用中允许 `users:read`。登录回调为 `<Keycloak 签发地址>/broker/slack/endpoint`，请在高级设置中填写可访问的 HTTPS 签发地址，并把回调加入应用的 Redirect URLs。支持两种成员同步方式。

- 管理员在线授权时，给向导指定固定空闲端口 `FASRUN_STARTUP_PORT`，设置 `FASRUN_SLACK_REDIRECT_URL=https://你的域名/startup/slack/callback`，将该 HTTPS 地址加入 Slack 的 Redirect URLs。仅将此回调路径反向代理至安装机的 `127.0.0.1` 向导端口，关闭回调查询串日志。不要公开整个向导。管理员授权并返回向导后即可选择成员。
- 已安装应用时，可直接使用有上述权限的 Bot Token，或设置 `FASRUN_SLACK_BOT_TOKEN`，无需安装授权回调。向导只在内存中暂存 Bot Token。启用账号集成自动写入后，确认时会将令牌加密存入数据库。选择工作区内的活跃成员，不同步机器人和外部工作区成员。登录时校验已签名的工作区 ID 与用户 ID，未关联账号无法登录。

## 密钥和启动

如果初始化时缺少 `FASRUN_CONNECT_MASTER_KEY`，可在启动 `fasrun-core-svc` 时补齐共享主密钥、`FASRUN_DIRECTORY_ORG_ID`（见生成的 `.env.example`）和应用凭据。飞书使用 `FASRUN_FEISHU_APP_ID`、`FASRUN_FEISHU_APP_SECRET`，Slack 使用 `FASRUN_SLACK_BOT_TOKEN`，可选填 `FASRUN_SLACK_TEAM_ID`。启动时只补建尚未配置的集成，已移除或停用的集成不会自动恢复。

### 飞书事件与卡片回调

在「组织管理 → 账号集成 → 飞书」中选择接入模式。新增集成默认选长连接，已有集成继续使用 Webhook，切换后需保存。两种模式都需要启用应用机器人、授予收发消息所需权限，并将成员关联到飞书账号。单点登录仍需单独配置 Keycloak。

- **长连接**适合本地和内网部署。确保 `fasrun-connect-svc` 能向飞书发起 HTTPS 和 WSS 连接。将 `FASRUN_CONNECT_CORE_URL` 和 `FASRUN_CORE_CONNECT_URL` 分别指向对方的服务地址，确保两端的内部令牌和连接器主密钥一致。填写 App ID 与 App Secret 后保存，等页面显示「已连接」。在飞书开放平台「事件与回调」中分别选择使用长连接接收事件和[接收回调](https://open.feishu.cn/document/event-subscription-guide/callback-subscription/receive-and-handle-callbacks)，订阅 `im.message.receive_v1` 和 `card.action.trigger`，发布应用版本。无需开放公网入站端口。配置变更通常在 10 秒内生效。
- **Webhook** 适合有公网 HTTPS 地址的部署。将门户的 `FASRUN_PORTAL_CONNECT_URL` 指向门户可访问的 `fasrun-connect-svc`（例如 `http://fasrun-connect-svc:7011`），开启飞书事件加密，成对填写 Verification Token 和 Encrypt Key。将保存后显示的完整 `/webhooks/feishu/:orgId/:integrationId` 地址配置到飞书开放平台的事件与回调订阅中。

可用已关联的成员账号在群里提及 `@Fasrun` 验证问答，再从分配给自己的待办卡片验证审批结果。卡片中的工作台链接仍要求点击者能访问门户。

向导可直接粘贴应用密钥，默认隐藏。确认时使用 AES-256-GCM 加密后写入输出目录的 `feishu.enc` 或 `slack.enc`，主密钥默认单独保存在安装用户的 `~/.fasrun/secrets/startup.key`，限制为本人读写。请分别备份。容器或多机部署可在向导和启动进程注入相同的 `FASRUN_STARTUP_MASTER_KEY`（32 字节随机值的 Base64 编码），由部署系统保管。已有外部 Secret 时优先注入应用凭据，网页留空即可。Slack 使用 `FASRUN_SLACK_CLIENT_ID` 和 `FASRUN_SLACK_CLIENT_SECRET`。

在仓库根目录运行以下命令。Web 与命令行初装均优先使用单独加密保存的 `keycloak-admin.enc` 注入 Keycloak 初始密码。缺少该文件的旧版配置需设置 `FASRUN_STARTUP_ADMIN_PASSWORD`。启动器在本机读取配置、解密并注入 Docker Compose 子进程的环境。默认使用 `deploy/keycloak/generated`，自定义目录时设置 `FASRUN_STARTUP_DIR`。使用自定义飞书变量名时，请将其映射为 `FASRUN_FEISHU_APP_SECRET` 后启动。不要输出含密钥的环境或展开后的 Compose 配置。

```sh
node deploy/keycloak/start.mjs
```

在已构建的门户进程中设置 `FASRUN_PORTAL_SESSION_SECRET`（至少 32 个字符的高熵随机值）。完整联调还需设置 `FASRUN_PORTAL_CORE_URL`，并在 Core 设置与下文相同的 `FASRUN_CORE_OIDC_ISSUER`。门户无需读取飞书密钥或超级管理员密码。

```sh
export FASRUN_PORTAL_BASE_URL=http://127.0.0.1:7013
export FASRUN_OIDC_ISSUER=http://127.0.0.1:8080/realms/fasrun
pnpm --filter @fasrun/fasrun-portal-web start
```

打开 `http://127.0.0.1:7013/`，按所选来源登录，也可使用 `/auth/login?idp_hint=slack` 或 `/auth/login?idp_hint=feishu`。成员登录后进入工作台，只有平台管理权限的系统超级管理员账号进入管理控制台。未配置 Core 时门户从已验证的角色声明计算内置权限，不提供业务 API 代理。会话保存在单个门户进程内，重启后需重新登录。

## 部署注意事项

- Compose 仅用于本机联调。镜像基于 Keycloak 26.8.2，内含与飞书 v1 接口交互的适配器，升级 Keycloak 时需重新构建并验证。适配器处理 `fasrun` Realm 的 `feishu`，通过应用凭据换取授权并按 `open_id` 匹配预先绑定的账号。
- Helm 默认关闭 Realm 导入。启用 `keycloak.realmImport.enabled` 时，将 `keycloak.image` 指向本目录 Dockerfile 构建的镜像，配置 `keycloak.theme`、`keycloak.realmImport.configMapName`（键 `realm-fasrun.json`）和 `keycloak.realmImport.secretName`（超级管理员密码和所选应用的两个凭据，使用同名键。Slack 需设置 `keycloak.realmImport.provider=slack`）。
- [Keycloak 启动导入](https://www.keycloak.org/server/importExport)会跳过已有 Realm。向导更新本地文件和已连接的数据库后，需在 Keycloak 中同步修改已有客户端、身份源或用户绑定。请保留已有数据卷。

## 身份邮件与工作台邮件

首次生成并导入 Realm 时，可设置 `FASRUN_KEYCLOAK_SMTP_HOST`、`FASRUN_KEYCLOAK_SMTP_FROM` 和 `FASRUN_KEYCLOAK_SMTP_PORT`（默认 587）。默认启用 STARTTLS。使用隐式 TLS 时将 `FASRUN_KEYCLOAK_SMTP_TLS` 设为 `true`、`FASRUN_KEYCLOAK_SMTP_STARTTLS` 设为 `false`。需要认证时一并注入 `FASRUN_KEYCLOAK_SMTP_USER` 与 `FASRUN_KEYCLOAK_SMTP_PASSWORD`。已有 Realm 需在 Keycloak 中选用 fasrun 登录和邮件主题并配置 SMTP。验证邮箱、密码重置与首次操作邮件由 Keycloak 发送。

工作台业务通知由 Core 发出。升级前应用 identity 的 `0013_member_options` 迁移，保留现有成员的默认偏好。为所有副本注入同一份独立的 `FASRUN_MAIL_MASTER_KEY`（32 字节随机密钥的 Base64 编码，用于信封加密与链接签名），并将 `FASRUN_PORTAL_BASE_URL` 设为外部可访问的 HTTPS 门户地址。密钥通过部署密钥管理系统提供，避免写入仓库或构建产物。

平台管理员在 `/admin/platform/settings` 选择 SMTP 或 HTTPS 邮件网关，保存并发送测试邮件。SMTP 认证必须使用 TLS 或 STARTTLS。Resend 预设自动添加 Bearer 前缀，通用网关按指定请求头发送密钥。域名认证与 DKIM 签名由上游邮件服务负责。

生产环境默认启用后台扫描。可用 `FASRUN_OUTBOX_ENABLED` 开关和 `FASRUN_OUTBOX_INTERVAL_MS`（默认 15000 毫秒）调整。投递按至少一次处理，网关已接收但回执丢失时可能重复。组织管理员核对上游记录并修复失败原因后，可通过 `POST /api/entry/v1/notification-outbox/:id/retry` 重放本组织死信。

### 邮件出站和主题部署

HTTP 邮件网关默认仅连接公网 HTTPS 地址。企业内网网关需要在 Core 配置 `FASRUN_MAIL_ALLOW_PRIVATE_HOSTS`，用英文逗号分隔完整主机名，省略协议与端口。内部 SMTP 可使用私网地址。两种通道均会拒绝回环、链路本地、未指定和组播地址。轮换密钥时将新密钥排在首位，以 `新标识:Base64,旧标识:Base64` 的形式保留旧密钥，原单密钥的标识为 `v1`。在旧链接 30 天有效期结束、所有存量凭据已使用新密钥重新保存后才能移除旧密钥。

Helm 启用 `keycloak.theme.enabled` 时，先更新主题 ConfigMap。它包含 `deploy/keycloak-theme/theme/fasrun/` 下的登录和邮件文件。以 `keycloak.theme.files` 为准，键名使用相对路径并把每个斜杠替换为两个下划线，例如 `email__html__template.ftl`。升级前须同步更新旧版只含登录文件的 ConfigMap。
