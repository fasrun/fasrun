# 设计：SF-5 M1 控制平面核心

## 方案

### D-1 平台默认服务补齐、审计哈希链与通用 HTTP 基础设施
对应需求：R-identity-001、R-identity-003、R-identity-004、R-orchestration-005、R-entry-001
做法：
- 在 `packages/contracts-core/` 补充 RFC 9457 问题详情类型与序列化工具（`ProblemDetails`，错误码 `<插件>.<名称>` + `reqId`）、游标分页编解码（`encodeCursor`/`decodeCursor`）、数据引用解析器（`parseDataRef`/`formatDataRef`，格式 `ref://<插件>/<类别>/<标识>@<版本>`）与数据标签类型（来源标签、可信度 `untrusted | confirmed`、`excluded` 内容排除标记）。
- 在 `packages/backend-plugin-api/` 与 `packages/backend-defaults/` 补齐 M1 所需的默认服务工厂：
  - `coreServices.auth`：由 `identity` 提供的统一认证与鉴权入口装配；
  - `coreServices.audit`：落盘到 `governance.audit_event`（只追加表，PostgreSQL 触发器禁止 `UPDATE` 与 `DELETE`，按组织串成 SHA-256 哈希链，平台级事件独立成链；写入前自动遮蔽密钥与令牌字段）；
  - `coreServices.fileStorage`：默认本地文件系统对象存储（按内容哈希分目录不可变存放，支持后续切换 S3 兼容存储）；
  - `coreServices.dataRef`：按引用读取大对象并校验授权记录与读取范围、写入审计；
  - `coreServices.events`：同事务写入事件发件箱表，进程内投递与跨组件 HTTP 投递，消费端按事件 ID 去重。
- 在 `packages/backend-defaults/` 提供统一的路由保护钩子与中间件：强制业务路由声明所需权限点与风险属性、处理 `Idempotency-Key` 幂等缓存与 `ETag`/`If-Match` 乐观锁冲突（412 Precondition Failed）。

### D-2 Keycloak OIDC 认证、设备授权元数据与应急本地账号
对应需求：R-identity-001
做法：
- 引入 `jose`（MIT 许可，零原生依赖）在 `plugins/identity/identity-backend` 实现 OIDC/JWT 校验器：从 Keycloak 发行方的 JWKS 端点拉取并缓存公钥，严格校验签名、发行方、`exp` 与受众 `aud`（区分通用接口受众与 MCP 服务受众）；过期、签名无效或受众不符统一返回 401 并记入审计。
- 在 `fasrun-core-svc`（经 `identity-backend` 注册）暴露符合 RFC 8414 的 `GET /.well-known/oauth-authorization-server`，返回 `issuer`、`device_authorization_endpoint`、`token_endpoint` 与支持的客户端认证方式，直接对接 M0 已实现的 `fasrun login`。
- 应急本地账号仅用于平台管理员应急登录，在 `identity.local_admin_account` 表保存密码哈希（`scrypt`）与 TOTP 密钥（信封加密）；登录时必须先通过 TOTP 多因素校验，否则拒绝；每次应急登录成功或失败都记入平台级审计链。

### D-3 组织、团队、成员与外部账号关联数据模型
对应需求：R-identity-002
做法：
- 在 `plugins/identity/identity-backend` 新增迁移与 Drizzle 表定义（均落 `identity` schema，严格符合表规范、`idCheck`、`ENABLE + FORCE ROW LEVEL SECURITY`、全表全列 `COMMENT`）：
  - `identity.team`（`tem_`）：`slug` 组织内唯一、`sync_source`、`deactivated_at`；
  - `identity.member`（`mem_`）：`name`、`email`、`source`（`idp | invite | local`）、`external_subject`、`deactivated_at`；
  - `identity.team_member`（`tmb_`）：成员与团队多对多关联，支持一人多团队；
  - `identity.external_account_link`（`eal_`）：`(org_id, provider, external_user_id)` 唯一约束，`status` 为 `linked | pending_confirmation`。
- 成员停用只设置 `deactivated_at`，不物理删除；鉴权与受理检查 `deactivated_at IS NULL`，已停用成员的历史数据仍可只读查询。
- 外部账号解析仅通过 `(org_id, provider, external_user_id)` 精确查找 `status = 'linked'` 记录；未找到时不按用户名或邮箱猜测，而是登记一条 `pending_confirmation` 记录并拒绝自动归属。

### D-4 14 内置角色、权限规则与 2.17 权限矩阵统一鉴权服务
对应需求：R-identity-003
做法：
- 在 `identity` schema 新增 `identity.role_assignment`（`ras_`）与 `identity.permission_rule`（`prm_`）表；以带版本的基础数据定义文件随 `fasrun migrate` 同步 14 个内置角色与 2.17 完整权限矩阵规则（支持幂等更新且不覆盖组织定制）。
- 使用 `fasrun plugin new identity --role node` 建立 `@fasrun/plugin-identity-node`（Apache-2.0），导出统一鉴权服务契约（`AuthzService`、`AuthzDecision`、`EffectivePermissions`）供所有插件在 HTTP、MCP、控制流校验与步骤执行检查点调用。
- 鉴权求值器实现：
  - 分层继承：`platform > organization > team > project`，上层授权覆盖下层并取并集；
  - 动态主体域求值：按目标对象解析 `trigger`、`requirement_reviewer`、`design_reviewer`、`independent_reviewer`、`machine_owner`、`subscriber`；
  - 附加检查：复用 `@fasrun/plugin-orchestration-common` 的确定性条件表达式求值；
  - 职责分离硬约束：分配角色时阻止同一人同时拥有 `platform_admin` 与 `platform_auditor`；判定时强制触发人不能满足 `pr.review` / `pr.merge`、提出人不能满足 `policy.confirm`、申请人不能满足 `plugin.security_review`；
  - 每次拒绝返回命中的规则标识并写入 `governance.audit_event`；
  - 提供 `GET /api/identity/v1/effective-permissions` 返回当前主体按范围求值后的有效权限及待对象求值的附加检查说明。

### D-5 只追加不可变授权记录与即时撤销
对应需求：R-identity-004
做法：
- 在 `identity` schema 新增两张只追加表（通过表定义旁导出 `tableExceptions = { authorization_record: { appendOnly: true }, authorization_revocation: { appendOnly: true } }`，符合 SF-1 D-9）：
  - `identity.authorization_record`（`auth_`）：记录 `policy_version`、`scope_type`、`scope_ref_id`、`request_strength`（`explicit | inferred`）、`matched_rule`、`principal_id`、`source`、`granted_permissions`、`receive_scope`；
  - `identity.authorization_revocation`（`arv_`）：记录 `authorization_record_id`（外键指向 `authorization_record.id`）、`reason`、`revoked_by`。
- 自定义迁移为两张表安装 PostgreSQL `BEFORE UPDATE OR DELETE` 触发器，直接抛出异常禁止修改与删除。
- 统一鉴权服务在每次校验授权记录时实时查询 `authorization_revocation`，一旦存在撤销记录立即在下一检查点拒绝并写审计。

### D-6 短期 Agent 身份令牌与权限交集
对应需求：R-identity-005
做法：
- 在 `identity` schema 新增 `identity.agent_identity`（`agt_`）表，记录 `work_id`、`execution_id`、`authorization_record_id`、`trigger_member_id`、`granted_permissions`、`expires_at`、`revoked_at`。
- 签发时计算 `granted = intersect(authRecord.permissions, projectGrant.permissions, envTemplate.permissions) \ APPROVAL_PERMISSIONS`（硬编码禁止列表包含 `spec.approve_requirements`、`spec.approve_design`、`pr.review`、`pr.merge`、`ci.release`、`budget.release`、`policy.confirm`、`plugin.approve` 等所有批准类权限点）。
- 用 `jose` 签发短期 HS256/EdDSA JWT（带 `jti = agt_...`、`exp <= maxExecutionDuration`）；每次请求或步骤检查点校验签名、过期、`revoked_at IS NULL` 且关联 `authorization_record` 未被撤销；执行结束、取消或授权撤销时立即置 `revoked_at = now()`，使未过期令牌即时失效。

### D-7 外部系统接入与信封加密凭据（接入网关与核心存储分离）
对应需求：R-connect-001
做法：
- 为严格遵守 `R-platform-004.S5`（`fasrun-connect-svc` 不直连数据库），`plugins/connect/connect-backend` 同时承担 `connect` schema 迁移拥有者，并按宿主边界拆出两个装配入口：
  - `connectPlugin`（默认导出，装配于 `fasrun-connect-svc` 边缘网关，**不声明 `coreServices.database` 依赖**）：持有主密钥环境变量 `FASRUN_CONNECT_MASTER_KEY`（32 字节 base64，不入库、不出网关），负责本地 AES-256-GCM 信封加解密、外部 webhook 验签、对外写回与定时对账；
  - `connectStorePlugin`（具名导出，装配于 `fasrun-core-svc` 控制平面，依赖 `coreServices.database`、`coreServices.fileStorage`、`coreServices.events`）：负责 `connect` schema 所有表的 PostgreSQL 持久化，只存储密文信封而不接触主密钥与明文凭据；同时提供 `@fasrun/plugin-connect-node` 契约实现，将控制平面的写回请求经内部 HTTP 转发至 `fasrun-connect-svc`。
- 两个宿主之间通过共享内部服务令牌（分别由 `FASRUN_CORE_INTERNAL_TOKEN` 与 `FASRUN_CONNECT_INTERNAL_TOKEN` 注入）鉴权的内部接口（`/internal/connect/v1/*`，不对外网开放）通信。
- 在 `connect` schema 新增 `connect.external_integration`（`int_`）与 `connect.integration_secret`（`sec_`），使用 `fasrun plugin new connect --role node` 建立 `@fasrun/plugin-connect-node` 与 `fasrun plugin new connect --role backend-module-github` 建立 GitHub 适配模块（装配于 `fasrun-connect-svc`）。
- 信封加密：主密钥支持多版本 `key_id` 轮换；每个凭据在 `fasrun-connect-svc` 内生成独立随机 256 位 DEK，以 AES-256-GCM 加密明文凭据得到 `(ciphertext, iv, auth_tag)`，再以主密钥 AES-256-GCM 加密 DEK 得到 `encrypted_dek`，仅将密文信封经内部接口交由 `connectStorePlugin` 落库。
- 接入管理接口受 `integration.manage` 权限约束；响应体仅返回脱敏摘要（如 `key_fingerprint`、`secret_configured: true`），日志序列化器与审计写入器对私钥/令牌键名与 PEM 块强制遮蔽。

### D-8 统一工单讨论模型与 Webhook 收件箱幂等接收
对应需求：R-connect-002
做法：
- 在 `connect` schema 新增 `connect.webhook_inbox`（`ibx_`，`(org_id, integration_id, delivery_id)` 唯一约束）、`connect.work_item`（`itm_`）、`connect.discussion`（`dsc_`）与 `connect.discussion_message`（`msg_`）。
- `fasrun-connect-svc` 提供 `POST /api/connect/v1/webhooks/github/:integrationId`：先读取原始字节流，从 `connectStorePlugin` 获取对应密文信封（支持短 TTL 内存缓存）并在网关本地解密 webhook secret，用 `timingSafeEqual` 校验 `X-Hub-Signature-256`；验签失败返回 401 且不写收件箱；验签通过后将投递元信息与归一化载荷发往 `fasrun-core-svc` 的 `POST /internal/connect/v1/inbox`，由 `connectStorePlugin` 以 `INSERT ... ON CONFLICT DO NOTHING` 写入 `webhook_inbox`（冲突即返回 200 跳过）；首次入箱立即应答 200 并异步归一化写入 `work_item` 与 `discussion`，正文与评论原文经 `coreServices.fileStorage` 落盘为 `untrusted` 数据引用，并通过 `coreServices.events` 发出标准化事件供 `orchestration` 与 `spec` 消费。

### D-9 幂等对外写回与定时对账补漏
对应需求：R-connect-003、R-connect-004
做法：
- 在 `connect` schema 新增 `connect.writeback_receipt`（`wbk_`，`(org_id, idempotency_key)` 唯一约束）与 `connect.reconciliation_cursor`（`rec_`）。
- 对外写回（工单评论、创建/更新规格 PR、设置评审人）由控制平面调用 `@fasrun/plugin-connect-node` 契约经内部 HTTP 转发给 `fasrun-connect-svc`：
  1. 先经 `connectStorePlugin` 查询 `writeback_receipt`，命中则直接返回已记录的外部对象标识；
  2. 未命中时，网关在本地解密 GitHub 凭据，在评论/PR 正文元数据中嵌入隐藏幂等标记 `<!-- fasrun-idempotency:<key> -->` 或使用固定分支名，调用前先按标记/分支查询外部仓库是否已存在结果（覆盖「外部已生效、本地回执未落库」的崩溃窗口）；
  3. 确认不存在后执行外部写入，并将外部对象标识回传 `connectStorePlugin` 落入 `writeback_receipt`。
- 对账服务运行于 `fasrun-connect-svc`，经 `connectStorePlugin` 按 `(integration_id, repo)` 读写 `reconciliation_cursor.last_synced_at`，每 15 分钟周期执行（并支持 API/恢复后立即触发）：在网关本地解密凭据后拉取 `updated >= cursor` 的工单、评论、PR 与 PR 评审，为每条对象构造确定性合成 `delivery_id`（如 `reconcile:<kind>:<externalId>:<updatedAt>`）送入同一 `POST /internal/connect/v1/inbox` 去重管道，保证补漏且永不重复创建工作。

### D-10 声明式控制流计划、步骤与条件目录扩展点
对应需求：R-orchestration-002
做法：
- 在 `@fasrun/plugin-orchestration-common`（Apache-2.0）用 `zod` 定义：
  - `PlanDocument`：步骤列表（`id`、`kind: 'system' | 'agent' | 'human_gate'`、`catalogKey`、`catalogVersion`、`dependsOn`、`inputs` 引用映射、`outputs` 类型声明、`retry` 上限、`gate` 角色与超时、`taskRef`、`dataScope`）；
  - `ConditionExpression`：`{ must | should | must_not: ConditionNode[] }` 单根运算符、最大嵌套深度 5 层，叶子节点引用条件目录键与参数；
  - `computeStructureSignature(plan)`：忽略步骤编号，仅按步骤类型、目录键、对应任务、关卡角色与拓扑依赖关系计算规范化 SHA-256 签名。
- 使用 `fasrun plugin new orchestration --role node` 建立 `@fasrun/plugin-orchestration-node`（Apache-2.0），导出 `stepCatalogExtensionPoint` 与 `conditionCatalogExtensionPoint`，供 `connect`、`spec`、`identity` 等插件在启动阶段登记带版本号的系统步骤与条件求值器。

### D-11 控制流执行前五项确定性校验与属性测试
对应需求：R-orchestration-003
做法：
- 在 `plugins/orchestration/orchestration-backend/src/application/validator/` 实现纯函数 `validatePlan(plan, ctx)`，逐项检查并汇总所有错误（任一不通过即阻断执行）：
  1. **结构校验**：Zod schema 校验；所有 `catalogKey@catalogVersion` 在步骤目录中存在；Kahn 算法检查 DAG 无环；每条输入引用必须来自该步骤的严格祖先步骤（可经传递依赖到达）或已声明的初始输入，且输出类型与输入类型匹配；禁止无界循环；
  2. **权限校验**：每个步骤声明的所需权限必须包含于 `authorizationRecord.grantedPermissions`；`agent` 步骤的 `dataScope` 必须排除组织内容排除策略命中的路径与数据；
  3. **预算校验**：累加步骤估算成本（agent 步骤按 `estimatedCost * (1 + maxRetries)` 计算，个人订阅调用不计入金额预算），不得超过组织/团队/项目剩余预算与强制上限；
  4. **规格覆盖校验**：当计划属于执行段时，任务层每个任务至少被一个步骤覆盖，且每个实现步骤均对应到一个有效任务；
  5. **关卡校验**：处理流程与职责分离要求的人工关卡全部存在，每个关卡声明有效等待角色与正数 `timeoutSeconds`。
- 引入 `fast-check`（MIT，devDependency）编写随机计划属性测试（覆盖 `TC-CF-007`）：通过校验的随机计划在解释器中均能确定性执行至完成或停在人工关卡；未通过校验的计划执行步骤数严格为 0。

### D-12 两层受理、两段控制流、可信来源边界与数据流标签引擎
对应需求：R-orchestration-001、R-orchestration-004、R-orchestration-005
做法：
- 在 `orchestration` schema 新增表（均遵循表规范与 RLS）：
  - `orchestration.work`（`wrk_`，含 `(org_id, source_event_key)` 唯一约束防止重复事件建重、`status`、`replan_count`、`max_replans` 默认 3、`current_cfv_id`、`authorization_record_id`）；
  - `orchestration.work_discussion_link`（`wdl_`）：工作与主/上下文讨论关联；
  - `orchestration.control_flow_version`（`cfv_`，只追加，触发器禁改删）：记录段（`front | execution`）、版本号、来源（`workflow | planner | cache`）、计划文档 JSONB、校验结果、结构签名与变更原因；
  - `orchestration.step_run`（`stp_`）：步骤检查点、定义哈希、步骤实现版本、幂等键、输入/输出引用、状态、元数据与关卡截止时间；
  - `orchestration.data_object`（`dat_`，只追加，触发器禁改删）：`data_ref`（`ref://<plugin>/<kind>/<id>@<sha256(contentBytes + canonicalLabels)>`）、对象存储键、来源标签、可信度标签（`untrusted | confirmed`）、`is_excluded`、读取范围。
- **两层受理**：确定性准入校验发起人非停用、具有 `work.create` 权限且判定请求强度（bot 仅产生 `inferred`）；无权限拒绝、写入审计并经 `connect` 写回原因；通过后生成 `auth_`、创建工作并写回唯一一条确认消息。
- **两段控制流与可信输入**：前段由内置默认处理流程直接实例化，不调用规划 agent；规格层经 PR 确认后，系统把确认内容另存为 `confirmed` 数据对象，规划输入构建器只读取 `confirmed` 规格、处理流程、授权记录、环境模板、`Fasfile` 与有权限人发出的可信指令，物理隔离一切 `untrusted` 数据（工单原文/评论/注入文本无法进入规划上下文）。
- **数据流策略与标签传播**：步骤任一输入为 `untrusted` 则其输出自动标为 `untrusted`；agent 步骤输出先按声明的 Zod schema 严格 `strip` 解析，发现未声明字段丢弃并记入审计，且 agent 只能返回 `requestReplan: true`（附带说明存为 `untrusted` 展示给人，不喂给规划 agent）；对外动作检查数据标签，命中 `is_excluded`（内容排除）或超出渠道读取范围的步骤立即拒绝并记审计，不影响无关分支。
- **消息与重规划**：有权限人的可信指令在步骤间生效并生成新 `control_flow_version`；无权限消息仅作为 `untrusted` 数据交给当前步骤；步骤结束后才到达的晚到消息自动转交下一个 `agent` 步骤，无后续步骤时转为待处理事项交给触发人；重规划次数超过 `max_replans` 时工作状态转为 `needs_human`。

### D-13 基于 DBOS Transact + PostgreSQL 的持久化执行引擎、关卡、缓存与回放
对应需求：R-orchestration-006、R-orchestration-007
做法：
- 在 `plugins/orchestration/orchestration-backend/src/infrastructure/runtime/` 定义 `DurableRuntime` 接口，并以真实 `@dbos-inc/dbos-sdk`（MIT）+ PostgreSQL（独立 `dbos` 系统 schema，不与插件 schema 混用）实现，满足 `TC-CF-001–020` 不减项：
  - **三类队列与两层工作流**：编排工作流（`workflowID = work.id`，不限并发队列）、步骤子工作流（`workflowID = <work>:<phase>:v<ver>:<step>`，挂受限并发的 `work_queue`）、消息工作流（挂独立 `message_queue`，确保工作队列排满时人的消息立即受理）；
  - **崩溃恢复与对外幂等**：DBOS 将已完成步骤检查点持久化在 PostgreSQL，崩溃重启后从中断步骤继续、已完成步骤不重跑；每个对外动作携带幂等键 `<work>:<phase>:<step>:<stepDefHash>`，重规划生成新版本时对定义哈希未变的步骤直接复用原 `step_run` 输出与原幂等键，定义变化或上游重跑的步骤生成新键重新执行；
  - **人工关卡与持久时限**：关卡在编排工作流内调用 `DBOS.recv('review:<stepId>', remainingTimeout)` 等待（不占用 `work_queue` 并发名额），将绝对截止时间 `deadline_at` 持久化在 `step_run`，重启后按 `deadline_at - now()` 继续等待；到期后触发提醒事件并进入下一等待窗口，再次到期触发升级事件；每个关卡独立主题，互不串扰；
  - **计划缓存**：新增 `orchestration.plan_cache`（`plc_`），缓存键为 `(workflow_version, spec_structure_hash, env_template_version, policy_version)`，命中时取出已校验计划结构并绑定本次参数，不调用规划 agent；
  - **确定性回放**：所有登记的系统步骤必须通过「同输入运行两次输出逐字节相等」的确定性测试（时间戳、外部流水号仅写 `step_run.metadata`）；回放时系统步骤以 `replayMode: true` 重新执行（对外动作走只读/空转回放适配器不产生外部副作用），agent 步骤直接复用记录的输出引用；
  - **排空式版本隔离**：解释器应用版本固定为解释器协议版本，不随业务代码哈希变动；每个 `control_flow_version` 记录所用步骤实现版本号，插件注册新版本步骤后，进行中工作按原版本号继续执行至完成，新工作自动使用新版本。

### D-14 规格层模型、可替换起草契约、规格 PR 流程与 Fasfile 事前确认路由
对应需求：R-spec-005、R-spec-006、R-spec-007
做法：
- 在 `plugins/spec/spec-backend` 的 `spec` schema 新增表（遵循表规范与 RLS）：
  - `spec.spec_layer`（`spl_`）：所属工作、层（`requirements | design | tasks`）、版本号、正文数据引用、PR 编号/链接、评审状态（`draft | in_review | changes_requested | approved`）、所需确认人列表、确认人与时间；
  - `spec.change_proposal`（`chg_`）：所属工作、变更目录路径、增量数据引用、状态；
  - `spec.current_spec_index`（`csi_`）：项目仓库、能力名、路径、版本与内容哈希。
- 使用 `fasrun plugin new spec --role node` 建立 `@fasrun/plugin-spec-node`（Apache-2.0），导出可替换的 `SpecDrafter`（澄清分级 + 规格起草 agent 步骤契约）；M1 在验证环境注入可控桩验收工单→澄清→起草→自检→开规格 PR→人工确认闭环（按 #51 已确认边界，M1 不宣称真实自动起草，M2 沿用同一契约接入真实执行节点与执行器）。
- 向 `orchestration` 登记 `spec.validate` 与 `spec.open_pr` 系统步骤：起草结果先调用 `@fasrun/plugin-spec-common` 的 `validateSpecs` 自检（待澄清为空且覆盖完整），失败即阻断开 PR；通过后调用 `connect` 幂等写回创建规格 PR，并把 `spec_layer.status` 置为 `in_review`。
- `spec_layer.status = 'approved'` 只能由 `connect` 推送并经权限/职责分离校验的外部 PR 批准事件驱动更新，HTTP 接口直接修改确认状态返回 403/409 拒绝。
- **Fasfile 基线校验与事前确认领域**：在 `@fasrun/plugin-spec-common` 扩展 `Fasfile` schema 支持 `pre_confirm_domains`（含匹配路径/标签与确认人角色/成员）与 `security_overrides` 约束校验；工作开始时读取基线提交的 `Fasfile` 并缓存为不可变数据引用（主分支后续修改只影响新工作）；若 `Fasfile` 试图放宽组织安全策略（如缩小内容排除列表或高于组织最高自主等级），校验拒绝；开规格 PR 时匹配 `pre_confirm_domains`，自动将对应确认人加入 PR 评审人与关卡必须批准名单，未全部批准前关卡持续等待。

### D-15 统一 HTTP 接口、OpenAPI 3.1 与无状态可流式 HTTP MCP 服务
对应需求：R-entry-001、R-entry-002、R-entry-003
做法：
- 使用 `fasrun plugin new entry --role node` 建立 `@fasrun/plugin-entry-node`（Apache-2.0），导出 `httpContractExtensionPoint` 与 `mcpToolExtensionPoint`：各插件以 Zod schema 一次定义接口与工具契约，强制填写 `permission` 与风险属性（`readOnly`、`destructive`、`idempotent`）；宿主启动时校验所有注册的业务 HTTP 路由与 MCP 工具均已声明权限，缺失即拒绝启动。
- **HTTP 层**：所有资源路由统一挂在 `/api/<插件>/v1/<资源复数>`，经统一鉴权检查点校验（401 未认证 / 403 无权限或跨组织），错误统一输出 RFC 9457 `application/problem+json`；`entry-backend` 汇总全部已登记 Zod 契约在 `GET /api/entry/v1/openapi.json` 输出 OpenAPI 3.1 JSON。
- **MCP 层**：引入 `@modelcontextprotocol/sdk`（MIT）在 `entry-backend` 提供无状态可流式 HTTP（MCP 2026-07-28，单请求创建无状态 transport、不依赖粘滞会话）：
  - 暴露查询（`orchestration.get_work`、`orchestration.list_works`、`spec.get_spec_layer`）、操作（`orchestration.start_work`、`orchestration.answer_question`）、数据（`orchestration.read_data_ref`）与管理组工具；
  - 端点按组划分：默认端点 `POST /api/entry/v1/mcp` 仅暴露非管理组工具，分组端点 `POST /api/entry/v1/mcp/:group`（如 `work`、`spec`、`data`、`admin`）按组过滤；支持只读模式（请求头 `X-Fasrun-Mcp-Mode: readonly` 或查询参数 `?mode=readonly`）拦截所有 `readOnly !== true` 工具；
  - 返回内容中来自工单原文、外部系统与未确认产出的字段统一附带 `{ trust: 'untrusted', source }` 数据标签；
  - **长任务句柄**：`orchestration.start_work` 返回 MCP 任务句柄（`taskId` = `wrk_...`），支持轮询查询状态并实时映射工作状态（`working`、`input_required`、`completed`、`failed`、`cancelled`）；
  - **人工确认与代办审计**：涉及人工审批/确认的动作绝不直接执行批准，而是返回 `status: 'input_required'` 与工作台审批链接；经 OAuth 客户端代办的操作在 `governance.audit_event` 与工作时间线中记录 `actorDisplay = "<成员名> 经 <客户端名>"`。

### D-16 测试模拟器、桩与 M1 验证体系
对应需求：R-connect-002、R-connect-003、R-connect-004、R-orchestration-006、R-spec-005
做法：
- 在 `@fasrun/test-utils`（Apache-2.0，不依赖 `backend-defaults`）新增可复用模拟器与桩：
  - `createGitHubSimulator()`：模拟 GitHub webhook 签名投递、重复/丢失/乱序投递、工单与评论、分支与 PR、PR 评审与对账查询，记录所有请求及幂等键；
  - `createPlannerStub()`：可编程规划 agent 桩，记录收到的全部输入以断言不可信内容零泄露；
  - `createSpecDrafterStub()`：可控澄清分级与规格起草桩，支持输出合法规格、待澄清草稿与越界字段；
  - `createModelGatewayStub()`：记录外发请求以验证内容排除标签阻断。
- 控制流测试全部使用真实 DBOS + PostgreSQL（Testcontainers），其中崩溃恢复（`TC-CF-001`）与对外动作中断幂等（`TC-CF-002`）通过独立 Node 子进程 `SIGKILL` 后重启同一 DBOS 应用实例验证；Keycloak 认证测试同时覆盖本地 OIDC/JWKS 集成验证与真实 Keycloak 容器验证（单独取证）；GitHub 适配测试区分模拟器回归与真实适配器契约验证。

## 接口与数据的变化
- **新增包**（由 `fasrun plugin new` 生成）：
  - `plugins/identity/identity-node`（Apache-2.0）
  - `plugins/connect/connect-node`（Apache-2.0）与 `plugins/connect/connect-backend-module-github`（AGPL-3.0-only）
  - `plugins/orchestration/orchestration-node`（Apache-2.0）
  - `plugins/spec/spec-node`（Apache-2.0）
  - `plugins/entry/entry-node`（Apache-2.0）
- **新增数据库表与迁移**（全部经 `pnpm migration-check` 检查）：
  - `governance`：`audit_event`（只追加 + 按组织哈希链 + 防改删触发器）
  - `identity`：`team`、`member`、`team_member`、`external_account_link`、`role_assignment`、`permission_rule`、`authorization_record`（只追加触发器）、`authorization_revocation`（只追加触发器）、`agent_identity`、`local_admin_account`
  - `connect`：`external_integration`、`integration_secret`、`webhook_inbox`、`work_item`、`discussion`、`discussion_message`、`writeback_receipt`、`reconciliation_cursor`
  - `orchestration`：`work`、`work_discussion_link`、`control_flow_version`（只追加触发器）、`step_run`、`data_object`（只追加触发器）、`plan_cache`；以及 DBOS 独立系统 schema `dbos`
  - `spec`：`spec_layer`、`change_proposal`、`current_spec_index`
- **新增 HTTP 与 MCP 接口**：
  - `GET /.well-known/oauth-authorization-server`
  - `/api/identity/v1/*`（成员、团队、账号关联、角色分配、有效权限、授权记录撤销、agent 身份）
  - `/api/connect/v1/*`（外部接入、GitHub webhook、对账触发）与内部服务接口 `/internal/connect/v1/*`（密文信封、收件箱去重、写回回执、对账游标与出站写回）
  - `/api/orchestration/v1/*`（工作受理/查询、控制流版本、步骤运行、关卡响应、可信指令、回放、数据引用读取）
  - `/api/spec/v1/*`（规格层查询、变更提案查询、Fasfile 校验）
  - `/api/entry/v1/openapi.json`、`POST /api/entry/v1/mcp`、`POST /api/entry/v1/mcp/:group`
- **新增环境变量**：
  - `FASRUN_CORE_OIDC_ISSUER`、`FASRUN_CORE_OIDC_AUDIENCE`、`FASRUN_CORE_MCP_AUDIENCE`、`FASRUN_CORE_AGENT_TOKEN_SECRET`、`FASRUN_CORE_STORAGE_DIR`、`FASRUN_CORE_CONNECT_URL`、`FASRUN_CORE_INTERNAL_TOKEN`
  - `FASRUN_CONNECT_MASTER_KEY`、`FASRUN_CONNECT_RECONCILE_INTERVAL_MS`、`FASRUN_CONNECT_INTERNAL_TOKEN`
- **新增开源依赖**（均发布超 7 天且 MIT 许可，无 postinstall 脚本）：
  - `jose`（MIT）、`@dbos-inc/dbos-sdk`（MIT）、`@modelcontextprotocol/sdk`（MIT）、`fast-check`（MIT，devDependency）

## 影响范围
- 平台基础包：`packages/contracts-core`、`packages/backend-plugin-api`、`packages/backend-defaults`、`packages/test-utils`（需附带 Changesets）。
- 能力域插件：`identity`、`governance`、`connect`、`orchestration`、`spec`、`entry` 的 `-common`、`-node`、`-backend` 及 `connect-backend-module-github`。
- 服务宿主：`apps/fasrun-core-svc` 与 `apps/fasrun-connect-svc` 装配新模块与服务工厂；`apps/fasrun-dev-cli` 现有 `migrate.int.test.ts` 中对 `identity` 迁移清单的断言需随新增迁移更新。
- 部署配置：Helm chart `deploy/helm/fasrun` 补充 M1 所需环境变量与 Keycloak 占位对接选项（默认仍保持可关闭，不破坏 M0 k3d 一键部署）。

## 风险与回退
| 风险 | 应对 |
| --- | --- |
| DBOS 系统 schema 与 `migration-check` 冲突 | DBOS 使用独立系统 schema（`dbos`），`migration-check` 只检查 `DEFAULT_PLUGIN_ORDER` 中的插件 schema，互不干扰 |
| `drizzle-kit` 不支持 `BEFORE UPDATE OR DELETE` 防改删触发器与 `FORCE RLS` | 触发器、RLS 与 `COMMENT` 统一写在紧随 Drizzle 迁移之后的自定义迁移中，并经 `pnpm migration-check` 验证 |
| `connect` 依赖 `fasrun-connect-svc` 无数据库约束（R-platform-004.S5） | 采用 D-7 的网关/存储双入口拆分：`connectPlugin` 在 `fasrun-connect-svc` 本地持有主密钥与加解密，不配置任何数据库连接，`/readyz` 保持只检查 `fasrun-core-svc /healthz`；`connectStorePlugin` 在 `fasrun-core-svc` 负责 `connect` schema 持久化，仅存密文信封，不接触明文凭据与主密钥 |
| MCP 协议演进与 SDK 版本差异 | 在 `entry-backend` 内封装 MCP 传输与工具适配器，对外契约与工具标注由 `entry-common` 独立定义 |
| 杀进程测试（`TC-CF-001`/`002`）在 CI 中偶发超时 | 子进程通过就绪标记文件同步启动与 `SIGKILL` 时机，不依赖固定 `sleep`，确保确定性退出 |

- 回退：每个任务一个分支与 PR，迁移只向前；若某任务出现问题可按 PR 粒度回退，并在测试库重建对应 schema。

## 项目长期约束检查
对照根目录 [Fasfile](../../../Fasfile) 逐项检查：

| 约束 | 本设计 | 是否满足 |
| --- | --- | --- |
| 先规格后代码 | 需求层 PR #118 已合并，本设计层 PR 合并后再提交任务层 PR 与代码 PR | 满足 |
| 技术栈：Node 24、pnpm 12、TS 6.0、ESLint 10.13、Vitest 4.1.12 | 全部沿用 M0 工具链与严格模式 | 满足 |
| 依赖方向规则（插件间只依赖 `-common`/`-node`/`-react`，行类型不出 infrastructure 层） | 跨插件交互全部经 `-common` 与 `-node` 扩展点，不跨插件导入 `-backend` | 满足 |
| 许可证（根目录 AGPL-3.0，`-common`/`-node`/`test-utils` 为 Apache-2.0，不依赖 AGPL 包） | 新增 `-node` 包均为 Apache-2.0 且只依赖 `contracts-core`/`backend-plugin-api`/`-common` | 满足 |
| 覆盖率：application 层行覆盖率 ≥ 80%；校验器/条件表达式/权限规则/可信度传递分支覆盖率 ≥ 90% | 在 Vitest 覆盖率配置中对 M1 的 application 层与安全校验模块启用对应阈值 | 满足 |
| 测试不触及真实工单/仓库/账号/模型 | 所有自动化测试使用 `test-utils` 模拟器与桩 + Testcontainers PostgreSQL | 满足 |
| 密钥/令牌/内部主机名不入库；本机只绑定 `127.0.0.1` | 凭据全部运行时环境变量 + 信封加密，日志/审计自动遮蔽，gitleaks 门禁 | 满足 |
| 全部 13 项 CI 必须检查与 `migration-check` | 每张新表带 RLS、注释、前缀约束并经 `pnpm migration-check` 校验 | 满足 |
