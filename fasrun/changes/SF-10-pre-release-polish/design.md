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

## 接口与数据的变化
- **无后端数据库表结构、迁移或公开 HTTP / MCP / CLI 契约变更**（本波次纯前端设计系统与门户壳层对齐，零新增外部 npm 依赖）。
- **内部前端包类型与组件增量导出**（全量向后兼容）：
  - `@fasrun/ui`：新增语义 CSS 变量令牌、`FasrunBrandMark` 与补充线性图标、`TopProgressBar`、`SystemBanner`、`ToastStack`、`SlideOverDrawer`、`ConfirmDialog`。
  - `@fasrun/frontend-plugin-api`：`NavItemExtension` 新增可选 `icon?: string`、`semanticGroup?: string`、`hiddenInSidebar?: boolean`。
  - `@fasrun/frontend-app`：新增 `shell-nav.ts` 静态语义分组与图标映射辅助导出，增强 `FasrunPortalShell` 支持折展侧栏与管理控制台专属 32px 底栏。
  - `@fasrun/plugin-identity-web`：`ScopeSwitcher` 新增 `variant="workspace-card"` 与折叠态渲染；`UserMenu` 新增三态 presence 状态（`online | busy | dnd`）、个人中心/配额/快捷键/切换控制台扩展回调与退出确认集成。

## 影响范围
- 设计系统与前端平台包：`packages/ui`、`packages/frontend-plugin-api`、`packages/frontend-app`。
- 前端插件包：`plugins/identity/identity-web`、`plugins/entry/entry-web`、`plugins/governance/governance-web`（单测超时加固）。
- 门户宿主：`apps/fasrun-portal-web`。

## 风险与回退
| 风险 | 应对 |
| --- | --- |
| 顶栏与侧栏结构重排破坏 M3/M4/M5 既有端到端壳层测试或 RBAC 角色可见性边界 | 保持全部核心 `data-testid`、插件注册表保护边界与角色权限矩阵不变；先执行全量 `apps/fasrun-portal-web`、`packages/frontend-app`、`packages/ui` 与前端插件单测，再补 `TC-UI-010` 逐角色验证 |
| 多个浮层（Popover）、420px 抽屉与模态弹窗同时触发导致层级冲突或 `ESC` 关闭顺序混乱 | 统一在门户壳层维护互斥状态机（Popover 互斥、Drawer 互斥、`ESC` 严格按 Modal → Drawer → Popover 逐层关闭）并在 `TC-UI-010` 中覆盖回归 |
| 品牌蓝浅晕底、折叠提示与 32px 状态栏在浅色/深色模式下出现对比度不足 | 在 `packages/ui/src/tokens.css` 统一管理双主题语义色并在 `TC-UI-010` 对工作台与管理台浅/深双模式跑 `axe-core`（含色彩对比度）零 serious/critical 校验 |
| 管理控制台 30 秒状态栏刷新定时器或键盘监听在组件卸载后泄漏 | 在 `useEffect` 中严格返回 `clearInterval` / `removeEventListener` 清理函数，单测 unmount 后校验无残留告警 |

- 回退：每个任务独立分支与独立 PR；不涉及数据库迁移或后端 API 改动，可按任务 PR 粒度安全回退而零影响既有 M0–M5 核心功能与数据。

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
