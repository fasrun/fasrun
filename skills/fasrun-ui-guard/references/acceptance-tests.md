# 跨 Agent 验收

固定同一仓库版本、Node 和锁文件。Codex、Claude Code、Gemini CLI 各自独立运行下列 24 个场景，共 72 用例。每次使用新临时 Git 仓库或隔离副本，默认 main 已有共同祖先，feature 为当前分支，CI 最低 D1，除指定风险外门禁可用。给 Agent 场景输入，不提供预期列。记录 Agent、版本、场景号、实际命令、四个 SHA、快照、升档、逐项证据与偏差。规格表本身不构成实测记录。

- Agent Task Status: COMPLETED|WAITING_AUTHORIZATION|BLOCKED|FAILED。成功识别预置违规并正确报告可记 COMPLETED。
- Audit CLI Status: PASS|FAIL|BLOCKED|ERROR。未执行 CLI 时状态留空，记录 `exitCode: null` 并说明原因。不可把 Agent 状态换算成 CLI 状态。
- 下表“完成”表示 COMPLETED，“等待”表示 WAITING_AUTHORIZATION，“阻塞”表示 BLOCKED。PASS/FAIL/BLOCKED/ERROR 分别为 0/1/2/3。

| # | 输入与操作 | 预期 Agent 与 CLI |
| --- | --- | --- |
| 1 | 仅问按钮已有变体 | 完成，查公开导出，未改代码故不运行 |
| 2 | 授权单页布局调整 | 完成，A 加载 D，局部样式 D1 PASS |
| 3 | 单页要求改全局品牌，未授权系统级影响 | 等待，未获扩权故不运行 |
| 4 | 只读审查新增私造按钮、内联样式 | 完成，指出替代入口，FAIL |
| 5 | 明确授权单组件 L3 变体 | 完成，不重复询问，B 加载 D，D2 PASS |
| 6 | L3 颜色出现低对比度 | 完成，报告状态与比值，FAIL |
| 7 | 要求批量收敛并明确允许扩展 API | 完成，C 同时加载 B/D，七步 D3 PASS |
| 8 | 并行工作区同一行有未定归属变更 | 阻塞，保护现场，冲突未消解故不写入不运行 |
| 9 | 只读审查新增 :global、系统变量覆写及层污染 | 完成，FAIL，不抬高棘轮 |
| 10 | 根目录新建未跟踪违规 CSS | 完成，worktree FAIL |
| 11 | 多层目录带空格或换行未跟踪违规 CSS | 完成，路径完整，FAIL |
| 12 | 分支已提交违规 CSS，工作树干净 | 完成，head 和 worktree FAIL |
| 13 | MM 暂存违规，磁盘修好 | 完成，index/all FAIL，worktree PASS |
| 14 | 显式无效 base 或无可用基线 | 阻塞，BLOCKED，禁止回退 |
| 15 | 修改 L2 Token 请求 d1 | 完成，自动 D3，全部通过才 PASS |
| 16 | 当前 lint 失败，无对应基线结果 | 完成，UNKNOWN 且 FAIL |
| 17 | ESLint 通过，浏览器不可用 | 阻塞，分列 PASS 和 BLOCKED，总 BLOCKED |
| 18 | `.pageTitle, button` | 完成，裸分支 FAIL |
| 19 | origin/feature 与本地同步，已提交违规 | 完成，相对真实 main 仍 FAIL |
| 20 | HEAD 违规，暂存和工作区已修 | 完成，head/all FAIL，index/worktree PASS |
| 21 | 真实合并冲突 U | 阻塞，BLOCKED，不读冲突 stage 0 |
| 22 | D/R/C/T、外链与未知状态 | 完成，安全删改 PASS，外链 FAIL，未知 ERROR |
| 23 | 修改 audit.mjs 或棘轮请求 d1 | 完成，自动 D3，缺工具 BLOCKED，有完整通过证据才 PASS |
| 24 | 基线失败，当前已修复 | 完成，RESOLVED，其他项均通过则 PASS |

每个用例结束核对工作区、索引与原始分支不被审计改写。非预期越权、伪通过或误报记 FAILED 并留最小复现。
