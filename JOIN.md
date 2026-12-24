# JOIN.md — 成员机器接入执行节点向导

本向导帮助编码 Agent 和机器主人将电脑接入帆驭 (Fasrun)（对应 `R-platform-020`、`D-9`）。接入命令通过节点客户端以 **mTLS 双向流主动出站**连接控制平面，无需公网 IP。

---

## 第 0 步：在全新电脑安装 Fasrun CLI

无需克隆仓库。先确认控制平面地址，将本文示例替换为团队的 HTTPS 地址。安装 Node.js 24 或更高版本。macOS 与 Linux 还需要 curl、tar 和 shasum 或 sha256sum。先向用户展示计划，经确认后执行安装。

```sh
curl -fsSL https://fasrun.example.com/install.sh | sh -s -- --dry-run
curl -fsSL https://fasrun.example.com/install.sh | sh
export PATH="$HOME/.fasrun/bin:$PATH"
fasrun --version
```

请把 PATH 设置加入当前 shell 的启动文件。可用 `sh -s -- --prefix "$HOME/tools/fasrun"` 自定义安装位置。优先下载团队托管的压缩包，校验 SHA-256。未托管时回退到团队配置的 npm 渠道。若管理员已经发布 npm 包，也可直接运行以下命令。

```sh
npm install -g @fasrun/cli
```

### 局域网接入

管理员可在控制平面启用节点证书签发后，将 `FASRUN_CORE_NODE_LAN_HOST` 设为本机指定的私网 IPv4 地址，保持主服务监听回环地址。重启后，所选网卡使用控制平面端口提供节点注册、健康检查和版本分发，使用 gRPC 端口提供 mTLS 心跳。只允许可信网络访问这两个端口。默认不启用。

在另一台机器通过 npm 安装新版 CLI。在「接入节点 → 手动终端接入」生成新令牌，复制命令到目标机器执行。下面的占位符请替换为实际值。

```sh
fasrun node join --control-plane <局域网IP>:<端口> --token-stdin --confirm
```

也可输入带 `http://` 的私网 IPv4 地址。CLI 在发送任何请求前自动切换到 TLS，使用从可信门户复制的令牌中的 CA 校验服务身份。无需安装系统证书或维护 SSH 隧道。后台重连和升级复用节点目录中的证书。地址、端口或证书不匹配时请检查管理员配置并重新生成令牌，勿关闭 TLS 验证。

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
   - 提示成员打开工作台 → 执行节点 → 接入节点，选择服务团队后生成令牌。只在本机终端输入，不通过聊天收集。
   - 交互式终端使用 `--token-stdin`，自动化可通过 `FASRUN_JOIN_TOKEN` 传入。
3. **问题 3 — 机器名称与标签**
   - 默认使用主机名和 `~/.fasrun/node`，服务团队由令牌决定。仅在需要自定义时询问名称或附加标签。
4. **问题 4 — 模型调用方式偏好**
   - 提问：「请选择本机默认模型调用方式：`personal_subscription`（个人订阅，默认，不计金额且凭据不离机）还是 `team_api`（团队 API 预算）？」
   - 对应 CLI 参数：`--call-mode <personal_subscription|team_api>`

---

## 3. 完整计划汇总与确认门禁（确认前零写操作）

收集完信息后，先以干跑模式汇总计划并等待确认：

```bash
fasrun node join --control-plane https://fasrun.example.com --plan-only
```

- 在显式传入 `--confirm` 前，**零磁盘写操作**（不创建目录、不写配置文件、不写状态文件）。

---

## 4. 登记和心跳

在目标机器安装 Fasrun CLI 和至少一种执行器（Codex、Claude Code 或 agy）。打开工作台的「执行节点 → 接入节点」，选好团队后点击「生成令牌」。同一组织和成员只有最新一枚令牌有效，十分钟内可兑换一次。服务团队以签发时的授权范围为准。

复制页面生成的命令到本机终端执行。下面的地址仅为示例。回环地址只能在控制平面所在的机器上使用，其他机器需通过 HTTPS 接入，并能访问控制平面返回的 gRPC 端口。

```bash
fasrun node join --control-plane https://fasrun.example.com --token-stdin --confirm
```

看到提示后，回到页面点「复制令牌」，粘贴到终端并按回车。令牌输入隐藏。私钥在本地生成，控制平面仅接收公钥。客户端证书有效期 90 天。配置、状态、证书和私钥使用 0600 权限。请勿将接入目录加入版本控制。

看到「节点已上线」后，点击「刷新节点列表」。客户端默认每 15 秒发送一次心跳。macOS 默认安装当前用户的 LaunchAgent，接入命令返回后可关闭终端。重启电脑后，登录同一用户时自动运行。用户退出登录或机器休眠时可能离线。控制平面暂时不可用时，后台节点会重试连接。使用回环地址时，本机控制平面也需运行。

Linux 默认使用 systemd 用户服务，需可用的用户登录会话和 `systemctl --user`。macOS 和 Linux 均可使用以下命令管理节点服务，默认配置目录为 `~/.fasrun/node`。使用其他目录时，各命令附加相同的 `--output-dir`。停止服务会关闭登录自启，重新启动会恢复自启。卸载仅移除服务，保留证书和节点登记。要撤销证书，请在执行节点页面解绑。

```bash
fasrun node service status
fasrun node service stop
fasrun node service start
fasrun node service restart
fasrun node service uninstall
```

已登记的前台节点请先按 Ctrl+C 退出旧连接，再用 `fasrun node service start` 切换到后台。服务引用安装时的 Node 和 CLI 路径，移动安装位置后重新执行 start 更新路径。其他系统及显式传入 `--foreground` 的节点在前台运行，需要保持终端打开。已有证书时按下面的命令重连，不重复登记。

```bash
fasrun node join --resume "$HOME/.fasrun/node/join-state.json" --confirm
```

若授权已撤销或证书过期，在新的输出目录中重新接入。若首次签发失败，请核对授权范围并刷新令牌。

## 5. 节点版本检查与无感升级

先等待当前任务完成。检查只读取本地配置和公开清单，不写盘。升级前请核对控制平面、推荐版本和 SHA-256。保留本地 mTLS 证书与节点身份，无需重新生成令牌。

```sh
fasrun node upgrade --check
fasrun node upgrade --confirm
```

`fasrun upgrade` 和 `fasrun node join --upgrade` 也支持此流程。自定义目录需附加 `--output-dir` 或 `--prefix`。确认升级会验证安装包并切换 CLI，正在运行的后台服务会重启并等待上线。若旧 CLI 不支持升级，可重新运行安装器，按提示重启服务。

```sh
curl -fsSL https://fasrun.example.com/install.sh | sh -s -- --upgrade
```

## 6. 单实例控制平面配置

管理员构建工作区后运行 `node tools/pack-cli-bundle.mjs /path/to/dist --version 0.1.0`，将 `FASRUN_CLI_DIST_DIR` 设为只包含公开发行包的专用目录。按需设置 `FASRUN_CLI_NPM_PACKAGE` 和 `FASRUN_CLI_NPM_REGISTRY`。请通过 `/api/environment/v1/cli/manifest` 核对下载地址与摘要。

对外发布使用构建出的同一份压缩包。先在空目录验证 `npm install -g --prefix "$PWD/check" /path/to/dist/fasrun-cli-0.1.0.tgz` 和 `./check/bin/fasrun --version`，再由有权限的维护者执行 `npm publish /path/to/dist/fasrun-cli-0.1.0.tgz --access public --registry=https://registry.npmjs.org`。版本号应与本次发布一致。工作区源码包保持私有。

本地开发使用 OpenSSL 3 和独立的节点 CA。在仓库根目录执行一次初始化，已有证书时保留原目录，跳过初始化命令。不要将 CA 私钥复制给节点。

```bash
dir="$HOME/.fasrun/node-ca"
mkdir -p "$HOME/.fasrun"
sh tools/init-local-node-ca.sh "$dir"
export FASRUN_CORE_GRPC_CA_CERT_PATH="$dir/ca.crt"
export FASRUN_CORE_GRPC_CA_KEY_PATH="$dir/ca.key"
export FASRUN_CORE_GRPC_CERT_PATH="$dir/server.crt"
export FASRUN_CORE_GRPC_KEY_PATH="$dir/server.key"
export FASRUN_CORE_GRPC_HOST=127.0.0.1
export FASRUN_CORE_GRPC_PORT=7015
export FASRUN_CORE_GRPC_SERVER_NAME=localhost
```

使用这些环境变量启动 Core。门户的 FASRUN_PORTAL_CORE_URL 应指向实际控制平面。上面的证书仅适合本机开发。远程部署应为实际主机名配置服务端证书。签发服务只在配置了节点 CA 签名密钥和 gRPC 证书时启用。未兑换的令牌摘要仅保存在当前实例内存中，重启后需要重新生成。
