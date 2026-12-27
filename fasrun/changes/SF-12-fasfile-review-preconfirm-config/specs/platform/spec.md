## MODIFIED Requirements

### Requirement: R-platform-017 仓库配置与 Fasfile
单仓根目录必须有 fasrun.yaml 与 Fasfile，并在 .gitignore 中忽略 fasrun.local.yaml。fasrun.yaml 必须声明 version 与规格根目录 fasrun/。Fasfile 必须使用 YAML，顶层声明 version: 1，并写明单仓现行的约束：Node.js 24、pnpm 12、TypeScript 6.0、ESLint 10.13、Vitest 4.1.12；质量门槛与测试方案 3.1 一致（合并前必须通过的检查；application 层行覆盖率不低于 80%；校验器、条件表达式、权限规则与可信度传递的分支覆盖率不低于 90%）；高风险路径为 .github/、fasrun/specs/、数据库迁移与依赖清单。`protected_paths`（如 `fasrun/changes/archive/`）指已归档内容不可人工或编码阶段修改，系统归档步骤（`fasrun spec archive` 与平台归档流程）不受限制。仓库脚本层的 `Fasfile` 校验规则（`tools/scripts/src/repo-config.ts`）必须与 `@fasrun/plugin-spec-common` 的 `Fasfile` 顶层字段对齐，支持 `version`、`principles`、`stack`、`quality_gates`、`protected_paths`、`high_risk_paths`、`agent`、`review_rules`（专门评审规则）、`pre_confirm_domains`（须事前确认的领域与确认人）、`forbidden_paths`、`security_overrides`、`spec_first`、`spec_validate`、`autoRepairOnCiFailure`、`maxCiRepairAttempts`、`commitPolicy`；并对 `review_rules`（数组，每项须含非空 `domain` 与非空 `instructions`）和 `pre_confirm_domains`（数组，每项须含非空 `domain` 与至少一名非空确认人的 `confirmers` 数组）实施基础结构校验；version 不为 1 或出现未知顶层字段时校验不通过。
#### Scenario: R-platform-017.S1 单仓的两份文件通过最小 schema
- GIVEN 单仓根目录的 fasrun.yaml 与 Fasfile
- WHEN 按本阶段的 schema 校验两份文件
- THEN 都通过；fasrun.yaml 的规格根目录为 fasrun/；Fasfile 的高风险路径包含 .github/ 与 fasrun/specs/
#### Scenario: R-platform-017.S2 未知顶层字段与错误版本被拒绝
- GIVEN 一份含未知顶层字段的 Fasfile，以及一份 version 为 2 的 Fasfile
- WHEN 按本阶段的 schema 校验
- THEN 两份都不通过，错误中指明字段名或版本
#### Scenario: R-platform-017.S3 本地覆盖文件不进仓库
- GIVEN 根目录有一份 fasrun.local.yaml
- WHEN 查看 git 的忽略规则
- THEN 该文件被忽略
#### Scenario: R-platform-017.S4 合法扩展顶层字段通过校验且明确 protected_paths 归档例外
- GIVEN 一份声明 `version: 1`、包含合法 `review_rules`（每项含非空 `domain` 与 `instructions`）、合法 `pre_confirm_domains`（每项含非空 `domain` 与至少一名非空 `confirmers`）以及 `forbidden_paths`、`security_overrides`、`spec_first`、`spec_validate`、`autoRepairOnCiFailure`、`maxCiRepairAttempts`、`commitPolicy` 与 `protected_paths` 的 Fasfile
- WHEN 运行 `tools/scripts/src/repo-config.ts` 的 `validateRepoConfig` 校验
- THEN 校验通过且无错误；规格口径明确 `protected_paths` 仅禁止人工或编码阶段修改已归档内容，系统归档步骤不受限制
#### Scenario: R-platform-017.S5 非法 review_rules 或 pre_confirm_domains 结构被拒绝
- GIVEN 包含非法 `review_rules`（非数组、缺少或为空的 `domain` / `instructions`）或非法 `pre_confirm_domains`（非数组、缺少或为空的 `domain`、`confirmers` 缺失或为空数组或含空字符串）的 Fasfile
- WHEN 运行 `tools/scripts/src/repo-config.ts` 的 `validateRepoConfig` 校验
- THEN 校验失败，错误中指明具体字段与违规原因
