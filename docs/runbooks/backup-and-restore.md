# 帆驭（Fasrun）备份、服务端加密（SSE-S3）与标准化六步恢复演练手册

> 适用范围：M4 团队使用及后续生产部署（对应需求 `R-platform-022`、设计 `D-10`、验收用例 `TC-REL-005`）。
> 开源组件许可：CloudNativePG Barman Cloud（Apache-2.0）、SeaweedFS（Apache-2.0）、`restic`（BSD-2-Clause）。

## 1. 备份架构与服务端加密（SSE-S3）要求

1. **PostgreSQL 数据库（CloudNativePG + Barman Cloud）**
   - 每日 02:00 UTC 执行全量基础备份（`deploy/backup/barman-cloud.yaml`）。
   - WAL 连续归档周期 `archive_timeout <= 5min`，保障故障 RPO ≤ 5 分钟。
   - 所有备份传输必须走 TLS，并在 S3 写入请求中显式启用 **`serverSideEncryption: AES256`**（`x-amz-server-side-encryption: AES256`）。
2. **对象存储（`restic` → SeaweedFS S3）**
   - 通过 `deploy/backup/restic-object-storage.sh` 每日对 `FASRUN_STORAGE_DIR` 执行去重增量加密备份，配合 SeaweedFS 默认 `SSE-S3`（AES256）双层加密。
3. **离线主密钥与证书分离保管**
   - `FASRUN_CONNECT_MASTER_KEY`（AES-256-GCM 信封加密主密钥）、mTLS CA 根证书与 `restic` 仓库口令**严禁与备份存放在同一存储桶**，须由至少 2 名离线主密钥保管人分段离线托管（可在管理控制台「平台设置 → C18 备份与恢复演练」核对托管人清单）。
4. **C18 告警联动**
   - 当 `walArchiveFailedCount > 0` 或距最近一次全量成功备份超过 26 小时，平台立即触发 `alertLevel: critical` 并在管理控制台顶栏向平台管理员与运维展示红色告警条。

## 2. 服务端加密（SSE-S3）核验步骤

在每次演练及每月例行巡检中，执行以下核验：

1. 校验 `deploy/backup/barman-cloud.yaml` 与 `deploy/helm/fasrun-database/values.yaml` 中 `serverSideEncryption: AES256`、`wal.encryption: AES256`、`data.encryption: AES256` 均已显式开启。
2. 对最新备份对象执行 S3 `HEAD` 请求，确认响应头包含 `x-amz-server-side-encryption: AES256`，禁止返回未加密明文对象。

## 3. 标准化六步恢复顺序（严禁颠倒）

灾难恢复与季度演练**必须严格按以下六步顺序**执行，每步均须留存时间戳与校验日志：

### 第 1 步：恢复离线主密钥与证书
- 由离线保管人恢复 `FASRUN_CONNECT_MASTER_KEY`（KMS / Secret）、PostgreSQL 角色凭据、mTLS CA 证书及 `restic` 密钥。
- 在启动连接器前验证主密钥可正确解封至少一条历史外部接入密文信封（GitHub / Jira / 飞书）。

### 第 2 步：恢复 PostgreSQL 至目标时刻（PITR）
- 通过 CloudNativePG Barman Cloud 从 SeaweedFS SSE-S3 备份库执行基础备份 + WAL 重放至目标恢复点（Point-In-Time Recovery）。
- 确认 `fasrun_owner`（迁移角色）与 `fasrun_app`（运行角色，强制受 RLS 约束）权限完整。

### 第 3 步：恢复对象存储
- 执行 `restic restore latest --target "$FASRUN_STORAGE_DIR"` 恢复规格快照、工作附件与 `Fasfile` 基准缓存。
- 抽样比对恢复前后对象 SHA-256 校验和，确保字节级一致。

### 第 4 步：校验全部组织与平台审计哈希链
- 在对外开放流量前，对**每一个组织审计链**及**平台级独立审计链**执行 `verifyAuditRecords` / `POST /api/governance/v1/audit/verify`。
- 确认所有连续事件满足 `prevHash === prev.eventHash`，零断裂、零篡改。

### 第 5 步：启动核心服务并由 DBOS 恢复进行中工作
- 依次启动 `FASRUN-CORE-SVC`、`FASRUN-CONNECT-SVC`、`FASRUN-PORTAL-WEB` 与 `FASRUN-NODE-SVC`。
- 核对 DBOS 持久化工作流自动接续恢复点前尚未结束的进行中工作，状态与授权记录完整无丢失。

### 第 6 步：恢复窗口后外部系统对账补漏（零重复写回）
- 触发 GitHub 与 Jira Cloud 增量对账任务（按游标/更新时间窗口拉取恢复窗口内遗漏的 Webhook 事件）。
- 核对外部评论与状态写回均携带 `<!-- fasrun-idempotency:<key> -->` 幂等标记：已写回事件自动跳过，**外部系统零重复评论、零重复状态变更**，遗漏事件全部补齐。

## 4. 演练验收标准与回写

- 六步全部通过后，由运维或平台管理员调用 C18 备份状态接口更新 `lastDrillAt` 与 `lastDrillStatus = 'passed'`，并归档演练报告编号供 C17 次/主版本升级放行引用。
