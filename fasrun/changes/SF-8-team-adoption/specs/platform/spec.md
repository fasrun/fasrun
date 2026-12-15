## ADDED Requirements

### Requirement: R-platform-021 TokenHub 模型网关（OpenRouter）部署装配与团队 API 全链路运行
平台必须在 `deploy/` 中提供 TokenHub（Apache-2.0，仅内网访问）接入 OpenRouter 作为首个模型供应商的容器编排与配置清单（开发/团队试点阶段在 `office-01` 以 Docker Compose + SQLite 运行，并预留 Helm 装配配置供后续迁移），同时在 `FASRUN-CONNECT-SVC` 与 `FASRUN-CORE-SVC` 跑通团队 API 全链路：执行或助手调用开始时按授权记录、执行环境模板与安全策略签发限定模型与过期时间的短时项目密钥，执行器/助手经内网 TokenHub 发起 OpenAI 兼容或 Anthropic Messages 调用，执行结束立即吊销项目密钥并回写精确 token 与美元成本到模型调用记录与分层预算（个人订阅不计金额）；自动化测试必须使用本地 `ModelGatewayHttpStub` 验证全链路而绝不触及真实付费接口，且仓库严禁提交任何真实 API Key。
#### Scenario: R-platform-021.S1 TokenHub + OpenRouter 部署清单校验通过且团队 API 密钥生命周期与预算记账闭环
- GIVEN 已部署 TokenHub 编排配置（OpenRouter 供应商模板）且启动本地 `ModelGatewayHttpStub` 与四宿主环境
- WHEN 发起一次使用团队 API 的工作执行与一次助手问答调用
- THEN 部署清单通过语法与配置校验且无明文密钥入库；执行前成功签发短时限定模型密钥，执行后自动吊销密钥并将 token 与成本精确记入模型调用记录与团队预算，吊销后密钥无法再次调用

### Requirement: R-platform-022 数据备份服务端加密（SSE-S3）与标准化备份恢复演练
平台必须在 `deploy/` 中提供面向 CloudNativePG Barman Cloud 插件（每日全量 + ≤ 5 分钟持续 WAL 归档，TLS 传输并显式开启 S3 服务端加密 `SSE-S3`）、SeaweedFS（Apache-2.0 S3 兼容备份存储，启用服务端加密）与 `restic` 对象存储增量备份的完整开源部署清单与运维恢复手册，并提供可重复执行的自动化备份恢复演练与服务端加密核验脚本：严格按 2.3 固定六步顺序验证（1. 恢复离线主密钥与证书 → 2. 恢复 PostgreSQL 至目标时刻 → 3. 恢复对象存储 → 4. 校验全部组织与平台审计哈希链完整 → 5. 启动服务由 DBOS 恢复进行中工作 → 6. 与外部系统对账补齐恢复窗口后事件且带幂等键不产生重复外部动作），同时核验备份对象的服务端加密元数据与 C18 备份状态告警指标联动。
#### Scenario: R-platform-022.S1 备份清单显式启用 SSE-S3 服务端加密且六步恢复演练全部通过
- GIVEN 部署配置已启用 Barman Cloud SSE-S3 加密选项与 SeaweedFS/restic 备份参数，且存在运行中工作、加密凭据与审计哈希链的测试环境
- WHEN 执行备份服务端加密核验与六步恢复演练脚本（含恢复后外部事件对账补漏）
- THEN Helm/Compose 备份配置校验通过且核验确认服务端加密已开启；恢复后离线主密钥可解密既有凭据，组织与平台审计哈希链校验全部通过，进行中工作恢复至正确状态，恢复后对账补齐遗漏事件且外部系统零重复写回
