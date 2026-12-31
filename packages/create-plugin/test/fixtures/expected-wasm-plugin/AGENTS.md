# AGENTS.md — xinghe-ticket-sync

- **运行方式**：`wasm_sandbox`（扩展点：`connect.ticket_system`）。
- **安全红线**：
  - 严禁在代码中硬编码密钥、令牌或内部主机名；所有凭据必须经 `secretRef` 由接入网关代填。
  - 严禁调用 `fasrun plugin dev --attach` 连接正式环境（仅限 `staging`）。
  - 严禁代理直接接触发布私钥或自动执行 `fasrun plugin publish`；代理仅负责准备构建产物与测试报告。
- **验证命令**：修改代码后必须执行 `fasrun plugin test` 与 `fasrun plugin build` 并确认契约测试全绿。

## Fasrun 第三方插件统一秩序规范

优先用 L1 声明式卡片 `DeclarativeCardSchema` 和 `DeclarativeSectionSchema`，支持 `metrics`、`status`、`list`、`empty`、`actions`。自定义界面必须使用 `@fasrun/ui` 公开组件与 `--fasrun-*` L2 令牌，通过 `var()` 引用并验证亮暗主题。

| 用途     | 公开令牌示例                                                                                              |
| -------- | --------------------------------------------------------------------------------------------------------- |
| 颜色     | `--fasrun-color-primary`、`--fasrun-color-text-primary`、`--fasrun-bg-surface`、`--fasrun-border-default` |
| 间距     | `--fasrun-space-2`、`--fasrun-space-4`                                                                    |
| 控件高度 | `--fasrun-control-height`、`--fasrun-control-height-lg`                                                   |
| 圆角     | `--fasrun-radius`、`--fasrun-radius-sm`                                                                   |
| 层级     | `--fasrun-z-dropdown`、`--fasrun-z-modal`                                                                 |

- 只为插件自有类名编写样式。禁止硬编码 Hex、RGB、`!important` 和全局选择器 `:root`、`html`、`body`、`[data-theme]`、`.fr-*`。
- 在 `fasrun-plugin.json` 的 `extensions` 数组声明动态槽位，`kind` 可用值为 page、nav_item、workbench_card、detail_tab。扩展页使用 `surface: "workbench"`，侧栏导航使用 `group: "extensions"`。禁止占用 admin 页面或设置 `replacesBuiltInId`。
- 静态配置写入 `configSchema`，由 `/admin/plugins` 抽屉管理。密钥必须声明 `type: "secret"`，仅通过 `secretRef` 使用。
- 所有出站域名必须在 `permissions.outboundDomains` 声明，前端外链、资源与 API 来源还须在 `externalOrigins` 声明完整 HTTPS 来源，如 `["https://assets.example.org"]`。禁止把密钥放在 URL 中。
- 提交前运行 `fasrun plugin test`，确认 `dist/contract-test-report.json` 全项通过。纯后端项目的 `uiOrderChecks` 为 `not_applicable`。
