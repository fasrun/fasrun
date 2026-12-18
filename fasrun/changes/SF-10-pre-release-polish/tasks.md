# 任务：SF-10 M5.5 发布前体验打磨与缺陷修复

每个任务一个分支 `feat/SF-10-T<nnn>-<简述>`、一个代码 PR，PR 标题以「SF-10 T<nnn>」开头，并在本任务 PR 中勾选对应的 `- [x] T<nnn>` 进度项。本里程碑采用**总工单 #206 评论收集 + 分波次滚动修复**机制：Wave 1 由 `T001` 一次性闭环交付；后续波次按需通过单次多层级规格修订 PR 在归档任务前追加 `T00x` 与需求/设计增量，全部波次完成后再执行收尾归档任务。

- [x] T001 [P] Wave 1：App Shell 全局框架与微交互原型对齐（`@fasrun/ui` 令牌与五类原语、`@fasrun/frontend-plugin-api` / `@fasrun/frontend-app` 语义分组与可折叠侧栏、`@fasrun/plugin-identity-web` 工作空间卡片与顶栏三态头像、`FASRUN-PORTAL-WEB` 56px 通栏顶栏 / 240px↔64px 侧栏 / 4 类 420px 右侧抽屉 / 全局快捷键与安全弹窗 / 管理台 32px 实时状态栏）及 `TC-UI-010` + Headless Chrome 实机截图验收 — 对应 R-entry-011、R-entry-006、R-entry-009、R-entry-010、R-platform-019、D-1、D-2、D-3、D-4；修改范围 packages/ui/、packages/frontend-plugin-api/、packages/frontend-app/、plugins/identity/、plugins/entry/、plugins/governance/、apps/fasrun-portal-web/；用例 TC-UI-010（R-entry-011.S1、R-entry-011.S2，验证设计令牌与双主题高对比、56px 顶栏品牌同步伸缩、240px↔64px 可折叠侧栏与 Tooltip、工作空间切换卡片与面包屑范围浮层、静态语义分组与左侧激活条、健康胶囊一键自检与 Toast 异步流转/悬停暂停/撤销、主操作分体下拉、顶栏唯一头像与三态 presence 切换、推入式系统横幅、4 类互斥 420px 右侧抽屉、全局快捷键与 ESC 分层关闭、未保存草稿拦截与高危词确认弹窗、个人工作台两行无底栏与管理控制台 32px 实时状态栏及明细浮层/刷新、既有 `TC-UI-003`–`TC-UI-009` 全绿兼容、浅色/深色与移动端 `axe-core` 零 serious/critical，且 PR 附带本地 Headless Chrome 对照截图）
- [ ] T002 收尾：归档 SF-10 — 对应 R-spec-004、D-4；依赖 T001；修改范围 fasrun/；用例 无新增（完成标准：M5.5 全部波次问题闭环且 `fasrun spec validate fasrun/` 通过，能力域规格增量合并进 `fasrun/specs/`，变更目录移入 `fasrun/changes/archive/`，归档设计索引落盘，并关闭总工单 #206）

## 说明

- 各任务的代码 PR 均需同步更新本文件（`fasrun/changes/SF-10-pre-release-polish/tasks.md`）勾选自身任务进度项，并在修改 `packages/` 或 `plugins/` 时附带 `.changeset/` 变更说明。
- 界面任务（`T001`）严格对齐用户提供的两份高保真 HTML 原型（个人工作台与管理控制台）与「星河科技」固定数据集，保留 `Fasrun 帆驭` 品牌规范、服务端 RBAC 角色可见性边界与个人订阅零金额红线，在 PR 中附带本地 Headless Chrome 实机渲染截图（推送至 `assets/pr-screenshots` 分支并在 PR 正文内嵌展示）并确保浅色/深色 `axe-core` 零严重/危急违规。
- 本波次零新增外部 npm 依赖，不改动后端数据库表结构、迁移或公开 HTTP/MCP 契约；自动化测试不触及真实外部系统。
- 审批分工：`T001` 及后续波次代码 PR 由 `zjh1978` 评审批准并合并；最终归档任务会修改 `fasrun/specs/` 并移动 `requirements.md`，按 `CODEOWNERS` 由 `@PontusAI` 放行批准并合并。
