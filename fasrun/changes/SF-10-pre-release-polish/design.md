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

### D-6 Keycloak 26 Realm 清单、真实飞书开放平台 Identity Provider 配置与本机联调编排（Wave 2）
对应需求：R-identity-010、R-identity-001、R-identity-006
做法：
- **标准 Keycloak 26 Realm 声明式构建器**（新增 `deploy/keycloak/realm-builder.mjs` 与 `deploy/keycloak/docker-compose.yml`，并在 `deploy/helm/fasrun/templates/keycloak.yaml` 与 `values.yaml` 保持向后兼容的可选 `realmImport` 挂载）：
  - 生成标准 Keycloak 26 Realm JSON（`realm: "fasrun"`、`displayName: "灵控智能"`、`loginTheme: "fasrun"`、`internationalizationEnabled: true`、`defaultLocale: "zh-CN"`）：
    - OIDC 客户端 `fasrun-web`（Authorization Code + PKCE `S256`、`standardFlowEnabled: true`、`directAccessGrantsEnabled: false`、`redirectUris: ["<portalUrl>/auth/callback"]`、`webOrigins: ["<portalUrl>"]`、Protocol Mappers 注入 `org_id`、`member_id`、`roles` 声明）；
    - OIDC 设备授权客户端 `fasrun-cli`（`oauth2.device.authorization.grant.enabled: true`）延续 `R-identity-001.S2` / `R-identity-006.S1`；
    - **真实飞书开放平台 Identity Provider**（`alias: "feishu"`、`providerId: "oidc"`、`displayName: "飞书"`、`enabled: true`、`firstBrokerLoginFlowAlias: "first broker login"`）：直接对接真实飞书开放平台企业自建应用端点（`authorizationUrl: "https://open.feishu.cn/open-apis/authen/v1/authorize"`、`tokenUrl: "https://open.feishu.cn/open-apis/authen/v1/oidc/access_token"`、`userInfoUrl: "https://open.feishu.cn/open-apis/authen/v1/user_info"`，不走运行时模拟器），同时生成清晰标注的回调地址（`<keycloakUrl>/realms/fasrun/broker/feishu/endpoint`）供在飞书开放平台后台「安全设置 → 重定向 URL」中直接配置；`clientId` 与 `clientSecret` 采用环境变量注入（`FASRUN_FEISHU_APP_ID` / `FASRUN_FEISHU_APP_SECRET`），零真实凭据入仓；
    - 初始超级管理员与默认成员用户映射（对应 `login.ftl` 中 `#social-feishu` 主按钮直连真实飞书登录，以及 `details.fasrun-local-emergency` 平台管理员应急登录，确保登录页标题自动渲染「登录到 灵控智能」）。
  - `deploy/keycloak/docker-compose.yml` 仅绑定 `127.0.0.1:8080`，挂载 `deploy/keycloak-theme/theme/fasrun` 登录主题与生成的 `realm-fasrun.json`，读取本机未入库环境变量（`FASRUN_FEISHU_APP_ID` / `FASRUN_FEISHU_APP_SECRET`）支持本机一键启动真实 Keycloak 26 直连真实「灵控智能」飞书组织。
  - **严格区分运行时与离线 CI 测试**：运行时零模拟飞书服务，全部直连真实飞书开放平台；仅在 Vitest 自动化单测文件内部使用轻量 OIDC 协议测试桩（`127.0.0.1` 临时端口 + `jose` RS256 签名）保证离线 CI 零外网凭据稳定通过。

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
  - 在离线单测中通过本地 OIDC 协议测试桩配合 `FASRUN-PORTAL-WEB`（OIDC 模式），验证未登录访问 `/` → 302 至展示「登录到 灵控智能」与「使用飞书登录」的登录页 → 飞书 OIDC 回调 → 302 进入个人工作台渲染真实「灵控智能」组织、登录成员姓名与服务端有效权限（普通成员隐藏管理控制台、组织管理员/超管可见对应入口）→ 点击退出登录回到登录页，且浅色/深色 `axe-core` 零 serious/critical。
- **Headless Chrome 实机截图验收**：
  - Wave 2 代码 PR 由 AGY 在本机拉起真实 Keycloak 26（挂载 `fasrun` 主题与「灵控智能」Realm + 真实飞书 IdP）与 `FASRUN-PORTAL-WEB`（OIDC 模式），用 Headless Chrome 依次截取：① 真实 Keycloak「登录到 灵控智能」登录页（含直连飞书开放平台的「使用飞书登录」主 CTA 与应急登录折叠入口）、② 登录后跳转进入的「灵控智能」个人工作台、③ 管理员视角管理控制台，推送至 `origin/assets/pr-screenshots/SF-10-T002/` 并内嵌至 PR 正文（已由 PR #213 交付）。

### D-9 统一多租户组织默认业务基础数据幂等初始化（Wave 3）
对应需求：R-orchestration-013、R-knowledge-001
做法：
- **统一组织基础数据初始化器**（新增 `plugins/knowledge/knowledge-backend/src/application/org-defaults-bootstrap.ts` 并在 `apps/fasrun-core-svc/src/host.ts`、`plugins/identity/identity-backend/src/application/startup-bootstrap.ts` / `apps/fasrun-dev-cli/src/lib/startup.ts` 中联动调用，复用既有 PostgreSQL 表，**零新增数据库迁移**）：
  - 每次新组织经 `fasrun startup` 创建、由平台管理员经 `POST /api/identity/v1/platform/organizations` 开通，或首次在 `fasrun-core-svc` 中触发组织初始化检查时，严格在 `withOrg(orgId)` 事务内按稳定业务键（`slug` / `key` / `name`）执行幂等 `ON CONFLICT DO NOTHING` 初始化：
    1. **内置处理流程模板（`knowledge.process_template`）**：`std-feature-flow`（标准功能开发）、`fast-bugfix-flow`（缺陷快速修复）、`legacy-onboarding-flow`（存量项目接入）；
    2. **默认规格模板与组织研发规范（`knowledge.spec_template`、`knowledge.org_guideline`）**：标准需求/设计/任务三层模板与默认安全/代码评审规范基线；
    3. **默认执行环境模板（`environment.env_template`）**：默认 Node 24 标准沙箱模板（供仓库配置与发起工作下拉选用）；
    4. **默认组织安全策略与预算基线（`governance.security_policy`、`governance.budget_limit`）**：默认组织自主等级上限 `L2` 与默认告警阈值（不阻断初始体验，管理员可在管理台随时调整）；
  - 严格遵守多租户 RLS 隔离，重复执行绝不产生重复行且不覆盖组织后续自定义内容。

### D-10 真实 GitHub 仓库接入、`Fasfile` 与 `fasrun/specs/` 现行规格同步（Wave 3）
对应需求：R-orchestration-013、R-connect-001、R-spec-009
做法：
- **GitHub 仓库集成登记与凭据信封加密**（扩展 `plugins/connect/connect-backend/src/application/connect-admin-routes.ts`、`connect-gateway-service.ts` 与 `apps/fasrun-core-svc/src/host.ts`）：
  - 新增 `POST /api/connect/v1/integrations/github`（权限 `integration.manage`）与 `POST /api/connect/v1/integrations/:id/verify`：支持以真实 GitHub Fine-grained PAT（或 GitHub App Installation 凭据）登记连接，凭据经既有 AES-256-GCM 信封加密存入 `connect.external_integration`（严禁明文入库、入日志或返回前端，响应仅返回脱敏摘要与健康状态）；
  - 新增 `POST /api/knowledge/v1/repos/connect`（权限 `repo.settings`）与 `POST /api/knowledge/v1/repos/sync`（权限 `repo.settings`）：
    - 校验 `owner/repo` 格式（例如直接接入 `fasrun/fasrun`），绑定默认团队、处理流程模板、执行环境模板与受组织上限约束的自主等级写入 `knowledge.repo_setting`；
    - 通过接入网关或已授权 GitHub API 拉取该仓库默认分支的 `Fasfile`（解析校验后只读缓存至 `knowledge.fasfile_cache`，保留只读边界不提供编辑写回）与 `fasrun/specs/**/spec.md`（使用既有 `@fasrun/plugin-spec-common` 解析并同步至 `spec` 现行规格视图，使「现行规格（B8）」「知识与流程（B9）」「仓库（B10）」立即可见该仓库真实规格与约束）。

### D-11 面向已接入仓库的双通道工单/问题真实受理闭环（Wave 3）
对应需求：R-orchestration-013、R-orchestration-001、R-connect-002
做法：
- **通道 1：工作台 B6 直提真实落库**（补齐 `plugins/orchestration/orchestration-backend/src/application/orchestration-routes.ts` 与 `apps/fasrun-core-svc/src/host.ts` 联动）：
  - `POST /api/orchestration/v1/works` 校验目标仓库已在当前组织纳管且调用者具备 `work.create`，签发不可变 `auth_` 授权记录并持久化写入 `orchestration.work`，同步生成一条初始待办/受理确认通知（`entry.todo` / `entry.notification`）与只追加审计事件；`GET /api/orchestration/v1/works` 与 `GET /api/orchestration/v1/works/:id` 完整返回当前组织真实工作列表与详情（含来源渠道、授权记录、关联外部工单链接与状态）。
- **通道 2：GitHub Issue Webhook 推送 + 主动拉取同步**（扩展 `plugins/connect/connect-backend`、`apps/fasrun-connect-svc` 与 `apps/fasrun-core-svc`）：
  - **Webhook 推送**：沿用并贯通 `fasrun-connect-svc` 的 `POST /webhooks/github`（HMAC-SHA256 验签 + `connect.webhook_inbox` 幂等去重）→ 标准化为统一工单讨论事件 → 转发 `fasrun-core-svc` 两层受理引擎创建真实工作与待办；
  - **主动拉取同步（面向本机无公网回调地址场景）**：新增 `POST /api/connect/v1/integrations/:id/sync-issues`（权限 `integration.manage` 或 `work.create`，支持传入 `repo: "owner/repo"` 与可选标签过滤），通过接入网关向真实 GitHub REST API（`GET /repos/{owner}/{repo}/issues?state=open`）拉取仓库未关闭 Issue，对每条 Issue 以 `github:issue:<owner>/<repo>#<number>` 为幂等外键写入收件箱并送入两层受理引擎：
    - 外部提交者按 `identity` 精确外部账号关联解析成员（绝不按用户名猜测，未关联时标记待管理员确认或保留明确未关联提示）；
    - 已受理过的 Issue 重复同步严格幂等跳过，绝不重复创建工作；新受理的 Issue 自动签发 `auth_` 授权记录、创建真实 `Work` 与关联 `Todo` 并记审计。

### D-12 `FASRUN-PORTAL-WEB` 全面接入多租户真实 API 与 Wave 3 验收（`TC-ONB-001`、`TC-UI-012`）
对应需求：R-orchestration-013、R-entry-006、R-entry-009、R-entry-010
做法：
- **统一多租户门户 API 数据层**（新增 `apps/fasrun-portal-web/src/web/api/portal-api.ts` 并在 `PortalWorkbenchApp.tsx` 接入）：
  - 在 `/auth/session` 返回会话上下文时附带 `apiBacked: boolean`（当 `FASRUN_PORTAL_CORE_URL` 已配置即为 `true`）；当连接后端 Core 时，前端**完全不再使用写死的 `XINGHE_*` 业务数据**，而是统一通过 `/api/*`（经 BFF 自动注入会话 Bearer Token 与 `x-fasrun-org-id` / `x-fasrun-team-id`）加载与提交：
    - 组织与团队范围：`/api/identity/v1/me/scopes`、`/api/identity/v1/me/profile`、`/api/identity/v1/me/permissions`；
    - 工作台与工单受理：`/api/orchestration/v1/works`（B2/B3/B4/B6）、`/api/entry/v1/todos` 与 `/api/entry/v1/todos/:id/resolve`（B2/B16）、`/api/entry/v1/notifications`（B17）；
    - 仓库、知识与规格：`/api/knowledge/v1/{repo-settings,repos/connect,repos/sync,processes,spec-templates,guidelines,fasfile}`（B9/B10）、`/api/spec/v1/current`（B8）；
    - 外部接入与 Issue 同步：`/api/connect/v1/integrations`、`POST /api/connect/v1/integrations/github`、`POST /api/connect/v1/integrations/:id/sync-issues`（C9 / B10 快捷入口）；
  - 切换组织范围或刷新浏览器时重新拉取对应租户的真实数据，新组织未接仓库/未建工作前展示清晰空态引导（「接入第一个开发仓库」/「发起第一项工作」），绝不混入星河演示条目；
  - 离线组件单测（无 Core 上游时）仍可通过显式静态夹具 props 运行，保持既有 `TC-UI-001`–`TC-UI-011` 100% 通过。
- **Wave 3 自动化验收与实机截图**：
  - **`TC-ONB-001`**（新增 `apps/fasrun-core-svc/src/wave3-onboarding-repo-intake.int.test.ts`）：在 Testcontainers PostgreSQL 上验证：① `startup` / 组织开通自动初始化「灵控智能」默认业务基础数据且与组织 B 严格 RLS 隔离、二次执行幂等；② 接入 GitHub 仓库（单测内用 `127.0.0.1` 本地 GitHub HTTP 协议桩返回 `Fasfile`、`fasrun/specs/` 与 Open Issues，零真实外网调用与零明文密钥），验证信封加密存储、`Fasfile` 只读缓存与现行规格同步；③ 工作台 `POST /api/orchestration/v1/works`、Webhook 推送、以及主动 `sync-issues`（含重复拉取）均幂等生成真实 Work + `auth_` 授权记录 + Todo，且组织 B 完全不可见；
  - **`TC-UI-012`**（新增 `apps/fasrun-portal-web/src/portal-live-tenant-flow.test.tsx`）：验证门户连接真实多租户 API 后，展示「灵控智能」真实基础数据（绝不出现星河科技假数据）、在界面完成仓库接入与规格/Issue 同步、发起工作并刷新页面持久化、切换组织数据隔离，且浅色/深色 `axe-core` 零 serious/critical；
  - **Headless Chrome 实机截图**：由 AGY 在本机跑通真实多租户流程并截取（组织工作台真实空态/数据、接入 `fasrun/fasrun` 仓库及 `Fasfile`/现行规格视图、发起工作与接收 Issue 后的工作列表/工作详情/待我处理），推送至 `origin/assets/pr-screenshots/SF-10-T003/` 内嵌 PR 正文（已由 PR #215 交付）。

### D-13 步骤级多执行器与模型角色映射（Wave 4）
对应需求：R-orchestration-014、R-orchestration-008
做法：
- **统一角色映射契约**（扩展 `plugins/orchestration/orchestration-common`、`plugins/knowledge/knowledge-backend` 与 `apps/fasrun-core-svc/src/work-executors.ts`、`work-lifecycle.ts`）：
  - 定义 4 个标准步骤执行角色 `StepExecutorRole = 'spec_draft' | 'code_execute' | 'ai_review' | 'ci_repair'`，每个角色允许声明 `{ executor: 'auto' | 'claude-code' | 'codex' | 'agy'; modelPolicy?: ModelPolicy; modelId?: string; reasoningEffort?: ReasoningEffort }`；
  - 优先级顺序：**单次重派/续修覆盖 > 工作发起 `launch.stepExecutors` > 流程模板默认 `stepExecutors` > 工作级 `launch.executor/model` > 组织默认路由策略**；
  - 内置流程模板 `std-feature-flow` 与新增/可选自举模板 `spec-first-dual-agent`（如 `spec_draft: agy`、`code_execute: codex`、`ai_review: agy`、`ci_repair: codex`）在多租户组织默认数据与「知识与流程（B9）」页支持可视化配置；
  - 节点派工前严格按目标步骤角色校验：① 该执行器在组织允许列表内且调用者具备权限；② 在线节点集合中筛选已登录目标执行器且上报可用模型的节点（复用 Wave 3 节点实时模型发现 `environment.execution_node.executors`），跨步可自动调度到不同具备能力的节点，并在 `orchestration.execution` 与「计划 / 执行 / 评审」页完整记录每步 `role`、`executor`、`modelId`、`modelSource`。
- **门户发起与计划/执行视图联动**（扩展 `apps/fasrun-portal-web` 发起工作页 B6、`WorkControlFlow.tsx` 与「知识与流程」流程模板编辑抽屉）：
  - 发起工作（B6）「由谁执行」保留简洁默认单选模式，并提供「按阶段分工（规格 / 编码 / 评审 / 续修）」可展开配置面板，每个阶段直接从节点实报的对应执行器模型清单中下拉选择（零手工填模型 ID），计划画布每个节点卡片直接显示对应执行器徽标与模型摘要。

### D-14 真实 Agent 规格起草与 Spec-First 双 PR 依赖链（Wave 4）
对应需求：R-orchestration-014、R-orchestration-009
做法：
- **真实沙箱化 `front_draft_spec` 派工**（改造 `apps/fasrun-core-svc/src/work-lifecycle.ts` 与 `work-delivery.ts`）：
  - 当目标仓库配置 `spec_first: true`（由只读 `Fasfile` 或仓库设置识别）或步骤配置启用真实规格起草时，`front_draft_spec` 不再写入写死的模板占位文案，而是生成可信规格起草提示词（仅注入受信任工单需求、`Fasfile` 规则、既有 `fasrun/specs/` 索引与变更模板，严禁混入未清洗外部评论）并向匹配 `spec_draft` 角色的执行节点派发 `EXE-<workSeq>-<n>` 沙箱执行；
  - 执行器在隔离工作树中新建/修订 `fasrun/changes/<changeId>/`（`meta.yaml`、`requirements.md`、`design.md`、`tasks.md`、`specs/<domain>/spec.md`），并在沙箱内执行仓库配置的规格校验命令（默认 `node apps/fasrun-dev-cli/bin/run.js spec validate fasrun/` 或 `fasrun spec validate`）；校验失败时自动返回诊断并允许按上限续修，未通过校验绝不发布 Spec PR。
- **Spec PR 创建、阻塞关卡与合入解锁代码执行**（扩展 `apps/fasrun-core-svc/src/work-delivery.ts`、`plugins/connect/connect-backend/src/application/github-pr.ts`、`git-remote.ts`）：
  - 规格起草执行成功并产出合规提交后，沿用零凭据 Git Bundle 机制将 `attempt.bundle` 上送 `fasrun-core-svc` → `fasrun-connect-svc` `publishPr`，推送独立分支 `fasrun/<workKey>-spec`（如 `fasrun/WRK-1005-spec`）并创建 Spec PR（PR 标题遵循仓库规范，正文关联工作编号与来源工单）；
  - 在工作交付记录（`delivery.prs`）中登记 `{ kind: 'spec', order: 1, branch: 'fasrun/<workKey>-spec', prNumber, prUrl, state: 'open' }`，同步创建一条「等待审批并合入规格 PR」人工待办，并将工作阶段推进至 `awaiting_spec_pr_merge`（阻塞编码阶段）；
  - 当用户审批合入 Spec PR 并通过定时/Webhook/手动「同步 PR」检测到 Spec PR `state === 'merged'` 后，系统自动解锁并触发编码阶段：派工指令携带 `fetchBaseBeforeAttempt: true`（节点先 `git fetch` 刷新 `baseBranch` 获取刚合入的规格与 `tasks.md`），编码执行完成并产出代码 PR 时登记 `{ kind: 'code', order: 2, branch: 'fasrun/<workKey>', prNumber, dependsOnPrNumber: specPrNumber }`，与原型评审页双 PR 依赖链完全对齐；
  - 对未启用 `spec_first` 或无远端连接器的纯本地演示仓库，保留工作台内「确认规格直接进入编码」回退路径以保证现有工作流零破坏。

### D-15 仓库提交门禁注入与隔离工作树依赖缓存安全复用（Wave 4）
对应需求：R-orchestration-014、R-orchestration-008
做法：
- **仓库级提交门禁与作者身份**（扩展 `apps/fasrun-node-svc/src/execution-runner.ts`、`apps/fasrun-dev-cli/src/lib/node-dispatch.ts` 与 `apps/fasrun-core-svc/src/work-context.ts`）：
  - `fasrun-core-svc` 从目标仓库 `Fasfile` / 仓库设置提取 `commitPolicy`（`requireDco: boolean`、`requireConventionalCommit: boolean`、`requireChangesetForPackages?: string[]`、`signOffName`、`signOffEmail`、`coAuthor?: string`），随派工上下文下发给节点；
  - `execution-runner.ts` 告别硬编码 `Fasrun Node <node@example.invalid>`：使用组织/工作关联的合规机器人或触发人签发身份配置工作树局部 `user.name` / `user.email`，并在执行提示词中明确告知 DCO、Conventional Commits 与 Changeset 约束；
  - 若执行器已改动文件但未提交或提交漏带 `Signed-off-by` / 不符合 Conventional Commits，节点在生成 Git Bundle 前执行确定性提交门禁检查（必要时在安全边界内补齐 `Signed-off-by` 尾标或规范提交，对不合规提交标题或缺失必要 changeset 时按策略拦截并在执行摘要中明确报告错误原因，杜绝明知会挂 CI 的脏提交推送到 GitHub）。
- **隔离工作树只读依赖缓存安全复用**（扩展 `apps/fasrun-node-svc/src/execution-runner.ts` 与沙箱 Profile 构建器）：
  - 在 `~/.fasrun/worktrees/<workId>/attempt-<n>/` 创建隔离工作树后，若检测到宿主机本地源仓库（或节点配置的 `pnpmStoreDir` / `PNPM_HOME`）存在 pnpm store 或预热缓存，节点将 pnpm store 目录以**只读权限**挂载进 macOS Seatbelt（`file-read*`）与 Linux bubblewrap（`--ro-bind`），并在沙箱环境变量中注入 `COREPACK_ENABLE_STRICT=0`、`PNPM_STORE_DIR` 及只读缓存提示，同时支持在宿主机准备隔离工作树阶段（沙箱启动前、零执行器代码参与）以 `pnpm install --offline --prefer-offline --ignore-scripts` 或硬链接/写时复制克隆依赖到当前尝试工作树的 `node_modules`（严禁符号链接指向源仓库可写目录，确保沙箱内写入 100% 被禁锢在当前尝试工作树内）；
  - 沙箱退出时保持现有清理逻辑，绝不污染本地源工作区，且同步升级 `apps/fasrun-dev-cli` 节点 CLI 版本号（`0.1.7 → 0.1.8`）以支持 `fasrun node upgrade --confirm` 平滑滚动升级。

### D-16 PR CI 失败与评审打回原分支续修回路与 Wave 4 验收（`TC-SELF-001`、`TC-UI-013`）
对应需求：R-orchestration-014、R-orchestration-009
做法：
- **PR CI 与评审状态自动回流**（扩展 `plugins/connect/connect-backend/src/application/github-pr.ts`、`connect-gateway-service.ts`、`apps/fasrun-connect-svc` 与 `apps/fasrun-core-svc/src/work-delivery.ts`）：
  - 在 `github-pr.ts` 扩展拉取失败检查详情（`GET /repos/{owner}/{repo}/commits/{sha}/check-runs` 的 `name` / `conclusion` / `output.title` / `output.summary` / `details_url`）与最新 PR 评审意见（`GET /repos/{owner}/{repo}/pulls/{number}/reviews` 与 review comments）；
  - `fasrun-connect-svc` 扩充 GitHub Webhook 处理 `check_run`（`completed` 且失败）、`pull_request`（`closed` + `merged: true` 触发 Spec PR 解锁）与 `pull_request_review`（`changes_requested`）事件并经 HMAC 验签与幂等收件箱转发 `fasrun-core-svc`；同时在 `fasrun-core-svc` 提供无公网 Webhook 场景下的后台低频轮询/按需刷新（仅对存在 `open` PR 的活跃工作按间隔同步，退出时清理定时器防泄漏）。
- **不可信输入隔离与原分支幂等续修**（扩展 `apps/fasrun-core-svc/src/work-lifecycle.ts`、`work-delivery.ts`、`apps/fasrun-node-svc/src/execution-runner.ts`）：
  - 提取的 CI 日志摘要与外部评审评论在送入续修提示词前必须经过敏感凭据脱敏与长度截断，并在数据流对象上显式标记 `taint: 'untrusted'` 与独立数据分隔界（严禁把外部评论当作系统指令执行）；
  - 新增 `POST /api/orchestration/v1/works/:id/repair-pr`（权限 `work.operate` / `work.create`，亦可在策略开启 `autoRepairOnCiFailure` 且未超 `maxCiRepairAttempts`（默认 2 次）时自动触发）：
    - 锁定目标 PR（`spec` 或 `code`）的既有分支名 `targetBranch` 与最新 `headSha`，派发续修尝试 `EXE-<workSeq>-<n+1>`（路由至 `ci_repair` 角色执行器/模型）；
    - 执行节点基于 `targetBranch`（优先拉取远端最新或复用既有分支起点，不回退丢弃前序提交）切出隔离工作树进行修复，生成增量 Git Bundle 上送 `fasrun-connect-svc`；
    - `publishPr` 在检测到同 `headBranch` 已存在打开的 PR 时严格执行**仅推分支更新原 PR**（更新 `headSha`、追加续修记录与刷新 check-runs，绝不新建重复 PR）；
    - 当续修次数达到 `maxCiRepairAttempts` 仍失败时自动停止循环，工作转入 `needs_human` 状态并生成「CI 续修超限需人工介入」待办与通知。
- **Wave 4 自动化验收（`TC-SELF-001`、`TC-UI-013`）**：
  - **`TC-SELF-001`**（新增 `apps/fasrun-core-svc/src/wave4-self-hosting-closure.int.test.ts` 与 `apps/fasrun-node-svc/src/execution-runner.test.ts` 增量）：在 Testcontainers PostgreSQL + `127.0.0.1` GitHub 协议桩 + 沙箱节点测试桩上端到端验证：① 步骤级多执行器分工（`spec_draft: agy` / `code_execute: codex` / `ai_review: agy` / `ci_repair: codex`）及节点能力按步调度与越权拦截；② 真实 Agent 规格起草 + `fasrun spec validate` + Spec PR 创建、未合入阻塞、Spec PR 合入解锁主干刷新与代码 PR 关联（`dependsOnPrNumber`）；③ DCO / Conventional Commits / Changeset 门禁校验与隔离工作树只读 pnpm store 依赖复用；④ PR CI 失败与评审打回经脱敏 + `untrusted` 边界派发 `EXE-*` 原分支续修、幂等更新同一 PR 不重复建 PR，及超重试上限转人工介入；
  - **`TC-UI-013`**（新增 `apps/fasrun-portal-web/src/portal-self-hosting-flow.test.tsx`）：验证发起工作/流程模板配置步骤级多执行器与节点实报模型、工作详情「评审」页双 PR 依赖链（`#1 规格 PR → #2 代码 PR`）与检查失败诊断卡片、触发「原分支续修」并更新执行链/PR 状态，以及浅色/深色 `axe-core` 零 serious/critical（已由 PR #217 交付）。

### D-17 确定性工作流条件路由引擎、去除冗余模板与仓库去强绑定（Wave 5）
对应需求：R-orchestration-015、R-knowledge-001
做法：
- **纯函数工作流匹配引擎**（新增 `plugins/knowledge/knowledge-common/src/workflow-routing.ts` 并由 `@fasrun/plugin-knowledge-common` 导出，前后端共享同一套确定性求值逻辑）：
  - 输入候选工作流列表（`ProcessTemplateRecord[]`）与工作上下文 `WorkflowMatchContext`（`workType`、`specLevel`、`source`、`repoCount`、`severity`、`isBot`、`missingExpected`、`missingReproduction`、`estimatedDays`、`repoFallbackWorkflowId?`、`orgFallbackWorkflowKey?`）；
  - 逐条评估 `frontPhaseDefinition.conditions`（严格遵守 `all` 全部满足、`any` 任一满足、`none` 均不满足语义；无条件块的工作流按 `applicableWorkTypes` 作为弱匹配候选）；
  - 按确定性评分/优先级排序（条件精确命中优先、特化条件数多者优先、用户自定义版本优先于内置默认、同分按稳定模板序），返回 `{ matched, reason, matchedRules, fallbackUsed, candidates }`；
  - 若无任何工作流命中具体条件，依次回落至：① 仓库高级设置中显式配置的可选兜底工作流（若存在且有效）；② 组织级兜底工作流（默认 `three-layer-feature` 或首个适用当前 `workType` 的内置工作流）。
- **精简内置工作流目录，消除条件重复**（更新 `plugins/knowledge/knowledge-common/src/index.ts` 与 `process-catalog.ts`）：
  - 移除 Wave 4 临时新增、与「新功能（三层规格）」条件完全重叠的 `spec-first-dual-agent` 冗余内置模板（回到干净的 5 条标准内置工作流：`small-change`、`standard-bugfix`、`three-layer-feature`、`clarify-first`、`dependency-security-fix`，老组织库中若已写入 `spec-first-dual-agent` 则平滑保留可读但不作为新组织默认重复项）；
  - 让「新功能（三层规格）」与所有标准工作流原生支持 `stepExecutors` 与 `specFirst` 配置，不再为双执行器另起炉灶。
- **后端路由接入与仓库设置去强绑定**（更新 `apps/fasrun-core-svc/src/host.ts`、`work-lifecycle.ts`、`plugins/knowledge/knowledge-web/src/RepositoryEditor.tsx`、`RepositoryDetails.tsx`）：
  - 外部工单受理（GitHub Issue Webhook / 主动同步 / 对话入口）与工作台发起（未显式指定 `processTemplateId` 时）统一调用 `matchWorkflowTemplate(...)` 自动决策工作流，取代直接硬套 `setting.defaultProcessTemplateId`；
  - `POST /api/knowledge/v1/repos/connect` 与 `PUT /api/knowledge/v1/repo-settings` 允许 `defaultProcessTemplateId` 留空（`null` 表示「按工作流规则自动匹配」）；仓库编辑页将原「默认处理流程」降级为高级可选项「可选兜底工作流（留空则按组织/团队工作流规则自动匹配）」，仓库列表与详情展示「自动按工作流规则匹配」或具体兜底工作流名，并完全向后兼容已有数据库记录（**零新增数据库迁移**）。

### D-18 发起工作（B6）极简减负与「知识与工作流」分工可视化（Wave 5）
对应需求：R-orchestration-015、R-orchestration-014
做法：
- **「知识与工作流 → 工作流」成为阶段分工的唯一配置与展示入口**（更新 `plugins/knowledge/knowledge-web/src/Processes.tsx`、`KnowledgeAndProcessesPage.tsx`）：
  - 工作流列表每一行新增「阶段分工」紧凑摘要展示（若已配置 `stepExecutors`，直接呈现如 `规格 AGY · 编码 Codex · 评审 AGY · 续修 Codex`；未配置则显示「按默认策略」），工作流详情抽屉同样完整列出各阶段执行器、模型与推理强度；
  - 工作流「新建 / 编辑」抽屉继续承载完整的 `TemplateAssignments` 阶段分工编辑器（直接读取在线节点实时上报模型清单），作为团队定义多执行器分工的唯一配置中心。
- **发起工作（B6）彻底移除 8 个阶段配置下拉框**（更新 `plugins/orchestration/orchestration-web/src/WorkCreateDrawer.tsx`）：
  - 删除第 3 步「由谁执行」中折叠展开的 `<StepAssignments>` 8 个下拉框表单；
  - 工作类型 / 规格层级（或关联外部工单）变化时，前端实时调用共享纯函数 `matchWorkflowTemplate(...)` 计算并高亮展示当前命中的工作流与命中原因（如 `已按条件自动匹配：新功能（三层规格）· 工单类型 = 需求`，同时保留紧凑下拉允许用户一键切换为其他适用工作流）；
  - 第 3 步「由谁执行」按当前选中工作流动态收口：
    - 若选中工作流**已配置阶段分工**：默认展示一行清爽的只读分工条（`按工作流「新功能（三层规格）」分工：规格 AGY → 编码 Codex → 评审 AGY → 续修 Codex` +「调整工作流」跳转至 `/knowledge` 的链接）+ 模型调用方式选择；同时提供一个默认关闭的轻量开关「仅本次改用单一执行器」，勾选后才展开传统的单执行器/模型选择器（勾选提交时将工作级 `executor` 覆盖传给后端而不传 `stepExecutors`）；
    - 若选中工作流**未配置阶段分工**（如「小改动」）：直接展示简洁的单执行器 + 模型 + 调用方式选择，零多余控件。

### D-19 全站「工作流」术语统一与 Wave 5 验收（`TC-WF-001`、`TC-UI-014`）
对应需求：R-orchestration-015
做法：
- **全站用户可见命名统一为「工作流」**（更新 `apps/fasrun-portal-web/src/web/messages.ts`、`shell/`、`TenantPage.tsx`、`plugins/knowledge/knowledge-web/`、`plugins/orchestration/orchestration-web/`、`plugins/entry/entry-web/`、`plugins/insight/insight-web/`、`apps/fasrun-core-svc/src/host.ts` 等 20 处用户文案文件）：
  - 侧栏导航、面包屑、命令面板与页面主标题：`知识与流程` → **`知识与工作流`**；
  - 知识库主标签页与列表：`处理流程` → **`工作流`**、`新建流程` → **`新建工作流`**、`全部流程` → **`全部工作流`**、`默认处理流程` → **`工作流匹配 / 兜底工作流`**、`流程模板` → **`工作流`**（在控制流来源、运行模型来源标签、工作详情与入门引导中同步统一）；
  - 严格保持路由路径（`/knowledge`）、公开 HTTP/MCP 接口路径（`/api/knowledge/v1/processes` 等）及请求/数据库字段（`processTemplateId`、`defaultProcessTemplateId`）**100% 向后兼容**，零破坏性契约变更；
  - 同步更新既有前端单测与集成测试中对旧文案（`知识与流程` / `处理流程` / 5 条默认工作流）的断言，保持全仓测试零回归。
- **Wave 5 自动化验收**：
  - **`TC-WF-001`**（新增 `plugins/knowledge/knowledge-common/src/workflow-routing.test.ts` 与 `apps/fasrun-core-svc/src/wave5-workflow-routing.int.test.ts`）：验证纯函数 `matchWorkflowTemplate` 对小改动/缺陷/三层需求/先澄清/安全告警/未命中兜底的确定性路由与优先级、仓库留空 `defaultProcessTemplateId` 时同一仓库按不同工作类型与规模自动命中不同工作流（含外部 Issue 与工作台发起）、仓库高级兜底仅在未命中条件时生效，以及「仅本次改用单一执行器」与工作流阶段分工的路由优先级；
  - **`TC-UI-014`**（更新/扩展 `apps/fasrun-portal-web/src/portal-self-hosting-flow.test.tsx` 并覆盖 `WorkCreateDrawer`、`Processes`、`RepositoryEditor`）：验证全站导航与核心页统一使用「工作流 / 知识与工作流」（无「处理流程」文案残留）、工作流列表与详情直接展示阶段分工胶囊、仓库设置默认「按工作流规则自动匹配」、发起工作第 3 步无 8 个阶段下拉框且自动实时匹配工作流并只读展示分工链 + 轻量单一执行器覆盖开关，及浅色/深色 `axe-core` 零 serious/critical。

## 接口与数据的变化
- **零新增外部 npm 依赖**（Wave 1–4 均沿用既有依赖，严禁破坏既有公开 HTTP/MCP 契约）。
- **Wave 1 内部前端包增量导出**（已由 PR #210 交付）：
  - `@fasrun/ui`、`@fasrun/frontend-plugin-api`、`@fasrun/frontend-app`、`@fasrun/plugin-identity-web` 壳层与令牌增量导出。
- **Wave 2 新增 CLI、内部服务、BFF 路由与部署资产**（已由 PR #213 交付）：
  - CLI：`fasrun startup`；`@fasrun/plugin-identity-backend` `runStartupBootstrap`；门户 BFF OIDC 路由；`deploy/keycloak/` 与 Helm 可选导入。
- **Wave 3 新增内部服务、HTTP 路由与增量迁移**（已由 PR #215 交付）：
  - 后端服务：`@fasrun/plugin-knowledge-backend` `bootstrapOrganizationDefaults`、`work-lifecycle.ts` / `work-delivery.ts`、全站编码与节点实时模型发现。
  - HTTP 接口：`POST /api/connect/v1/integrations/github`、`/verify`、`/sync-issues`、`POST /api/knowledge/v1/repos/connect`、`/sync`、工作交付与 PR 同步路由。
- **Wave 4 新增内部契约、HTTP 路由与可选向后兼容增量数据字段**（已由 PR #217 交付）：
  - 编排与流程契约：流程模板与工作发起配置新增可选 `stepExecutors`（按 `spec_draft | code_execute | ai_review | ci_repair` 映射执行器与模型）；节点 CLI 升级 `0.1.7 → 0.1.8`；新增 `POST /api/orchestration/v1/works/:id/repair-pr` 与 GitHub Webhook `check_run` / `pull_request` / `pull_request_review` 同步。
- **Wave 5 新增共享路由纯函数与向后兼容契约调整**（零新增数据库迁移、零新增外部 npm 依赖、零公开 API 破坏性变更）：
  - `@fasrun/plugin-knowledge-common` 新增并导出 `matchWorkflowTemplate` 确定性路由函数与 `WorkflowMatchContext` / `WorkflowMatchResult` 类型；
  - `POST /api/knowledge/v1/repos/connect`、`PUT /api/knowledge/v1/repo-settings` 与 `workCreateOptions` 支持 `defaultProcessTemplateId: null`（表示自动按工作流规则匹配），并保持所有现有路径与字段名兼容；
  - 发起工作 `WorkLaunchSchema` 新增可选 `overrideWorkflowExecutors?: boolean`（标识「仅本次改用单一执行器」临时覆盖工作流阶段分工）。

## 影响范围
- Wave 1（已合入）：`packages/ui`、`packages/frontend-plugin-api`、`packages/frontend-app`、`plugins/identity/identity-web`、`plugins/entry/entry-web`、`plugins/governance/governance-web`、`apps/fasrun-portal-web`、`deploy/keycloak-theme`。
- Wave 2（已合入）：`plugins/identity/identity-backend`、`apps/fasrun-dev-cli`、`apps/fasrun-portal-web`、`deploy/keycloak/`、`deploy/keycloak-theme/`、`deploy/helm/fasrun/`。
- Wave 3（已合入）：`plugins/knowledge/`、`plugins/spec/`、`plugins/connect/`、`plugins/orchestration/`、`plugins/entry/`、`plugins/environment/`、`plugins/identity/identity-backend`、`apps/fasrun-core-svc`、`apps/fasrun-connect-svc`、`apps/fasrun-node-svc`、`apps/fasrun-dev-cli`、`apps/fasrun-portal-web`。
- Wave 4（已合入）：`plugins/orchestration/`、`plugins/knowledge/`、`plugins/connect/`、`plugins/environment/`、`plugins/spec/`、`apps/fasrun-core-svc`、`apps/fasrun-connect-svc`、`apps/fasrun-node-svc`、`apps/fasrun-dev-cli`、`apps/fasrun-portal-web`。
- Wave 5：`plugins/knowledge/`、`plugins/orchestration/`、`plugins/entry/`、`plugins/insight/`、`apps/fasrun-core-svc`、`apps/fasrun-portal-web`。

## 风险与回退
| 风险 | 应对 |
| --- | --- |
| 顶栏与侧栏结构重排破坏 M3/M4/M5 既有端到端壳层测试或 RBAC 角色可见性边界 | 保持全部核心 `data-testid`、插件注册表保护边界与角色权限矩阵不变；先执行全量 `apps/fasrun-portal-web`、`packages/frontend-app`、`packages/ui` 与前端插件单测，再补 `TC-UI-010` 逐角色验证 |
| 多个浮层（Popover）、420px 抽屉与模态弹窗同时触发导致层级冲突或 `ESC` 关闭顺序混乱 | 统一在门户壳层维护互斥状态机（Popover 互斥、Drawer 互斥、`ESC` 严格按 Modal → Drawer → Popover 逐层关闭）并在 `TC-UI-010` 中覆盖回归 |
| 品牌蓝浅晕底、折叠提示与 32px 状态栏在浅色/深色模式下出现对比度不足 | 在 `packages/ui/src/tokens.css` 统一管理双主题语义色并在 `TC-UI-010` 对工作台与管理台浅/深双模式跑 `axe-core`（含色彩对比度）零 serious/critical 校验 |
| 管理控制台 30 秒状态栏刷新定时器或键盘监听在组件卸载后泄漏 | 在 `useEffect` 中严格返回 `clearInterval` / `removeEventListener` 清理函数，单测 unmount 后校验无残留告警 |
| 门户开启 OIDC 登录拦截后破坏既有无 OIDC 环境变量的本地预览与 `TC-UI-001`–`TC-UI-010` 回归测试 | OIDC 会话拦截仅在显式配置 `FASRUN_OIDC_ISSUER` 或 `PortalHostOptions.oidc` 时激活；未配置时 100% 沿用静态夹具，零影响旧测试 |
| OIDC 登录回调遭遇 CSRF、Open Redirect、明文 Token 泄露给前端脚本或凭据写入 Git | 强制校验 PKCE `S256` + `state` + `nonce`；`returnTo` 严格限制单 `/` 站内路径；Token 仅存 BFF `HttpOnly; SameSite=Lax` 会话且 `/auth/session` 不返回明文令牌；飞书 Secret 仅走环境变量引用并经 `gitleaks` 校验 |
| `fasrun startup` 重复执行产生重复组织/用户或破坏职责分离 | 所有写入按固定 slug/外部主体做幂等 upsert；超管强制校验不与 `platform_auditor` 冲突；无 `--confirm` 严禁任何落盘/写库操作 |
| 门户接入真实 API 后在新组织数据为空时残留硬编码星河科技条目，或跨租户切换缓存未清理导致串数据 | 连接 Core 时强制以空态 + API 返回值驱动全量状态，切换 `orgId`/`teamId` 时清空并重新拉取对应租户数据，在 `TC-UI-012` 中严格断言零星河残留与跨组织隔离 |
| GitHub PAT / App 凭据在同步仓库或 Issue 时泄露到响应、日志或审计载荷，或重复拉取产生重复工作 | 凭据统一经信封加密仅存接入网关，返回与审计仅记脱敏指纹；Issue 同步以 `github:issue:<owner>/<repo>#<number>` 经收件箱表幂等去重，外部提交者精确关联绝不按用户名猜测 |
| PR CI 日志或外部评审评论包含提示词注入或误泄露的密钥片段，导致续修 Agent 执行越权指令 | 续修前强制执行凭据脱敏、长度截断与 `taint: 'untrusted'` 数据隔离边界，禁止外部评论直接改变执行权限或绕过沙箱写边界 |
| CI 失败自动续修陷入死循环，或重复触发在 GitHub 创建多份重复 PR | 强制按 `headBranch` 幂等检测已有打开 PR（只推新提交不重复建 PR），并配置 `maxCiRepairAttempts` 上限（默认 2 次），超限自动转 `needs_human` 人工介入 |
| 隔离工作树复用 pnpm store / 依赖缓存时意外放宽沙箱写边界或污染宿主机源仓库 | pnpm store 在 Seatbelt/bwrap 中严格只读挂载；工作树 `node_modules` 仅在沙箱外准备阶段用离线硬链接/复制落入当前尝试目录，严禁指向源仓库可写符号链接 |
| Spec PR 尚未合入主干就提前启动编码执行，导致代码 PR 触发 `spec-first` CI 失败 | `spec_first` 仓库强制以 Spec PR `merged` 状态作为编码解锁前提，并在解锁派工前刷新 `baseBranch`；同时保留非 `spec_first` / 无远端仓库人工确认放行回退路径 |
| 全站将「处理流程」改称「工作流」后破坏既有前端单测或公开 API/DB 契约 | 仅统一用户可见界面与提示文案，路由 `/knowledge`、HTTP 端点与数据库列名保持 100% 向后兼容；同步回归全量前端与后端测试 |
| 移除 `spec-first-dual-agent` 内置默认项后影响已创建该模板的老组织或既有工作 | 仅停止作为新组织冗余默认模板写入，数据库中既有记录与关联工作照常只读/执行不报错 |

- 回退：每个任务独立分支与独立 PR；Wave 5 零数据库迁移、零公开 API 破坏性变更，可按任务 PR 粒度安全回退而零影响既有 M0–M5 与 Wave 1–4 功能。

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
