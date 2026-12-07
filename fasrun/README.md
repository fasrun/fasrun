# Fasrun 规格目录约定

本目录存放 Fasrun 单仓的现行规格与变更目录（技术方案 2.11，SF-1 D-11）。

## 目录结构

- `config.yaml`：规格自检配置，声明任务修改范围允许的路径（`allowedPaths`）。
- `specs/<能力>/spec.md`：各能力的现行规格。标题为 `# <能力>`，后接说明与 `## Requirements` 分区（允许暂无条目）。
- `changes/<工作编号>-<简述>/`：进行中的变更目录，包含 `meta.yaml`、`requirements.md`、规格增量 `specs/<能力>/spec.md`，较大工作依次增加 `design.md` 与 `tasks.md`。
- `changes/archive/<日期>-<工作编号>-<简述>/`：已归档的变更目录。归档目录只检查格式，不检查覆盖。

## 编号格式

| 对象 | 格式 | 示例 |
| --- | --- | --- |
| 需求条目 | `R-<能力>-<三位序号>` | `R-platform-001` |
| 场景 | `<需求条目>.S<序号>` | `R-platform-001.S1` |
| 用户场景 | `US-<序号>` | `US-1` |
| 设计条目 | `D-<序号>` | `D-1` |
| 任务 | `T<三位序号>` | `T001` |

## 规格增量写法

规格增量（`specs/<能力>/spec.md`）按以下分区书写：

- `## ADDED Requirements`：新增需求，每条写 `### Requirement: <编号> <标题>`、说明正文与至少一个 `#### Scenario: <编号>.S<序号> <标题>`。
- `## MODIFIED Requirements`：修改需求，写出修改后的完整说明与至少一个场景，且编号必须在现行规格中存在。
- `## REMOVED Requirements`：删除需求，每条需求下写明 `原因：…` 与 `迁移：…` 两行。
- `## RENAMED Requirements`：改名需求，每项成对书写：
  - `- FROM: R-<能力>-<三位序号> <旧名称>`
  - `- TO: R-<能力>-<三位序号> <新名称>`

## 任务行写法

`tasks.md` 中的每条任务使用勾选列表书写，`—` 之后以 `；` 分段，各段分别以 `对应`、`依赖`、`修改范围`、`用例` 开头：

```markdown
- [ ] T001 [P] 任务标题 — 对应 R-platform-001、D-1；依赖 T000；修改范围 packages/contracts-core/；用例 TC-PLATFORM-001（R-platform-001.S1）
```

## 自检

提交规格 PR 前运行 `fasrun spec validate fasrun/`（或运行 `fasrun check` 同时校验 `fasrun.yaml` 与 `Fasfile`）。需求层的 `## 待澄清` 必须为空。
