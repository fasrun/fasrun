# DEVELOP.md — xinghe-ticket-sync 插件开发指南（一步一问）

本文件用于指导开发者与编码代理按「一步一问」的方式安全、高效地完成 Fasrun 第三方插件开发：

1. **确认目标扩展点**：检查 `fasrun-plugin.json` 中的 `capabilities`，如需新增能力请运行 `fasrun plugin add <extension-point>`。
2. **声明最小权限与配置**：所有配置项必须写入 `configSchema`，敏感凭据仅在出站请求中通过 `secretRef` 引用（沙箱与容器插件严禁读取明文密钥）。
3. **本地开发与契约验证**：运行 `fasrun plugin dev` 启动带模拟数据的本地宿主，运行 `fasrun plugin test` 生成结构化契约测试报告。
4. **安全远程联调（仅限验证环境）**：运行 `fasrun plugin dev --attach <staging-url>` 联调；严禁指向 `production` 正式环境（CLI 将以退出码 3 拦截并写入审计）。
5. **构建与离线打包**：运行 `fasrun plugin build`（或 `fasrun plugin build --offline` 生成含内容哈希与签名位的离线归档包）。
6. **本地私钥签名发布**：由开发者本人持本地私钥执行 `fasrun plugin publish`，切勿将私钥交给代理或提交入库。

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
