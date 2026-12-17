# Fasrun 第三方插件开发指南

本文档概述 Fasrun M5（`R-platform-023`、`R-platform-024`）的第三方插件开发套件、开发命令链、契约兼容性校验与三类官方示例插件。

## 1. Apache-2.0 插件开发包

以下插件开发基础包均采用 **Apache-2.0** 许可（附独立 `LICENSE` 文件，零 AGPL 依赖）：

- `@fasrun/plugin-sdk-wasm`：面向默认 `wasm_sandbox` 运行方式，提供 `fasrun:host/v1` 11 项宿主函数声明、线性内存编解码桥与 11 项平台服务客户端（严禁沙箱读取明文密钥）。
- `@fasrun/plugin-sdk-container`：面向 `container` 独立容器运行方式，基于 `@grpc/grpc-js` 提供 `CapabilityExecutor`、`PluginLifecycle`、`grpc.health.v1.Health` 服务端引导器与 11 项平台服务 gRPC 客户端。
- `@fasrun/create-plugin`：独立插件工程脚手架（`npx @fasrun/create-plugin <name> --mode wasm_sandbox|container|in_process`），自动生成 `fasrun-plugin.json`、源码骨架、契约测试、GitHub Actions / GitLab CI 模板、`DEVELOP.md`（一步一问引导）与 `AGENTS.md`。

## 2. `fasrun plugin` 开发命令链

| 命令 | 用途 |
| --- | --- |
| `fasrun plugin add <extension-point>` | 向 `fasrun-plugin.json` 追加扩展点能力声明与配置项，并生成方法骨架与契约测试 |
| `fasrun plugin dev [--attach <staging-url>]` | 启动本地最小开发宿主；`--attach` 仅允许连接 `staging` 验证环境并记审计，连接 `production` 直接拒绝（退出码 `3`） |
| `fasrun plugin test` | 运行清单、能力与安全不变量校验，输出结构化 JSON 契约测试报告（`dist/contract-test-report.json`）供 C5 安全审查使用 |
| `fasrun plugin build [--offline]` | 按运行方式构建制品并计算 SHA-256 哈希；`--offline` 产出含清单、依赖、制品与签名槽位的离线归档包 |
| `fasrun plugin publish` | 使用开发者本地私钥对 `contentSha256` 签名并验证完整性（私钥永不离开本地环境） |

## 3. 契约快照兼容与单主版本过渡期

- `tools/scripts/contract-snapshot.v1.json` 记录 HTTP OpenAPI、MCP 工具、CloudEvents 事件、扩展点、步骤目录、WASM 宿主函数、gRPC 接口与 `PluginManifestSchema` 八类契约快照；未升级主版本的破坏性变更会被校验拒绝。
- `CapabilityRegistry` 内置单主版本过渡期适配器：当宿主扩展点升级至新主版本（如 `2.0`）时，上一主版本（`1.0`）插件可继续正常运行，管理控制台 C5 会返回明确的 `deprecationEndVersion` 过渡期结束版本提示；落后两个主版本的契约会被拒绝加载。

## 4. 官方示例插件

位于 `packages/cli-templates/examples/`：

1. `example-ticket-wasm`：WASM 沙箱工单系统适配（`connect.ticket_system`），演示经由出站代理代填 `secretRef`。
2. `example-check-container`：独立容器自定义外部检查（`connect.external_check`）。
3. `example-card-web`：前端工作台发布就绪度卡片（`entry.workbench_card`）。
