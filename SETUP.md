# SETUP.md — 部署 Fasrun 自托管控制平面向导

本文件是面向编码 Agent 与平台管理员的结构化自托管安装向导（对应 `R-platform-020`、`D-9`）。请严格遵守**单问收集 → 汇总确认前零写操作 → 幂等执行与断点续做 → 部署后健康与冒烟自检**四段式流程。

---

## 1. 前置检查

开始前请确认目标环境具备以下条件（仅做只读探测，不修改环境）：

- Kubernetes 集群（或本地 `k3d` / `kind`）与 `helm >= 3.14`
- PostgreSQL `17+`（启用 `pg_trgm` 扩展权限）与兼容 S3 的对象存储（或随 Helm 部署内置组件）
- Node.js `24+` 与 `fasrun` CLI（已通过 `fasrun --version` 校验）
- 本地开发或单机试点服务默认仅绑定 `127.0.0.1`，不向公网暴露明文管理端口

---

## 2. 单问信息收集流程（一次只问一个问题）

编码 Agent 执行本向导时，**每次只向用户提出一个问题**，获得回答后再进入下一问；若用户已在 CLI 参数中提供，则直接复用并跳过该问：

1. **问题 1 — 访问域名与 TLS 模式**
   - 提问：「请提供 Fasrun 门户与控制平面的访问域名（例如 `fasrun.example.com`；单机试点可填 `127.0.0.1`），以及是否启用 TLS？」
   - 对应 CLI 参数：`--domain <domain>`
2. **问题 2 — 身份系统地址**
   - 提问：「请提供 OIDC / Keycloak 身份系统地址（例如 `https://auth.example.com/realms/fasrun`；如需使用内置 Keycloak 主题，可填内置地址）？」
   - 对应 CLI 参数：`--identity-url <url>`
3. **问题 3 — 持久化存储位置**
   - 提问：「请提供 PostgreSQL 与对象存储的部署位置说明（例如 `managed-pg-prod` 或 `local-helm-storage`；请勿在对话中粘贴明文数据库密码）？」
   - 对应 CLI 参数：`--storage <location>`
4. **问题 4 — 产品遥测级别（默认关闭）**
   - 提问：「请选择产品遥测级别：`0` 关闭（默认，适用于离线与受限网络）、`1` 每周匿名汇总、`2` 伪名化详细事件？」
   - 默认值：`0`（**默认关闭**，严禁默认上报任何遥测数据）
   - 对应 CLI 参数：`--telemetry <0|1|2>`

---

## 3. 完整计划汇总与确认门禁（确认前零写操作）

收集完 4 项输入后，必须先以干跑模式生成完整计划并向用户展示：

```bash
fasrun setup \
  --domain fasrun.example.com \
  --identity-url https://auth.example.com/realms/fasrun \
  --storage managed-pg-prod \
  --telemetry 0 \
  --plan-only
```

- 在用户明确确认（传入 `--confirm`）之前，**绝不写入任何配置文件、绝不执行 Helm 安装、绝不执行数据库迁移**。
- 计划汇总必须列出：将要生成的 Helm 覆写文件、将要执行的步骤清单、遥测开关状态（明确显示 `0 / 关闭`）以及是否开启可选内置可观测后端（默认 `observability.enabled=false`）。

---

## 4. 幂等执行与断点续做

获得用户确认后，执行带 `--confirm` 的安装命令：

```bash
fasrun setup \
  --domain fasrun.example.com \
  --identity-url https://auth.example.com/realms/fasrun \
  --storage managed-pg-prod \
  --telemetry 0 \
  --output-dir .fasrun-setup \
  --confirm
```

### 执行步骤（全部幂等）

1. `validate_inputs`：校验域名、身份系统 URL、存储配置与遥测级别合法性。
2. `generate_config`：在 `--output-dir` 生成非敏感 Helm 覆写文件 `values.override.yaml` 与 `setup-manifest.json`（含 `telemetry.level: 0` 与 `observability.enabled: false` 默认值）。
3. `verify_migrations_plan`：校验数据库迁移命令与版本基线准备就绪（后续按环境执行 `fasrun migrate` 与 `helm upgrade --install`）。
4. `health_and_smoke_check`：当提供 `--core-url` 时，对控制平面执行 `/healthz` 与 `/readyz` 健康探测与基础冒烟校验。

### 断点续做

每完成一步，进度会自动落盘至 `--state-file`（默认 `<output-dir>/setup-state.json`）。若因网络或集群权限中断，修复后运行以下命令从失败/未完成步骤续做，**已完成的步骤自动跳过**：

```bash
fasrun setup --resume .fasrun-setup/setup-state.json --confirm
```

---

## 5. 部署后自检与安全红线

- **健康检查**：确认 `fasrun-core-svc`、`fasrun-connect-svc`、`fasrun-portal-web` 的 `/healthz` 与 `/readyz` 均返回 `200 OK`。
- **安全红线**：
  - 数据库密码、OIDC Client Secret、飞书应用凭据与加密主密钥只能通过 Kubernetes Secret / 外部密钥管理系统注入，严禁写入 `values.override.yaml` 或提交至 Git。
  - 产品遥测默认为 `0`（关闭）；可观测后端默认关闭（`observability.enabled: false`），按需显式开启。
