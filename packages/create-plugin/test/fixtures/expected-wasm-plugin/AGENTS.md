# AGENTS.md — xinghe-ticket-sync

- **运行方式**：`wasm_sandbox`（扩展点：`connect.ticket_system`）。
- **安全红线**：
  - 严禁在代码中硬编码密钥、令牌或内部主机名；所有凭据必须经 `secretRef` 由接入网关代填。
  - 严禁调用 `fasrun plugin dev --attach` 连接正式环境（仅限 `staging`）。
  - 严禁代理直接接触发布私钥或自动执行 `fasrun plugin publish`；代理仅负责准备构建产物与测试报告。
- **验证命令**：修改代码后必须执行 `fasrun plugin test` 与 `fasrun plugin build` 并确认契约测试全绿。
