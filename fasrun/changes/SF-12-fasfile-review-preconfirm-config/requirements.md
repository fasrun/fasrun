# SF-12 补全 tools/scripts 中 Fasfile 扩展字段校验并明确 protected_paths 归档例外

## 目标
针对工单 `fasrun/fasrun#17`，使仓库脚本层 `tools/scripts/src/repo-config.ts` 对 `Fasfile` 的顶层字段与基础结构校验与 `plugins/spec/spec-common/src/fasfile.ts` 对齐，支持专门评审规则（`review_rules`）、须事前确认的领域与确认人（`pre_confirm_domains`）及其他已定义的扩展顶层字段，并在规格中明确 `protected_paths` 的归档例外语义（已归档内容不可在人工或编码阶段修改，系统归档步骤不受限制）。

## 范围
- 做：
  - 修订 `R-platform-017`：`tools/scripts/src/repo-config.ts` 的 `Fasfile` 校验规则对齐 `plugins/spec/spec-common/src/fasfile.ts`，允许以下扩展顶层字段：`review_rules`、`pre_confirm_domains`、`forbidden_paths`、`security_overrides`、`spec_first`、`spec_validate`、`autoRepairOnCiFailure`、`maxCiRepairAttempts`、`commitPolicy`；
  - 对 `review_rules`（须为数组，每项须为对象且含非空字符串 `domain` 与非空字符串 `instructions`）和 `pre_confirm_domains`（须为数组，每项须为对象且含非空字符串 `domain` 与至少一名非空确认人的 `confirmers` 数组）增加基础结构校验；
  - 继续拒绝任何未知顶层字段与非 `version: 1` 的配置；
  - 在规格中明确 `protected_paths`（如 `fasrun/changes/archive/`）指已归档内容不可人工或编码阶段修改，系统归档步骤（`fasrun spec archive` 与平台归档流程）不受限制；
  - 在 `tools/scripts/src/repo-config.test.ts` 中补齐对应单元测试，覆盖合法 `review_rules` / `pre_confirm_domains` 通过、非法结构报错以及既有 `TC-PLATFORM-051` 至 `TC-PLATFORM-056` 全部通过。
- 不做：
  - 不修改 `plugins/spec/spec-common/src/fasfile.ts` 的完整 Zod Schema 与安全非放宽逻辑；
  - 本规格 PR 仅修改 `fasrun/changes/SF-12-fasfile-review-preconfirm-config/`，不直接修改 `fasrun/specs/` 与实现代码。

## 用户场景

### US-1 仓库配置校验支持 Fasfile 扩展字段与基础结构检查（P1）
作为维护仓库配置的开发者，我要 `tools/scripts/src/repo-config.ts` 认可与 `spec-common` 一致的 `Fasfile` 扩展顶层字段并对 `review_rules` 与 `pre_confirm_domains` 执行基础结构校验，以便仓库可以在 `Fasfile` 中声明专门评审规则与须事前确认领域而不被仓库脚本误拦，同时及时发现字段结构错误。
独立验证：包含合法 `review_rules`、`pre_confirm_domains` 及其他已对齐扩展字段的 `Fasfile` 通过 `validateRepoConfig` 校验；`review_rules` 缺少非空 `domain`/`instructions` 或 `pre_confirm_domains` 缺少非空 `domain`/至少一名非空 `confirmers` 时返回明确错误；未知顶层字段与 `version !== 1` 仍被拒绝。
实现它的需求条目：R-platform-017

### US-2 明确 protected_paths 归档例外约束（P1）
作为执行规格归档的开发者与平台流程，我要规格明确 `protected_paths` 仅禁止人工或编码阶段修改已归档内容、系统归档步骤不受限制，以便归档流程与约束口径一致。
独立验证：`R-platform-017` 需求正文与场景明确说明 `protected_paths` 对已归档内容的保护范围及系统归档步骤例外。
实现它的需求条目：R-platform-017

## 成功标准
- `tools/scripts/src/repo-config.ts` 支持与 `plugins/spec/spec-common/src/fasfile.ts` 对齐的全部 `Fasfile` 顶层字段，并对 `review_rules` 与 `pre_confirm_domains` 实施基础结构校验，继续拒绝未知顶层字段与非 `version: 1`。
- `tools/scripts/src/repo-config.test.ts` 覆盖合法与非法 `review_rules` / `pre_confirm_domains` 用例，且既有 `TC-PLATFORM-051` 至 `TC-PLATFORM-056` 全部通过。
- `fasrun/changes/SF-12-fasfile-review-preconfirm-config/` 通过 `fasrun spec validate fasrun/`。

## 待澄清
