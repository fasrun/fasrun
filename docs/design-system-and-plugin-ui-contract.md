# Fasrun 设计系统与官方/第三方插件 UI 接入契约

适用于门户、官方前端插件和第三方插件的宿主渲染区。开发时先在 `/specimen` 对照亮色、暗色与密度样张。提交前检查实际业务路由，包括空态、错误态、键盘焦点和嵌套浮层。

## 视觉基线

方案 B 明钴蓝的主色为亮色 `#245BFF`、暗色 `#5B89FF`。设计稿中的亮色 Hover 参考色为 `#4B7BFF`。该色配白字未达到 4.5:1，实心按钮沿用已校准的亮色 Hover `#3669FF`，暗色 Hover 为 `#7CA2FF`。直接使用 `Button variant="primary"`，由组件配对背景和前景。禁用 `#0064FF`、`#0066FF`、`#1677FF` 及其缩写。

- 普通正文和按钮文字在两套主题中都须达到 WCAG AA 4.5:1。检查悬停、按下、选中和聚焦，禁止把状态文字色直接当底色。画布、内容面、次级面依次使用 `--fasrun-bg-canvas`、`--fasrun-bg-surface`、`--fasrun-bg-subtle`。
- 提示使用 `Alert` 的 `info / success / warning / danger` 四态。默认信息提示使用主色系，成功、警告、危险各用对应语义色。正文配清晰的文字色，图标用鲜明基色，同时提供文字说明。
- 11 色系为 `blue / red / yellow / orange / green / teal / cyan / kelly / purple / magenta / gray`。以 `--fasrun-palette-<色名>` 为前缀，无后缀是浅底文字 ink，搭配 `-bg`。实心底 `-fill` 搭配 `-on-fill`，包括头像和实心标签。图表与终端分别使用 `--fasrun-chart-*` 和 `--fasrun-terminal-*`。
- 默认控件高度 `--fasrun-control-height` 为 30px，紧凑和宽松密度分别为 26px、34px。控件与卡片使用 `--fasrun-radius-control`（3px）和 `--fasrun-radius-card`（6px）。表单标签后跟必填标记，标签至输入框间隔 6px，相邻表单项间隔 16px。

### 七档文字样式与指标数字

对文字使用完整的 `font: var(--fasrun-type-…)`。以下数值依次为字号、行高和字重。

| 角色     | Token 后缀      | 规格          |
| -------- | --------------- | ------------- |
| 页面标题 | `page-title`    | 18 / 26 / 600 |
| 分区标题 | `section-title` | 16 / 24 / 600 |
| 卡片标题 | `card-title`    | 14 / 22 / 500 |
| 正文     | `body`          | 14 / 22 / 400 |
| 小正文   | `body-sm`       | 13 / 20 / 400 |
| 表单标签 | `label`         | 13 / 20 / 500 |
| 说明     | `caption`       | 12 / 18 / 400 |

指标数字另用 `--fasrun-type-metric`（20 / 28 / 600）和 `.fasrun-tabular-nums`。代码、日志和编号用 `.fasrun-mono`。

## 接入顺序

1. 宿主在壳层 CSS 之前一次性导入 `@fasrun/ui/styles.css`。只需变量的独立页面可使用 `@fasrun/ui/tokens.css`。插件组件仅从 `@fasrun/ui` 与 `@fasrun/ui/patterns` 导入，禁止穿透 `src`、`dist` 或使用其他内部路径。
2. 先选现有组件。输入用 `Input.*`，头像组合用 `Avatar.Group`，确认用 `Dialog.confirm`，通用侧滑面板用 `Drawer`。页面用 `PageShell`，筛选和表格用 `FilterBar`、`DataTable`，详情用 `DetailDrawer`，区块与指标用 `SectionCard`、`MetricCard`，表单用 `FormSection`，空态、错误与无权限用 `StateView`。
3. 优先使用 `Stack / Inline / Grid / Box`。页面专属样式使用静态 CSS Modules，选择器从模块局部类开始。层序由宿主声明为 `fasrun.reset → fasrun.tokens → fasrun.ui → fasrun.patterns → fasrun.shell → fasrun.page → fasrun.overlays`。插件只写入 `fasrun.page`，浮层壳、焦点环与校验边框由最后一层保护。
4. 宿主用 `PluginBoundary` 包裹第三方插件渲染入口。插件继承主题、密度和宿主变量，禁止自建主题变量、注入 `<style>`、使用 `!important`、内联视觉属性或绕过共享控件。可保留动态宽高和位置计算，业务语义、权限与键盘行为须由实际页面测试覆盖。

```tsx
import { PluginBoundary, Stack } from '@fasrun/ui';
import { SectionCard } from '@fasrun/ui/patterns';
import styles from './Panel.module.css';

export function PluginPanel() {
  return (
    <PluginBoundary pluginId="example" pluginName="项目摘要">
      <Stack gap="3" className={styles['panel']}>
        <SectionCard title="本周进度">暂无更新</SectionCard>
      </Stack>
    </PluginBoundary>
  );
}
```

```css
@layer fasrun.page {
  .panel {
    color: var(--fasrun-color-text-primary);
    font: var(--fasrun-type-body);
  }
}
```

插件包在 `src/css-modules.d.ts` 声明 `*.module.css` 的只读类名映射。将模块放在 `src/` 或其子目录，使用以下 `tsdown.config.mjs` 保留导入并复制文件，由门户 Rsbuild 生成局部类名。服务端需要的纯函数应使用独立入口，避免加载浏览器样式。

```js
import { defineConfig } from 'tsdown';

export default defineConfig({
  deps: { neverBundle: [/\.module\.css$/] },
  copy: [{ from: 'src/**/*.module.css', to: 'dist', flatten: false }],
});
```

### 页头、选项卡与提示

- 页面使用 `PageHeader`、`PageShell` 或 `ListPageHeader`。标题与操作区分别传给 `title` 和 `actions`，由壳层显示标题时用 `srOnlyTitle` 保留可访问名称。已有复杂布局可使用 `PageHeader.Title`，禁止私建页头样式。
- 使用 `TabBar` 和 `TabBar.Item`，按场景选择 `page`、`drawer`、`dialog`、`pill`。关联面板时提供稳定的 ID 与 `aria-controls`。切换筛选条件使用 `selectionMode="toggle"`。组件管理方向键、Home、End 和禁用项，业务层不手写标签角色或样式标记。
- 通知使用 `Alert`，通过 `title`、`action`、`closable` 和 `onClose` 配置交互。字段错误使用 `FormError` 并通过 ID 与字段关联。保留焦点恢复与读屏播报语义，不在原生元素上声明警告角色。

## 单组件与单页面隔离

- 改一个组件时，优先改它的公开变体、插槽或局部类。改一个页面时，规则必须以该页面的 CSS Module 局部类为锚点。不要穿透共享组件内部的 `.fr-*` 或 `.fasrun-*`，也不要用全局选择器改变相邻页面。
- 页面模块只写入 `fasrun.page`。门户壳层普通样式各自声明 `fasrun.shell`，由入口通过本地 `@import` 组合。禁止跨包导入 CSS、未分层规则、额外层、嵌套子层及 `@scope`。浮层使用组件定义的根选择器和直接子级隔离间距。
- 禁止覆盖 `--fr-*`、`--fasrun-*` 或堆叠硬编码高层级。动态数据可使用组件局部变量，例如 `--chart-fill`。只引用语义令牌，不写命名色、硬编码颜色函数、非整数像素字号或非契约字重。
- `pnpm check:css-isolation` 使用 PostCSS 检查壳层、前端基础包和插件。层级、颜色和字重违规直接失败。`tools/css-isolation-ratchet.json` 按文件记录未锚定和已锚定的 `:global` 规则块、内部类穿透、系统变量重写和 `z-index >= 10` 五项存量。新文件各项上限为零。减少存量后执行 `pnpm check:css-isolation --ratchet-tighten` 并提交收紧后的账本，不得跨文件或跨维度调剂。

## 提交检查与反馈

CI 必选检查 `design-system-gates` 依次检查静态产物、令牌、样式和隔离棘轮。`lint` 检查 JSX、元素工厂、动态导入和内联样式。`visual-regression` 构建组件库和门户生产包，执行组件测试与 13 条路由的双主题实机检查。CI 将隔离账本与目标提交比较，防止同一变更同时增加穿透和上限。构建后运行 `pnpm check:css-isolation --built`，检查所有生产 CSS 分块，包括路由回归未加载的异步样式。CI 找不到可执行的 Chrome 或 Chromium 时直接失败。浏览器逐表检查七层顺序、未分层规则、未注册层及 `@scope` 残留。

| 触发条件                   | 命令                                                     | 验收内容                                                                                                                                       |
| -------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 修改 UI 样式源             | `pnpm --filter @fasrun/ui sync:tokens`                   | 同步提交生成的变量表与分层样式表                                                                                                               |
| 修改样式或业务页面         | `pnpm check:design-tokens`、`pnpm lint:styles`           | 全量检查含 JSX，样式检查聚焦 CSS 和样式源。两者校验静态产物同步，账本保持空对象                                                                |
| 修改页面或壳层 CSS         | `pnpm check:css-isolation`                               | 禁止突破隔离边界，逐文件收紧五项存量                                                                                                           |
| 修改前端导入、渲染或交互   | `pnpm lint`                                              | `fasrun/no-deep-ui-import`、`fasrun/no-inline-style-tag`、`fasrun/no-raw-html-control`、`fasrun/no-inline-visual-style`                        |
| 修改视觉、布局、路由或浮层 | `pnpm build`、`pnpm test`、`pnpm test:visual-regression` | 核对两种主题的实际布局、色彩、运行错误、样式层序与 axe 严重及关键违规。可用 `CHROME_BIN` 指定 Chrome，本地缺浏览器时跳过的测试不能计为实测通过 |

原生控件仅在 UI 原语实现中免计数，其他维度同样执行零上限。遇到误报或缺失组件，提交最小复现、命令输出、受影响路由、双主题截图及所需组件能力，由设计系统维护者复核。优先补齐共享组件与回归测试。豁免请求需说明影响范围、负责人和退出条件，禁止自行增加豁免注释或抬高账本上限。

## 组件调优与浮层

组件专属的 L3 令牌默认引用 L2 语义令牌。调优单个组件时在 UI 包内调整对应槽位并复测双主题，业务页不得重写系统变量。使用 Drawer、Dialog、Avatar.Member 和 Progress，禁止导入旧别名或手写对话框和进度条。

宿主根 FasrunConfigProvider 同步文档主题并托管唯一的消息栈。插件通过 PluginBoundary 继承浮层挂载点，用 toast 发送反馈。示例页独立加载样式。插件只导入静态 CSS Modules，在 package.json 中声明 CSS 副作用，递归保留子目录以避免同名文件覆盖。
