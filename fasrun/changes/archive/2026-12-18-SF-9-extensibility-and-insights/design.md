# 设计：SF-9 M5 扩展与洞察

## 方案

### D-1 第三方插件运行时、三类运行方式隔离与分发治理
对应需求：R-platform-023
做法：
- **统一插件清单与平台服务契约**（扩展 `packages/backend-plugin-api` 与 `packages/backend-defaults`，并新增 `packages/plugin-runtime`（AGPL-3.0-only）提供三类运行方式宿主适配器与能力注册表）：
  - 在 `@fasrun/backend-plugin-api` 中定义 `PluginManifestSchema`（Zod `.strict()`）：标识与版本、组成包与角色、兼容范围（Fasrun 版本与 `FASRUN-NODE-SVC` 版本）、运行方式（`in_process | wasm_sandbox | container`）、能力声明（`capabilityId`、扩展点类型、方法映射、能力配置）、配置 schema（Zod/JSON Schema 含 `secret` 标记与作用域 `organization | team | project`）、自定义权限点及建议授予规则、权限声明（平台服务范围、数据类别与标签、出站域名列表、文件存储配额、发布与订阅事件、登记步骤与扩展点）、生命周期钩子列表与完整性校验（内容 SHA-256 与发布者签名）；
  - 定义统一 **11 项平台服务契约**（`PluginPlatformServices`）：配置（按组织→团队→项目逐级合并覆盖）、密钥（信封加密、沙箱与容器插件仅通过 `secretRef` 名称在出站请求头/变量引用，由接入网关出站代理转发时填入，插件侧零明文）、脱敏日志、OpenTelemetry 遥测、插件自有 schema 数据库接口（复用 `withOrg` 事务强制组织 RLS，严禁绕过）、插件隔离文件存储空间（含配额检查）、数据引用（按权限声明与数据标签校验并记审计）、鉴权（当前调用者身份与自定义权限点判定）、只追加审计（操作者记为插件）、事件发布订阅（仅投递清单声明的事件）、出站代理（严格校验清单已批准域名与安全策略网络出站规则交集）；
  - 在 `@fasrun/test-utils` 提供统一 `PluginTestHost` 与上述 11 项平台服务的确定性模拟实现，供自有插件与第三方插件共享同一套正反集成与契约测试。
- **三种运行方式与沙箱每插件独立运行器容器隔离**：
  - **进程内（`in_process`）**：仅允许自有插件及平台管理员登记为「受信任发布者」且经安全审查批准的插件，经 Awilix 容器注入 11 项服务；
  - **WebAssembly 沙箱（`wasm_sandbox`，第三方默认）**：提供独立运行器入口与镜像编排（`deploy/plugin-runner/` 与 Helm 模板 `deploy/helm/fasrun/templates/plugin-runner.yaml`，默认关闭不影响 M0 k3d）；每个沙箱插件运行在专属的独立插件运行器容器中，与 `fasrun-core-svc` 进程彻底隔离；运行器基于 Node 24 `worker_threads`（对应 `runInWorker` 隔离模式）加载 `.wasm` 模块并暴露 Extism 兼容宿主函数与 `fasrun:host/v1` 11 项平台服务代理，单次调用超时通过终止 Worker 强制回收，内存上限由运行器容器 cgroup 内存限额控制（绝不依赖 `maxPages`），内存超限仅终止并重启该插件的运行器容器，宿主与其他插件完全不受影响；
  - **独立容器进程（`container`）**：在 k3s 中为插件部署独立 Pod 并配最小权限 `NetworkPolicy`（仅允许访问宿主 gRPC 端点与接入网关出站代理，不挂载数据库与密钥 Secret），经既有 `@grpc/grpc-js` 双向认证调用 11 项平台服务与生命周期钩子。
- **统一能力注册、生命周期与升级自动回滚**：
  - `CapabilityRegistry` 只暴露三个通用操作：`registerCapability`、`unregisterCapability`、`invokeCapability(extensionPoint, instanceId, method, input)`，对各扩展点在 `-common` 中声明的 Zod 参数与返回值透明；`enable` 时注册、`disable` 时注销，支持单实现或多实现顺序执行策略；
  - 生命周期状态机覆盖 `install / uninstall`、`enable / disable`、`start / stop`、`upgrade`，每个钩子带超时控制；钩子失败或超时停留在原状态并写入审计；
  - 升级严格执行 `stop → 向后兼容迁移（先扩展后收缩）→ 替换制品 → upgrade → start → 健康检查`，任一步或健康检查失败自动回滚到原版本并验证旧版本在新向后兼容 schema 上正常启动，配置与权限仅作新增合并；卸载后保留插件业务 schema 数据直至管理员显式清理。
- **插件分发与治理接口**（在 `plugins/governance/governance-backend` 增设 `governance.plugin_installation` `pli_`、`governance.plugin_review_request` `plr_`、`governance.plugin_trusted_publisher` `ptp_` 与 `governance.plugin_config` `plc_` 表及向前迁移，强制组织 RLS / 平台受信任发布者表显式平台级例外）：
  - 暴露 `/api/governance/v1/plugins`（列表、安装/升级申请含 npm/OCI/签名离线包校验与兼容检查、`POST .../security-review` 校验 `plugin.security_review` 且禁止申请人自审 `403`、`POST .../approve` 校验 `plugin.approve` 且新增权限须先通过安全审查 `403`、启用/停用/卸载/升级回滚、配置按组织→团队→项目覆盖读写、自定义权限点规则授予与审计）。

### D-2 第三方插件开发包、全流程脚手架工具链与契约兼容性保障
对应需求：R-platform-024
做法：
- **新增三个 Apache-2.0 开发者包**（同步更新 `tools/scripts/src/license-check.ts` 的 `APACHE_BASE` 并附带各自 `LICENSE`，零新增外部 npm 依赖）：
  - `packages/plugin-sdk-wasm`（`@fasrun/plugin-sdk-wasm`，Apache-2.0）：提供 WebAssembly 沙箱插件宿主函数声明、内存读写封装、11 项平台服务客户端与本地编译/测试辅助工具；
  - `packages/plugin-sdk-container`（`@fasrun/plugin-sdk-container`，Apache-2.0）：基于既有 `@grpc/grpc-js` 提供独立容器插件 gRPC 契约、服务端引导器、生命周期与健康检查接口及 11 项平台服务 gRPC 客户端；
  - `packages/create-plugin`（`@fasrun/create-plugin`，Apache-2.0）：提供 `npx @fasrun/create-plugin` 交互与非交互 CLI，支持选择插件角色与三种运行方式，复用 `packages/cli-templates` 生成独立插件工程（清单、源码骨架、契约测试、GitHub Actions / GitLab CI 模板、`DEVELOP.md` 代理一步一问开发指南与 `AGENTS.md`）。
- **`FASRUN-DEV-CLI` 插件开发命令链**（扩展 `apps/fasrun-dev-cli`）：
  - `fasrun plugin add <extension-point>`：向插件清单写入能力声明与配置 schema，生成按契约定义的方法骨架与契约测试；
  - `fasrun plugin dev [--attach <env-url>]`：本地启动带示例数据的最小开发宿主并支持前端热更新；`--attach` 模式仅允许连接标记为 `staging` 的验证环境，若目标环境为 `production` 直接拒绝（退出码 `3`），接入与断开写入审计；
  - `fasrun plugin test`：运行插件单元测试与针对所用扩展点/平台服务的契约测试，输出结构化 JSON 契约测试报告供 C5 安全审查附件使用；
  - `fasrun plugin build [--offline]`：按运行方式构建制品（npm / `.wasm` / 容器构建上下文）并计算 SHA-256 内容哈希，`--offline` 打包为含制品、清单、依赖清单与签名占位/校验字段的离线归档包；
  - `fasrun plugin publish`：校验本地开发者私钥签名后执行发布（私钥始终留存本地，代理流程仅准备发布制品与说明）。
- **契约兼容性快照校验与单主版本过渡期**：
  - 在 `tools/scripts` 新增契约快照比对工具（覆盖 HTTP OpenAPI、MCP 工具清单、CloudEvents 事件、扩展点、步骤目录、宿主函数、gRPC 接口与 `PluginManifestSchema`），并在测试与校验脚本中检测未升主版本的破坏性变更（删字段、收窄枚举、必填新增等）直接拒绝通过；
  - `CapabilityRegistry` 内置单主版本过渡期适配层（支持 `v1` 与上一主版本 `v0` 契约适配转换），加载旧主版本契约插件时功能正常运行并在管理控制台 API 返回 `deprecationNotice`（含过渡期结束版本号）。
- **三类官方示例插件与脚手架回归**（置于 `packages/cli-templates/examples/`）：
  - `example-ticket-wasm`（沙箱工单系统适配）、`example-check-container`（独立容器自定义检查）、`example-card-web`（前端工作台卡片）；在独立受版本控制的夹具下验证脚手架生成回归，并验证三类运行方式执行同一组契约测试结果一致。

### D-3 主动工作规则、三级接收模式与观察记录研判闭环
对应需求：R-orchestration-011
做法：
- 在 `plugins/orchestration/orchestration-backend` 的 `orchestration` schema 新增表与向前迁移（强制组织 RLS、`idCheck`、`COMMENT`）：
  - `orchestration.proactive_policy`（`prp_`）：按组织或团队存储接收模式（`off | observe | auto`，默认 `observe`）、规则启用状态、组织级上限确认人/确认时间与审计关联；写入时校验团队级模式不得比组织级更宽松（`auto > observe > off`，越界返回 `422 orchestration.proactive_mode_exceeds_org`），从非 `auto` 切到 `auto` 严格校验 `org_admin` 确认并写入 `orchestration.proactive_mode.changed` 审计事件；
  - `orchestration.proactive_rule`（`prr_`）：团队主动工作规则（名称、来源系统/仓库通配符、工单字段/标签条件表达式、目标处理流程、优先级、启用开关）；
  - `orchestration.proactive_observation`（`pro_`）：观察模式下记录的候选事件（外部事件来源与标识、命中规则、预计处理流程、初步置信度、状态 `pending | converted | ignored`、处理人、关联创建的工作 `work_id`）；
- **受理集成与研判接口**：
  - 在两层受理引擎中，对有权限成员的明确指派/提及请求直接放行不受主动模式影响；对无人明确请求的事件，仅在命中已启用主动工作规则后进入模式分发：`off` 忽略；`observe` 写入 `proactive_observation` 不创建工作；`auto` 先检查团队待决定事项上限（超限时记为 `paused_by_pending_limit` 不发起），未超限时以规则预授权创建 `source = 'proactive'` 的工作；
  - 暴露 `/api/orchestration/v1/proactive/{policy,rules,observations}` 及 `POST /api/orchestration/v1/proactive/observations/:id/{convert,ignore}`（权限 `automation.manage`），「转为工作」签发由当前操作者确认的不可变授权记录并创建工作，「忽略」标记为 `ignored` 并记审计。

### D-4 风险分级自动合并引擎与人工强把关边界
对应需求：R-orchestration-012
做法：
- 在 `plugins/orchestration/orchestration-backend` 的 `orchestration` schema 新增表与向前迁移（强制组织 RLS、`idCheck`、`COMMENT`）：
  - `orchestration.merge_auto_rule`（`mar_`）：组织/团队级风险分级合并规则（`scope_type`、`scope_ref_id`、`mode: 'observe' | 'auto' | 'disabled'` 默认 `observe`、`max_risk_score` 阈值、`extra_high_risk_paths` 在 `Fasfile` 之外追加的高风险路径、`org_max_threshold` 组织上限）；校验团队规则只能比组织更严格（禁用不可覆盖、阈值 `<=` 组织上限），切换到 `auto` 前强制校验该范围至少存在一条已完成评估的观察记录（缺失返回 `422 orchestration.merge_rule_observation_required`）；
  - `orchestration.merge_risk_assessment`（`mra_`）：保存每次代码 PR 的确定性信号分项与下限 `deterministic_floor`（0–100）、AI 评审补充分 `ai_delta`（强制 `>= 0` 钳位确保不可调低下限）、AI 严重阻断标记 `ai_blocking_issues`、最终风险分 `final_score`、命中的高风险路径清单、决策结果（`observed_candidate | auto_approved | manual_required | blocked_by_ai`）、放行规则名/版本、后续回退或关联缺陷追踪标记（供观察模式可靠性统计）。
- **步骤编排与强把关不变式**：
  - 在控制流检查后置阶段注册系统步骤 `orchestration.risk_score@1.0.0`：按确定性信号计算下限（文件数、改动行数、是否触及 `Fasfile.high_risk_paths` 或规则 `extra_high_risk_paths`、测试与覆盖率变化）；
  - 扩展 `orchestration.ai_review@1.0.0` 读取 `Fasfile` 中按路径/领域声明的专门评审规则并输出逐行分级意见；若存在 `severity = 'critical' | 'high'` 严重问题直接使检查不通过进入续修回路，且 AI 评审结果恒定标记 `countsAsHumanApproval: false`；非阻断意见折算 `ai_delta >= 0` 累加到 `deterministic_floor`（封顶 100）；
  - **强制人工拦截守卫**（纯函数确定性校验，单测分支覆盖 ≥ 90%）：以下五类 PR 无条件返回 `manual_required`——① 所有规格 PR（`prKind === 'spec'`）、② 修改 CI 配置路径（如 `.github/workflows/`）的 PR、③ 向上游提交的 fork PR（`isUpstreamFork === true`）、④ 触及任一高风险路径的 PR、⑤ 多仓库 PR 组中任一 PR 未满足自动条件时整组；
  - 仅当仓库自主等级为 `L3`、团队规则处于 `auto`、`final_score < max_risk_score`、未命中拦截守卫、任务层规格已由人确认且全部检查（含外部检查）通过时，调用 `connect` 以平台账号写入含规则名、版本与风险分的批准说明并加入合并队列，全过程写入审计；暴露 `/api/orchestration/v1/merge-rules` 与 `/api/orchestration/v1/merge-assessments` 支撑 C12 与工作详情评审标签。

### D-5 外部检查集成、外部工作流服务账号接入、外部 Webhook 订阅与富媒体引用隔离
对应需求：R-connect-009
做法：
- **外部检查类型扩展点**（`plugins/connect/connect-common`、`connect-node`、`connect-backend` 与 `orchestration` 联动）：
  - 定义 `ExternalCheckAdapter` 扩展点契约（`ExternalCheckResult`: `status: 'pass' | 'warn' | 'fail'`、`detailsUrl`、`summary`、`checkName`），经 `connect` 外部网关调用（零直连数据库，凭据信封加密）；
  - 在 `orchestration` 检查阶段汇总 CI、Fasrun 检查、执行范围核对与已配置外部检查结果，任一外部检查返回 `fail` 即判定检查不通过并阻断合并，结果与外部链接写入 PR 检查摘要供工作详情展示；在 `@fasrun/test-utils` 提供 `createExternalCheckSimulator`（绑定 `127.0.0.1`）。
- **外部工作流服务账号接入与 CloudEvents 1.0 外部 Webhook 订阅**：
  - 在开放工作创建与触发接口（`POST /api/orchestration/v1/works` 及 MCP 工具）统一支持 `Idempotency-Key` 请求头（依托 `connect`/`orchestration` 幂等键表按 `(org_id, idempotency_key)` 去重，重复提交直接返回首次创建的工作）；服务账号令牌经 `identity` 鉴权通过 `work.create` / `work.view` 范围校验即可发起与查询工作；
  - 在 `plugins/connect/connect-backend` 新增 `connect.webhook_subscription`（`whs_`）与 `connect.webhook_delivery`（`whd_`）表（强制组织 RLS，签名密钥经信封加密存储）：订阅内部工作状态事件并封装为 CloudEvents 1.0 JSON 信封（含稳定 `id`、`specversion: '1.0'`、`type`、`source`、`time`、`data`），经 DBOS 持久化重试工作流按指数退避投递至目标 URL，请求头附带 `X-Fasrun-Signature-256: sha256=<hmac>` 与 `X-Fasrun-Event-Id`，支持至少投递一次与接收端按事件 ID 去重。
- **工单富媒体引用隔离**：
  - 在 `connect` 统一工单标准化流水线中识别工单正文与评论中的图片/视频附件与媒体链接，统一落入对象存储生成带 SHA-256 哈希与 `trust = 'untrusted'`、`kind = 'media_attachment'` 的不可变 `DataRef`；规划上下文组装器显式过滤 `kind === 'media_attachment'`，确保富媒体原始内容绝不进入规划 agent 上下文。

### D-6 主干代码地图、只读外部上下文源、存量项目接入、复盘沉淀与归档设计索引
对应需求：R-knowledge-002、R-knowledge-003、R-spec-010
做法：
- **主干代码地图与外部上下文源**（`plugins/knowledge/knowledge-backend` 新增 `knowledge.repo_code_map` `rcm_`、`knowledge.context_source` `cxs_`、`knowledge.context_cache` `cxc_` 表，强制组织 RLS）：
  - 实现确定性系统步骤 `knowledge.update_code_map@1.0.0`（不调用 LLM）：使用 TypeScript 语法解析与多语言结构化提取器（tree-sitter 兼容导出模型，零原生 C++ 构建脚本）按仓库提交号增量生成代码地图数据对象（目录/模块树、导出符号签名、模块引用图、构建/测试命令、测试文件与现行规格 `R-*.S*`/`TC-*` 映射），严格应用 `governance` 内容排除规则剔除排除路径；支持执行环境加载与 MCP 工具 `knowledge.query_code_map` 按模块检索；
  - 实现 `ExternalContextSourceAdapter` 扩展点与只读查询服务（`knowledge.query_external_context` MCP 工具）：支持服务目录/归属/依赖/评分卡源与线上诊断数据源（日志、配置、异常记录）；凭据仅存接入网关，诊断源配置强制 `readOnly: true` 并在适配器层拦截任何非只读请求（`403 knowledge.diagnostic_source_readonly`），查询结果以带来源/时间/`trust = 'untrusted'` 数据标签的数据对象缓存并经内容排除过滤，每次诊断源查询写入审计 `knowledge.diagnostic_context.queried`；分诊步骤契约声明只读权限，不触发任何代码修改；
  - 在 `orchestration.work` 新增结构化 `triage_confidence`（`high | medium | low`）与 `triage_confidence_reason` 增量列，低置信度工作自动进入澄清回路且不可信的置信度绝不减少任何校验关卡，`GET /api/orchestration/v1/works` 与总控调度支持 `sort=confidence`。
- **存量项目接入与复盘沉淀**（`plugins/knowledge/knowledge-backend` 新增 `knowledge.retrospective` `rtr_` 与 `knowledge.change_proposal` `kcp_` 表，强制组织 RLS）：
  - 在默认处理流程目录补齐并可执行化「存量项目接入」（规格评审时限 72h）与「周复盘」（定时汇总，不写代码不开代码 PR）两套内置流程：
    - 存量项目接入步骤分析仓库 README、CI、lint/format 配置生成 `Fasfile` 草案 + `fasrun.yaml` PR（交团队负责人审批），再按代码地图分能力域提取现行规格草案 PR（已覆盖测试自动链接，缺失测试的场景标注「缺少用例」，分批交设计评审人确认）；接入完成前仓库可正常受理工作，未覆盖能力的变更增量按 `ADDED` 处理；
    - 工作归档阶段触发复盘步骤生成 `knowledge.retrospective` 摘要（续修原因、澄清问题、打回原因、各阶段耗时及工作反馈汇总）并可提交 `knowledge.change_proposal`（`targetKind: 'process_template' | 'fasfile'`，`status: 'proposed' | 'approved' | 'rejected'`）；提案绝不自动生效：处理流程提案经 `POST /api/knowledge/v1/change-proposals/:id/approve`（`knowledge.edit`）生成新版本并记审计，`Fasfile` 提案仅生成待审 PR；被打回或转为 `needs_human` 的工作支持标记 `eval_candidate = true` 导出至评测任务集；周复盘汇总指定周期复盘与洞察指标输出周报与采纳建议。
- **归档设计按能力域索引**（`plugins/spec/spec-common`、`spec-backend` 与 `apps/fasrun-dev-cli`）：
  - 新增 `spec.archived_design_index`（`adi_`，组织 RLS）表与文件侧索引逻辑：在 `fasrun spec archive` 与控制平面归档步骤执行时，解析被归档变更目录的 `design.md` 与 `specs/<capability>/spec.md`，提取涉及的能力域、变更编号、归档日期、归档路径、各 `D-*` 条目标题与决策摘要写入索引；
  - 暴露 `GET /api/spec/v1/archived-designs?capability=<cap>` 及规划上下文钩子，规划同一能力的新工作时自动加载相关历史设计数据引用并标注 `trust: 'trusted_reference'`（经人确认，仅作参考不构成强制约束）。

### D-7 使用习惯与采纳分析、多维度产出归因、轻量工作反馈与个人洞察接口
对应需求：R-insight-005
做法：
- 在 `plugins/insight/insight-backend` 的 `insight` schema 扩展表结构与向前迁移（强制组织 RLS，严禁写入 OTel 表）：
  - 扩展 `insight.usage_daily_rollup` 增量汇总列或新增 `insight.usage_attribution_daily`（`uad_`）表：按 `(org_id, team_id, project_id, repo, trigger_member_id, metric_date)` 汇总完成工作数、合并 PR 数、团队 API 成本（`numeric(18,6)`）、个人订阅次数（金额恒 `null`）、入口分布 JSONB（`ticket | workbench | cli | mcp | chat | open_api | proactive | scheduled`）、工作类型分布 JSONB、活跃成员集合计数、7/30 日留存分子分母与五阶段漏斗计数（接收→需求确认→执行完成→验收→合并）；
  - 新增 `insight.work_feedback`（`wfb_`）：存储 `work_id`、`member_id`、`rating: 'satisfied' | 'unsatisfied'`、`comment`（可选一句话备注，仅用于洞察汇总与复盘摘要）；提交接口 `POST /api/insight/v1/works/:id/feedback` 校验工作已完成且成员有权查看，保存反馈的同时仅向 `insight.product_event` 写入 `{ eventType: 'work_feedback_submitted', workId, rating }` 枚举事件，绝不写入 `comment` 自由文本；
- **权限隔离查询接口**：
  - 扩展 `GET /api/insight/v1/usage` 返回完整的习惯与采纳（入口分布、活跃成员、团队/角色使用强度、工作类型分布、7/30 日留存、漏斗）、多维度产出归因与反馈满意率汇总；
  - 新增个人工作台洞察三页接口：`GET /api/insight/v1/me/analytics`（B13 本人与所在团队汇总）、`GET /api/insight/v1/me/costs`（B14 本人与所在团队成本趋势及个人订阅仅显次数）、`GET /api/insight/v1/me/activity`（B15 本人与所在团队近期动态时间线）；严格执行范围隔离：普通成员仅见本人与所在团队汇总，团队负责人仅见本团队，组织管理员见全组织，纯平台管理员返回 `403`，所有 CSV 导出记审计。

### D-8 对齐 1.6 Figma 原型的 M5 门户界面与全仓 M5 验收门槛
对应需求：R-entry-010、R-platform-023、R-orchestration-011、R-orchestration-012、R-connect-009、R-knowledge-002、R-knowledge-003、R-spec-010、R-insight-005
做法：
- **扩展既有前端插件包**（零新增前端宿主，全部仅由 `apps/fasrun-portal-web` 装配，遵循 `@fasrun/ui` 令牌、`tabular-nums`、浅色/深色主题与 `axe-core` 无障碍零严重/危急问题）：
  - `@fasrun/plugin-insight-web`：新增个人工作台「洞察」三页 **B13 分析**、**B14 成本**（个人订阅不显示金额）、**B15 活动**，并补全管理控制台 **C13 使用洞察** 的习惯采纳分布、7/30 日留存漏斗与多维度产出归因视图；
  - `@fasrun/plugin-governance-web`：新增管理控制台 **C5 插件管理**（已安装/申请中列表、安装申请与离线包上传、权限比对、安全管理员独立审查按钮、组织管理员批准与权限点授予、清单配置 schema 自动生成配置表单、升级与回滚状态、契约过渡期结束版本提示）；
  - `@fasrun/plugin-orchestration-web`：新增管理控制台 **C10 主动工作**（规则配置、组织/团队三级接收模式切换确认弹窗与审计提示、观察记录逐条「转为工作」或「忽略」）、**C12 风险分级合并**（规则与高风险路径维护、观察/自动模式切换校验、观察记录回退/缺陷追踪与最近自动放行列表），并在工作详情「评审」标签补全风险分/确定性信号/AI 评审/外部检查/规则放行信息，在完成态工作详情增加轻量反馈提交卡片；
  - `packages/frontend-app`：在工作台侧栏启用「洞察」分组（B13–B15）并在管理控制台角色视角侧栏接入 C5、C10、C12 权限驱动入口；
- **界面截图与全链路 M5 验收**：
  - 前端任务 PR 提交时通过本地 Headless Chrome 渲染新增核心页面并上传截图至 `assets/pr-screenshots` 分支内嵌到 PR 正文对照 1.6 Figma 原型；
  - 扩展根 `package.json` 的 `test:coverage` 纳入 M5 新增核心包（`@fasrun/plugin-runtime` 等），在 `apps/fasrun-core-svc/src/m5-e2e-acceptance.int.test.ts` 编写覆盖全部 8 项 P3 用例（`UC-10 / 17 / 23 / 28 / 29 / 30 / 31 / 33`）的本地端到端验收测试（全用本地模拟器与 Testcontainers PostgreSQL，零外网调用）。

## 接口与数据的变化
- **新增包**（严格遵循 2.1 命名与许可规则，零新增外部 npm 依赖）：
  - `packages/plugin-runtime`（`@fasrun/plugin-runtime`，AGPL-3.0-only）
  - `packages/plugin-sdk-wasm`（`@fasrun/plugin-sdk-wasm`，Apache-2.0，附独立 `LICENSE`）
  - `packages/plugin-sdk-container`（`@fasrun/plugin-sdk-container`，Apache-2.0，附独立 `LICENSE`）
  - `packages/create-plugin`（`@fasrun/create-plugin`，Apache-2.0，附独立 `LICENSE`）
- **新增数据库表与向前迁移**（均通过 `pnpm migration-check` 校验）：
  - `governance`：`plugin_installation`（`pli_`）、`plugin_review_request`（`plr_`）、`plugin_config`（`plc_`），及平台级受信任发布者表 `plugin_trusted_publisher`（`ptp_`，显式平台级例外）
  - `orchestration`：`work.triage_confidence` / `work.triage_confidence_reason` 增量列、`proactive_policy`（`prp_`）、`proactive_rule`（`prr_`）、`proactive_observation`（`pro_`）、`merge_auto_rule`（`mar_`）、`merge_risk_assessment`（`mra_`）
  - `connect`：`webhook_subscription`（`whs_`）、`webhook_delivery`（`whd_`）
  - `knowledge`：`repo_code_map`（`rcm_`）、`context_source`（`cxs_`）、`context_cache`（`cxc_`）、`retrospective`（`rtr_`）、`change_proposal`（`kcp_`）
  - `spec`：`archived_design_index`（`adi_`）
  - `insight`：`usage_attribution_daily`（`uad_`）、`work_feedback`（`wfb_`）
- **新增 HTTP / MCP / CLI / 部署资产**：
  - HTTP（全部声明权限点、RFC 9457、汇总入 OpenAPI 3.1）：`/api/governance/v1/plugins/*`、`/api/orchestration/v1/proactive/*`、`/api/orchestration/v1/merge-rules`、`/api/orchestration/v1/merge-assessments`、`/api/connect/v1/external-checks/*`、`/api/connect/v1/webhook-subscriptions/*`、`/api/knowledge/v1/{code-map,context-sources,onboarding,retrospectives,change-proposals}/*`、`/api/spec/v1/archived-designs`、`/api/insight/v1/{works/:id/feedback,me/analytics,me/costs,me/activity}`
  - MCP：`knowledge.query_code_map`、`knowledge.query_external_context`、`spec.query_archived_designs`
  - CLI：`npx @fasrun/create-plugin`、`fasrun plugin add / dev / test / build / publish`
  - 示例与部署：`packages/cli-templates/examples/{example-ticket-wasm,example-check-container,example-card-web}`、`deploy/plugin-runner/`、`deploy/helm/fasrun/templates/plugin-runner.yaml`

## 影响范围
- 平台基础包：`packages/backend-plugin-api`、`packages/backend-defaults`、`packages/plugin-runtime`（新增）、`packages/plugin-sdk-wasm`（新增）、`packages/plugin-sdk-container`（新增）、`packages/create-plugin`（新增）、`packages/cli-templates`、`packages/test-utils`、`packages/frontend-app`、`packages/ui`。
- 能力域插件：`governance`、`orchestration`、`connect`、`knowledge`、`spec`、`insight`、`entry`。
- 宿主、CLI、工具与部署：`apps/fasrun-core-svc`、`apps/fasrun-connect-svc`、`apps/fasrun-portal-web`、`apps/fasrun-dev-cli`、`tools/scripts`、`deploy/plugin-runner/`、`deploy/helm/fasrun/`。

## 风险与回退
| 风险 | 应对 |
| --- | --- |
| 第三方 WASM 沙箱或容器插件发生内存泄漏、死循环或试图访问未授权网络/明文密钥 | 每个沙箱插件运行在专属运行器容器中由容器 cgroup 限制内存、Worker 线程执行超时强制终止；密钥仅引用名称由接入网关转发填入；出站请求经白名单代理与安全策略双重拦截，并在 `TC-PLG` 逐项验证正反用例 |
| 风险分级自动合并误放行高风险改动或 AI 评审意外调低确定性风险分 | 确定性下限与五类强人工拦截守卫均以纯函数硬编码实现，AI 补充分钳位 `>= 0` 且严重问题直接阻断、评审意见永不计为批准；默认观察模式必须先积累观察记录后方可切换自动，组织上限不可被团队突破 |
| 外部诊断数据源凭据被误用于写入线上环境，或工单富媒体撑爆/污染规划上下文 | 诊断数据源在适配器与权限层双重硬编码只读守卫并全量记审计；工单图片/视频在标准化阶段转存对象存储并仅以 `media_attachment` 数据引用关联，规划上下文装配器显式过滤 |
| 工作反馈备注误落入 `product_event` 遥测表导致自由文本泄露 | 反馈备注仅存于受组织 RLS 保护的 `insight.work_feedback` 表，向 `insight.product_event` 发送事件时仅传递枚举评分与工作标识并继续由 `.strict()` Zod 白名单强制把关 |
| 新增 Apache-2.0 SDK 包触发许可证校验或跨包依赖方向违规 | 同步更新 `tools/scripts/src/license-check.ts` 的 `APACHE_BASE`、为三个新 SDK 包附带独立 Apache-2.0 `LICENSE` 文件，并严格禁止 Apache-2.0 包依赖任何 AGPL-3.0-only 包 |

- 回退：每个任务独立分支与独立 PR；数据库迁移只向前且向后兼容；Helm 中 `pluginRunner` 默认关闭不影响 M0–M4 部署；所有自动合并与主动工作规则默认处于观察模式，回退任一任务不影响既有 M0–M4 核心功能。

## 项目长期约束检查
对照根目录 [Fasfile](../../../Fasfile) 逐项检查：

| 约束 | 本设计 | 是否满足 |
| --- | --- | --- |
| 先规格后代码 | 需求层 PR #192 已由 PontusAI 批准合并；本设计层 PR 经 zjh1978 批准合并后再提交任务层 PR 与代码 PR | 满足 |
| 技术栈：Node 24、pnpm 12、TS 6.0、ESLint 10.13、Vitest 4.1.12 | 全量沿用既有工具链，M5 零新增外部 npm 依赖与原生构建脚本 | 满足 |
| 依赖方向规则（插件间只依赖 `-common`/`-node`/`-react`，行类型不出 infrastructure 层） | 跨插件协作全部经 `-node` 契约、扩展点与 `CapabilityRegistry` 解耦；`-web` 与运行时适配仅由宿主装配 | 满足 |
| 许可证（根目录 AGPL-3.0，开发者基础包为 Apache-2.0 且不依赖 AGPL） | `plugin-sdk-wasm`、`plugin-sdk-container`、`create-plugin` 为 Apache-2.0 附独立 `LICENSE` 且零 AGPL 依赖；`plugin-runtime` 与后端/前端实现包为 AGPL-3.0-only | 满足 |
| 覆盖率：application 层行 ≥ 80%；核心安全/风控/隔离/白名单分支 ≥ 90% | 在 `plugin-runtime`、`governance-backend`、`orchestration-backend`、`connect-backend`、`knowledge-backend`、`spec-backend`、`insight-backend` 保持并扩展 Vitest 覆盖率门槛 | 满足 |
| 测试不触及真实外部系统与付费模型 | 全部自动化测试使用本地模拟器（含新增外部检查/上下文源/Webhook 桩）与 Testcontainers PostgreSQL | 满足 |
| 密钥/令牌/内部主机名不入库；本机只绑定 `127.0.0.1` | 插件密钥、外部上下文源与 Webhook 签名密钥均信封加密仅存接入网关，测试桩与本地运行器仅绑定 `127.0.0.1` | 满足 |
| 全部 13 项 CI 必须检查与 `migration-check` | 全部新增表带标准列、`idCheck`、`COMMENT` 与强制 RLS（平台级表显式声明例外）并通过 `pnpm migration-check` | 满足 |
