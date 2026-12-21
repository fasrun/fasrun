# 设计：SF-10 M5.5 发布前体验打磨与缺陷修复

## 方案

### D-1 对齐原型的设计令牌、线性图标集与 App Shell 基础原语（`@fasrun/ui`）
对应需求：R-entry-011、R-platform-019
做法：
- **语义令牌升级**（扩展 `packages/ui/src/tokens.css` 与 `packages/ui/src/tokens.ts`，保留全部既有 `--fasrun-color-*` / `--fasrun-space-*` / `--fasrun-radius-*` 键不破坏旧页面）：
  - 新增品牌蓝与中性层次令牌：`--fasrun-brand-700: #1546A6`、`--fasrun-brand-600: #1B56C6`、`--fasrun-brand-500: #2563EB`、`--fasrun-brand-100: #DBEAFE`、`--fasrun-brand-50: #EFF4FF`、`--fasrun-bg-canvas: #F8FAFC`、`--fasrun-bg-surface: #FFFFFF`、`--fasrun-bg-subtle: #F1F5F9`、`--fasrun-bg-hover: #F3F4F6`、`--fasrun-border-subtle: #EEF2F6`、`--fasrun-border-default: #E5E7EB`、`--fasrun-border-strong: #CBD5E1`；
  - 新增分层阴影（`--fasrun-shadow-xs / sm / md / lg`）、App Shell 几何尺寸（`--fasrun-topbar-h: 56px`、`--fasrun-sidebar-w: 240px`、`--fasrun-sidebar-w-collapsed: 64px`、`--fasrun-statusbar-h: 32px`）与统一过渡缓动（`cubic-bezier(0.22, 1, 0.36, 1)`）；
  - 为 `[data-theme='dark']` 配套完整高对比度映射（含品牌浅晕底、边框与阴影深色态），确保浅色与深色模式全量满足 WCAG AA 对比度及 `axe-core` 零 serious/critical 违规。
- **线性图标与品牌矢量徽标**（扩展 `packages/ui/src/icons.tsx`，零新增外部依赖）：
  - 新增 28×28 圆角蓝底白 F 矢量徽标组件 `FasrunBrandMark`（与 `Fasrun 帆驭` 字标及 `Cloud` 胶囊共同构成顶栏品牌锁标，严格遵守 `docs/brand-and-naming.md` 品牌规则）；
  - 补齐原型侧栏与顶栏所需 16px 统一 `1.75px` 描边线性 SVG 图标（工作台、工作列表、待我处理、规格、知识与流程、仓库、执行机器、分析、成本、活动、调度、可观测链路、成员、插件、环境模板、安全策略、外部接入、主动工作、风险合并、预算、审计、双箭头、折叠箭头、帮助问号、星芒、脉冲活动、刷新、键盘快捷键等）。
- **App Shell 通用反馈与浮层原语**（新增至 `packages/ui/src/components.tsx` 并导出）：
  - `TopProgressBar`：固定于顶栏正下方的 2px 品牌蓝流光加载条，用于路由切换与节点自检等异步操作；
  - `SystemBanner`：顶栏下方推入式全局系统横幅（支持 `info | warning | offline` 三态、行动按钮与可关闭/不可关闭控制，自动挤压主内容区）；
  - `ToastStack`：右下角固定堆叠通知容器（最多展示 4 条，支持 `success | info | warning | error | loading` 五态、底部倒计时进度条、鼠标悬停暂停倒计时、Undo 撤销按钮与同 ID 平滑更新）；
  - `SlideOverDrawer`：统一 420px 右侧滑出抽屉（带半透明遮罩、头部标题与操作插槽、主体滚动区、`ESC` 与遮罩点击关闭）；
  - `ConfirmDialog`：统一模态确认框，支持「常规确认」「未保存草稿路由拦截」「高危操作二次输入确认词（匹配前禁用确认按钮）」三种模式。

### D-2 语义分组导航契约与可折叠 App Shell 框架（`@fasrun/frontend-plugin-api`、`@fasrun/frontend-app`）
对应需求：R-entry-011、R-platform-019
做法：
- **向后兼容扩展导航契约**（`packages/frontend-plugin-api/src/index.ts`）：
  - 在 `NavItemExtension` 中新增可选字段 `icon?: string`、`semanticGroup?: string`、`hiddenInSidebar?: boolean`，所有既有 9 个内置插件清单与第三方插件零破坏性变更，继续严格受 `createFrontendAppRegistry` 内置保留路径与保护 ID 边界校验保护。
- **静态语义分组与图标映射**（新增 `packages/frontend-app/src/shell-nav.ts` 并由 `@fasrun/frontend-app` 导出）：
  - 为个人工作台构建有序语义分组：① `工作`（`工作台` `/`、`工作列表` `/works`、`待我处理` `/todos` [数字角标]；`/notifications` 与 `/search` 保持内置页面直达路由且由顶栏铃铛/命令栏承接，不占侧栏冗余项）、② `库`（`现行规格` `/specs`、`知识与流程` `/knowledge`、`仓库` `/repos`、`执行机器` `/machines`）、③ `洞察`（`分析` `/insights/analytics`、`成本` `/insights/costs`、`活动` `/insights/activity`）；
  - 为管理控制台构建有序语义分组：① `运行`（`总控调度` `/admin/dispatch`、`可观测：执行链路` `/admin/traces`、`机器与执行节点` `/admin/nodes`）、② `组织`（`成员与角色` `/admin/members`）、③ `治理`（`插件管理` `/admin/plugins` [待审角标]、`执行环境与模板` `/admin/env-templates`、`安全策略` `/admin/security-policies`、`外部接入` `/admin/integrations`、`主动工作` `/admin/proactive`、`风险分级合并` `/admin/merge-rules`、`预算与成本` `/admin/budgets`、`使用洞察` `/admin/usage-insights`、`审计` `/admin/audit`），以及独立权限隔离的 ④ `平台设置`（C14–C18，仅纯平台管理员/运维可见）；
  - 每个内置导航项均映射唯一 16px 线性图标标识与默认排序，第三方扩展导航项归入独立 `扩展` 分组保持增补兼容。
- **增强 `FasrunPortalShell`**（`packages/frontend-app/src/shell.tsx`）：
  - 支持侧栏 `240px ↔ 64px` 折展、顶栏品牌锁标区宽度与侧栏同步过渡、激活项 `--fasrun-brand-50` 淡蓝底 + 左侧 `3px` 蓝色指示条；
  - 区分双表面底栏策略：个人工作台（`surface === 'workbench'`）保持两行纯净框架不渲染冗余底栏；管理控制台（`surface === 'admin'` 且具备管理权限）渲染 `32px` 底部状态栏。

### D-3 `FASRUN-PORTAL-WEB` 双表面原型对齐与全局微交互闭环（`apps/fasrun-portal-web`、`@fasrun/plugin-identity-web`、`@fasrun/plugin-entry-web`）
对应需求：R-entry-011、R-entry-006、R-entry-009、R-entry-010
做法：
- **56px 通栏顶栏与品牌同步区**（`apps/fasrun-portal-web/src/web/PortalWorkbenchApp.tsx` 及拆分后的壳层样式/子组件 `apps/fasrun-portal-web/src/web/shell/`）：
  - 左侧品牌锁标区宽度实时绑定 `sidebarCollapsed ? 64px : 240px` 平滑过渡：展示 `FasrunBrandMark`（28×28 蓝底白 F）+ `Fasrun 帆驭` + `Cloud` 蓝底小胶囊，折叠态自动隐藏字标与胶囊；
  - 顶栏面包屑：`<当前范围>`（点击弹出团队/组织范围切换浮层）`/` `<当前页面标题>`，管理控制台只读角色显示 `只读` 胶囊，存在未保存草稿时显示琥珀色脉动点 + `未保存草稿` 胶囊；
  - 居中全局搜索触发条（悬停蓝边，内置 `⌘K` 键帽），点击或快捷键唤起既有 B18 `CommandPaletteModal`（支持 `↑↓` / `Enter` / `ESC`、页面跳转、工作检索、团队视角切换与动作触发）；
  - 右侧工具区自左向右依次排布：
    1. **节点/集群健康状态胶囊**：工作台显示「执行节点正常 · 18ms」、管理台显示「集群正常 · 24ms」，支持 `healthy | degraded | offline` 三态颜色与脉冲呼吸灯；点击弹出节点巡检浮层（列出当前范围内执行节点延迟/状态），点击「一键自检」触发 `TopProgressBar` 流光进度与 `ToastStack` 的 `loading → success` 平滑流转；
    2. **主操作分体下拉按钮**：工作台提供 `+ 发起工作` 主按钮（保留 `data-testid="topbar-create-work"` 单击直达 B6 `/works/new`）+ 右侧 `▾` 下拉触发器展开 4 项快捷动作（发起新工作、导入规范文档、接入代码仓库、注册执行机器）；管理控制台提供 `+ 快速发起 ▾`（发起高优工作、下发节点巡检、新增安全策略提议、登记团队预算放行）；无 `work.create` 权限的只读角色在工作台保持隐藏以符合权限红线，在管理控制台展示禁用态按钮并附只读权限提示；
    3. **紧凑图标工具组**（垂直发丝分隔线之后）：AI 助手（`⌘J`，复用并对齐样式的 B7 `ContextAssistantDrawer`）、帮助中心（`?` 弹出含快速上手、快捷键一览、版本与关于 `/about`、问题反馈的浮层）、浅/深主题切换、通知中心铃铛（红底数字角标，点击打开 420px 通知中心抽屉）；
    4. **顶栏唯一个人头像菜单**（增强 `@fasrun/plugin-identity-web` 的 `UserMenu`）：圆形品牌蓝单字头像 + 右下角在线状态圆点（`online` 绿 / `busy` 琥珀 / `dnd` 红，桌面与移动端均在顶栏可见），展开浮层含：身份头部（姓名、邮箱、角色摘要）、三态在线状态快速切换、个人信息中心（打开 420px 4 标签抽屉或跳转 `/settings`）、配额/订阅（打开配额/订阅抽屉）、快捷键一览（`?`）、切换控制台/工作台、关于 Fasrun（`/about`）与退出登录（走 `ConfirmDialog` 二次确认）。
- **240px ↔ 64px 可折叠左侧边栏**：
  - 侧栏右边缘中部提供圆形悬浮折叠按钮（暗色 Tooltip：`收起侧栏 ⌘\` / `展开侧栏 ⌘\`），联动 `⌘\` / `Ctrl+\` 快捷键；折叠态所有导航项居中展示 16px 图标并在 hover/focus 时显示右侧暗色悬浮提示；
  - 侧栏顶部内置原型风格圆角「工作空间 / 团队切换卡片」（升级 `@fasrun/plugin-identity-web` 的 `ScopeSwitcher` 支持 `variant="workspace-card"`）：展示蓝色单字组织徽标、主标题当前团队/范围名、副标题组织名 + 角色迷你徽章与双箭头，保留既有 `scope-switcher-trigger` / `scope-switcher-label` / `scope-option-*` 契约与服务端范围隔离，折叠态收为居中的单字徽标按钮；
  - 导航列表按 D-2 语义分组渲染（工作台保持 `sidebar-library-nav`、`sidebar-insights-nav` 测试锚点；管理台保持 `sidebar-platform-nav` 测试锚点；保留全部 `nav-item-*` 与 `nav-badge-*`）；
  - 侧栏底部固定区**移除旧版重复个人名片**，保留有权角色的「进入管理控制台 / ← 返回工作台」按钮（`data-testid="toggle-surface-btn"`）与「团队算力配额 / 企业版订阅」进度卡片（折叠态收为星芒小图标按钮，点击打开 420px 配额/订阅抽屉；严格遵守个人订阅永不折算金额红线）。
- **统一 420px 右侧抽屉、全局快捷键、草稿/高危弹窗与管理台 32px 状态栏**：
  - **4 类统一 420px 右侧抽屉**（同一时刻仅开启一个，切换互斥）：① 通知中心抽屉（全部 / 未读 / 严重告警三标签、单条标记已读、全部已读、点击条目跳转对应工作/页面、底部「在完整页面查看」进入 `/notifications`）；② AI 助手抽屉（B7 `ContextAssistantDrawer` 视觉对齐 420px 抽屉，保留全部快捷问题胶囊、双人复核草拟提议与写操作确认卡片）；③ 个人信息中心抽屉（4 标签页：个人资料与偏好、API 密钥/PAT、账号安全与设备、消息与告警订阅，与 B19 数据打通并提供「展开全屏设置页」进入 `/settings`）；④ 团队算力配额 / 企业订阅抽屉（展示配额进度、模型调用统计与个人订阅零金额说明）；
  - **全局快捷键引擎**：监听 `keydown`（在 `input`/`textarea`/`select`/`contenteditable` 聚焦时自动忽略单键 `?`），实现 `⌘K`/`Ctrl+K`（命令面板）、`⌘\`/`Ctrl+\`（侧栏折展）、`⌘J`/`Ctrl+J`（AI 助手抽屉）、`?`（快捷键一览弹窗）、`ESC`（按 模态弹窗 → 右侧抽屉 → 顶部浮层 逐层关闭）；
  - **草稿路由拦截与高危词确认**：为门户壳层暴露草稿脏态保护（面包屑联动「未保存草稿」胶囊，切换路由时触发 `ConfirmDialog` 拦截）与高危操作二次输入确认词能力（如节点离线/退出会话/危险策略确认）；
  - **管理控制台 32px 实时底部状态栏**：仅在 `activeSurface === 'admin'` 且具备管理台权限时渲染（工作台不渲染底栏）；左侧依次展示范围快捷切换、排队（`dispatchQueue.length`）、执行中（运行中执行数）、等待人（`status-bar-pending-count` 与待我处理计数联动）、执行失败 24h（>0 红字警示）、机器在线（在线/总数）、本月额度百分比、即将到期节点（琥珀色警示），每项支持点击弹出明细浮层；右侧展示绿色呼吸同步点、距上次更新秒数、30 秒自动刷新定时器（卸载时清理防内存泄漏）与手动刷新按钮（触发进度条与同步反馈）。

### D-4 既有测试兼容对齐、`TC-UI-010` 闭环验证与实机截图交付
对应需求：R-entry-011、R-entry-006、R-entry-009、R-entry-010、R-platform-019
做法：
- **零回归兼容与 specs 同步断言**：
  - 完整保留 `TC-UI-003`–`TC-UI-009` 涉及的所有业务页面与关键测试锚点；仅针对 `R-entry-011` 明确变更的两项壳层结构更新既有 `portal-workbench.test.tsx` 与 `portal-m4-workbench.test.tsx` 中的对应断言：① 侧栏移除重复个人名片后改由顶栏唯一 `user-menu-trigger-topbar` 入口验证 B19/B20 导航；② 工作台采用两行无底栏布局，验证工作台无 `global-status-bar`，切入管理控制台后 `global-status-bar` 展示并与待办/执行指标一致。
  - 在 `plugins/governance/governance-web/src/governance-web.test.tsx` 中将偶发 5s 超时的 `axe-core` 测试用例超时显式提升至 `15_000ms`，消除 CI 并发抖动。
- **新增 `TC-UI-010` 端到端壳层测试**（`apps/fasrun-portal-web/src/portal-app-shell-alignment.test.tsx`）：
  - 覆盖 56px 顶栏品牌同步伸缩、240px↔64px 侧栏折展与 `⌘\` 快捷键、工作空间切换卡片与面包屑范围浮层、健康状态胶囊一键自检与 Toast `loading → success` + 悬停暂停 + Undo、主操作下拉、顶栏唯一头像三态 presence 切换、系统横幅、4 类 420px 抽屉互斥开关、全局快捷键与 `ESC` 分层关闭、未保存草稿拦截弹窗、高危确认词输入校验、管理台 32px 状态栏明细浮层与手动刷新，以及全量浅色/深色与移动端 `axe-core` 零 serious/critical 违规。
- **Headless Chrome 实机对照截图**：
  - 每次 UI 代码 PR 提交前，构建并运行 `apps/fasrun-portal-web`，使用本地 Headless Chrome 分别截取个人工作台（展开态、折叠态、浅色、深色、顶栏菜单/抽屉/命令面板）与管理控制台（含 32px 实时底部状态栏、指标明细浮层与权限视角），推送至 `origin/assets/pr-screenshots/SF-10-T<nnn>/` 并内嵌到 PR 正文，同时重启本地预览服务供人工实测。

### D-5 初装 `fasrun startup` 幂等引导服务与「灵控智能」组织/权限初始化（Wave 2）
对应需求：R-identity-010、R-identity-003、R-identity-009
做法：
- **可复用初装引导服务**（新增 `plugins/identity/identity-backend/src/application/startup-bootstrap.ts` 并由 `@fasrun/plugin-identity-backend` 导出，复用既有 `identity` schema 表，零新增数据库迁移）：
  - 定义确定性 `StartupBootstrapPlan` 与 `runStartupBootstrap(input, deps)`：默认组织名为 **「灵控智能」**（`slug: "lingkong-ai"`，可通过参数覆盖）、默认团队「核心研发组」（`slug: "core-engineering"`）；
  - 创建/幂等对齐四类初始账号与角色分配（全部经 `withOrg` 与既有 `IdentityDirectoryRepository` / `RbacRepository` / `PlatformAdminService` 落库并写入只追加审计链）：
    1. **超级管理员**（平台管理员 `platform_admin` + 应急本地管理员记录 `local_admin` 带 `scrypt` 密码哈希与 AES-256-GCM 加密的 TOTP 密钥，初始化输出一次性 TOTP 绑定 URI 与安全提醒，绝不同时授予 `platform_auditor` 保持职责分离）；
    2. **首位组织管理员**（`org_admin`，归属「灵控智能」组织，支持通过飞书外部主体精确关联）；
    3. **初始团队负责人与普通成员**（`team_lead`、`member`、`viewer` 示例或指定账号），统一按 `IDENTITY_PERMISSION_MATRIX_BASE_DATA`（2.17 内置 14 角色权限矩阵）求值生效；
  - 同步在 `identity.platform_config` 写入身份提供方状态（Keycloak Issuer URL、`realm: "fasrun"`、`feishu` IdP 启用状态与回调地址），严禁在数据库明文列、配置文件或日志中写入飞书 `App Secret` 或管理员明文密码。
- **CLI 命令 `fasrun startup`**（新增 `apps/fasrun-dev-cli/src/commands/startup.ts` 与 `apps/fasrun-dev-cli/src/lib/startup.ts`，并与 `fasrun setup` 衔接）：
  - 遵循与 `fasrun setup` 相同的确认门禁：未传 `--confirm` 时仅输出 `--plan-only` 引导计划（零磁盘写入、零数据库写入）；传入 `--confirm` 后按序幂等执行：① 校验输入参数（组织名默认「灵控智能」、门户地址默认 `http://127.0.0.1:7013`、Keycloak 地址默认 `http://127.0.0.1:8080/realms/fasrun`、飞书 App ID 与 Secret 环境变量名引用）；② 生成 Keycloak Realm 导入清单（D-6）与本地联调 `.env.example`（权限 `0600`，仅含占位符或 env 引用）；③ 若提供 `FASRUN_DATABASE_URL` 则以 `fasrun_app` 幂等写入「灵控智能」组织/团队/超管/成员权限与平台配置；④ 可选输出冒烟验证摘要，重复执行完全幂等。

### D-6 Keycloak 26 Realm 清单、飞书 Identity Provider 配置与本地零外网模拟器（Wave 2）
对应需求：R-identity-010、R-identity-001、R-identity-006
做法：
- **标准 Keycloak 26 Realm 声明式构建器**（新增 `deploy/keycloak/realm-builder.mjs` 与 `deploy/keycloak/docker-compose.yml`，并在 `deploy/helm/fasrun/templates/keycloak.yaml` 与 `values.yaml` 保持向后兼容的可选 `realmImport` 挂载）：
  - 生成标准 Keycloak Realm JSON（`realm: "fasrun"`、`displayName: "灵控智能"`、`loginTheme: "fasrun"`、`internationalizationEnabled: true`、`defaultLocale: "zh-CN"`）：
    - OIDC 客户端 `fasrun-web`（`publicClient: false` 或 PKCE `S256`、`standardFlowEnabled: true`、`directAccessGrantsEnabled: false`、`redirectUris: ["<portalUrl>/auth/callback"]`、`webOrigins: ["<portalUrl>"]`、Protocol Mappers 注入 `org_id`、`member_id`、`roles` 声明）；
    - OIDC 设备授权客户端 `fasrun-cli`（`oauth2.device.authorization.grant.enabled: true`）延续 `R-identity-001.S2` / `R-identity-006.S1`；
    - **飞书 Identity Provider**（`alias: "feishu"`、`providerId: "oidc"`、`displayName: "飞书"`、`enabled: true`、`firstBrokerLoginFlowAlias: "first broker login"`）：默认指向飞书开放平台 OIDC 端点（`authorizationUrl: "${FEISHU_AUTH_BASE_URL:-https://open.feishu.cn}/open-apis/authen/v1/authorize"`、`tokenUrl`、`userInfoUrl`），`clientId` 与 `clientSecret` 采用 `${env.FASRUN_FEISHU_APP_ID}` / `${env.FASRUN_FEISHU_APP_SECRET}` 环境变量占位，零真实凭据入仓；
    - 初始超级管理员与默认成员用户映射（对应 `login.ftl` 中 `#social-feishu` 主按钮与 `details.fasrun-local-emergency` 平台管理员应急登录，确保登录页标题自动渲染「登录到 灵控智能」）。
  - `deploy/keycloak/docker-compose.yml` 仅绑定 `127.0.0.1:8080`，挂载 `deploy/keycloak-theme/theme/fasrun` 登录主题与生成的 `realm-fasrun.json` 支持本机一键拉起真实 Keycloak 26。
- **本地零外网 Keycloak + 飞书 OIDC 模拟器**（新增至 `packages/test-utils/src/oidc-feishu-simulator.ts`，仅绑定 `127.0.0.1`，基于既有 `jose` 签发真实 RS256 JWT 与 JWKS）：
  - 完整暴露 `/.well-known/openid-configuration`、`/protocol/openid-connect/certs`（JWKS）、`/protocol/openid-connect/auth`（直接复用 `deploy/keycloak-theme/src/theme-builder.mjs` 渲染与 Keycloak 像素一致的「登录到 灵控智能」登录页，含「使用飞书登录」主 CTA 与平台管理员应急登录表单）、`/broker/feishu/login`（模拟飞书授权回调与精确外部账号映射）、`/protocol/openid-connect/token`（严格校验 PKCE `code_verifier` S256 与 `redirect_uri`）、`/protocol/openid-connect/logout`；
  - 既支撑自动化测试 `TC-PRF-003` / `TC-UI-011` 零外网稳定运行，也可在无 Docker 环境下供开发者一键本机实测完整「登录页 → 飞书登录 → 个人工作台」浏览器闭环与 Headless Chrome 截图！

### D-7 `FASRUN-PORTAL-WEB` BFF OIDC 登录会话、安全校验与个人工作台真实身份接入（Wave 2）
对应需求：R-identity-010、R-identity-001、R-identity-006、R-identity-008
做法：
- **BFF OIDC Authorization Code + PKCE (`S256`) 会话层**（新增 `apps/fasrun-portal-web/src/auth.ts` 并在 `apps/fasrun-portal-web/src/host.ts` 集成，零新增外部依赖，复用 Node `node:crypto` 与既有 `jose`）：
  - 触发条件：通过环境变量 `FASRUN_OIDC_ISSUER`（及 `FASRUN_OIDC_CLIENT_ID`、可选 `FASRUN_OIDC_CLIENT_SECRET`、`FASRUN_PORTAL_BASE_URL`、`FASRUN_PORTAL_SESSION_SECRET`）或 `PortalHostOptions.oidc` 显式开启；**未配置时完全保持既有演示模式行为**，确保现有 `host.test.ts` 与 `TC-UI-001`–`TC-UI-010` 零破坏；
  - 路由与安全边界：
    1. `GET /auth/login`：校验并净化 `returnTo`（仅允许以单 `/` 开头且非 `//` 的站内相对路径，彻底阻断 Open Redirect），生成 `state`、`nonce`、`code_verifier`（`S256` `code_challenge`），写入 `HttpOnly; SameSite=Lax; Path=/` 短期事务 Cookie，302 跳转 Keycloak 授权端点（支持 `?idp_hint=feishu` 透传 `kc_idp_hint=feishu`）；
    2. `GET /auth/callback`：严格比对回调 `state` 与事务 Cookie（不匹配返回 `400` 拒绝 CSRF），向 Keycloak Token 端点换取 Token，使用 `jose` 校验 `id_token` 签名、发行方、受众与 `nonce`，解析真实身份（`org_id`、`member_id`、`sub`、`name`、`email`、`roles`、登录来源 `feishu | local_admin`），如有配置 `FASRUN_PORTAL_CORE_URL` 则进一步拉取权威有效权限与可访问范围；签发加密/签名 `HttpOnly; SameSite=Lax; Path=/` 会话 Cookie 并清除事务 Cookie，302 跳转至安全 `returnTo`（默认 `/` 个人工作台）；
    3. `GET /auth/session`：已登录返回脱敏会话快照（含组织名「灵控智能」、团队、成员姓名/邮箱/外部连接状态、角色列表、有效权限数组、可访问范围与身份提供方；绝不向浏览器暴露 `refresh_token` 或明文 `access_token`），未登录返回 `401`；
    4. `POST /auth/logout`：清除本地 BFF 会话 Cookie，若配置了 `coreUrl` 则通知 `POST /api/identity/v1/me/logout` 仅撤销当前会话（绝不影响 PAT 与已授权客户端），返回 Keycloak `end_session_endpoint` 登出跳转 URL（带 `post_logout_redirect_uri`）；
    5. 门户受保护 HTML 页面拦截：OIDC 模式开启且请求非 `/auth/*`、`/healthz`、`/readyz`、`/static/*` 的浏览器导航无有效会话 Cookie 时，自动 302 重定向到 `/auth/login?returnTo=<encodedPath>`；
    6. `/api/*` 反向代理：自动从当前 BFF 会话注入 `Authorization: Bearer <access_token>` 与当前组织/团队范围头转发至 `FASRUN-CORE-SVC`。
- **前端真实会话水合与退出闭环**（更新 `apps/fasrun-portal-web/src/web/index.tsx` 与 `PortalWorkbenchApp.tsx`）：
  - 在 `PortalWorkbenchApp` 新增可选 `authSession`（真实登录会话快照）与 `onLogoutConfirmed` 回调：当传入真实 `authSession` 时，动态以当前登录用户、真实组织（「灵控智能」及所属团队）与服务端有效权限集合驱动整个 App Shell（顶栏头像、工作空间卡片、面包屑、侧栏权限裁剪、管理控制台入口与 B19 个人资料）；
  - 浏览器入口 `BrowserApp` 在挂载时探测 `/auth/session`（仅当 `authMode === 'oidc'` 或服务端存在有效会话时接管；401 时引导跳转 `/auth/login`；无 OIDC 配置时继续零改动走演示模式）；
  - 顶栏「退出登录」确认后在 OIDC 模式下调用 `POST /auth/logout` 并跳转到返回的 Keycloak 登出地址，回到「登录到 灵控智能」登录页。

### D-8 Wave 2 端到端测试（`TC-PRF-003`、`TC-UI-011`）与实机截图验收
对应需求：R-identity-010、R-identity-001、R-identity-006、R-identity-008
做法：
- **`TC-PRF-003` 初装引导与 OIDC/飞书安全闭环测试**（分布于 `apps/fasrun-dev-cli/src/startup.test.ts` 与 `apps/fasrun-portal-web/src/auth-oidc.test.ts`）：
  - 验证 `fasrun startup` 确认门禁（无 `--confirm` 零写入）、`--confirm` 生成「灵控智能」组织/默认团队/超管/成员与 Keycloak Realm（`loginTheme: "fasrun"`、`displayName: "灵控智能"`、`alias: "feishu"` 飞书 IdP、零明文密钥）及二次执行完全幂等；
  - 验证职责分离（超管不同时拥有 `platform_auditor`）、飞书外部账号精确映射（不按相似用户名猜测）、PKCE `S256` 校验、非法 `state` 400 拒绝、跨站 `returnTo` 防 Open Redirect 拒绝/回落，以及退出登录使会话 Cookie 立即失效而 PAT 持续可用。
- **`TC-UI-011` 登录页 → 飞书登录 → 个人工作台端到端 UI 验收**（新增 `apps/fasrun-portal-web/src/portal-oidc-login-flow.test.tsx`）：
  - 启动本地零外网 Keycloak/飞书模拟器 + `FASRUN-PORTAL-WEB`（OIDC 模式），验证未登录访问 `/` → 302 至展示「登录到 灵控智能」与「使用飞书登录」的登录页 → 飞书登录回调 → 302 进入个人工作台渲染真实「灵控智能」组织、登录成员姓名与服务端有效权限（普通成员隐藏管理控制台、组织管理员/超管可见对应入口）→ 点击退出登录回到登录页，且浅色/深色 `axe-core` 零 serious/critical。
- **Headless Chrome 实机截图验收**：
  - Wave 2 代码 PR 由 AGY 在本机拉起零外网 Keycloak/飞书模拟器 + `FASRUN-PORTAL-WEB`（OIDC 模式），用 Headless Chrome 依次截取：① Keycloak「登录到 灵控智能」登录页（含飞书 SSO 主 CTA 与应急登录折叠入口）、② 飞书登录后跳转进入的「灵控智能」个人工作台、③ 管理员视角管理控制台，推送至 `origin/assets/pr-screenshots/SF-10-T002/` 并内嵌至 PR 正文。

## 接口与数据的变化
- **零新增后端数据库表结构与迁移、零新增外部 npm 依赖**（Wave 1 与 Wave 2 均复用既有 `identity` schema 与 `jose` / `node:crypto`）。
- **Wave 1 内部前端包增量导出**（已由 PR #210 交付）：
  - `@fasrun/ui`、`@fasrun/frontend-plugin-api`、`@fasrun/frontend-app`、`@fasrun/plugin-identity-web` 壳层与令牌增量导出。
- **Wave 2 新增 CLI、内部服务、BFF 路由与部署资产**：
  - CLI：`fasrun startup`（支持 `--org-name` 默认「灵控智能」、`--org-slug`、`--portal-url`、`--keycloak-url`、`--feishu-app-id`、`--feishu-secret-env`、`--output-dir`、`--plan-only`、`--confirm`）。
  - 内部服务与模拟器：`@fasrun/plugin-identity-backend` 新增 `runStartupBootstrap`；`@fasrun/test-utils` 新增 `createOidcFeishuSimulator`（仅绑定 `127.0.0.1`）。
  - 门户 BFF 路由（OIDC 模式启用）：`GET /auth/login`、`GET /auth/callback`、`GET /auth/session`、`POST /auth/logout`。
  - 部署编排：`deploy/keycloak/realm-builder.mjs`、`deploy/keycloak/docker-compose.yml`（绑定 `127.0.0.1:8080`）及 `deploy/helm/fasrun/` 可选 Realm 导入挂载。

## 影响范围
- Wave 1（已合入）：`packages/ui`、`packages/frontend-plugin-api`、`packages/frontend-app`、`plugins/identity/identity-web`、`plugins/entry/entry-web`、`plugins/governance/governance-web`、`apps/fasrun-portal-web`、`deploy/keycloak-theme`。
- Wave 2：`plugins/identity/identity-backend`、`packages/test-utils`、`apps/fasrun-dev-cli`、`apps/fasrun-portal-web`、`deploy/keycloak/`、`deploy/keycloak-theme/`、`deploy/helm/fasrun/`。

## 风险与回退
| 风险 | 应对 |
| --- | --- |
| 顶栏与侧栏结构重排破坏 M3/M4/M5 既有端到端壳层测试或 RBAC 角色可见性边界 | 保持全部核心 `data-testid`、插件注册表保护边界与角色权限矩阵不变；先执行全量 `apps/fasrun-portal-web`、`packages/frontend-app`、`packages/ui` 与前端插件单测，再补 `TC-UI-010` 逐角色验证 |
| 多个浮层（Popover）、420px 抽屉与模态弹窗同时触发导致层级冲突或 `ESC` 关闭顺序混乱 | 统一在门户壳层维护互斥状态机（Popover 互斥、Drawer 互斥、`ESC` 严格按 Modal → Drawer → Popover 逐层关闭）并在 `TC-UI-010` 中覆盖回归 |
| 品牌蓝浅晕底、折叠提示与 32px 状态栏在浅色/深色模式下出现对比度不足 | 在 `packages/ui/src/tokens.css` 统一管理双主题语义色并在 `TC-UI-010` 对工作台与管理台浅/深双模式跑 `axe-core`（含色彩对比度）零 serious/critical 校验 |
| 管理控制台 30 秒状态栏刷新定时器或键盘监听在组件卸载后泄漏 | 在 `useEffect` 中严格返回 `clearInterval` / `removeEventListener` 清理函数，单测 unmount 后校验无残留告警 |
| 门户开启 OIDC 登录拦截后破坏既有无 OIDC 环境变量的本地预览与 `TC-UI-001`–`TC-UI-010` 回归测试 | OIDC 会话拦截仅在显式配置 `FASRUN_OIDC_ISSUER` 或 `PortalHostOptions.oidc` 时激活；未配置时 100% 沿用演示模式，零影响旧测试 |
| OIDC 登录回调遭遇 CSRF、Open Redirect、明文 Token 泄露给前端脚本或凭据写入 Git | 强制校验 PKCE `S256` + `state` + `nonce`；`returnTo` 严格限制单 `/` 站内路径；Token 仅存 BFF `HttpOnly; SameSite=Lax` 会话且 `/auth/session` 不返回明文令牌；飞书 Secret 仅走环境变量引用并经 `gitleaks` 校验 |
| `fasrun startup` 重复执行产生重复组织/用户或破坏职责分离 | 所有写入按固定 slug/外部主体做幂等 upsert；超管强制校验不与 `platform_auditor` 冲突；无 `--confirm` 严禁任何落盘/写库操作 |

- 回退：每个任务独立分支与独立 PR；不涉及数据库迁移或破坏性 API 改动；OIDC 模式与 Helm Realm 导入均默认按开关/环境变量启用，可按任务 PR 粒度安全回退而零影响既有 M0–M5 与 Wave 1 功能。

## 项目长期约束检查
对照根目录 [Fasfile](../../../Fasfile) 逐项检查：

| 约束 | 本设计 | 是否满足 |
| --- | --- | --- |
| 先规格后代码 | 需求层 PR #207 已由 `@PontusAI` 批准合并；本设计层 PR 经 `zjh1978` 批准合并后再提交任务层 PR 与代码 PR | 满足 |
| 技术栈：Node 24、pnpm 12、TS 6.0、ESLint 10.13、Vitest 4.1.12 | 全量沿用既有工具链，Wave 1 零新增外部 npm 依赖 | 满足 |
| 依赖方向规则（插件间只依赖 `-common`/`-node`/`-react`，`-web` 仅由宿主装配） | 壳层原语归属 `@fasrun/ui` 与 `@fasrun/frontend-app`，业务页面与插件继续仅在 `apps/fasrun-portal-web` 装配 | 满足 |
| 许可证（根目录 AGPL-3.0，基础包 Apache-2.0 且不依赖 AGPL） | 不新增包、不改变既有包许可证与依赖方向 | 满足 |
| 品牌规范与业务红线 | 保留 `Fasrun 帆驭` 品牌字标与 `Cloud` 胶囊；个人订阅永不折算金额；严格执行服务端 RBAC 角色可见性边界 | 满足 |
| 测试与无障碍质量门槛 | 保留 `TC-UI-003`–`TC-UI-009` 全绿，新增 `TC-UI-010`，浅/深主题 `axe-core` 零 serious/critical，附本地 Headless Chrome 截图 | 满足 |
| 密钥/令牌/内部主机名不入库；本机只绑定 `127.0.0.1` | 全部演示数据沿用既有星河科技脱敏夹具，本地预览与截图服务仅绑定 `127.0.0.1` | 满足 |
| 全部 13 项 CI 必须检查 | 提交前本地执行 `fasrun spec validate`、`pnpm format`、`gitleaks`、`commitlint` 与 DCO 检查 | 满足 |
