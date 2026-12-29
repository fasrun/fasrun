# Fasrun 弹窗与抽屉

个人工作台和管理控制台共用 `@fasrun/ui`。使用 React 状态控制开关。遮罩、关闭图标、焦点回收、键盘操作、分隔线、圆角和动效由组件处理。页面只提供业务内容和操作。

| 场景 | 组件 | 使用方式 |
| --- | --- | --- |
| 二次确认 | `ConfirmDialog` | 传入 `onConfirm` 和明确的 `confirmLabel`，高风险操作可增加 `word` 输入校验 |
| 编辑、导出、提醒 | `Dialog` | `title`、可选 `subtitle`、正文、`footer`，次操作在左，主操作在右 |
| 统一搜索、工作编辑器 | `Dialog layout="panel"` | 内容自带搜索栏或编辑工具栏，仍传入可访问名称 `title`，保留可见关闭入口 |
| 快捷预览、通知 | `SlideOverDrawer` | `size="preview"` 或 `size="notifications"`，宽 460px，标题操作高 26px |
| 完整详情 | `SlideOverDrawer size="detail"` | 宽度取 1240px 与 94vw 中的较小值，窄屏占满，标题操作高 32px |
| 其他详情与表单 | `SlideOverDrawer` | 可选 `sm`、`md`、`lg`，默认 md，标题操作高 32px |
| 移动导航 | `SlideOverDrawer size="navigation"` | 从左侧打开，宽度取 260px 与 85vw 中的较小值 |

## 共用样式入口

- 在 `packages/ui/src/dialog-styles.ts` 调整弹窗。默认宽 520px，medium 600px，large 780px，wide 最大 960px。正文 14px / 22px，四周 20px，手机 16px。最大高度保留上下空间，长内容在正文区域滚动。常规单行标题栏 47px，标题 18px / 26px、字重 500，关闭控件 30px。底栏单行 51px，操作高 30px、水平内边距 15px、间距 10px。外框及按钮圆角 3px。
- 在 `packages/ui/src/drawer-styles.ts` 调整抽屉。通过 `--fasrun-drawer-action-radius` 统一控制标题操作和关闭按钮圆角，默认 6px。高度由 `--fasrun-drawer-action-size` 和 `--fasrun-drawer-preview-action-size` 控制。同排按钮对齐，图标按钮宽高相等。使用 `actions` 和 `heading` 插槽。带工单编号的复合标题可使用 `customHeader` 与 `.fr-drawer-actions` 定位关闭按钮。
- 主题、字号、品牌色及基础宽度在 `packages/ui/src/tokens.ts` 中维护。样式作用域止于下一层遮罩。业务样式不覆盖公共组件的外框、关闭按钮、遮罩和底栏尺寸。含裁剪或定位容器的页面可通过 `OverlayPortal` 将弹层挂到主题根。
- 面板内有多页签时，使用 `SlideOverDrawer layout="panel"`。将 `.drawer-tabs`、可滚动的 `.drawer-body` 和 `.drawer-footer` 作为直接子项。普通表单使用默认布局。
- 全局搜索和高级搜索共用 `RecentSearchTags`。保留个人历史顺序，忽略空白和重复关键词，28px 高标签间距 8px，超长词以省略号和悬停提示展示。点选回填，命令面板可按 ↑ ↓ 和 Enter。

## 交互与回归

1. 打开后聚焦弹层或 `data-initial-focus` 指定的控件。用 Tab 和 Shift+Tab 在当前层移动。关闭后恢复触发元素焦点。
2. 关闭按钮、点击遮罩和 Escape 共用 `onClose`。输入法组词期间忽略 Escape。保存时传入 `closeDisabled` 并禁用相应业务按钮。未保存变更由业务在 `onClose` 处理。
3. 嵌套确认只关闭当前层。检查亮暗主题、长标题、窄屏换行、滚动到底可操作、关闭后能继续编辑。尊重系统减弱动态效果设置。
4. ESLint 阻止新增原生 `<dialog>`、`showModal()`、浏览器提示框及业务层手写模态容器。非模态浮层如菜单、下拉选择器和气泡提示沿用各自组件。

## 设计参考与测量口径

2026-12-29，macOS Chrome，单位为 CSS px。[ONES 项目首页](https://ones.cn/project/#/home/project) 本次访问跳转至登录页。通用弹窗数据为在该站加载的组件样式下构造对应结构后读取的计算样式。登录态全局搜索的数据沿用此前 1440 × 873 视口下的实测。没有在业务系统里执行提交或删除操作。

| ONES 样本 | 测量结果 |
| --- | --- |
| 遮罩、容器 | rgba(45,45,46,0.5)，3px 圆角，最大高度 100vh 减 40px |
| 阴影 | 0 20px 32px -8px 黑灰色 15%，叠加 0 0 1px 黑灰色 30% |
| 标题区 | 高 47px，内边距 10px 50px 10px 20px，标题 18px / 26px、字重 500 |
| 正文 | 20px 内边距，14px / 22px、字重 400 |
| 操作区 | 高 51px，内边距 10px 20px，按钮高 30px、间距 10px，次按钮 400、主按钮 500 |
| 搜索弹窗 | 780 × 793px，正文高 750px，底栏高 43px |

Fasrun 采用上述通用弹窗尺寸，保留本产品的品牌色、暗色主题、抽屉按钮和移动端适配。搜索框所在弹窗按内容高度展开。最近搜索标签是 Fasrun 的交互调整。
