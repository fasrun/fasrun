# DEVELOP.md — xinghe-ticket-sync 插件开发指南（一步一问）

本文件用于指导开发者与编码代理按「一步一问」的方式安全、高效地完成 Fasrun 第三方插件开发：

1. **确认目标扩展点**：检查 `fasrun-plugin.json` 中的 `capabilities`，如需新增能力请运行 `fasrun plugin add <extension-point>`。
2. **声明最小权限与配置**：所有配置项必须写入 `configSchema`，敏感凭据仅在出站请求中通过 `secretRef` 引用（沙箱与容器插件严禁读取明文密钥）。
3. **本地开发与契约验证**：运行 `fasrun plugin dev` 启动带模拟数据的本地宿主，运行 `fasrun plugin test` 生成结构化契约测试报告。
4. **安全远程联调（仅限验证环境）**：运行 `fasrun plugin dev --attach <staging-url>` 联调；严禁指向 `production` 正式环境（CLI 将以退出码 3 拦截并写入审计）。
5. **构建与离线打包**：运行 `fasrun plugin build`（或 `fasrun plugin build --offline` 生成含内容哈希与签名位的离线归档包）。
6. **本地私钥签名发布**：由开发者本人持本地私钥执行 `fasrun plugin publish`，切勿将私钥交给代理或提交入库。
