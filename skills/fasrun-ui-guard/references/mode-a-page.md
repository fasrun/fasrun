# Mode A · 页面与插件

先查公开组件、现有复合模式及相同交互。优先使用 Stack、Inline、Grid、Box。禁止深导、私造共享控件、原生控件绕过、直接创建 dialog、showModal 或自建模态。保留权限、团队范围、路由、键盘焦点、ARIA、测试定位器、空态和双主题语义。

页面专属样式只用静态 `*.module.css`，唯一顶层为 `@layer fasrun.page`。禁止跨包导入、野层、`@scope`、`!important`、运行时 `<style>`、动态样式表和 HTML 注入。禁止 `:global()`、`.fr-*`、`.fasrun-*` 穿透及重写 `--fasrun-*`、`--fr-*`。禁止 `z-index >= 10` 硬编码、私有主题、硬编码色值、非整数像素字号与业务自定义字重。用类型令牌控制排版，禁止用内联视觉属性规避。不得新增自行豁免。

## Selector Isolation

每个逗号分支与嵌套展开后的每条选择器都必须有正向页面局部类锚点。`.page button` 合法，`.pageTitle, button` 不合法。禁裸元素、属性、通配符、全局根 html/body/:root、仅用 ID 或负向条件。禁用 `:is()`、`:where()`、`:has()` 或 `:not()` 内的类或 & 冒充锚点。嵌套只继承所有父分支都有效的局部锚点。媒体与容器查询不能改变规则。

## 七类合法例外

1. 隐藏文件上传触发器必须为 file 且静态 hidden 或 display:none。
2. 动态几何宽高、网格、定位与变换仅用于真实布局计算。
3. 组件局部数据变量如 `--chart-value` 可传动态值，不得搭建主题。
4. 内联属性需要传值时仅可直接引用单个正式 `var(--fasrun-…)`，禁止字面量回退。
5. SVG 路径、坐标与视口几何可直接表达，着色使用语义令牌或 currentColor。
6. `@keyframes` 内合法的 from、to、百分比 % 步骤免局部类锚点，声明仍检查。
7. 经批准的宿主壳层普通 CSS 只写 `fasrun.shell`，不得用于插件页面。

存量仅可减少。交付前加载 mode-d-verification.md，遇到共享能力缺口按主入口矩阵定界。
