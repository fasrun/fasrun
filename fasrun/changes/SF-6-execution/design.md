# 设计：SF-6 M2 执行

## 方案

### D-1 执行环境数据模型、节点契约包与节点版本策略
对应需求：R-environment-001
做法：
- 使用 `fasrun plugin new environment --role node` 建立 `@fasrun/plugin-environment-node`（Apache-2.0），导出跨插件契约与扩展点：
  - `ExecutorAdapter` 契约与 `executorAdapterExtensionPoint`（供 Claude Code、Codex、Agy 适配模块向 `FASRUN-NODE-SVC` 注册）；
  - `ExecutionHook` 契约与 `executionHookExtensionPoint`（执行前/执行后生命周期钩子扩展点）；
  - `ExecutionDispatcherService`、`NodeRegistryService` 服务引用（供 `orchestration` 派发与介入调用）。
- 在 `@fasrun/plugin-environment-common`（Apache-2.0）用 `zod` 定义执行环境模板（`ExecutionEnvTemplate`）、执行链条目（`ExecutorChainEntry`，支持 `claude-code`、`codex`、`agy` 及各自尝试上限）、机器能力声明（`ExecutionNodeDeclaration`）、排队等待原因枚举（`no_online_node | concurrency_full | quota_exhausted | budget_hold | no_matching_labels`）、执行运行状态（`queued | preparing | running | waiting_input | completed | failed | cancelled | taken_over`）与节点流消息信封（`NodeStreamFrame`）。
- 在 `plugins/environment/environment-backend` 的 `environment` schema 新增表与迁移（均符合表规范、`idCheck`、`ENABLE + FORCE ROW LEVEL SECURITY`、全表全列 `COMMENT`，经 `pnpm migration-check` 验证）：
  - `environment.execution_env_template`（`env_`）：`name`、`version`、`executor_chain`（JSONB）、`call_mode_preference`（`personal_first | api_only`）、`allow_api_fallback`、`required_labels`、`allowed_domains`、`allowed_tools`、`allowed_models`、`pre_hooks`、`post_hooks`、`e2e_config`、`timeout_seconds`；
  - `environment.execution_node`（`nod_`）：`owner_member_id`、`team_ids`、`name`、`node_version`、`status`（`online | offline | incompatible | revoked`）、`executors`（JSONB：各执行器版本与个人订阅登录态）、`enabled_call_modes`、`personal_quota_cooldown_until`、`labels`（JSONB）、`max_concurrency`、`active_runs`、`cert_fingerprint`、`cert_revoked_at`、`last_seen_at`；
  - `environment.execution_run`（`run_`）：`work_id`、`step_run_id`、`attempt_number`、`executor_key`、`call_mode`（`personal_subscription | team_api`）、`node_id`、`branch_name`（`fasrun/<workId>/attempt-<n>`）、`status`、`queue_reason`、`infra_retry_count`、`active_elapsed_ms`、`last_seq_acked`、`agent_identity_id`、`model_key_id`、`usage_summary`、`output_data_ref`、`evidence_refs`、`started_at`、`finished_at`；
  - `environment.node_certificate_revocation`（`ncr_`，只追加表 + 防改删触发器）：记录被吊销的节点客户端证书指纹、吊销原因与操作人。
- 版本策略校验器在节点握手与调度筛选时执行语义版本范围校验（`FASRUN_CORE_MIN_NODE_VERSION` / `FASRUN_CORE_MAX_NODE_VERSION`）：不兼容节点置为 `incompatible`、拒绝接单并在握手响应中返回升级指引。

### D-2 FASRUN-NODE-SVC 双向 TLS gRPC 节点连接、序号续传与证书吊销
对应需求：R-environment-002
做法：
- 引入 `@grpc/grpc-js@1.14.7`（Apache-2.0，纯 TypeScript 实现、零原生构建与安装脚本），在 `environment-backend` 分别提供：
  - 控制平面侧 `createNodeGrpcServer`（挂载于 `fasrun-core-svc` 独立 mTLS gRPC 监听端口 `FASRUN_CORE_GRPC_PORT`）：使用 `grpc.ServerCredentials.createSsl(caCert, [{ private_key, cert_chain }], true)` 强制校验客户端证书（mTLS），由证书指纹定位 `execution_node` 并实时查询 `node_certificate_revocation`；
  - 节点侧 `createNodeGrpcClient`（装配于 `apps/fasrun-node-svc`，仅向外连接 `FASRUN_NODE_CORE_GRPC_URL`，不监听公网端口、不直连数据库）。
- 双向流方法 `ConnectNode(stream NodeStreamFrame) returns (stream NodeStreamFrame)` 承载五类帧：`dispatch`（派工/取消/输入回答）、`status`（状态变更）、`log`（结构化日志与提问）、`telemetry`（token 用量与指标）、`heartbeat`（15 秒周期心跳）及 `ack`（确认序号）。
- **序号断线续传**：每个连接方向维护单调递增 `seq` 与滑动未确认缓冲队列；节点或核心侧在重连握手帧中携带 `lastAckedSeq`，对端仅重发 `seq > lastAckedSeq` 的帧，接收端按 `seq <= lastProcessedSeq` 幂等去重，保证断线重连不重复、不遗漏。
- **45 秒心跳超时**：控制平面维护每节点 `lastSeenAt`（收到任意帧均刷新）；后台扫描器发现 `now - lastSeenAt > 45_000ms`（测试环境支持注入可控时钟/阈值）立即将节点置为 `offline`，将其 `running`/`preparing` 执行标为基础设施失败并触发自动重派。
- **证书吊销即时断流**：`revokeNodeCertificate` 写入 `node_certificate_revocation`、更新 `execution_node.cert_revoked_at` 与审计日志，并立即调用内存中活跃流的 `stream.destroy()` / 发送 `PERMISSION_DENIED` 终止既有连接；后续使用该证书指纹的新连接在握手拦截器即刻拒绝并写入审计。

### D-3 三层并发调度、机器筛选排序与个人订阅选择规则
对应需求：R-environment-003
做法：
- 在 `environment-backend/src/application/scheduler.ts` 实现事务性派发器 `dispatchExecutionRun`：
  1. **筛选**：在同一 PostgreSQL 事务（`SELECT ... FOR UPDATE SKIP LOCKED` 或组织锁）内筛选满足以下全部条件的节点：`status = 'online'`、`cert_revoked_at IS NULL`、版本兼容、已安装目标 `executorKey`、覆盖步骤全部 `requiredLabels`、`active_runs < max_concurrency`；
  2. **调用方式判定（2.3 规则）**：
     - 若 `triggerMemberId === node.ownerMemberId` 且节点启用 `personal_subscription` 且对应执行器已声明本机登录且未处于 `personal_quota_cooldown_until` 冷却期，按环境模板 `call_mode_preference` 优先选择 `personal_subscription`；
     - 其他一切情况（他人发起的工作、团队共享节点、个人订阅未启用或冷却中）**强制仅允许 `team_api`**；若模板禁止 `allow_api_fallback` 且触发人专属节点个人订阅处于额度冷却期，则不派发而标为 `queued`（`queue_reason = 'quota_exhausted'`）；
     - `FASRUN-NODE-SVC` 绝不读取、序列化或上传宿主机任何个人订阅凭据文件（`~/.claude`、`~/.codex`、`~/.gemini` 等），仅由本机登录态原位执行；
  3. **三层并发检查**：依次核查节点 `active_runs < node.max_concurrency`、团队在跑数 `< teamMaxConcurrency`、组织在跑数 `< orgMaxConcurrency`；团队间采用公平轮转（round-robin cursor），同团队内按 `(priority DESC, created_at ASC)` 排序，任一团队排满不阻塞其他团队；
  4. **排序与占位**：优先触发人本人机器 → 团队共享机器 → 负载率低且命中仓库缓存的机器；命中后在同事务递增 `active_runs`、更新 `execution_run` 状态并经双向流下发 `dispatch` 帧；
  5. **排队原因诊断**：无任何满足条件的节点时按优先级准确写入 `queue_reason`（`no_online_node` / `no_matching_labels` / `quota_exhausted` / `budget_hold` / `concurrency_full`），等待节点上线、名额释放或额度恢复事件重新唤醒派发。

### D-4 有序执行链、基础设施重派与执行生命周期管理器
对应需求：R-environment-004
做法：
- 在 `environment-backend/src/application/execution-chain.ts` 实现 `ExecutionChainController`：
  - 依据 `ExecutionEnvTemplate.executorChain`（如 `[{ executor: 'claude-code', maxAttempts: 2 }, { executor: 'codex', maxAttempts: 2 }, { executor: 'agy', maxAttempts: 2 }]`）计算下一步尝试；
  - 检查未通过或编码无产出提交时，先消耗当前执行器剩余尝试次数续修；耗尽后切至链上下一个执行器；整链耗尽后将工作状态置为 `needs_human` 并写入 `pendingHumanItems` 与审计；
  - 基础设施失败（`heartbeat_lost`、`node_offline`、`provider_outage`）走独立 `infra_retry_count`（上限 3 次），**不消耗**执行器尝试次数，达到 3 次后转 `needs_human`；
  - 步骤尝试总数与 `orchestration` 校验器的 `retry.maxRetries` 对齐，预算校验按各执行器尝试上限之和计算。
- 在 `apps/fasrun-node-svc` 的 `NodeExecutionRunner` 中管理单次执行生命周期：
  - **准备**：在节点专用工作根下创建隔离目录 `<runRoot>/<runId>/worktree` 与 `<runRoot>/<runId>/tmp`（作为 `TMPDIR`），克隆/创建 git worktree 并检出分支 `fasrun/<workId>/attempt-<attemptNumber>`（续修或重派时基于上次尝试分支 HEAD 继续），写入上下文与约束文件，按超时运行隔离的 `pre_hooks`；
  - **运行与超时**：记录有效运行时间，当执行器提出澄清问题进入 `waiting_input` 时暂停超时计时器，收到触发人回答恢复运行后继续计时；有效运行超出 `timeoutSeconds`（默认 3600 秒）立即终止子进程并标失败；
  - **结束与空提交判定**：运行 `post_hooks`，对比分支 HEAD 与基准提交，编码类步骤若无新提交（`git rev-list --count base..HEAD === 0`）直接判为失败；上传原始输出为数据对象，销毁临时目录与短期令牌；
  - **取消与接管**：收到控制平面 `cancel` 帧后先发送 `SIGTERM`（宽限后 `SIGKILL`）终止执行器进程，保留 agent 分支与已落盘记录，吊销短期 agent 令牌与模型密钥；收到 `takeover` 时锁定自动续修并将执行会话元信息移交人工接管记录。

### D-5 Claude Code、Codex 与 Agy 执行器适配模块与沙箱隔离
对应需求：R-environment-005
做法：
- 使用 `fasrun plugin new environment --role backend-module-<name>` 建立三个独立适配模块（均装配于 `apps/fasrun-node-svc`，通过 `executorAdapterExtensionPoint` 注册）：
  - `@fasrun/plugin-environment-backend-module-claude-code`：构建 `claude -p --output-format stream-json --verbose --mcp-config <runMcpConfig> --allowedTools <...> --disallowedTools <...>` 参数，解析 Claude Code NDJSON 流中的 assistant/tool/question/usage/result 事件；
  - `@fasrun/plugin-environment-backend-module-codex`：构建 `codex exec --json --sandbox workspace-write -C <worktree> -c <...>` 参数，解析 Codex JSONL 事件流中的 turn/item/usage/error/result 事件；
  - `@fasrun/plugin-environment-backend-module-agy`：构建 `agy -p --output-format stream-json --sandbox --settings <runSettingsJson> --mode <...> --model <...>` 参数（`--settings` 仅作用于当次会话、不写回用户配置），解析 Agy NDJSON 流中的状态、日志、工具调用、提问与 token 用量事件。
- 三个适配器共用 `SandboxPolicyEnforcer`（位于 `environment-backend`）：
  - 构造最小白名单环境变量（仅传 `PATH`、`TMPDIR=<runTmp>`、`HOME=<sandboxHome>` 或受限运行目录、短期 `FASRUN_AGENT_TOKEN` 及团队 API 时的短期 `OPENAI_API_KEY`/`ANTHROPIC_API_KEY` + 模型网关地址；**绝不透传**宿主机数据库、GitHub App 私钥、主密钥或其他长期凭据）；
  - 为每个适配器生成本次专用的临时 MCP 配置文件（指向 `FASRUN-CORE-SVC` 无状态 MCP 端点并携带本次短期 agent JWT），执行结束或取消即删除该文件并吊销 agent 令牌；
  - **OS 级与进程级沙箱隔离**：在 macOS 上结合 `sandbox-exec`（Seatbelt profile 明确限定只允许写入 `<worktree>` 与 `<runTmp>`，显式 `deny file-read*` 宿主机敏感凭据目录如 `~/.ssh`、`~/.aws`、`~/.config/gh`、`~/.fasrun` 及测试注入的凭据路径，并按 `allowedDomains` 限制网络策略）或 Linux 下受限子进程隔离策略 + 适配器原生沙箱参数，确保任何工作树外写入或宿主机凭据读取均被操作系统沙箱直接拒绝并记入安全审计事件；
  - 三个适配器均支持注入自定义可执行路径/命令以在自动化 CI 中通过确定性本地模拟 CLI 验证真实进程启动、流式 JSON 解析、取消信号、token 用量与 OS 沙箱拦截（严禁在自动化测试中调用真实付费模型接口）。

### D-6 端到端验证测试账号按次签发与证据采集
对应需求：R-environment-006
做法：
- 在 `connect` 网关内部接口扩展测试账号短时凭据签发（复用既有 AES-256-GCM 信封加密存储，类型 `test_account`）：当 `ExecutionEnvTemplate.e2eConfig` 声明测试账号引用与验证命令时，控制平面在端到端验证阶段向 `fasrun-connect-svc` 申请一次短时测试账号凭据并仅以进程内环境变量下发至当次端到端验证步骤，严禁写入工作树文件、git 提交或任何日志（由日志遮蔽器 + 工作树扫描双重验证）。
- 验证命令执行完毕后，节点扫描专用证据目录 `<runTmp>/evidence/` 中的截图（`.png`/`.webp`）与录屏（`.webm`/`.mp4`），以 `coreServices.fileStorage` 持久化为不可变数据对象（附 `stepId`、`attemptNumber`、`capturedAt` 元数据），生成 `ref://environment/evidence/<runId>-<name>@<sha256>` 列表并自动渲染为 Markdown 证据表写入代码 PR 描述与执行记录。

### D-7 模型网关（TokenHub）适配层与短时项目密钥生命周期
对应需求：R-connect-005
做法：
- 在 `plugins/connect/connect-node` 导出 `ModelGatewayService` 契约，在 `plugins/connect/connect-backend`（网关侧）实现 TokenHub 适配层 `createTokenHubAdapter`（M2 验证环境指向 `@fasrun/test-utils` 扩展的 `ModelGatewayHttpStub` 真实 HTTP 服务端）：
  - 在 `connect` schema 新增 `connect.model_call_record`（`mcr_`）表（遵循表规范与 RLS），记录 `work_id`、`execution_run_id`、`call_mode`、`provider`、`model`、`scoped_key_id`、`prompt_tokens`、`completion_tokens`、`estimated_cost_cents`、`status`、`revoked_at`；
  - **签发**：团队 API 执行开始前，校验请求模型与供应商是否满足组织安全策略的模型厂商白名单且关联输入不含内容排除标签（不合规直接拒绝并写审计）；合规时调用 TokenHub 管理接口（管理令牌通过 `connect` 信封加密解密，绝不出网关）签发限定 `allowedModels` 与 `expiresAt` 的短时项目密钥；
  - **吊销与用量回写**：执行正常结束、失败或取消时，`finally` 路径强制调用 TokenHub 吊销该 `scoped_key_id` 并拉取本次 token 用量落入 `connect.model_call_record`。

### D-8 代码 PR、平台合并队列与串行变基合并（含多仓库串联）
对应需求：R-connect-006
做法：
- 扩展 `@fasrun/plugin-connect-node` 与 `connect-backend-module-github` 的幂等写回动作：
  - `code_pull_request_create`：创建带幂等标记的代码 PR，附带端到端验证证据摘要与多仓库串联互链块（`Depends-On: <repo>#<pr>` 与合并顺序表）；
  - `pull_request_enqueue_merge_queue`：当目标仓库启用平台合并队列（如 GitHub GraphQL/REST merge queue）时幂等入队；
  - `pull_request_serial_rebase_merge`：无平台合并队列时，在 `connect` 侧以按仓库串行锁（PostgreSQL advisory lock 或 `reconciliation_cursor` 行锁）一次仅合并一个 PR：先变基至最新主干，若出现变基冲突返回 `{ status: 'rebase_conflict', conflictFiles }` 交还编排续修回路；变基成功且最新主干 CI 通过后执行合并；
- 多仓库整体合并编排器（`MultiRepoMergeCoordinator`）：校验整组 PR 均已通过独立评审、合并审批与 CI，按任务依赖 DAG 拓扑序依次合并；若第 `k` 个仓库合并失败，立即中止后续 `k+1..n` 合并，**不自动回退**已合并的 `1..k-1` 仓库，将工作置为 `needs_human` 并记录完整已合并/失败/未合并 PR 清单及审计事件。

### D-9 执行期 Fasfile 约束说明注入与代码 PR 执行范围核对
对应需求：R-spec-008
做法：
- 在 `@fasrun/plugin-spec-common` 扩展 `FasfileSchema`（向后兼容）：支持 `forbidden_paths`（禁止修改路径列表）、`review_rules`（按路径/领域声明专门 AI 评审规则）与 `buildFasfileConstraintsSummary(fasfile)` 函数，生成可供执行器直接消费的结构化约束说明并随 `dispatch` 传入节点。
- 在 `plugins/spec/spec-backend` 新增系统步骤 `spec.check_execution_scope@1.0.0`（确定性、通过步骤目录注册）：
  1. 读取任务声明的 `allowedPaths`（修改范围）、`expectedTestCases`（用例编号列表）、仓库 `fasrun.yaml` 的 `sharedAllowedPaths`（公共文件白名单，如 `pnpm-lock.yaml`、`.changeset/**`、`tsconfig.json`）及工作基线 `Fasfile` 的 `forbidden_paths`；
  2. 逐一检查 PR 改动文件清单：凡触及 `forbidden_paths` 直接失败；凡既不在任务 `allowedPaths` 又不在 `sharedAllowedPaths` 的文件判越界失败；
  3. 扫描 PR 新增/修改测试文件内容，核验任务声明的每个 `TC-*` 用例编号均出现在测试代码中，缺失任一编号即判失败；
  4. 返回结构化违规明细（`forbiddenHits`、`outOfScopeFiles`、`missingTestCases`），供续修回路反馈给执行器精准修复。

### D-10 执行段检查、AI 评审与任务前成本提醒编排
对应需求：R-orchestration-008
做法：
- 在 `orchestration-backend` 扩展执行段入口：当执行段规划通过五项校验后，依据各步骤 `estimatedCostCents`（含执行链重试上限）计算总估算成本，向触发人发出 `orchestration.work.cost_estimated` 提醒事件与记录（不阻断执行）。
- 新增检查流水线编排（系统步骤 `spec.check_execution_scope@1.0.0` + CI/构建检查 + 可替换 agent 步骤 `review.ai_review@1.0.0`）：
  - `review.ai_review` 读取 PR diff 与工作基线 `Fasfile` 匹配的 `review_rules`（按路径/领域），经模型网关（或测试桩）输出逐行分级意见（`severity: 'info' | 'warning' | 'blocking'`）并幂等写回 PR 评审评论；
  - 若存在任意 `blocking` 意见，检查流水线判失败并自动进入续修回路（沿执行链同执行器续修或切换下一个执行器）；
  - **严格非批准约束**：`review.ai_review` 只能调用 `COMMENT` 评论动作，严禁发出 `APPROVE` 事件且绝不写入人工批准计数；`spec`/`orchestration` 审批状态机显式拒绝来自 agent 或 AI 评审的批准记录，并在审计中标注 `reviewKind: 'ai_review'`。

### D-11 澄清提问、人工介入、职责分离验收合并与归档闭环
对应需求：R-orchestration-009
做法：
- **澄清提问（UC-03）**：节点流上报 `question` 事件时，`execution_run` 进入 `waiting_input` 并暂停步骤超时计时器；触发人通过 HTTP/MCP `orchestration.answer_question`（经独立 `message_queue` 立即受理）提交回答后，控制平面经节点双向流下发 `input_answer` 帧恢复执行器运行。
- **人工介入（UC-05）**：新增资源化控制接口（均声明权限与风险并入 OpenAPI 3.1）：`POST /api/orchestration/v1/works/:id/{pause,resume,cancel,takeover}`，通过统一鉴权与审计校验后同步驱动 DBOS 信号与节点双向流控制帧；`cancel` 停止执行器并保留分支与记录，`takeover` 锁定自动调度并将执行移交人工处理。
- **职责分离代码 PR 评审、合并与自动归档（UC-06、UC-07、UC-08）**：
  - 独立评审人批准与合并审批人批准事件经 `connect` 同步后，均由 `identity` 统一鉴权校验 `pr.review` / `pr.merge` 与职责分离硬约束（触发人不能单独批准自己的代码 PR）；
  - 满足全部评审与 CI 条件后触发 `D-8` 合并队列或串行变基合并；
  - 整组代码 PR 全部合并后，自动调用 `spec.archive@1.0.0` 系统步骤执行规格归档（复用 M0 `archiveChange` 逻辑），将规格增量合并进现状规格并移动变更目录入 `archive/`，更新工作状态为 `completed` 并落盘完整审计哈希链。

## 接口与数据的变化
- **新增包**（由 `fasrun plugin new` 生成）：
  - `plugins/environment/environment-node`（Apache-2.0）
  - `plugins/environment/environment-backend-module-claude-code`（AGPL-3.0-only）
  - `plugins/environment/environment-backend-module-codex`（AGPL-3.0-only）
  - `plugins/environment/environment-backend-module-agy`（AGPL-3.0-only）
- **新增数据库表与迁移**（全部经 `pnpm migration-check` 校验）：
  - `environment`：`execution_env_template`（`env_`）、`execution_node`（`nod_`）、`execution_run`（`run_`）、`node_certificate_revocation`（`ncr_`，只追加 + 防改删触发器）
  - `connect`：`model_call_record`（`mcr_`）
- **新增 gRPC 与 HTTP 接口**：
  - gRPC mTLS 双向流：`fasrun.node.v1.NodeControlService/ConnectNode`（挂载于 `fasrun-core-svc` 独立 gRPC 端口，`fasrun-node-svc` 主动外连）
  - HTTP 资源接口（均接入统一鉴权、RFC 9457 与 OpenAPI 3.1）：
    - `/api/environment/v1/templates`、`/api/environment/v1/nodes`、`/api/environment/v1/nodes/:id/revoke-cert`、`/api/environment/v1/runs`
    - `/api/orchestration/v1/works/:id/{pause,resume,cancel,takeover}`
    - 内部接口 `/internal/connect/v1/model-gateway/{issue-key,revoke-key}`、`/internal/connect/v1/test-accounts/issue`
- **新增环境变量**：
  - `FASRUN_CORE_GRPC_HOST`、`FASRUN_CORE_GRPC_PORT`、`FASRUN_CORE_GRPC_CA_CERT`、`FASRUN_CORE_GRPC_SERVER_CERT`、`FASRUN_CORE_GRPC_SERVER_KEY`、`FASRUN_CORE_MIN_NODE_VERSION`、`FASRUN_CORE_MAX_NODE_VERSION`
  - `FASRUN_NODE_CORE_GRPC_URL`、`FASRUN_NODE_CA_CERT`、`FASRUN_NODE_CLIENT_CERT`、`FASRUN_NODE_CLIENT_KEY`、`FASRUN_NODE_WORK_ROOT`、`FASRUN_NODE_ID`、`FASRUN_NODE_MAX_CONCURRENCY`
  - `FASRUN_CONNECT_MODEL_GATEWAY_URL`
- **新增开源依赖**（发布超 7 天、Apache-2.0 许可、无安装脚本）：
  - `@grpc/grpc-js@1.14.7`（Apache-2.0，2026-10-29 发布）

## 影响范围
- 能力域插件：`environment`（新增 `-node` 与 Claude Code / Codex / Agy 三个 `-backend-module-*`、schema 迁移、gRPC 双向流、调度器、执行链、沙箱与证据）、`connect`（模型网关适配、短时密钥、测试账号签发、代码 PR 与合并队列/串行变基合并）、`spec`（`Fasfile` 扩展字段、执行期约束注入、范围核对与归档系统步骤）、`orchestration`（任务前成本提醒、AI 评审与续修回路、暂停/取消/接管介入与端到端闭环）、`entry`（汇聚 M2 新增资源契约到 OpenAPI 3.1）。
- 服务宿主：`apps/fasrun-node-svc` 装配 `environment` 节点侧连接、执行运行器与三个执行器适配模块；`apps/fasrun-core-svc` 装配 `environment` 控制平面侧、gRPC mTLS 服务与新步骤目录；`apps/fasrun-connect-svc` 装配模型网关与代码 PR/合并队列路由。
- 测试工具与部署：`packages/test-utils` 扩展 `GitHubSimulator`（代码 PR 合并队列、串行变基冲突模拟、多仓库）与 `ModelGatewayHttpStub`（短时密钥签发/吊销/用量 HTTP 桩）；`deploy/helm/fasrun` 补充可选 M2 gRPC 与模型网关环境变量（默认关闭不破坏 M0 k3d 部署）。

## 风险与回退
| 风险 | 应对 |
| --- | --- |
| macOS 与 Linux（GitHub Actions CI）沙箱机制差异 | 封装 `SandboxStrategy`：macOS 使用原生 `sandbox-exec` Seatbelt 策略，Linux 使用受限工作树/凭据路径与只读根/最小环境变量隔离策略（配合权限位与路径守卫），在双平台均由自动化测试验证工作树外写入与凭据读取被阻断 |
| 真实执行器 CLI 依赖外部登录态与付费额度，不可在 CI 直接调用 | 三个适配模块（Claude Code / Codex / Agy）将命令构造、NDJSON/JSONL 流式解析、取消与用量提取与二进制路径解耦；CI 使用确定性本地模拟 CLI 子进程验证真实进程管道、流式解析、取消信号与 OS 沙箱拦截；本机另支持手工上机 smoke 验证真实 `claude`/`codex`/`agy` |
| gRPC mTLS 证书吊销在并发流上的竞态 | 控制平面维护 `nodeId -> Set<ActiveCall>` 映射，吊销事务提交后同步销毁集合中全部流，并在新流首帧及连接鉴权钩子实时查库，确保零窗口泄漏 |
| 多仓库合并部分成功导致跨仓库状态不一致 | 严格按依赖顺序合并，明确不自动回退已合并仓库（避免强推主干破坏历史），立即转 `needs_human` 并给出可操作的已合并/失败/未合并清单 |

- 回退：沿用 M1 纪律，每个任务一个分支与 PR，数据库迁移只向前；任意任务出现问题可按 PR 粒度回退并在测试库重建对应 schema。

## 项目长期约束检查
对照根目录 [Fasfile](../../../Fasfile) 逐项检查：

| 约束 | 本设计 | 是否满足 |
| --- | --- | --- |
| 先规格后代码 | 需求层 PR #141 已合并；本 PR 同步补充 Agy 需求修订（由 PontusAI 批准）与设计层 `design.md`（由 zjh1978 批准），合并后再提交任务层 PR 与代码 PR | 满足 |
| 技术栈：Node 24、pnpm 12、TS 6.0、ESLint 10.13、Vitest 4.1.12 | 全部沿用既有工具链与严格模式，仅新增 Apache-2.0 纯 JS `@grpc/grpc-js` | 满足 |
| 依赖方向规则（插件间只依赖 `-common`/`-node`/`-react`，行类型不出 infrastructure 层） | 新增 `@fasrun/plugin-environment-node` 与扩展点解耦 `orchestration`、`connect`、`spec` 及三个执行器适配模块 | 满足 |
| 许可证（根目录 AGPL-3.0，`-common`/`-node`/`test-utils` 为 Apache-2.0） | `@fasrun/plugin-environment-node` 为 Apache-2.0，三个执行器适配模块为 AGPL-3.0-only 且只由宿主装配 | 满足 |
| 覆盖率：application 层行 ≥ 80%；核心调度/范围核对/沙箱边界分支 ≥ 90% | 在 `environment-backend`、`spec-backend` 等新增 Vitest 覆盖率门槛验证 | 满足 |
| 测试不触及真实工单/仓库/账号/模型 | 全部自动化测试使用本地模拟 CLI、`ModelGatewayHttpStub`、`GitHubSimulator` 与 Testcontainers PostgreSQL | 满足 |
| 密钥/令牌/内部主机名不入库；本机只绑定 `127.0.0.1` | 节点证书、模型短时密钥与测试账号均运行时生成或经信封加密按次签发，gitleaks 门禁全检 | 满足 |
| 全部 13 项 CI 必须检查与 `migration-check` | 新表全部带 RLS、注释、前缀约束并经 `pnpm migration-check` 校验 | 满足 |
