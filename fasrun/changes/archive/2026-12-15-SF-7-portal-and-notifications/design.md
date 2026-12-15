# 设计：SF-7 M3 界面与通知

## 方案

### D-1 设计系统、前端插件框架与门户安全壳层
对应需求：R-platform-019
做法：
- 在 `@fasrun/ui`（Apache-2.0）落地与 1.6 Figma 原型对齐的设计系统：
  - `tokens.css` 与 `tokens.ts`：定义原始色与语义色 `--fasrun-color-*`、`--fasrun-space-*`、`--fasrun-radius-*`、`--fasrun-font-*` 两套模式（`[data-theme="light"]` / `[data-theme="dark"]`），等宽数字统一应用 `font-variant-numeric: tabular-nums` 并配置中文字体回退链；
  - 图标与双层状态组件：引入 `lucide-react@1.87.0`（ISC），另按 Lucide 24×24 2px 描边规范单独提供「需人处理」专用 SVG 图标组件 `NeedsHumanIcon`；提供 `WorkStatusBadge`（完整覆盖 15 种工作状态）与 `ExecutionStatusBadge`（完整覆盖 6 种执行状态），确保失败、已取消、等待输入、需人处理四类状态具备独立图标、语义色与主操作提示，且 `cancelled` 明确不展示重试操作；
  - 基础与业务控件：按钮、徽标、卡片、标签页、抽屉/对话框、分屏布局、状态筛选栏、空态/加载态、时间/耗时格式化器（带中文单位，如「18 分 30 秒」）、个人订阅金额隐藏守卫组件 `CostDisplay`（`callMode === 'personal_subscription'` 时固定显示订阅额度而非金额）；
  - 组件样张页 `UiSpecimenPage`：完整展示浅色/深色全部令牌、15+6 双层状态与核心控件变体，供自动化 DOM + `axe-core` 无障碍回归与原型对照评审。
- 在 `@fasrun/frontend-plugin-api`（Apache-2.0）定义前端插件扩展契约：
  - `createFrontendPlugin`、`createPageExtension`、`createNavItemExtension`、`createWorkbenchCardExtension`、`createDetailTabExtension`，所有扩展点显式声明 `requiredPermissions`、所属作用域（`workbench | admin`）与可选 `externalOrigins`（清单声明的外部来源）；
  - 导出 `FrontendRuntimeContext`（当前用户有效权限集、当前范围 `orgId`/`teamId`、主题模式与 API 客户端）。
- 在 `@fasrun/frontend-app`（AGPL-3.0-only）实现门户壳层与安全约束：
  - 内置不可覆盖注册表 `BuiltInComponentRegistry`：框架在注册时校验扩展标识与槽位类型，任何第三方前端插件试图覆盖或替换自带页面/组件均立即抛出 `frontend.builtin_override_forbidden` 拒绝加载；
  - 权限与可见性守卫：导航项、工作台顶栏「发起工作」（`work.create`）、底栏全局状态栏（`observe.view` 或团队角色）与管理控制台入口严格依据服务端有效权限接口结果过滤；
  - 动态 CSP 生成器 `buildPortalCspHeader(plugins)`：仅放行 `'self'` 与各已批准前端插件清单显式声明的 `externalOrigins`，在 `apps/fasrun-portal-web` Fastify 静态服务响应中下发 `Content-Security-Policy` 头并拦截未声明外部来源。

### D-2 Keycloakify 认证主题（A0）、范围切换器与关于 Fasrun（B20）
对应需求：R-identity-006
做法：
- 在 `deploy/keycloak-theme/` 建立 Fasrun Keycloakify 主题工程（基于 `@fasrun/ui` 设计令牌 CSS 构建产出标准 Keycloak 主题目录与模板）：
  - 覆盖登录页（默认突出飞书登录入口，本地账号作为折叠应急入口）、多因素认证页、会话过期/错误页，以及 CLI/IDE 的 OAuth 2.0 设备授权确认页（`login-oauth2-device-verify-user-code.ftl` 与确认页）；
  - 产品名仅使用纯文字「Fasrun 帆驭」，直接消费 `@fasrun/ui` 的 `--fasrun-*` 浅色/深色令牌；Helm chart（`deploy/helm/fasrun/values.yaml`）增加可选 `keycloak.theme.enabled` 挂载配置（默认关闭，不影响 M0 k3d 部署）。
- 在 `@fasrun/plugin-identity-common` 与 `@fasrun/plugin-identity-backend` 扩展：
  - **设备授权确认状态机**（`/api/identity/v1/device-auth/{start,confirm,token}`）：设备码发起后状态为 `pending`，在用户于设备授权页显式确认（验证客户端、范围与设备码）前，轮询令牌端点固定返回 RFC 8628 `authorization_pending`（绝不提前签发令牌）；确认后签发受众受限的短期令牌并记入审计；
  - **范围切换元数据接口**（`GET /api/identity/v1/scopes`）：基于成员真实角色分配返回 `workbenchScopes`（全部有角色的组织及下属团队/「全部团队」）与 `adminScopes`（仅含管理角色的组织/团队），每项附带具体角色列表；后端中间件按请求范围（路径/头部 `X-Fasrun-Org-Id` + `X-Fasrun-Team-Id`）校验成员在该组织有角色后才进入对应 `withOrg(orgId)` 事务，绝不复用前次请求的数据库会话上下文；
  - **关于 Fasrun 只读接口**（`GET /api/identity/v1/about`，任意已登录角色可读）：返回产品版本、仓库当前版本对应的 AGPL-3.0 源码链接、构建期脚本从 workspace 与 lockfile 自动生成的第三方开源组件许可清单（`third-party-licenses.json`）、文档链接 `https://fasrun.dev`，以及当前成员名下执行节点的实际版本与平台支持的节点版本范围（复用 M2 `NodeVersionPolicy`）。

### D-3 飞书接入适配模块与协作工具模拟器
对应需求：R-connect-007
做法：
- 使用 `fasrun plugin new connect --role backend-module-feishu` 建立 `@fasrun/plugin-connect-backend-module-feishu`（AGPL-3.0-only，仅由 `FASRUN-CONNECT-SVC` 装配，严禁直连数据库）：
  - 复用 `connect` 的 AES-256-GCM 信封加密存储飞书 `app_id` / `app_secret` / `verification_token` / `encrypt_key`，凭据绝不离开接入网关；
  - 实现 `FeishuConnectAdapter`：支持构建与发送待办决策卡片（含阻塞原因、可选方案、agent 推荐项、一键采纳与回答输入框，摘要严禁拼入不可信工单正文）与合并通知卡片；支持原地更新卡片内容为「已由 `<姓名>` 在 `<渠道>` 处理」（姓名一律取自 Fasrun 成员记录，不申请飞书通讯录权限）；
  - 实现 `FeishuLongConnectionClient`：维护与飞书事件通道的长连接（支持 HTTP/SSE 模拟与标准回调验证），断线后按指数退避自动重连并携带游标补收遗漏事件；收到卡片动作事件后，按事件幂等键去重，经 `FASRUN-CORE-SVC` 内部接口完成账号关联映射（`external_account_link`）与统一权限判定/两层受理，未关联账号或无权限操作直接拒绝并写审计。
- 在 `@fasrun/test-utils` 新增 `createFeishuSimulator`（Apache-2.0，严格绑定 `127.0.0.1`）：
  - 模拟飞书开放平台消息发送、话题回复、交互卡片发送与原地更新（`PATCH`）、卡片按钮回调触发以及长连接主动断连/重连；记录全部请求与幂等键，供自动化测试验证三处同步、断线重连与权限拦截，绝不触及真实飞书环境。

### D-4 待办与通知分离、决策卡片、三处同步、升级与团队待决定上限
对应需求：R-entry-004
做法：
- 在 `plugins/entry/entry-backend` 的 `entry` schema 新增表与向前迁移（均带 `idCheck`、`ENABLE + FORCE ROW LEVEL SECURITY`、全表全列 `COMMENT`，经 `pnpm migration-check` 验证）：
  - `entry.todo_item`（`tod_`）：`work_id`、`gate_id`、`team_id`、`kind`（`spec_review | code_review | acceptance | merge_approval | waiting_input | needs_human | release_approval | plugin_review | policy_confirm`）、`assignee_member_ids`（JSONB）、`decision_card`（JSONB：阻塞点、可选方案、推荐项与理由）、`change_summary_since_last_view`（JSONB）、`status`（`pending | completed | invalidated`）、`resolved_by`、`resolved_channel`（`workbench | feishu | github`）、`resolved_at`、`deadline_at`、`reminded_at`、`escalation_level`（`0 | 1 | 2`）、`escalated_to_member_ids`（JSONB）、`external_card_refs`（JSONB，保存飞书 `messageId` 等以供原地更新）；
  - `entry.notification`（`ntf_`）：`recipient_member_id`、`topic`、`severity`（`info | warning | error`）、`title`、`summary`（结构化字段，不含工单正文）、`work_id`、`read_at`、`saved_at`、`channel_delivery_status`（JSONB，标注各渠道 `delivered | pending | failed`）；
  - `entry.notification_preference`（`npr_`）：`member_id`、`event_type`、`channels`（JSONB）、`mandatory`（组织强制项如升级待办不可关闭）；
  - `entry.notification_outbox`（`nob_`）：事务发件箱，支持非紧急通知 5 分钟窗口按 `(org_id, recipient_member_id, channel)` 合并（待办与升级 `coalesce_key = NULL` 永不合并）、退避重试与失败状态回写至 `entry.notification.channel_delivery_status`；
  - `entry.team_pending_limit`（`tpl_`）：`team_id`、`member_count`、`max_pending_decisions`（默认 `member_count * 5`，具 `automation.manage` 权限可调）。
- **三处同步与并发去重**：`resolveTodoItem` 在 PostgreSQL 事务中以 `status = 'pending'` 条件原子更新对应 `gate_id` 关联的全部待办记录，仅第一条通过权限判定的有效请求胜出并推进关联关卡、同步调用飞书卡片原地更新与工单写回；后续到达的请求因状态已为 `completed` 直接返回 `409 Conflict`（错误码 `entry.todo_already_resolved`，提示「已由 `<姓名>` 在 `<渠道>` 处理」）。
- **提醒与升级**：复用 DBOS 持久化计时/扫描器，在 `deadline_at` 前发送一次提醒，超期后依次触发 L1（升级至团队负责人，加入其待我处理）与 L2（升级至组织管理员，加入其待我处理），每次提醒、升级与处理均写入审计。
- **团队待决定上限**：提供 `checkTeamPendingDecisionCapacity(orgId, teamId, triggerSource)`，当 `triggerSource` 为 `proactive` 或 `scheduled` 且团队未处理待办数 `>= max_pending_decisions` 时返回 `paused_by_pending_limit`（排队等候并在总控调度 C1 展示积压）；`triggerSource === 'human'` 始终放行。
- **多入口暴露与实时推送**：新增 HTTP 资源接口（`/api/entry/v1/todos`、`/api/entry/v1/todos/:id/resolve`、`/api/entry/v1/notifications`、`/api/entry/v1/notifications/:id/read`、`/api/entry/v1/notification-preferences`、`/api/entry/v1/team-pending-limits`）、SSE 实时流 `/api/entry/v1/events/stream`（3 秒内推送待办计数、通知与执行日志/状态变更）、MCP 工具 `entry.list_todos` / `entry.list_notifications`（均声明风险属性与权限点）及 CLI 命令 `fasrun todo`（支持 `--json`）。

### D-5 基于扩展点与 pg_trgm 的跨领域统一搜索
对应需求：R-entry-005
做法：
- 在 `@fasrun/plugin-entry-node` 导出 `SearchProvider` 契约与 `searchProviderExtensionPoint`，各插件注册自己的元数据提供者：
  - `orchestration`（工作与执行）、`spec`（现行规格条目与场景名称）、`connect`（仓库）、`identity`（成员），前端壳层在本地合并页面与命令导航项。
- 在 `entry` schema 启用 `pg_trgm` 扩展（在迁移中 `CREATE EXTENSION IF NOT EXISTS pg_trgm`，并用 GIN trigram 索引优化模糊匹配）建立 `entry.search_document`（`srd_`）与 `entry.user_search_history`（`ush_`）表（均带 RLS 与注释）：
  - `search_document` 仅保存 `entity_type`、`entity_id`、`code`（如 `SF-7`、`R-entry-005`）、`title`、`status`、`team_id`、`required_permission`、`content_excluded`（boolean），**严禁存储工单正文与源代码**；业务事件增量写入/更新索引；
  - 查询时按当前用户组织 RLS 事务并行执行各提供者检索（`pg_trgm` 相似度 + `ILIKE` 兼容短中文与编号前缀），强制过滤 `content_excluded = false` 且逐条通过 `authz` 权限检查点；
  - `user_search_history` 仅按 `member_id` 隔离保存最近访问对象与最近搜索词；
  - 统一暴露 `GET /api/entry/v1/search`、最近记录接口与 MCP 工具 `entry.search`，保证 ⌘K 命令面板、搜索结果页、CLI 与 MCP 返回一致分组结果。

### D-6 全链路 OpenTelemetry 采集、最小可观测集与节点遥测复用
对应需求：R-insight-001
做法：
- 引入 `@opentelemetry/api@1.10.0`（Apache-2.0，2026-10-20 发布，零安装脚本），在 `@fasrun/plugin-insight-common` 与 `@fasrun/plugin-insight-node` 建立统一的遥测与最小可观测集抽象：
  - 规范跨度属性常量：`fasrun.work.id`、`fasrun.execution.id`、`fasrun.control_flow.version`、`fasrun.step.id`、`fasrun.team` 及 GenAI 语义属性（`gen_ai.system`、`gen_ai.request.model`、`gen_ai.usage.input_tokens`、`gen_ai.usage.output_tokens`）；
  - 实现 `FasrunTelemetryRecorder`：记录四类最小可观测集——① 控制流步骤运行跨度、② 数据引用读写跨度事件（仅含 `dataRef`/`version`/`labels`，严禁包含内容）、③ 执行节点状态变化跨度事件（`dispatched`/`started`/`heartbeat_lost`/`finished`）、④ 人工关卡等待跨度并上报直方图指标 `fasrun.gate.wait_duration`（毫秒/秒）；
  - 统一 pino 结构化日志脱敏包装器 `createSanitizedLogger`：强制附带 `traceId`/`spanId`/`component`/`plugin` 及工作/执行/步骤属性，在序列化前按正则与键名剥离任何令牌/密码/密钥，并在契约层拒绝写入 `ticketBody`/`sourceCode`/`modelPrompt`/`modelCompletion` 等原文字段；
  - **节点离线遥测缓存与 mTLS 复用**：在 `environment-backend` / `fasrun-node-svc` 实现 `NodeTelemetrySpooler`，复用既有 mTLS gRPC `telemetry` 帧将跨度、指标与日志回传控制平面（不另开端口或连接）；离线时落盘至 `<nodeDataDir>/telemetry-spool/`，上限可配置（默认 `1 GiB`，测试可配小字节数触发淘汰），达到上限时优先丢弃 `debug` 与 `info` 日志、保留 `error` 日志与执行跨度，重连后按序列号补发。

### D-7 内置可观测后端 Helm 装配与权限过滤链路查询服务
对应需求：R-insight-002
做法：
- 在 `plugins/insight/insight-backend` 的 `insight` schema 新增持久化摘要与索引表（`insight.trace_span` `spn_`、`insight.telemetry_log` `tlg_`、`insight.metric_sample` `mtr_`，全表 RLS + `idCheck` + 全表全列 COMMENT，经 `pnpm migration-check` 验证），并实现兼容 Jaeger `/api/v3/traces` 的可插拔查询后端适配器（`JaegerV3HttpAdapter` + `PostgresInsightTelemetryStore`）：
  - 当配置 `FASRUN_CORE_JAEGER_QUERY_URL` 时，优先向内置 Jaeger v2 `/api/v3` 查询完整跨度树并结合 VictoriaLogs/VictoriaMetrics 检索关联日志与指标；未配置外部可观测地址（如单测/CI 环境或轻量部署）时无缝回退读取 `insight` 本地遥测表，确保控制平面与管理控制台 C2 在所有环境一致可用；
  - 暴露权限受控的 HTTP 接口（均需 `observe.view` 权限且严格受当前组织 `withOrg` 与团队范围过滤）：`GET /api/insight/v1/traces`（按 `workId`/`executionId`/`teamId`/`status`/时间范围搜索）、`GET /api/insight/v1/traces/:traceId`（返回完整根/子跨度树、跨度事件、关联日志、token 与个人订阅用量汇总，以及关联的审计事件摘要供一致性核对）与 `GET /api/insight/v1/metrics/gates`（返回 `fasrun.gate.wait_duration` 等指标）；
- 在 `deploy/helm/fasrun/` 扩展可选内置可观测后端（`observability.enabled: false`，默认关闭不改变 M0/M1 k3d 清单）：
  - 新增 `templates/observability.yaml`：当 `observability.enabled: true` 时渲染集群内 ClusterIP 部署——OpenTelemetry Collector、Jaeger v2（嵌入式 Badger 存储）、VictoriaMetrics 单机版与 VictoriaLogs 单机版（全部 Apache-2.0，仅集群内访问，无外部 Ingress），并自动向 `fasrun-core-svc` 注入 `FASRUN_CORE_OTLP_ENDPOINT`、`FASRUN_CORE_JAEGER_QUERY_URL`、`FASRUN_CORE_VICTORIA_LOGS_URL`、`FASRUN_CORE_VICTORIA_METRICS_URL`。

### D-8 `FASRUN-PORTAL-WEB` 个人工作台与管理控制台核心页面
对应需求：R-entry-006
做法：
- 按 2.1 插件角色规则，通过 `fasrun plugin new <plugin> --role web` 建立五个前端插件包（均依赖 `@fasrun/ui`、`@fasrun/frontend-plugin-api` 与对应 `-common` 包，严禁依赖任何 `-backend` 包，仅由 `apps/fasrun-portal-web` 装配）：
  - `@fasrun/plugin-entry-web`：B1 应用壳层导航/顶栏/底栏、B2 工作台首页（含编辑态卡片添加/移除与「需要你处理」）、B16 待我处理（决策卡片一键采纳推荐项、已处理/已失效标签）、B17 通知面板（未读/已读/保存、未送达渠道徽标）、B18 ⌘K 命令面板与搜索结果页、B7 助手占位抽屉（按 2.19 提示「需要平台管理员接入模型网关」）；
  - `@fasrun/plugin-orchestration-web`：B3 工作列表（含右侧分屏）、B4 工作详情四标签（规格 PR 链、计划控制流 DAG 与数据引用权限审计、执行记录列表、评审按依赖顺序排列的 PR 链与范围核对/风险信号）、B5 执行详情（订阅 SSE 实时日志与步骤状态 ≤ 3 秒更新、等待输入回答框、暂停/恢复/取消/接管介入、个人订阅不显示金额、手机宽度适配）、C1 总控调度（队列、排队原因、L1/L2 升级与团队待决定积压）；
  - `@fasrun/plugin-insight-web`：C2 可观测执行链路（按工作/状态搜索，从工作一键下钻到执行与跨度树、跨度事件、关联日志与用量/审计核对）；
  - `@fasrun/plugin-environment-web`：C3 机器与执行节点（在线/离线/不兼容/已吊销状态、节点版本策略兼容提示、个人订阅/团队 API 调用方式与并发槽位）；
  - `@fasrun/plugin-identity-web`：顶栏/侧栏共用用户菜单与组织/团队范围切换器（切换后同步 URL 范围并刷新全部视图）、B20「关于 Fasrun」只读页。
- 在 `apps/fasrun-portal-web`：
  - 将 `src/web/index.tsx` 替换为完整装配上述 5 个前端插件的 `@fasrun/frontend-app` 应用，支持 `?theme=light|dark`、本地偏好与系统偏好主题切换、手机宽度（`< 768px`）侧栏自动收为抽屉；
  - 扩展 `src/host.ts`：添加 `/api/*` 反向代理到 `FASRUN_PORTAL_CORE_URL`（支持 SSE 流式透传）、下发由 `buildPortalCspHeader` 生成的严格 CSP 响应头，并在内置样张路由 `/specimen` 提供组件样张页。
- 前端自动化测试：引入 `happy-dom@21.0.4`（MIT）与 `axe-core@4.14.1`（MPL-2.0）作为 devDependencies，在 Vitest 中以「星河科技」固定数据集验证全部 B1–B5/B16–B18/B20/C1–C3 渲染、15+6 双层状态、各视图计数口径一致性、角色可见性、实时推送（≤ 3s）、关键交互闭环、浅色/深色与桌面/手机响应式布局及 `axe-core` 无障碍零严重问题。

### D-9 自托管安装向导、机器接入向导与 CLI 命令
对应需求：R-platform-020
做法：
- 在仓库根目录新增两份面向编码 agent 的结构化向导说明：
  - `SETUP.md`（部署 Fasrun）：明确定义单问交互流程（域名 → 身份系统地址 → 存储位置 → 产品遥测级别（默认关闭））、完整计划汇总确认门禁、Helm/k3d/迁移幂等执行步骤、断点续做指引与部署后健康检查/端到端冒烟自检；
  - `JOIN.md`（接入成员机器）：明确定义单问交互流程（控制平面地址 → 一次性接入令牌 → 机器名称与标签 → 模型调用方式偏好）、完整计划确认、节点证书准备与 `FASRUN-NODE-SVC` 启动，严禁读取/写入/上传本机个人订阅凭据，结束后运行版本兼容与连通性自检。
- 在 `apps/fasrun-dev-cli` 新增：
  - `fasrun setup`（`src/commands/setup.ts` + `src/lib/setup-wizard.ts`）：实现确定性向导状态机（支持交互与非交互标志、`--plan-only`、`--confirm`、`--resume <stateFile>`、`--json`），在 `--confirm` 前绝不执行写操作，步骤状态落盘支持失败后从断点续做，结束执行 `/healthz` + `/readyz` + 冒烟自检；
  - `fasrun node join`（`src/commands/node-join.ts` + `src/lib/node-join-wizard.ts`）：校验控制平面版本兼容策略、生成非敏感节点配置（校验零个人订阅凭据泄漏）并执行连通性自检；
  - `fasrun todo`（`src/commands/todo.ts`）：调用 `GET /api/entry/v1/todos` 与 `POST /api/entry/v1/todos/:id/resolve`，支持表格输出与 `--json`。

## 接口与数据的变化
- **新增包**（均按 2.1 命名与许可规则建包）：
  - `plugins/connect/connect-backend-module-feishu`（AGPL-3.0-only）
  - `plugins/insight/insight-node`（Apache-2.0）
  - `plugins/entry/entry-web`（AGPL-3.0-only）
  - `plugins/orchestration/orchestration-web`（AGPL-3.0-only）
  - `plugins/insight/insight-web`（AGPL-3.0-only）
  - `plugins/environment/environment-web`（AGPL-3.0-only）
  - `plugins/identity/identity-web`（AGPL-3.0-only）
  - `deploy/keycloak-theme`（AGPL-3.0-only，private）
- **新增数据库表与迁移**（全部带 `idCheck`、RLS、注释并经 `pnpm migration-check` 校验）：
  - `entry`：`todo_item`（`tod_`）、`notification`（`ntf_`）、`notification_preference`（`npr_`）、`notification_outbox`（`nob_`）、`team_pending_limit`（`tpl_`）、`search_document`（`srd_`，配 `pg_trgm` GIN 索引）、`user_search_history`（`ush_`）
  - `insight`：`trace_span`（`spn_`）、`telemetry_log`（`tlg_`）、`metric_sample`（`mtr_`）
- **新增 HTTP、SSE、MCP 与 CLI 接口**：
  - HTTP（均声明权限点、RFC 9457、汇总入 OpenAPI 3.1）：
    - `/api/identity/v1/device-auth/{start,confirm,token}`、`/api/identity/v1/scopes`、`/api/identity/v1/about`
    - `/api/entry/v1/todos`、`/api/entry/v1/todos/:id/resolve`、`/api/entry/v1/notifications`、`/api/entry/v1/notifications/:id/read`、`/api/entry/v1/notification-preferences`、`/api/entry/v1/team-pending-limits`、`/api/entry/v1/events/stream`（SSE）、`/api/entry/v1/search`、`/api/entry/v1/search/recent`
    - `/api/insight/v1/traces`、`/api/insight/v1/traces/:traceId`、`/api/insight/v1/metrics/gates`
    - 内部接口：`/internal/connect/v1/feishu/{send-card,update-card}`
  - MCP 工具：`entry.list_todos`、`entry.list_notifications`、`entry.search`
  - CLI 命令：`fasrun setup`、`fasrun node join`、`fasrun todo`
- **新增环境变量**：
  - `FASRUN_PORTAL_CORE_URL`、`FASRUN_PORTAL_CSP_EXTRA_ORIGINS`
  - `FASRUN_CORE_OTLP_ENDPOINT`、`FASRUN_CORE_JAEGER_QUERY_URL`、`FASRUN_CORE_VICTORIA_LOGS_URL`、`FASRUN_CORE_VICTORIA_METRICS_URL`
  - `FASRUN_NODE_TELEMETRY_SPOOL_DIR`、`FASRUN_NODE_TELEMETRY_MAX_BYTES`
- **新增开源依赖**（均发布超 7 天、开源免费许可、零安装脚本）：
  - `lucide-react@1.87.0`（ISC，2026-12-03 发布）
  - `@opentelemetry/api@1.10.0`（Apache-2.0，2026-10-20 发布）
  - `happy-dom@21.0.4`（MIT，2026-10-20 发布，仅 devDependency）
  - `axe-core@4.14.1`（MPL-2.0，2026-11-16 发布，仅 devDependency）

## 影响范围
- 平台基础包：`packages/ui`、`packages/frontend-plugin-api`、`packages/frontend-app`、`packages/test-utils`（新增 `FeishuSimulator`）、`packages/backend-defaults`（OTel 跨度与 pino 脱敏辅助）。
- 能力域插件：`identity`（设备授权确认、范围切换、关于接口与 `identity-web`）、`entry`（待办/通知/三处同步/升级/待决定上限、`pg_trgm` 统一搜索、SSE 实时推送、`entry-web`）、`connect`（`connect-backend-module-feishu` 飞书卡片与长连接）、`insight`（`insight-node`、OTel 最小可观测集、Jaeger v3 适配、权限过滤查询与 `insight-web`）、`orchestration`（搜索提供者、`orchestration-web`）、`environment`（节点离线遥测缓存、`environment-web`）、`spec`（规格条目搜索提供者）。
- 宿主、CLI 与部署：`apps/fasrun-portal-web`（完整前端壳层、API/SSE 代理与严格 CSP）、`apps/fasrun-core-svc`、`apps/fasrun-connect-svc`、`apps/fasrun-node-svc`、`apps/fasrun-dev-cli`（`setup` / `node join` / `todo`）、`deploy/keycloak-theme/`、`deploy/helm/fasrun/`（可选内置可观测后端与 Keycloak 主题挂载）、根目录 `SETUP.md` 与 `JOIN.md`。

## 风险与回退
| 风险 | 应对 |
| --- | --- |
| PostgreSQL `pg_trgm` 迁移在 `migration-check`（squawk）中可能触发建索引锁表规则 | 在独立迁移文件中启用 `CREATE EXTENSION IF NOT EXISTS pg_trgm`，建表时创建常规 B-tree 索引并在测试库通过 `pnpm migration-check` 全量校验（确保零 `require-concurrent-index-creation` 告警） |
| 待办在工作台、飞书与工单三处并发处理产生竞态或重复推进关卡 | 在 `entry.todo_item` 事务更新中采用条件锁（`WHERE gate_id = $1 AND status = 'pending'`）保证仅首次有效处理胜出，二次处理统一返回 `409 entry.todo_already_resolved`，并经异步幂等出站更新其余渠道 |
| 真实浏览器（Playwright Chromium）在受限 CI 环境需下载大型二进制且易受网络抖动影响 | M3 自动化界面与无障碍门禁使用 React 19 + `happy-dom` + `axe-core` 进行确定性渲染、交互、计数、权限与无障碍全检，同时在 `apps/fasrun-portal-web` 保留 `/specimen` 样张页与真实 Rsbuild 产物打包构建验证，支持本机人工对照 Figma 原型做视觉评审 |
| Keycloakify 原生 Maven/JAR 构建链依赖 JDK，不适合强耦合进 Node CI | `deploy/keycloak-theme` 以标准 TypeScript/React + FreeMarker 模板生成器输出符合 Keycloak 26 主题目录规范（`theme.properties` + `login/*.ftl` + `@fasrun/ui` 令牌 CSS）的纯前端主题制品，随 Helm ConfigMap/InitContainer 挂载，零 JDK 依赖且全流程可在 Node 24 CI 校验 |
| `FASRUN-NODE-SVC` 离线遥测缓存撑爆本机磁盘或丢失关键错误 | 严格实施字节上限配额（默认 1 GiB），写入前按优先级队列先淘汰 `debug`/`info` 日志并保留 `error` 日志与链路跨度，重连后按序确认删除已发送分片 |

- 回退：延续 M1/M2 纪律，每个任务一个分支与 PR，数据库迁移只向前；Helm 内置可观测后端与 Keycloak 主题默认关闭，任意任务回退不影响既有 M0–M2 功能。

## 项目长期约束检查
对照根目录 [Fasfile](../../../Fasfile) 逐项检查：

| 约束 | 本设计 | 是否满足 |
| --- | --- | --- |
| 先规格后代码 | 需求层 PR #158 已由 PontusAI 批准合并；本设计层 PR 经 zjh1978 批准合并后再提交任务层 PR 与代码 PR | 满足 |
| 技术栈：Node 24、pnpm 12、TS 6.0、ESLint 10.13、Vitest 4.1.12 | 全量沿用既有工具链与 React 19 / Rsbuild 2，新增 4 项开源依赖均超 7 天且零安装脚本 | 满足 |
| 依赖方向规则（插件间只依赖 `-common`/`-node`/`-react`，行类型不出 infrastructure 层） | 前端插件只依赖 `@fasrun/ui`、`@fasrun/frontend-plugin-api` 与 `-common`；`-web` 与 `-backend-module-feishu` 仅由对应宿主装配；搜索与遥测经 `-node` 扩展点解耦 | 满足 |
| 许可证（根目录 AGPL-3.0，`-common`/`-node`/`ui`/`frontend-plugin-api`/`test-utils` 为 Apache-2.0） | `@fasrun/plugin-insight-node`、`@fasrun/ui`、`@fasrun/frontend-plugin-api` 保持 Apache-2.0，`-web` 与飞书模块为 AGPL-3.0-only，且 B20 提供 AGPL-3.0 源码链接与第三方开源清单 | 满足 |
| 覆盖率：application 层行 ≥ 80%；核心权限/待办/搜索/可观测过滤分支 ≥ 90% | 在 `entry-backend`、`insight-backend`、`frontend-app` 等配置 Vitest 覆盖率门槛并在 CI 校验 | 满足 |
| 测试不触及真实工单/仓库/飞书/模型 | 全部自动化测试使用 `FeishuSimulator`、`GitHubSimulator`、`ModelGatewayHttpStub` 与 Testcontainers PostgreSQL | 满足 |
| 密钥/令牌/内部主机名不入库；本机只绑定 `127.0.0.1` | 飞书凭据经信封加密存储、日志写入前脱敏、向导不落盘个人订阅凭据，全部本地服务与模拟器绑定 `127.0.0.1` | 满足 |
| 全部 13 项 CI 必须检查与 `migration-check` | `entry` 与 `insight` 新表均带 RLS、注释、`idCheck` 并通过 `pnpm migration-check` | 满足 |
