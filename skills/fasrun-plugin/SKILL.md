---
name: fasrun-plugin
description: Scaffold and develop 帆驭 (Fasrun) domain plugins (`fasrun plugin new`) adhering to 4-layer backend architecture, cross-plugin dependency boundaries, forward-only RLS migrations, RBAC/MCP declarations, and local verification gates. Use when creating or extending packages under `plugins/`.
license: AGPL-3.0-only
metadata:
  version: "0.4.0"
  author: Fasrun
  category: plugin-development
---

# Fasrun Plugin — 开发插件

帆驭 (Fasrun) 采用插件化多宿主架构。本技能指导开发者与编码 Agent 按仓库工程纪律脚手架化并实现新插件或扩展既有能力域插件。

## 前端 UI 治理

涉及页面、插件 UI、共享组件或样式审计时，先读取 `skills/fasrun-ui-guard/SKILL.md`。
按该单源入口选择模式与验证等级，交付时附执行报告。

## 1. 脚手架建包与命名许可规范

使用官方 CLI 生成标准包骨架（无副作用前先校验名称、角色与宿主）：

```sh
fasrun plugin new <plugin-name> --role <common|node|backend|web|backend-module-...> --json
```

- 包名规范：`@fasrun/plugin-<插件>-<角色>`，平台基础包 `@fasrun/<基础包>`。
- 许可证红线：
  - `-common`、`-node`、`ui`、`frontend-plugin-api`、`test-utils`：`Apache-2.0`
  - `-backend`、`-backend-module-*`、`-web` 与宿主应用：`AGPL-3.0-only`
- 目录与文件全小写连字符分隔；类型/类/React 组件大驼峰；函数/变量小驼峰；常量全大写下划线。

## 2. 四层架构与依赖方向红线

- 插件之间**只能**依赖对方的 `-common`、`-node` 或 `-react` 包；`-backend` 与 `-web` 包只能由宿主（`fasrun-core-svc`、`fasrun-connect-svc`、`fasrun-portal-web`）装配。ESLint 会强制拦截违规导入。
- 后端插件严格分四层：
  1. `common/`：插件内部共享辅助。
  2. `infrastructure/`：Drizzle schema 与 SQL 仓储；**数据库行类型严禁泄露到 `infrastructure` 之外**。
  3. `application/`：业务服务、HTTP 路由与 MCP 工具；对外仅返回 `-common` 契约类型。
  4. `starter/`：仅负责插件注册与依赖装配，不含业务逻辑。
- 严禁让 `fasrun-portal-web`、`fasrun-connect-svc` 或 `fasrun-node-svc` 直连数据库。

## 3. 数据库迁移、权限声明与 MCP 风险属性

- 每个后端插件只读写自己同名 PostgreSQL schema 中的表；跨插件仅以标识引用，不建外键；迁移只向前。
- 每张组织表必须带标准主键/审计列、`idCheck` 约束、`ENABLE + FORCE ROW LEVEL SECURITY` 及全表全列 `COMMENT`，并通过 `pnpm migration-check`。
- 每条业务 HTTP 路由（`/api/<插件>/v1/<资源复数>`）必须声明 `config.fasrunAuth`（含 `permission` 与 `risk`），错误返回 RFC 9457 Problem Details。
- 每个 MCP 工具（`<插件>.<动词>_<名词>`）必须声明非空非 `public` 权限点与完整 `risk`（`readOnly`、`destructive`、`idempotent`），管理类工具只能归入 `admin` 组。

## 4. 变更说明与推送前本地检查

修改 `packages/` 或 `plugins/` 时附带 `.changeset/` 变更说明，测试文件与源码同目录（`*.test.ts`）并在测试名标注 `TC-*` 用例编号。推送前以 `set -euo pipefail` 依次执行全绿检查：

```sh
set -euo pipefail
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm format
pnpm test --force --continue
pnpm migration-check
gitleaks git --redact .
```
