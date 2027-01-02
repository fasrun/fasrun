---
name: fasrun-ui-guard
description: 在 Fasrun 仓库开发、迁移或评审前端页面、插件 UI、共享组件、主题与样式门禁时使用。按改动边界选择模式，验证 Git 目标快照并报告污染增量。纯后端任务无需加载。
metadata:
  version: "1.1.1"
---

# Fasrun UI Guard

先确认用户目标、目标快照和可修改范围。检查工作树、暂存区及未跟踪文件，分清用户已有变更和本次变更。以仓库根目录运行命令。

## Authority Hierarchy

| 优先级 | 权威依据 | 用途 |
| --- | --- | --- |
| 1 | `packages/ui/src/index.ts`、`packages/ui/src/patterns/index.ts` | 公开导出 |
| 2 | `packages/ui/src/**` | 实际类型、行为、可访问性与组件测试 |
| 3 | `packages/ui/src/token-source.ts` | 令牌定义与主题配对 |
| 4 | `/specimen` | 交互和状态样例 |
| 5 | `docs/design-system-and-plugin-ui-contract.md` | 工程接入约定 |
| 6 | 机器门禁 | 可执行最低要求 |

冲突时按上表核实并记录证据。来源优先级不授权绕过机器失败。查入口与弃用项时读 [component-contract](references/component-contract.md)。

## Scope & Authorization

已明确授权且影响范围未扩大时不得重复询问。所有模式均保护并行工作区，禁止覆盖他人修改、清空暂存或借验证扩大修改权限。

| 事项 | 授权边界 |
| --- | --- |
| 读源码、Git 快照与审计 | 在任务范围内直接执行，纯审计不写业务源码 |
| 单页与局部样式 | 在指定页面内等价调整，保留文案、路由、交互与定位器 |
| 共享实现 | 明确涉及该组件才可改，核对消费面 |
| 共享 API 或新原语 | 先证明能力缺口，未授权则等待确认 |
| 主题、令牌、全局层序 | 需明确授权系统级影响，不能为单页改全局 |
| 多包收敛、删除旧 API、门禁调整 | 限授权清单，禁止放宽账本 |
| 并行修改与冲突 | 保留原变更，只合并可分离部分，冲突未解则 BLOCKED |
| 提交、推送与外部操作 | 严守用户已授范围，仅纳入本次文件或片段 |

## Mode routing

- Mode A 单页、插件局部样式，加载 [mode-a-page.md](references/mode-a-page.md)。
- Mode B 组件或主题，加载 [mode-b-component.md](references/mode-b-component.md)。
- Mode C 系列迁移与治理收敛，必须显式请求 D3，加载 [mode-c-convergence.md](references/mode-c-convergence.md)。涉及共享组件 API 扩展时必须额外加载 [mode-b-component.md](references/mode-b-component.md)。
- Mode D 只读审计与交付验证，加载 [mode-d-verification.md](references/mode-d-verification.md)。

所有涉及代码修改的 Mode A/B/C 交付前必须加载 `references/mode-d-verification.md` 并执行实际等级的全部检查。验收时另读 [acceptance-tests.md](references/acceptance-tests.md)。

## Failure Handling

先留存失败命令、快照、证据与退出码。权限不足暂停相应写入，环境缺失报告 BLOCKED，工具异常报告 ERROR。只在已授权范围内修复，重跑原失败项及受影响的后续检查。禁止降档、改账本掩盖、删除断言或把跳过写成通过。

同一检查有可比证据时，新增为 NEW、前后均有为 PRE_EXISTING、基线失败且当前通过为 RESOLVED。缺证据为 UNKNOWN。归因不得掩盖真实 FAIL，诊断快照不得污染目标退出码。

## UI Guard 执行报告

使用下列原子字段。无证据的计数填 UNKNOWN，状态与归因分开。命令未运行时说明原因并写 `exitCode: null`。

```text
Mode <A|B|C|D>
target <worktree|index|head|all>
Agent Task Status <状态> / Audit CLI Status <状态>
请求/实际验证等级 <请求> / <实际>
Git 基线 baseRef=<ref> baseSha=<sha> mergeBaseSha=<sha> headSha=<sha>
扫描文件数 <实测> / 新增违规数 <实测> / UNKNOWN 归因数 <实测>
新增私造组件 <实测或 UNKNOWN> / CSS 污染增量 <实测或 UNKNOWN>
NEW <数量> / PRE_EXISTING <数量> / RESOLVED <数量> / UNKNOWN <数量>
Token 同步 <结果与证据>
设计 Token 检查 <结果与证据>
样式门禁 <结果与证据>
CSS 隔离审计 <结果与证据>
ESLint <结果与证据>
Typecheck <结果与证据>
Format <结果与证据>
Unit Test <结果与证据>
Production Build <结果与证据>
CSS Bundle Scan <结果与证据>
Visual Regression <结果与证据>
最终退出码 <exitCode>
```
