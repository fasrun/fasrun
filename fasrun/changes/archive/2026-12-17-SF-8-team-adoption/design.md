# 设计：SF-8 M4 团队使用

## 方案

### D-1 分层预算管理、安全策略双重确认与审计合规查询导出
对应需求：R-governance-001、R-governance-002、R-governance-003
做法：
- 在 `plugins/governance/governance-common`（Apache-2.0）、`plugins/governance/governance-node`（Apache-2.0）与 `plugins/governance/governance-backend`（AGPL-3.0-only）落地完整治理能力，`governance` schema 新增以下表与向前迁移（均带 `idCheck`、`ENABLE + FORCE ROW LEVEL SECURITY`、全表全列 `COMMENT`，经 `pnpm migration-check` 验证）：
  - `governance.budget_policy`（`bdg_`）：`scope_type`（`organization | team | project | member`）、`scope_ref_id`、`currency`（默认 `USD`）、`monthly_limit`（`numeric(18,6)`，非浮点）、`mode`（`warn_only | hard_limit`）、`warn_threshold_pct`（默认 `80`）、`hard_threshold_pct`（默认 `100`）、`downgrade_model_profile`（降级低成本方案标识）；写前事务校验层级上限：组织 ≥ 团队 ≥ 项目 ≥ 个人，超上级返回 `422 governance.budget_exceeds_parent`；
  - `governance.budget_release`（`brl_`）：`work_id`、`execution_id`、`budget_policy_id`、`requested_by`、`approved_by`、`status`（`pending | approved | rejected`）、`reason`；
  - `governance.security_policy`（`pol_`）与 `governance.security_policy_proposal`（`prp_`）：`category`（`content_exclusion | model_provider | mcp_tool | network_egress`）、`scope_type`、`scope_ref_id`、`rule_payload`（JSONB，由 Zod 契约定义）、`status`（`proposed | active | rejected | superseded`）、`proposed_by`、`confirmed_by`、`confirmed_at`；确认接口严格校验 `confirmed_by !== proposed_by` 且具备 `policy.confirm` 权限，自确认直接返回 `403 governance.policy_sod_violation` 并写入审计；
- **预算与成本对账引擎**（`BudgetEnforcementService`）：
  - 通过 `@fasrun/plugin-governance-node` 导出 `BudgetEvaluator` 与 `SecurityPolicyEvaluator` 接口供 `orchestration`、`entry`、`connect` 消费；
  - 计算已用金额仅聚合 `connect` 写入的 `team_api` 费用记录，个人订阅用量单独统计、金额恒为 `0` 且绝不触发金额预算告警；
  - 执行前评估：达到 `warn_threshold_pct` 发送预算告警通知并写入审计；达到 `hard_threshold_pct` 且 `mode = 'hard_limit'` 时，允许降级则自动切换为 `downgrade_model_profile` 并记审计，禁止降级则创建 `budget_release` 记录并向团队负责人/预算管理员生成 `budget.release` 待办，批准后放行；
- **审计查询、哈希链校验与导出**（`AuditQueryService`）：
  - 基于既有只追加审计表提供 `GET /api/governance/v1/audit`（支持按时间、操作者/代办标识、动作、资源游标分页查询，普通组织管理员/安全管理员按 `withOrg` 隔离本组织，平台审计员可读平台链与指定组织链）、`POST /api/governance/v1/audit/verify`（调用 `verifyAuditRecords` 逐条校验 SHA-256 哈希链完整性）与 `POST /api/governance/v1/audit/export`（输出脱敏 CSV/JSON 并立即追加 `governance.audit.exported` 审计事件）；
  - 角色分配服务在授予 `platform_auditor` / `platform_admin` 时强制检查互斥职责分离（同一人不可兼任）。

### D-2 成员与角色管理、身份目录同步、服务账号与五步离职工作流
对应需求：R-identity-007
做法：
- 在 `plugins/identity/identity-backend` 的 `identity` schema 新增表与向前迁移（均带 RLS、`idCheck` 与 `COMMENT`）：
  - `identity.service_account`（`sac_`）：`scope_type`（`organization | team`）、`scope_ref_id`、`name`、`description`、`deactivated_at`（可停用不删除）；
  - `identity.service_account_token`（`sat_`）：`service_account_id`、`token_prefix`、`token_hash`（SHA-256，绝不存明文）、`scopes`（JSONB）、`expires_at`、`revoked_at`、`last_used_at`；
  - `identity.directory_sync_run`（`dsr_`）：记录每次身份系统同步的来源、新增/停用/待人工确认关联数与结果；
- **服务账号安全边界**：认证层拒绝服务账号任何交互式登录与设备授权；RBAC 角色分配层维护 `HUMAN_ONLY_ROLES`（`requirement_reviewer`、`design_reviewer`、`merge_approver`、`security_admin`、`platform_auditor`），向服务账号分配任何人工判断角色直接返回 `422 identity.service_account_human_role_forbidden` 并写审计；支持令牌轮换（签发新令牌并按策略吊销旧令牌）与即时吊销；
- **成员管理与身份目录同步**（`/api/identity/v1/members`、`/api/identity/v1/roles`、`/api/identity/v1/directory-sync`）：
  - 成员列表、邀请、角色分配（内置职责分离校验：如 `platform_admin` 互斥 `platform_auditor`）与手动停用；
  - 身份同步接收外部目录快照：新成员入库、无法唯一匹配的外部账号关联进入 `pending_admin_confirmation` 列表由组织管理员确认、目录中移除或停用的成员自动触发五步离职工作流；
- **五步离职与停用工作流**（`MemberOffboardingService`，经 `@fasrun/plugin-identity-node` 协作钩子与 `environment`、`orchestration`、`entry` 联动）：
  1. 停用成员账号（`deactivated_at = now()`），吊销全部会话、个人访问令牌（PAT）与已授权 OAuth 客户端；
  2. 调用 `environment` 节点吊销钩子吊销其名下全部机器节点证书，将机器移出所服务团队，触发运行中执行按基础设施失败重派；
  3. 调用 `orchestration` 暂停其作为触发人的全部未结束工作，为每项工作向团队负责人创建 `kind = 'work_transfer'` 的「待转交」待办；
  4. 调用 `entry` 将分配给该成员的未处理待办按权限规则重求值转交同一主体域其他成员，无其他成员时自动升级给团队负责人；
  5. 完整保留该成员历史工作、审计与度量记录，绝不触碰团队 API key 与服务账号；五步全量写入审计事件。

### D-3 完整个人设置四页、个人访问令牌（≤ 90 天）与平台级设置接口
对应需求：R-identity-008、R-identity-009
做法：
- **个人设置与 PAT 管理**（`identity` schema 新增 `identity.member_preference` `mpr_`、`identity.personal_access_token` `pat_` 与 `identity.authorized_client` `acl_` 表，带组织 RLS）：
  - `GET /api/identity/v1/me/profile`（只读：同步自身份系统的姓名/邮箱/头像、所属组织/团队、名下机器列表）；
  - `GET /api/identity/v1/me/permissions`（只读：复用有效权限求值服务，返回按范围分组的角色、权限点与规则来源）；
  - `GET/PUT /api/identity/v1/me/preferences`（读写：时区、主题 `light | dark | system`、默认组织与团队范围，不回写 Keycloak）；
  - `GET/POST/DELETE /api/identity/v1/me/tokens`（PAT 管理）：强制校验 `expiresInDays <= min(90, orgMaxPatDays)`（超限返回 `422 identity.pat_ttl_exceeded`），明文 `fas_pat_...` 仅在 `POST` 创建响应中返回一次并附带 `FASRUN_ENDPOINT` / `FASRUN_API_KEY` 命令行用法及优先使用 `fasrun login` 提示，数据库仅存 `token_hash` 与前缀；
  - `POST /api/identity/v1/auth/logout`：撤销当前会话（并生成 Keycloak 登出跳转），绝不吊销该成员的 PAT 或已授权客户端；
- **平台级组织管理与平台设置**（`identity` schema 新增平台级表，显式声明 `platformLevel: true` 免 `org_id` 例外元数据并经 `migration-check` 校验）：
  - `identity.platform_setting`（`pls_`）：存储身份系统配置、域名与证书状态、数据保留期、通知通道、插件来源五类平台配置，以及当前平台版本、节点兼容范围与发布记录；
  - `identity.platform_release_record`（`plr_`）与 `identity.platform_backup_status`（`pbs_`）：记录验证环境验收记录、次/主版本放行历史，以及最近全量备份、WAL 归档 `failed_count`、对象存储备份、演练结果与离线主密钥保管人；
  - 路由权限隔离：`/api/identity/v1/platform/*` 严格校验 `org.provision` / `platform.upgrade`（仅 `platform_admin`），其中 `GET /api/identity/v1/platform/backups` 额外允许 `platform.backup_view`（`operator` 运维可读）；同时在组织业务接口统一守卫：纯 `platform_admin` 账号在未获组织内角色时访问组织工作与使用洞察返回 `403`；
  - 硬性校验规则：
    - 开通组织（`POST /api/identity/v1/platform/organizations`）事务内同时创建组织、首位 `org_admin` 与初始组织预算上限并写入平台审计；归档组织标记 `archived_at` 与清理到期时间，绝不删除只追加的审计事件与授权记录；
    - 数据保留期保存前强制校验下限：`traces >= 3d`（默认 14）、`logs >= 7d`（默认 30）、`metrics >= 30d`（默认 395）、`product_events >= 30d`（默认 90）、`assistant_conversations >= 7d`（默认 30）、`archived_org_data >= 30d`（默认 90），低于下限返回 `422 identity.retention_below_minimum`；
    - 次/主版本升级放行（`POST /api/identity/v1/platform/releases/:id/approve`）必须校验存在状态为 `passed` 的验证环境验收记录，缺失时返回 `422 identity.staging_acceptance_required`；
    - 备份状态监控：当 `walArchiveFailedCount > 0` 或 `now - lastFullBackupAt > 26h` 时返回 `alertLevel: 'critical'` 供 C18 页面顶部展示告警。

### D-4 工作台发起工作、DBOS 定时任务规则、离职工作转交与总控调度放行
对应需求：R-orchestration-010
做法：
- 在 `plugins/orchestration/orchestration-backend` 的 `orchestration` schema 新增表与字段迁移（向前扩展，RLS + `idCheck` + `COMMENT`）：
  - `orchestration.work` 增量列 `work_type`（`feature | bug | maintenance | exploration`，默认 `feature`，用于 B6 发起与 C13 使用洞察统计）与 `source` 扩展支持 `workbench` / `scheduled`；
  - `orchestration.schedule_rule`（`scr_`）：`team_id`、`project_id`、`repo`、`name`、`cron_expr`、`timezone`、`process_template_id`、`service_account_id`、`enabled`、`pre_authorized_by`、`last_triggered_at`、`last_work_id`、`last_skip_reason`；
- **工作台发起工作接口**（`POST /api/orchestration/v1/works`，权限 `work.create`）：校验成员对目标项目权限、选择处理流程与调用方式（`personal_subscription | team_api`），生成不可变授权记录与工作记录并进入前段控制流；
- **DBOS 定时任务工作流**（`ScheduleRuleService`）：
  - 团队负责人（`automation.manage`）创建定时规则时同步记录预先授权审计；
  - DBOS 定时触发器到期执行 `triggerScheduledRule(ruleId)`：先检查团队待决定上限（达上限则返回 `paused_by_pending_limit`）、再检查 `last_work_id` 对应工作是否仍未结束（未结束则跳过并记录 `last_skip_reason = 'previous_work_still_active'`），通过后创建 `source = 'scheduled'`、触发人为 `service_account_id`、强制 `call_mode = 'team_api'` 且引用规则预先授权的工作；
- **离职工作转交与总控调度放行**：
  - `POST /api/orchestration/v1/works/:id/transfer`（权限 `work.transfer`）：将因离职暂停的工作转交新触发人，校验新触发人权限并签发新不可变授权记录，恢复控制流（或支持直接取消）；
  - `POST /api/orchestration/v1/dispatch/reorder`（`schedule.dispatch`）与 `POST /api/orchestration/v1/dispatch/budget-release`（`budget.release`）：支持在 C1 总控调度中调整排队优先级与放行超预算执行，全部写入审计。

### D-5 Jira Cloud 第二个工单系统适配、JiraSimulator 与外部接入/MCP 预登记客户端管理
对应需求：R-connect-008
做法：
- 使用 `fasrun plugin new connect --role backend-module-jira` 建立 `@fasrun/plugin-connect-backend-module-jira`（AGPL-3.0-only，仅由 `FASRUN-CONNECT-SVC` 装配，严禁直连数据库）：
  - 复用 `connect` AES-256-GCM 信封加密存储 Jira Cloud `siteUrl`、`accountEmail`、`apiToken`、`webhookSecret`；
  - 实现 `JIRA_PROVIDER_ADAPTER`：
    - 可配置字段映射（`issueType`、`priority`、`labels`、`assignee`）与各团队状态对应表（如 `To Do / In Progress / In Review / Done` ↔ 统一工单状态）；
    - Webhook HMAC/Secret 校验并写入 `connect` 收件箱按 `deliveryId` 幂等去重；
    - 写回接口支持带 `<!-- fasrun-idempotency:<key> -->` 标记的评论发表与状态流转，重复调用不产生重复评论；
    - 定时对账（每 15 分钟按 JQL `updated >= ...` 拉取）自动补漏丢失的 Webhook 事件；
    - 工单正文与评论强制通过 `DataRef` 以 `trust = 'untrusted'` 存储，严禁拼入规划控制流提示词；
- 在 `@fasrun/test-utils` 新增 `createJiraSimulator`（Apache-2.0，严格绑定 `127.0.0.1`）：模拟 Jira Cloud REST v3（Issue 创建/更新/搜索/评论/状态流转）、Webhook 投递（支持重复、乱序与丢弃）及请求幂等键审计，绝不触及真实 Jira 环境；
- 在 `plugins/connect/connect-backend` 新增 `connect.mcp_client_registration`（`mcr_`）表与管理接口（`/api/connect/v1/integrations` 健康度汇总 + `/api/connect/v1/mcp-clients` 预登记/停用），供 C9 外部系统接入管理并与 `identity` OAuth 令牌签发联动：未登记或已停用的 MCP 客户端一律拒签令牌。

### D-6 现行规格浏览追溯、三类来源漂移检测与知识/流程/模板/仓库参数管理
对应需求：R-spec-009、R-knowledge-001
做法：
- **现行规格追溯与三类来源漂移检测**（`plugins/spec/spec-backend` 新增 `spec.drift_finding` `drf_` 表，带 RLS、`idCheck` 与 `COMMENT`）：
  - 扩展 `spec-common` 现行规格解析器，支持读取各能力 `spec.md` 声明的覆盖路径（如 `覆盖路径：plugins/entry/、apps/fasrun-portal-web/`）与全部 `R-*` / `S*` 编号；
  - 实现 `SpecDriftDetectionService`，统一汇总三类来源：
    1. **追溯漂移（`missing_test_trace`）**：扫描仓库测试文件中的 `TC-*` / `R-*.S*` 标注与主干最新测试结果，识别无通过用例覆盖的现行规格场景；
    2. **绕过规格漂移（`untracked_spec_change`）**：对比合入主干的提交改动文件列表与关联变更目录，检出不属于任何变更目录却落入某能力声明覆盖路径内的代码变更；
    3. **定期核对漂移（`periodic_agent_audit`）**：登记 agent 步骤 `spec.drift_check@1.0.0`，每周抽查有改动的能力并记录结构化不一致发现（仅产出提示，不修改任何文件）；
  - 暴露 `GET /api/spec/v1/catalog`（B8 能力树/需求/场景/测试状态）、`GET /api/spec/v1/drifts`、`POST /api/spec/v1/drifts/scan` 与 `POST /api/spec/v1/drifts/:id/create-work`（经用户确认后调用 `orchestration` 发起修正工作并写审计）。
- **知识、流程、规格模板与仓库参数**（`plugins/knowledge/knowledge-backend` 的 `knowledge` schema 新增表与迁移，带 RLS、`idCheck` 与 `COMMENT`）：
  - `knowledge.process_template`（`prc_`）：带版本处理流程（名称、适用工单类型、前段定义、关卡时限、重试上限），预置 2.17 默认处理流程；
  - `knowledge.spec_template`（`spt_`）：带版本规格模板（需求/设计/任务层），保存前校验必须保留 `fasrun spec validate` 依赖的必需章节（如 `## 目标`、`## 范围`、`## 用户场景`、`## 成功标准`、`## 待澄清` 等），试图删除必需章节返回 `422 knowledge.required_section_removed`；
  - `knowledge.org_guideline`（`ogl_`）：组织规范条目；
  - `knowledge.fasfile_cache`（`ffc_`）：按 `(org_id, repo, commit_sha)` 缓存解析后的主分支 `Fasfile` 内容供 B9 只读展示与跳转仓库 PR 评审链接；
  - `knowledge.repo_setting`（`rps_`）：仓库默认处理流程、默认执行环境模板与自主等级（`L1 | L2 | L3`），保存前校验自主等级不得超过组织上限（否则返回 `422 knowledge.autonomy_exceeds_org_limit`），全部变更写审计。

### D-7 客户侧使用洞察（价值与依赖程度）与三级别产品遥测本地采集管理
对应需求：R-insight-003、R-insight-004
做法：
- 在 `plugins/insight/insight-backend` 的 `insight` schema 新增表与迁移（均严格独立于 OTel 运维表）：
  - `insight.usage_daily_rollup`（`udr_`，启用强制组织 RLS）：按 `(org_id, team_id, project_id, metric_date)` 每日汇总完成工作数、按「工作类型 × 规模」基线计算的估算节省工时、系统完成比例（明确排除接管与 `needs_human`，区别于「无需处理比例」）、人工接管率、规格确认后修改率、按角色与关卡类型的关卡响应时间中位数与 P90、发起入口分布、活跃成员数、团队 API 成本及个人订阅调用次数（绝不折算金额）；
  - `insight.hours_baseline`（`hbl_`，组织 RLS）：组织可定制的「工作类型 × 规模」估算工时基线表（预置基础默认值）；
  - `insight.product_event`（`pev_`，只追加表，禁止 UPDATE/DELETE，保留 90 天）：写入前强制通过 `@fasrun/plugin-insight-common` 的 `ProductEventInputSchema`（`.strict()` Zod 白名单，仅允许标识、枚举、数值与时间戳），任何自由文本字段直接抛出 `422 insight.product_event_text_forbidden`；通过平台事件服务异步订阅写入，失败捕获不中断控制流；
  - `insight.telemetry_config`（`tlc_`，平台级无 `org_id` 例外元数据）与 `insight.telemetry_report`（`tlr_`，平台级）：存储遥测级别（`0 | 1 | 2`，默认 `0`）、只读端点 `https://telemetry.fasrun.dev`、数据协议登记号（级别 2 必需）、部署私有 HMAC 伪名化密钥引用与每期报告预览/发送历史；
- **接口与行为**：
  - `GET /api/insight/v1/usage` & `POST /api/insight/v1/usage/export`（权限 `insight.usage_view`）：按组织管理员全组织、团队负责人本团队隔离，纯平台管理员返回 `403`，CSV 导出写入审计；
  - `GET/PUT /api/insight/v1/platform/telemetry`、`POST /api/insight/v1/platform/telemetry/preview`、`POST /api/insight/v1/platform/telemetry/send`（权限 `telemetry.manage`）：
    - 级别 `0`：零对外 HTTP 请求；
    - 级别 `1`：聚合汇总并强制剔除 `memberCount < 5` 的分组，剔除全部文本字段，发送前可预览完整 JSON；
    - 级别 `2`：校验已登记数据协议，使用部署私有密钥做 HMAC-SHA256 伪名化所有组织/成员标识（不可逆）；发送目标不可达时将本期报告状态标为 `dropped_unreachable` 并记平台审计，绝不积压重发。

### D-8 IDE / CLI / MCP 完整入口契约、Agent Skills 与版本化文档检索
对应需求：R-entry-007
做法：
- **MCP 2026-07-28 入口完善**（`plugins/entry/entry-common`、`plugins/entry/entry-backend`）：
  - 工具注册表强制检查 `risk`（`readOnly`、`destructive`、`idempotent`，缺省按 `{ readOnly: false, destructive: false, idempotent: false }` 处理）并在 `tools/list` annotations 中暴露；
  - 请求头/参数支持只读模式（`X-Fasrun-Mcp-Readonly: true` 或 `?readonly=true`），只读模式下调用非 `readOnly` 工具直接返回 `403 entry.mcp_readonly_blocked`；
  - 路由按用途拆分为默认端点 `POST /api/entry/v1/mcp`（暴露 `work`、`spec`、`todo`、`knowledge`、`data` 组，**绝不含 `admin` 组**）及分组端点 `POST /api/entry/v1/mcp/:group`（含需管理权限的 `admin` 组）；
  - 完善长任务句柄映射（`working | input_required | completed | failed | cancelled`）、需人确认操作统一返回 `input_required` + `workbenchUrl`、不可信字段使用 `tagUntrustedField`、OAuth 客户端代办审计固定写入 `formatDelegatedActorDisplay(memberName, clientName)`；
  - 接入 `connect` MCP 客户端预登记检查，未登记客户端在令牌端点被拒签；
  - 新增 `entry.search_docs` MCP 工具与静态生成脚本产出当前版本 `docs/llms.txt` 与 `docs/llms-full.txt`（覆盖产品能力、OpenAPI 摘要、认证与错误码）。
- **CLI 命令扩展**（`apps/fasrun-dev-cli`）：
  - 新增 `fasrun work start`、`fasrun work status`、`fasrun todo answer`，所有新旧操作命令统一支持 `--json` 输出、稳定退出码（`0` 成功、`2` 参数错误、`3` 鉴权/权限拒绝、`4` 资源冲突/不存在、`5` 上游不可用）与非交互运行，字段结构与 MCP 契约完全一致；
- **Agent Skills 技能包**（根目录 `skills/`，在 `fasrun/config.yaml` 的 `allowedPaths` 追加 `skills/`，便于 M4 独立发布为 `fasrun/skills`）：
  - 按 Agent Skills 规范（`SKILL.md` YAML frontmatter + 清晰指令）编写 4 个核心技能：`skills/fasrun-work/SKILL.md`（发起与跟进工作）、`skills/fasrun-todo/SKILL.md`（回答提问与处理待办）、`skills/fasrun-spec/SKILL.md`（编写与评审规格）、`skills/fasrun-plugin/SKILL.md`（开发插件）。

### D-9 情境感知助手（B7）、飞书只读问答与对齐 1.6 原型的全部 M4 门户界面
对应需求：R-entry-008、R-entry-009
做法：
- **情境感知助手服务与飞书问答**（`plugins/entry/entry-backend` 新增 `entry.assistant_conversation` `asc_` 与 `entry.assistant_message` `asm_` 表，带 RLS，仅本人可见，保留 30 天）：
  - `POST /api/entry/v1/assistant/messages`（传入 `surface: 'workbench' | 'admin'`、当前页面/对象上下文 `contextRef` 与提问文本）：
    - 严格以当前用户的 `AuthenticatedPrincipal` 调用 MCP 工具（只读查询直接执行并附来源链接）；
    - 修改类工具绝不自动执行，返回 `pendingActionCard`（操作、对象、参数、预计成本与单次确认令牌），仅在用户点击确认后经 `POST /api/entry/v1/assistant/actions/:id/confirm` 以本人身份执行并在审计中写入 `actorDisplay = "<成员> 经助手"`；
    - 需双人确认的操作（如安全策略变更）仅返回「草拟提议」卡片，提交后生成 `proposed` 提案待另一位安全管理员确认；
    - 外部工单/评论内容一律包裹在不可信数据标记中，注入指令不解析为工具调用；
    - 模型调用通过 `connect` 模型网关（TokenHub）并计入用户所在团队的团队 API 预算，且在进入模型前执行安全策略（模型厂商约定与内容排除）检查；
  - **飞书只读问答**（扩展 `@fasrun/plugin-connect-backend-module-feishu` 与 `entry` 助手服务）：
    - 在飞书私聊或群聊收到 `@Fasrun` 文本消息时，按发送人账号关联身份调用助手只读查询工具返回带来源链接的答复；
    - 任何写操作意图在飞书端一律拒绝执行并回复工作台直达链接；
    - 群聊场景额外接收群成员集合并取可见权限交集过滤查询结果，确保群内绝不泄露普通成员无权查看的内容。
- **M4 前端插件与门户全量界面**（严格对齐 1.6 Figma 原型布局与「星河科技」数据集，支持浅色/深色与 `axe-core` 无障碍零严重/危急问题）：
  - 新增 4 个前端插件包（均 AGPL-3.0-only，仅由 `apps/fasrun-portal-web` 装配）：
    - `@fasrun/plugin-governance-web`：C6 成本与预算（层级预算树、告警/强制上限配置、成本趋势与个人订阅不含金额提示）、C7 审计（筛选、哈希链校验按钮、CSV/JSON 导出）、C8 安全策略（四类策略列表、提出变更、待确认队列与提出/确认人展示）；
    - `@fasrun/plugin-connect-web`：C9 外部系统接入（GitHub / 飞书 / Jira Cloud / TokenHub 健康度、统一工单字段映射与团队状态对应、MCP 预登记客户端登记与停用）；
    - `@fasrun/plugin-spec-web`：B8 现行规格（能力树、需求条目与场景、测试追溯状态、三类漂移提示与「发起工作修正」确认入口）；
    - `@fasrun/plugin-knowledge-web`：B9 知识与流程（组织规范、处理流程、规格模板编辑与主分支只读 `Fasfile` 展示）、B10 仓库（项目参数、默认流程/执行环境模板/自主等级配置）；
  - 扩展既有 5 个前端插件包：
    - `@fasrun/plugin-orchestration-web`：B6 发起工作表单页（顶栏「发起工作」按钮仅对 `work.create` 显示）+ C1 总控调度增强（排队调整与预算放行操作）；
    - `@fasrun/plugin-entry-web`：B7 真实情境感知助手抽屉（替换 M3 占位提示，支持工作台/管理控制台双情境、来源链接、操作确认卡片与草拟提议）；
    - `@fasrun/plugin-environment-web`：B11 执行机器（成员视角，只管本人名下机器的服务团队与调用方式）+ C11 执行环境与模板（执行链、调用方式、沙箱与网络、版本与引用）；
    - `@fasrun/plugin-identity-web`：B19 个人设置四页（个人资料只读、角色与权限只读、偏好、连接与通知含 PAT 一次展示与命令行用法、退出登录）、C4 成员与角色（成员列表、角色分配职责分离提示、身份同步与待确认关联、服务账号管理与离职停用）、独立「平台设置」二级导航（仅 `platform_admin` 与 `operator` 可见，运维仅见 C18）及 C15 组织开通/停用/归档、C16 平台配置五项、C17 版本与升级、C18 备份与恢复（含顶部归档失败告警条）；
    - `@fasrun/plugin-insight-web`：C13 使用洞察（价值、依赖程度、习惯与采纳、成本与结果四组指标与 CSV 导出）+ C14 产品遥测（挂载至「平台设置」二级导航，级别 0/1/2 切换、只读端点、报告预览与发送记录）；
  - 前端 PR 交付时通过本地 headless Chrome 渲染新增核心页面并提供截图对照 1.6 Figma 原型，自动化测试覆盖星河科技数据对齐、全部角色视角侧栏可见性矩阵与 `axe-core` 无障碍扫描。

### D-10 TokenHub（OpenRouter）团队 API 部署装配与 SSE-S3 服务端加密备份恢复演练
对应需求：R-platform-021、R-platform-022
做法：
- **TokenHub + OpenRouter 部署装配**（`deploy/tokenhub/` 与 `deploy/helm/fasrun/`）：
  - 新增 `deploy/tokenhub/docker-compose.yml` 与 `deploy/tokenhub/config.example.yaml`（Apache-2.0 TokenHub，仅绑定 `127.0.0.1` / 内网网络，使用 SQLite，预配 OpenRouter 供应商路由模板与 `.env.example`，严禁提交真实密钥）；
  - 在 `deploy/helm/fasrun/values.yaml` 预留 `modelGateway.tokenhub` 内网配置项（默认关闭不影响 M0 k3d）；
  - 在 `apps/fasrun-core-svc` 与 `apps/fasrun-connect-svc` 联调团队 API 全链路：通过 `ModelGatewayHttpStub` 验证短时项目密钥签发 → 执行器与助手调用 → 用量与美元成本回写至 `model_call` 与 `governance.budget_policy` → 执行结束吊销密钥。
- **数据备份 SSE-S3 服务端加密与六步恢复演练**（`deploy/backup/` 与 `deploy/helm/fasrun-database/`）：
  - 新增 `deploy/backup/docker-compose.seaweedfs.yml`（Apache-2.0 SeaweedFS S3 兼容备份存储，启用 SSE-S3 服务端加密与 TLS 配置模板）、`deploy/backup/barman-cloud.yaml`（CloudNativePG Barman Cloud 插件每日全量 + 5 分钟 WAL 归档，显式设置 `serverSideEncryption: AES256`）与 `deploy/backup/restic-object-storage.sh`（BSD 许可 `restic` 每日增量备份脚本）；
  - 编写运维恢复手册 `docs/runbooks/backup-and-restore.md`，严格规定固定六步恢复顺序（1. 恢复离线主密钥与证书 → 2. PG 时间点恢复 → 3. 对象存储恢复 → 4. 校验组织与平台审计哈希链 → 5. 启动服务恢复进行中工作 → 6. 恢复窗口后外部对账补漏且零重复）；
  - 提供自动化备份加密核验与六步恢复演练集成测试（在 Testcontainers PostgreSQL + 本地 S3 加密桩 + `GitHubSimulator` / `JiraSimulator` 上端到端验证加密头、主密钥解密凭据、哈希链完整、工作恢复与零重复写回）。

## 接口与数据的变化
- **新增包**（均按 2.1 命名与许可规则建包，零新增外部 npm 依赖）：
  - `plugins/connect/connect-backend-module-jira`（AGPL-3.0-only）
  - `plugins/governance/governance-web`（AGPL-3.0-only）
  - `plugins/connect/connect-web`（AGPL-3.0-only）
  - `plugins/spec/spec-web`（AGPL-3.0-only）
  - `plugins/knowledge/knowledge-web`（AGPL-3.0-only）
- **新增数据库表与向前迁移**（均通过 `pnpm migration-check` 校验）：
  - `governance`：`budget_policy`（`bdg_`）、`budget_release`（`brl_`）、`security_policy`（`pol_`）、`security_policy_proposal`（`prp_`）
  - `identity`：`service_account`（`sac_`）、`service_account_token`（`sat_`）、`directory_sync_run`（`dsr_`）、`member_preference`（`mpr_`）、`personal_access_token`（`pat_`）、`authorized_client`（`acl_`），以及平台级免 `org_id` 表 `platform_setting`（`pls_`）、`platform_release_record`（`plr_`）、`platform_backup_status`（`pbs_`）
  - `orchestration`：`work.work_type` 增量列、`schedule_rule`（`scr_`）
  - `connect`：`mcp_client_registration`（`mcr_`）
  - `spec`：`drift_finding`（`drf_`）
  - `knowledge`：`process_template`（`prc_`）、`spec_template`（`spt_`）、`org_guideline`（`ogl_`）、`fasfile_cache`（`ffc_`）、`repo_setting`（`rps_`）
  - `insight`：`usage_daily_rollup`（`udr_`）、`hours_baseline`（`hbl_`）、`product_event`（`pev_`，只追加）、平台级表 `telemetry_config`（`tlc_`）与 `telemetry_report`（`tlr_`）
  - `entry`：`assistant_conversation`（`asc_`）、`assistant_message`（`asm_`）
- **新增 HTTP / MCP / CLI 接口与静态资产**：
  - HTTP（全量声明权限点、RFC 9457、汇总入 OpenAPI 3.1）：`/api/governance/v1/{budgets,budget-releases,security-policies,audit}`、`/api/identity/v1/{members,roles,directory-sync,service-accounts,me/*,auth/logout,platform/*}`、`/api/orchestration/v1/{works,schedules,works/:id/transfer,dispatch/*}`、`/api/connect/v1/{integrations,mcp-clients}`、`/api/spec/v1/{catalog,drifts}`、`/api/knowledge/v1/{processes,spec-templates,guidelines,fasfile,repo-settings}`、`/api/insight/v1/{usage,platform/telemetry}`、`/api/entry/v1/{mcp/:group,assistant/*}`
  - 内部接口：`/internal/connect/v1/jira/{comment,transition,reconcile}`
  - MCP：分组端点 `/api/entry/v1/mcp/:group`、风险属性标注、只读模式与 `entry.search_docs`
  - CLI：`fasrun work start`、`fasrun work status`、`fasrun todo answer`（全量 `--json` 与稳定退出码）
  - 技能与文档：`skills/`（4 个 Agent Skills）、`docs/llms.txt`、`docs/llms-full.txt`、`docs/runbooks/backup-and-restore.md`、`deploy/tokenhub/`、`deploy/backup/`

## 影响范围
- 平台基础包：`packages/test-utils`（新增 `JiraSimulator` 与扩展「星河科技」M4 固定数据）、`packages/ui`（按需补齐 M4 控件变体如分布条、条件组、平台设置侧栏与级别切换器）、`packages/frontend-app`（平台设置二级导航与角色视角侧栏增强）。
- 能力域插件：全部 9 个能力域插件（`governance`、`identity`、`orchestration`、`connect`、`spec`、`knowledge`、`insight`、`entry`、`environment`）。
- 宿主、CLI、技能与部署：`apps/fasrun-core-svc`、`apps/fasrun-connect-svc`、`apps/fasrun-portal-web`、`apps/fasrun-dev-cli`、`skills/`、`docs/`、`deploy/tokenhub/`、`deploy/backup/`、`deploy/helm/`、`fasrun/config.yaml`（追加 `skills/` 允许路径）。

## 风险与回退
| 风险 | 应对 |
| --- | --- |
| 平台级表（无 `org_id`）触发 `migration-check` 多租户 RLS 强制规则误报 | 遵循 2.4 规范在平台级表定义旁显式声明平台级例外元数据（与 `migration-check` 例外机制一致），并在集成测试验证所有组织表仍强制 `ENABLE + FORCE RLS` |
| 五步离职工作流跨越 `identity`、`environment`、`orchestration`、`entry` 四个插件易产生部分失败 | 以 `identity` 编排器按幂等步骤依次调用各插件 `-node` 扩展钩子并记录每步结果与审计，任意步失败支持安全重入补齐，且第 1 步撤销会话/PAT 与第 2 步吊销节点证书最先同步生效 |
| 助手在工作台与飞书群聊中被工单/评论内容诱导执行越权写操作或泄露群成员无权数据 | 助手层强制将所有外部文本标为不可信数据且不解析其中指令；写操作必须生成确认卡片且仅前端确认端点提交；飞书端硬编码仅允许只读工具，群聊查询按群成员有效权限交集过滤 |
| 产品事件表被误写入自由文本或遥测级别 0 产生意外外连 | `ProductEventInputSchema` 使用 `.strict()` 白名单拒绝所有未声明或文本字段；遥测发送器在 `level === 0` 时短路返回零 `fetch` 调用，并用单测与集成测试强断言 |
| M4 页面数量多（17 个新/增强画框），一次性提交过大难以评审 | 拆分为独立且内聚的任务 PR（后端按领域拆分，前端按工作台库与设置 / 管理控制台治理 / 平台设置与洞察拆分），每个 UI 任务附带 Chrome 真实渲染截图与 `axe-core` 零严重问题报告 |

- 回退：每个任务独立分支与独立 PR；数据库迁移只向前且遵循「先扩展、后收缩」；TokenHub 与备份清单在 Helm 中默认关闭，任何任务回退不影响既有 M0–M3 稳定性。

## 项目长期约束检查
对照根目录 [Fasfile](../../../Fasfile) 逐项检查：

| 约束 | 本设计 | 是否满足 |
| --- | --- | --- |
| 先规格后代码 | 需求层 PR #174 已由 PontusAI 批准合并；本设计层 PR 经 zjh1978 批准合并后再提交任务层 PR 与代码 PR | 满足 |
| 技术栈：Node 24、pnpm 12、TS 6.0、ESLint 10.13、Vitest 4.1.12 | 全量沿用既有工具链，M4 零新增外部 npm 依赖 | 满足 |
| 依赖方向规则（插件间只依赖 `-common`/`-node`/`-react`，行类型不出 infrastructure 层） | `governance`、`knowledge`、`identity`、`entry` 等跨插件协作全部经 `-node` 契约与扩展点解耦；`-web` 与 Jira 模块仅由对应宿主装配 | 满足 |
| 许可证（根目录 AGPL-3.0，`-common`/`-node`/`ui`/`frontend-plugin-api`/`test-utils` 为 Apache-2.0） | 新增 `connect-backend-module-jira` 与 4 个 `-web` 包均为 AGPL-3.0-only，既有 `-common`/`-node`/`test-utils` 保持 Apache-2.0；部署组件 TokenHub/SeaweedFS/Barman Cloud 均为 Apache-2.0，`restic` 为 BSD | 满足 |
| 覆盖率：application 层行 ≥ 80%；核心预算/策略/离职/漂移/洞察/遥测/助手/MCP 分支 ≥ 90% | 在 `governance-backend`、`knowledge-backend`、`identity-backend`、`spec-backend`、`insight-backend`、`entry-backend` 配置或扩展 Vitest 覆盖率门槛并在 CI 校验 | 满足 |
| 测试不触及真实工单/仓库/飞书/Jira/付费模型 | 全部自动化测试使用 `JiraSimulator`、`GitHubSimulator`、`FeishuSimulator`、`ModelGatewayHttpStub` 与 Testcontainers PostgreSQL | 满足 |
| 密钥/令牌/内部主机名不入库；本机只绑定 `127.0.0.1` | Jira/TokenHub 凭据仅存接入网关信封加密；PAT 与服务账号令牌只存哈希；配置文件仅提交 `.example`；全部本地服务绑定 `127.0.0.1` | 满足 |
| 全部 13 项 CI 必须检查与 `migration-check` | 全部新增表带标准列、检查约束、`COMMENT` 与强制 RLS（平台级表显式声明例外）并通过 `pnpm migration-check` | 满足 |
