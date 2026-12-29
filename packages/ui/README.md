# Fasrun 表单规则

弹层统一使用 [弹窗与抽屉规则](overlays.md) 中的公共组件。

初始化向导与工作台共用 [forms.ts](src/forms.ts)。尺寸参考 [CPAMP 的控件规范](https://github.com/cpamp-hq/cpamp/blob/a67352428894579fb06416797b8d56153b45bd5e/docs/development/ui-design-system.md#4-control-heights)和[表单组件](https://github.com/cpamp-hq/cpamp/blob/a67352428894579fb06416797b8d56153b45bd5e/apps/web/src/styles/components.scss)，字体栈、颜色和主题沿用 Fasrun。

| 使用场景             | size | 控件高度 | 按钮字号 | 按钮水平内边距 | 图文间距 |
| -------------------- | ---- | -------- | -------- | -------------- | -------- |
| 表单和页面主操作   | md   | 36px     | 14px     | 14px           | 8px      |
| 筛选和紧凑工具栏     | sm   | 32px     | 13px     | 12px           | 6px      |
| 行内操作、复制和显隐 | xs   | 28px     | 12px     | 10px           | 6px      |

- 单行输入框高度为 30px，同一行的选择器和操作按钮与输入框垂直居中。图标按钮为正方形，提供可访问名称。
- 控件圆角沿用主题变量，按钮字重 600。字段标签 14px、字重 600，常规输入文字 14px、字重 400，选择器 13px、字重 500，说明文字 13px。
- 标签、控件与说明之间留 4px，字段组之间留 16px。多列布局由网格设置间距并清除字段外边距，窄屏改为单列。
- 名称与说明使用界面字体，应用标识和命令使用等宽字体。长文字可换行，复制时应保留完整内容。

## 接入

单行输入使用 `@fasrun/ui` 的 `Input`。指定 `maxLength` 后，右侧默认显示实时计数。密码框默认隐藏计数。业务按 Unicode 码点限制长度时，可使用受控的 `count={{ current, limit }}` 并在业务层校验长度。

```tsx
<Input aria-label="视图名称" placeholder="请输入视图名称" maxLength={32} />
```

外层已有边框的组合控件使用 `variant="embedded"`，保留输入框本身边框且需预留图标间距时使用 `variant="decorated"`。这两种模式都保留原生输入节点和布局，隐藏计数。复选、单选、滑块和文件上传继续使用原生控件。

React 页面使用 `FasrunThemeProvider` 和 `Button`，通过 `size` 选择尺寸，纯图标按钮传入 `iconOnly`。原生控件在容器上声明 `data-fasrun-form`，使用下面的类名。独立 HTML 页面可从 `@fasrun/ui/forms` 引入 `FASRUN_FORM_CSS`，在页面样式前注入一次，无需加载 React。

```html
<form data-fasrun-form>
  <label class="field-group">
    <span class="field-label">组织名称</span>
    <input data-fr-input="default" class="field-input" name="organization" />
    <span class="hint-muted">成员登录后会看到这个名称。</span>
  </label>
  <button class="btn" type="submit">保存</button>
</form>
```

下拉框使用 `field-select`。在控件或行容器上添加 `data-size="sm"` 或 `data-size="xs"` 可切换尺寸。在应用外壳上声明 `data-fasrun-focus` 可将共享焦点样式应用到键盘焦点。输入框使用 `field-input`，搜索容器使用 `field-search`，由外框显示焦点的组合输入使用 `field-frame`。这些控件和共享 `Select` 自动使用统一焦点样式，无需启用表单尺寸。页面只定义常态与校验错误样式。调整共享尺寸请修改 `FORM_SIZES`。
