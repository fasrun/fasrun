# Mode D · 验证与裁决

在仓库根目录使用 Node 24 和 pnpm 12。先运行 `node skills/fasrun-ui-guard/scripts/audit.mjs --tier d1 --target worktree --json`。也可使用 `pnpm ui-guard:audit`。省略 `--json` 输出 Markdown。`--strict` 对本次扫描的 CSS 不采用历史隔离额度。审计本身不挂全仓强制 CI。无条件保留用户工作树和索引，禁止 checkout、reset、stash。只在可信仓库运行项目命令。

## Git 与目标选择

显式 `--base <ref>` 不可解析直接 BLOCKED。其次使用 GITHUB_BASE_REF、仓库 Git 配置 fasrun.uiGuardBase、origin/HEAD、origin/main。禁止以当前功能分支的同名 upstream 自比。验证基线与 HEAD 存在共同祖先，输出 baseRef、baseSha、mergeBaseSha、headSha。无基线、无共同祖先或存在 U 冲突都返回 2。无法解析的状态返回 3。

`--target worktree|index|head|all` 通过四路 NUL 分隔清单发现分支提交、暂存、未暂存、未跟踪路径。使用合并基点作为对照。删除记录影响范围，移动与复制跟踪双路径，符号链接只读链接文本且不得越界。

| target | 裁决内容 |
| --- | --- |
| worktree | 默认。提交、暂存及本地修改叠加后的最终磁盘状态，含未跟踪文件 |
| index | 提交与暂存叠加，读取索引对象，不用工作区修复抵消 |
| head | 仅已提交树，不用暂存或工作区修复抵消 |
| all | 三个快照各自升档并独立裁决，汇总最高优先级 |

其他快照只附静态诊断，不影响退出码。项目检查需要其他快照时，在临时目录从 Git 对象还原并离线安装锁定依赖，不能用本地工作区结果代替。缺工具、依赖或浏览器须说明 BLOCKED。并行变更导致证据失效时重新采集。

## D3 ⊃ D2 ⊃ D1

`effectiveTier = max(requestedTier, detectedMinimumTier, ciMinimumTier)`。CI 默认最低 D3，可由调用环境显式指定 UI_GUARD_CI_MIN_TIER。触及共享实现至少 D2。L1/L2 令牌、治理入口、审计脚本、验证协议、工具、棘轮、ESLint 配置、工作流与 Fasfile 至少 D3。自动升档不扩大代码修改权限。

- D1 逐快照验证路径安全、CSS 分层、Selector Isolation、隔离增量、设计 Token 约束及目标源码 ESLint 设计规则。只对有证据的检查给出 PASS。
- D2 包含全部 D1。执行 `node packages/ui/scripts/sync-tokens.mjs --check`、`pnpm check:design-tokens`、`pnpm lint:styles`、`pnpm check:css-isolation`、目标 ESLint、`pnpm typecheck`、`pnpm format:check`、UI 单测。按改动补跑受影响包用例，真实浏览器核验 L3 颜色。
- D3 显式包含全部 D2/D1，包括 `pnpm lint:styles`。ESLint 升为全仓 `pnpm lint`，运行 `pnpm build`、`pnpm check:css-isolation --built`、UI 与前端插件、宿主和门禁单测、`pnpm test:visual-regression`。构建失败时禁止拿旧 CSS 验收。

## ERROR > FAIL > BLOCKED > PASS

按此优先级聚合，不能对数值取最大值。PASS 为 0，真实检查 FAIL 为 1，缺少必需证据 BLOCKED 为 2，工具或协议 ERROR 为 3。必选项不得 NOT_RUN，等级外项为 NOT_REQUIRED。归因只解释证据，PRE_EXISTING 与 UNKNOWN 不覆盖 FAIL。仅有基线失败且当前通过才计 RESOLVED。报告标明未执行 CLI 的原因与空退出码。
