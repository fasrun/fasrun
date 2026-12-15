# JOIN.md — 成员机器接入执行节点向导

本文件是面向编码 Agent 与成员机器主人的结构化节点接入向导（对应 `R-platform-020`、`D-9`）。成员机器通过 `FASRUN-NODE-SVC` 以 **mTLS 双向流主动出站**连接控制平面，无需公网 IP。

---

## 1. 严守凭据红线

- **个人订阅凭据永不离开本机**：当选择 `personal_subscription`（个人订阅）调用方式时，**严禁读取、复制、落盘或上传本机个人订阅凭据**（包括但不限于 `ANTHROPIC_API_KEY`、`OPENAI_API_KEY`、`CLAUDE_CODE_OAUTH_TOKEN` 及 `~/.claude` / `~/.codex` 等本机认证文件）。
- **一次性接入令牌不落盘**：`--join-token` 仅用于向控制平面交换 mTLS 客户端证书，绝不写入生成的 `node-config.json`、状态文件或终端标准输出。

---

## 2. 单问信息收集流程（一次只问一个问题）

编码 Agent 执行本向导时，**每次只向成员提出一个问题**，获得回答后再进入下一问：

1. **问题 1 — 控制平面地址**
   - 提问：「请提供团队 Fasrun 控制平面地址（例如 `https://fasrun.example.com` 或本地试点 `http://127.0.0.1:7011`）？」
   - 对应 CLI 参数：`--control-plane <url>`
2. **问题 2 — 一次性接入令牌**
   - 提问：「请提供在工作台「个人设置 → 执行机器」生成的一次性接入令牌（建议通过环境变量 `FASRUN_JOIN_TOKEN` 传入，避免留在命令历史中）？」
   - 对应 CLI 参数：`--join-token <token>` 或环境变量 `FASRUN_JOIN_TOKEN`
3. **问题 3 — 机器名称与标签**
   - 提问：「请为本机起一个便于辨识的节点名称（例如 `lu-workstation.local`），以及可选标签（例如 `team=product-eng,arch=arm64`）？」
   - 对应 CLI 参数：`--name <hostname>`、`--labels <k=v,...>`
4. **问题 4 — 模型调用方式偏好**
   - 提问：「请选择本机默认模型调用方式：`personal_subscription`（个人订阅，默认，不计金额且凭据不离机）还是 `team_api`（团队 API 预算）？」
   - 对应 CLI 参数：`--call-mode <personal_subscription|team_api>`

---

## 3. 完整计划汇总与确认门禁（确认前零写操作）

收集完信息后，先以干跑模式汇总计划并等待确认：

```bash
fasrun node join \
  --control-plane https://fasrun.example.com \
  --name lu-workstation.local \
  --labels team=product-eng,os=darwin \
  --call-mode personal_subscription \
  --plan-only
```

- 在显式传入 `--confirm` 前，**零磁盘写操作**（不创建目录、不写配置文件、不写状态文件）。

---

## 4. 幂等接入、版本兼容检查与连通自检

获得确认后执行接入：

```bash
FASRUN_JOIN_TOKEN="<one-time-token>" fasrun node join \
  --control-plane https://fasrun.example.com \
  --name lu-workstation.local \
  --labels team=product-eng,os=darwin \
  --call-mode personal_subscription \
  --output-dir .fasrun-node \
  --confirm
```

### 执行步骤（全部幂等、支持 `--resume` 断点续做）

1. `validate_and_guard_credentials`：校验输入参数并拦截任何误传入的个人订阅凭据键名或密钥片段。
2. `check_version_compatibility`：查询控制平面 `/api/identity/v1/about`（或使用策略区间）校验本机节点版本是否位于 `minSupportedVersion ~ maxSupportedVersion` 兼容范围；不兼容时阻断接入并给出升级指引。
3. `write_node_config`：以 `0600` 权限写入非敏感配置 `<output-dir>/node-config.json`（仅含控制平面地址、节点名、标签、调用方式、mTLS 证书路径及离线遥测缓存默认目录，**零接入令牌、零个人订阅凭据**）。
4. `connectivity_self_check`：探测控制平面 `/healthz` 与 `/readyz`，验证出站连通性。

若中途中断，可使用状态文件断点续做：

```bash
fasrun node join --resume .fasrun-node/join-state.json --confirm
```

---

## 5. 启动节点守护进程

自检通过后，启动 `FASRUN-NODE-SVC`（本地健康端口默认仅绑定 `127.0.0.1`）：

```bash
FASRUN_NODE_CONFIG=.fasrun-node/node-config.json pnpm --filter @fasrun/fasrun-node-svc start
```

完成后可在管理控制台「机器与执行节点（C3）」或「关于 Fasrun（B20）」确认本机节点处于「在线空闲」且「版本兼容」。
