---
name: fasrun-spec
description: Author, validate, review, check drift, and archive spec-first change directories in 帆驭 (Fasrun) using `fasrun spec validate`, `fasrun spec archive`, and MCP `/api/entry/v1/mcp/spec`. Use whenever drafting requirements, design, or tasks specs, resolving spec drift findings, or archiving completed work.
license: AGPL-3.0-only
metadata:
  version: "0.4.0"
  author: Fasrun
  category: spec-workflow
---

# Fasrun Spec — 编写与评审规格

帆驭 (Fasrun) 严格执行「先规格后代码」纪律：没有已合并的任务层规格，就没有代码 PR。本技能规范变更目录结构、编号约定、校验门禁、漂移核对与归档步骤。

## 变更目录与编号规范

1. 每项工作在 `fasrun/changes/<工作编号>-<简述>/` 下依次推进三层规格 PR：
   - **需求层**：`meta.yaml`、`requirements.md`（必须保留 `## 目标`、`## 范围`、`## 用户场景`、`## 成功标准`、`## 待澄清`）及 `specs/<能力>/spec.md` 增量。
   - **设计层**：`design.md`（含 `D-<序号>` 方案、接口与数据变化、影响范围、风险与回退、对照根目录 `Fasfile` 的长期约束检查）。
   - **任务层**：`tasks.md`（`T<三位序号>`，每个任务绑定需求/设计条目、修改范围与 `TC-*` 用例编号）。
2. 固定编号约定（合入现行规格后永不修改或复用）：
   - 需求条目：`R-<能力>-<三位序号>`
   - 场景：`<需求条目>.S<序号>`
   - 用户场景：`US-<序号>`
   - 设计条目：`D-<序号>`
   - 任务：`T<三位序号>`

## 校验、漂移核对与归档命令

### 1. 提交规格 PR 前强制自检

```sh
fasrun spec validate fasrun/ --json
```

要求退出码为 `0`，且 `requirements.md` 中的 `## 待澄清` 为空；定制规格模板只允许新增章节，严禁删除自检必需章节。

### 2. 查询规格层与三类漂移

- **MCP（端点 `POST /api/entry/v1/mcp/spec`）**：
  - `spec.get_spec_layer`（`readOnly: true`）：读取规格层内容；未批准草稿自动携带 `trust: "untrusted"` 标签。
  - `spec.list_drifts`（`readOnly: true`）：查看三类来源漂移（缺失测试追溯 `missing_test_trace`、绕过变更目录修改能力路径 `untracked_spec_change`、定期核对 `periodic_agent_audit`）。
- 发现漂移后，必须经人确认再发起修正工作，绝不自动改写现行规格或代码。

### 3. 人工评审批准边界

- 调用 `spec.approve_spec_layer` 时，MCP 严禁直接批准规格层，只会返回 `{ status: "input_required", requiresHumanConfirmation: true, workbenchUrl }`。
- 需求层与 `fasrun/specs/` 修改由需求评审人（CODEOWNERS）批准合并；设计层、任务层与代码 PR 由设计/代码评审人批准合并。Agent 绝不批准或合并 PR。

### 4. 交付后归档

全部任务合并完成后执行：

```sh
fasrun spec archive <change-id> --json
fasrun spec validate fasrun/ --json
```

确认规格增量已合并进 `fasrun/specs/` 且变更目录移入 `fasrun/changes/archive/`。
