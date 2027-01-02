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

| 角色 | Token 后缀 | 规格 |
| --- | --- | --- |
| 页面标题 | `page-title` | 18 / 26 / 600 |
| 分区标题 | `section-title` | 16 / 24 / 600 |
| 卡片标题 | `card-title` | 14 / 22 / 500 |
| 正文 | `body` | 14 / 22 / 400 |
| 小正文 | `body-sm` | 13 / 20 / 400 |
| 表单标签 | `label` | 13 / 20 / 500 |
| 说明 | `caption` | 12 / 18 / 400 |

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

插件包在 `src/css-modules.d.ts` 声明 `*.module.css` 的只读类名映射。将模块放在 `src/` 顶层，使用以下 `tsdown.config.mjs` 保留导入并复制文件，由门户 Rsbuild 生成局部类名。服务端需要的纯函数应使用独立入口，避免加载浏览器样式。

```js
import { defineConfig } from 'tsdown';

export default defineConfig({
  deps: { neverBundle: [/\.module\.css$/] },
  copy: [{ from: 'src/*.module.css', to: 'dist', flatten: true }],
});
```

## 提交检查与反馈

| 触发条件 | 命令 | 验收内容 |
| --- | --- | --- |
| 修改 UI 样式源 | `pnpm --filter @fasrun/ui sync:tokens` | 同步提交生成的变量表与分层样式表 |
| 修改样式或业务页面 | `pnpm check:design-tokens`、`pnpm lint:styles` | 全量检查含 JSX，样式检查聚焦 CSS 和样式源。两者校验静态产物同步，账本保持空对象 |
| 修改前端导入、渲染或交互 | `pnpm lint` | `fasrun/no-deep-ui-import`、`fasrun/no-inline-style-tag`、`fasrun/no-raw-html-control`、`fasrun/no-inline-visual-style` |
| 修改视觉、布局、路由或浮层 | `pnpm build`、`pnpm test`、`pnpm test:visual-regression` | 核对两种主题的实际布局、色彩、运行错误、样式层序与 axe 严重及关键违规。可用 `CHROME_BIN` 指定 Chrome，缺浏览器时跳过的测试不能计为实测通过 |

原生控件仅在 UI 原语实现中免计数，其他维度同样执行零上限。遇到误报或缺失组件，提交最小复现、命令输出、受影响路由、双主题截图及所需组件能力，由设计系统维护者复核。优先补齐共享组件与回归测试。豁免请求需说明影响范围、负责人和退出条件，禁止自行增加豁免注释或抬高账本上限。
