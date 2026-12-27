# 设计：SF-12 补全 tools/scripts 中 Fasfile 扩展字段校验并明确 protected_paths 归档例外

## 方案

### D-1 对齐 tools/scripts/src/repo-config.ts 的 Fasfile 顶层字段与基础结构校验
对应需求：R-platform-017
做法：
- **顶层字段白名单对齐**（`tools/scripts/src/repo-config.ts`）：
  - 在 `KNOWN_KEYS.Fasfile` 中保留既有字段（`version`、`principles`、`stack`、`quality_gates`、`protected_paths`、`high_risk_paths`、`agent`），并补齐与 `plugins/spec/spec-common/src/fasfile.ts`（`FasfileSchema`）一致的扩展顶层字段：`review_rules`、`pre_confirm_domains`、`forbidden_paths`、`security_overrides`、`spec_first`、`spec_validate`、`autoRepairOnCiFailure`、`maxCiRepairAttempts`、`commitPolicy`。
  - 保持 `record.version !== SUPPORTED_VERSION`（非 `1`）与未知顶层字段的错误输出格式不变，确保向后兼容既有测试 `TC-PLATFORM-052`。
- **`review_rules` 基础结构校验**：
  - 当 `Fasfile` 中声明 `review_rules`（不为 `undefined`）时：
    - 校验其必须为数组（`Array.isArray`），否则记录错误 `Fasfile: review_rules must be an array`；
    - 遍历每一项（下标 `i`）：必须为非 null、非数组的普通对象；`domain` 必须为非空字符串（`typeof item.domain === 'string' && item.domain.trim().length > 0`）；`instructions` 必须为非空字符串（`typeof item.instructions === 'string' && item.instructions.trim().length > 0`）；任一项不满足时收集精确指出字段与索引的错误消息。
- **`pre_confirm_domains` 基础结构校验**：
  - 当 `Fasfile` 中声明 `pre_confirm_domains`（不为 `undefined`）时：
    - 校验其必须为数组（`Array.isArray`），否则记录错误 `Fasfile: pre_confirm_domains must be an array`；
    - 遍历每一项（下标 `i`）：必须为非 null、非数组的普通对象；`domain` 必须为非空字符串（`typeof item.domain === 'string' && item.domain.trim().length > 0`）；`confirmers` 必须为数组且至少包含一名非空字符串确认人（每项均为非空字符串且数组长度 >= 1）；任一项不满足时收集精确指出字段与索引的错误消息。
- 零新增第三方依赖：复用 `tools/scripts` 既有的 `yaml` 解析器与纯 TypeScript 守卫函数，避免引入跨包循环依赖。

### D-2 明确 protected_paths 系统归档例外语义与单元测试覆盖
对应需求：R-platform-017
做法：
- **`protected_paths` 归档例外口径**：
  - 在 `R-platform-017` 需求与规格增量中明确声明：`Fasfile` 的 `protected_paths`（例如 `fasrun/changes/archive/`）用于约束已归档内容不得在人工修改或编码阶段被改动；系统归档步骤（如 `fasrun spec archive` 与平台归档流程在合并增量后将变更目录移入 `fasrun/changes/archive/` 并更新归档索引）属于受控系统操作，不受该人工/编码修改禁止条款限制。
- **单元测试补齐**（`tools/scripts/src/repo-config.test.ts`）：
  - 保留并回归验证 `TC-PLATFORM-051` 至 `TC-PLATFORM-056` 全部通过；
  - 新增 `TC-PLATFORM-057`（覆盖 `R-platform-017.S4` 与 `R-platform-017.S5`）：
    - 验证携带合法 `review_rules`、`pre_confirm_domains` 以及 `forbidden_paths`、`security_overrides`、`spec_first`、`spec_validate`、`autoRepairOnCiFailure`、`maxCiRepairAttempts`、`commitPolicy` 的 `Fasfile` 校验返回空错误数组；
    - 验证非法 `review_rules`（非数组、元素非对象、空/缺失 `domain`、空/缺失 `instructions`）与非法 `pre_confirm_domains`（非数组、元素非对象、空/缺失 `domain`、`confirmers` 非数组、空数组或含空字符串）均返回明确错误信息；
    - 验证未知顶层字段与 `version: 2` 继续被拒绝。
