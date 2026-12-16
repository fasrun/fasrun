---
name: fasrun-todo
description: List pending actionable todos, inspect decision cards, and answer clarification questions in 帆驭 (Fasrun) via CLI (`fasrun todo`, `fasrun todo answer`) or MCP (`/api/entry/v1/mcp/todo`). Use when a work is waiting for input, resolving a decision card, or checking notifications separated from todos.
license: AGPL-3.0-only
metadata:
  version: "0.4.0"
  author: Fasrun
  category: collaboration-workflow
---

# Fasrun Todo — 回答提问与处理待办

帆驭 (Fasrun) 将「待办事项（待我处理）」与「通知（铃铛）」严格分离。待办仅来源于控制流人工关卡、`needs_human` 与审批申请，并在工作台、飞书卡片与工单/PR 三处原子同步。

## 核心操作流程

### 1. 查看待我处理与通知

- **CLI**：
  ```sh
  fasrun todo --status pending --json
  ```
- **MCP（端点 `POST /api/entry/v1/mcp/todo` 或默认端点 `POST /api/entry/v1/mcp`）**：
  - `entry.list_todos`（`readOnly: true`）：按 `status`、`teamId`、`workId` 查询待办。
  - `entry.list_notifications`（`readOnly: true`）：查询铃铛通知（与待办分离）。

### 2. 审查决策卡片并回答待办

在回答前向用户呈现待办标题、阻塞原因、可选项与 Agent 推荐项及理由；得到用户明确意图后再提交：

- **CLI（选择推荐项或提交澄清文本）**：
  ```sh
  # 采用推荐项
  fasrun todo answer <todoId> --adopt-recommended --json

  # 指定选项与补充说明
  fasrun todo answer <todoId> --option <optionId> --answer "<澄清答复>" --json
  ```
- **MCP**：
  - 工具：`entry.answer_todo`（`group: "todo"`，`permission: "work.answer"`，`readOnly: false`，`idempotent: true`）
  - 返回结构 `{ todoId, workId, gateId, title, status, resolvedBy, resolvedChannel, actorDisplay, syncResults }` 与 `fasrun todo answer --json` 字段完全一致。

### 3. 处理三处同步与并发冲突

- 第一条具备权限的有效处理会立即关闭关联关卡，并将结论同步到工作台、飞书与工单/PR。
- 若另一位成员已在其他渠道率先完成处理，后续请求会返回 HTTP `409`（CLI 退出码 `4`，提示「已由他人处理」）。此时应重新拉取 `fasrun todo --json` 或 `fasrun work status <workId> --json`，绝不盲目重试覆盖。

## 安全与权限边界

- 涉及需要人工最终确认的规格批准、合并批准或双人安全策略确认时，不得由 Agent 越权替代；必须返回工作台链接由对应权限角色亲自完成。
- 若处于只读模式（`X-Fasrun-Mcp-Readonly: true` 或 `?readonly=true`），只能调用 `entry.list_todos` 与 `entry.list_notifications`，调用 `entry.answer_todo` 将返回 `403 entry.mcp_readonly_blocked`。
- 遇到字段来源不确定或接口错误码疑问时，调用 MCP `entry.search_docs` 或查阅 `docs/llms.txt`。
