// @vitest-environment happy-dom
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { it, expect, vi, afterEach } from 'vitest';
import {
  Dialog,
  Drawer,
  Progress,
  ConfirmDialog,
  Input,
  InputNumber,
  Avatar,
  Form,
  FormSection,
  SettingRow,
  useFormFieldContext,
  normalizeSize,
  FASRUN_PALETTE_COLORS,
  Alert,
  TabBar,
  FormError,
  Box,
  Stack,
  Inline,
  Grid,
  Button,
  FasrunConfigProvider,
  PluginBoundary,
  FASRUN_LIGHT_TOKENS,
  FASRUN_DARK_TOKENS,
  FASRUN_TOKENS_CSS,
} from '../src/index.js';
import {
  DetailDrawer,
  SectionCard,
  MetricCard,
  StatStrip,
  StateView,
  PageShell,
  FilterBar,
  PageSkeleton,
  StatusBadge,
  DataTable,
} from '../src/patterns/index.js';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const cleanup: Array<() => void> = [];
afterEach(() => {
  cleanup.splice(0).forEach((f) => f());
  document.documentElement.style.removeProperty('--fasrun-ui-styles-loaded');
});
function mount(node: ReactElement) {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  act(() => root.render(node));
  cleanup.push(() => {
    act(() => root.unmount());
    el.remove();
  });
  return el;
}
const styles = () => document.querySelectorAll('style[data-fasrun-ui-styles=fallback]');
it('shares one fallback across nested and sibling providers and releases it with the last root', () => {
  const one = mount(
    <FasrunConfigProvider density="compact">
      <FasrunConfigProvider theme="dark">
        <PluginBoundary pluginId="one" pluginName="One">
          A
        </PluginBoundary>
      </FasrunConfigProvider>
    </FasrunConfigProvider>,
  );
  mount(<FasrunConfigProvider density="comfortable">B</FasrunConfigProvider>);
  expect(one.querySelectorAll('[data-fasrun-density=compact]')).toHaveLength(2);
  expect(one.querySelector('[data-fasrun-plugin-boundary=true]')).toBeTruthy();
  expect(styles()).toHaveLength(1);
  cleanup.shift()!();
  expect(styles()).toHaveLength(1);
  cleanup.shift()!();
  expect(styles()).toHaveLength(0);
});
it('uses the generated CSS without injecting inline styles when loaded', () => {
  document.documentElement.style.setProperty('--fasrun-ui-styles-loaded', '1');
  mount(<FasrunConfigProvider>试用</FasrunConfigProvider>);
  expect(styles()).toHaveLength(0);
  const css = readFileSync(import.meta.dirname + '/../src/styles.css', 'utf8');
  expect(css).toBe(FASRUN_TOKENS_CSS + '\n');
  expect(css).toMatch(
    /^@layer fasrun.reset, fasrun.tokens, fasrun.ui, fasrun.patterns, fasrun.shell, fasrun.page, fasrun.overlays;/,
  );
  expect(css).toContain('@layer fasrun.overlays {');
  expect(css).not.toContain('!important');
  expect(css).toMatch(/\.fr-dialog \{[\s\S]*max-height: calc\(100dvh - 40px\)/);
  expect(css).toMatch(/\.fr-drawer \{[\s\S]*height: 100dvh/);
  expect(css.match(/@keyframes fr-skeleton-pulse/g)).toHaveLength(1);
  expect(css).toContain('@media(prefers-reduced-motion:reduce){.fr-pulse-line{animation:none}}');
});
it('supports sort, page selection, numeric cells, row activation, empty and busy states', () => {
  const picked = vi.fn(),
    open = vi.fn();
  const columns = [{ key: 'n', title: '次数', numeric: true, sortable: true }];
  const rows = [
    { id: 'a', n: 12 },
    { id: 'b', n: 3 },
  ];
  const el = mount(
    <DataTable
      rows={rows}
      columns={columns}
      rowKey="id"
      selectable
      stickyHeader
      pagination
      onSelectionChange={picked}
      onRowClick={open}
    />,
  );
  act(() => el.querySelector<HTMLElement>('th button')!.click());
  expect(el.querySelector('th[aria-sort]')?.getAttribute('aria-sort')).toBe('ascending');
  expect(el.querySelector('.fasrun-tabular-nums')?.textContent).toBe('3');
  expect(el.querySelector('table[data-sticky=true]')).toBeTruthy();
  expect(el.querySelector('.fr-table-pagination')).toBeTruthy();
  act(() => el.querySelector<HTMLElement>('tbody input')!.click());
  expect(picked).toHaveBeenLastCalledWith(['b']);
  expect(open).not.toHaveBeenCalled();
  act(() => el.querySelector<HTMLElement>('thead input')!.click());
  expect(picked).toHaveBeenLastCalledWith(['b', 'a']);
  act(() => el.querySelector<HTMLElement>('tbody tr')!.click());
  expect(open).toHaveBeenCalledWith(rows[1]);
  expect(mount(<DataTable rows={[]} columns={columns} rowKey="id" />).textContent).toContain('暂无数据');
  expect(
    mount(<DataTable loading rows={rows} columns={columns} rowKey="id" />).querySelectorAll('.fr-pulse-line'),
  ).toHaveLength(4);
});
it('assembles layout, filters, actions, status and loading patterns', () => {
  const search = vi.fn(),
    clear = vi.fn();
  const el = mount(
    <PageShell
      title="清单"
      breadcrumb="组织"
      tabs="所有"
      toolbar={
        <FilterBar
          searchValue=""
          onSearchChange={search}
          activeFilters={['待审核']}
          onClearFilters={clear}
          actions={<Button variant="subtle">新建</Button>}
        />
      }
    >
      <Stack gap="3">
        <Inline wrap>
          <StatusBadge tone="warning" size="sm" dot>
            等待
          </StatusBadge>
        </Inline>
        <Grid columns={2}>
          <Box surface="subtle" border padding="2" radius="card">
            <PageSkeleton variant="form" rows={3} />
          </Box>
        </Grid>
      </Stack>
    </PageShell>,
  );
  expect(el.querySelector('h1')?.textContent).toBe('清单');
  expect(el.querySelector('[data-fasrun-button-variant=subtle]')).toBeTruthy();
  expect(el.querySelector('.fr-stack.fr-gap-3 .fr-inline [data-tone=warning] i')).toBeTruthy();
  expect(el.querySelectorAll('.fr-grid .fr-box.fr-bordered.fr-pad-2 [data-layout=form]>div')).toHaveLength(3);
  const input = el.querySelector('input')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '测试');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(search).toHaveBeenCalledWith('测试');
  act(() =>
    Array.from(el.querySelectorAll('button'))
      .find((b) => b.textContent === '重置筛选')!
      .click(),
  );
  expect(clear).toHaveBeenCalledOnce();
});
function luminance(hex: string) {
  const [r = 0, g = 0, b = 0] = hex
    .slice(1)
    .match(/../g)!
    .map((v) => parseInt(v, 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
it('keeps all seven badge text pairs readable in both themes', () => {
  for (const theme of [FASRUN_LIGHT_TOKENS, FASRUN_DARK_TOKENS])
    for (const tone of ['neutral', 'primary', 'info', 'danger', 'success', 'warning', 'discovery']) {
      const key = '--fasrun-color-' + tone;
      const bg = luminance(theme[tone === 'neutral' ? '--fasrun-bg-subtle' : key + '-bg']!);
      const fg = luminance(theme[tone === 'neutral' ? '--fasrun-color-text-primary' : key + '-text']!);
      expect((Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05), tone).toBeGreaterThanOrEqual(4.5);
    }
});

it('retains compound entry points and warns only once per legacy size', () => {
  expect(Input.Number).toBe(InputNumber);
  expect([Input.Search, Input.Password, Input.TextArea, Input.Tag, Avatar.Group].every(Boolean)).toBe(true);
  expect(Dialog.confirm).toBe(ConfirmDialog);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    for (const [old, size] of Object.entries({
      small: 'sm',
      default: 'md',
      middle: 'md',
      medium: 'md',
      large: 'lg',
      s: 'sm',
      m: 'md',
      l: 'lg',
    } as const)) {
      for (let i = 0; i < 2; i++)
        expect(normalizeSize(old as Parameters<typeof normalizeSize>[0], 'Fixture')).toBe(size);
    }
    expect(warn).toHaveBeenCalledTimes(8);
  } finally {
    warn.mockRestore();
  }
  expect(
    mount(<Alert type="error">失败</Alert>)
      .querySelector('[role=alert]')
      ?.getAttribute('data-tone'),
  ).toBe('danger');
});
it.each([
  ['en', 'Search', 'Select this page', 'Reset filters', 'Loading'],
  ['zh-TW', '搜尋', '選擇本頁', '重設篩選', '載入中'],
  ['zh-CN', '搜索', '选择本页', '重置筛选', '正在加载'],
] as const)('localizes filters, actions and placeholders in %s', (locale, search, all, clear, loading) => {
  const open = vi.fn(),
    edit = vi.fn<(id: number) => void>();
  const el = mount(
    <FasrunConfigProvider locale={locale}>
      <FilterBar searchValue="" onSearchChange={() => {}} activeFilters={['A']} onClearFilters={() => {}} />
      <DataTable
        selectable
        rowKey="id"
        columns={[{ key: 'id', title: 'ID' }]}
        rows={[{ id: 1 }]}
        onRowClick={open}
        rowActions={(r) => <Button onClick={() => edit(r.id)}>编辑</Button>}
      />
      <PageSkeleton variant="form" />
    </FasrunConfigProvider>,
  );
  expect(el.querySelector('input[type=search]')?.getAttribute('placeholder')).toBe(search);
  expect(el.querySelector('thead input')?.getAttribute('aria-label')).toBe(all);
  expect(el.textContent).toContain(clear);
  expect(el.querySelector('[role=status]')?.getAttribute('aria-label')).toBe(loading);
  const tr = el.querySelector('tbody tr')!;
  for (const key of ['Enter', ' ']) {
    const event = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true });
    act(() => {
      tr.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(key === ' ');
  }
  act(() => el.querySelector<HTMLButtonElement>('tbody button')!.click());
  expect(edit).toHaveBeenCalledWith(1);
  expect(open).toHaveBeenCalledTimes(2);
});
it('passes form state through wrappers to nested inputs and custom controls', async () => {
  function NameField() {
    const field = useFormFieldContext();
    return (
      <section data-field={field?.name} data-status={field?.status}>
        <Input />
      </section>
    );
  }
  const el = mount(
    <FormSection title="成员" description="成员设置">
      <SettingRow title="联系信息">
        <Form name="member">
          <Form.Item label="姓名" name="name" required>
            <NameField />
          </Form.Item>
          <Button type="submit">保存</Button>
        </Form>
      </SettingRow>
    </FormSection>,
  );
  expect(el.querySelector('label')?.textContent).toBe('姓名*');
  expect(el.querySelector('input')?.id).toBe('member-name');
  expect(el.querySelector('input')?.getAttribute('aria-required')).toBe('true');
  await act(async () => {
    el.querySelector('button')!.click();
    await Promise.resolve();
  });
  expect(el.querySelector('[data-field=name]')?.getAttribute('data-status')).toBe('error');
  expect(el.querySelector('input')?.getAttribute('aria-invalid')).toBe('true');
  const disabled = mount(
    <Form disabled>
      <Form.Item name="name">
        <div>
          <NameField />
        </div>
      </Form.Item>
    </Form>,
  );
  expect(disabled.querySelector('input')?.disabled).toBe(true);
});
it('uses legible ink for all palette pairs and transient primary and danger fills', () => {
  expect(FASRUN_PALETTE_COLORS).toHaveLength(11);
  for (const theme of [FASRUN_LIGHT_TOKENS, FASRUN_DARK_TOKENS]) {
    const check = (fg: string, bg: string) => {
      const a = luminance(theme['--fasrun-' + fg]!),
        b = luminance(theme['--fasrun-' + bg]!);
      expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), fg + ' on ' + bg).toBeGreaterThanOrEqual(4.5);
    };
    for (const c of FASRUN_PALETTE_COLORS) {
      const p = 'palette-' + c;
      check(p, p + '-bg');
      check(p + '-on-fill', p + '-fill');
    }
    for (const c of ['primary', 'danger']) {
      check('color-text-inverse', 'color-' + c);
      check('color-' + c + '-hover-text', 'color-' + c + '-hover');
      check(c === 'primary' ? 'color-primary-active-contrast' : 'color-text-inverse', 'color-' + c + '-active');
    }
  }
});
it('renders metrics, actions and a detail drawer with separate tabs and footer', () => {
  const close = vi.fn();
  const el = mount(
    <SectionCard title="交付" subtitle="本周" actions={<Button>刷新</Button>}>
      <StatStrip>
        <MetricCard label="调用" value={0} delta="12%" deltaTone="success" hint="昨日" icon="✓" />
      </StatStrip>
      <DetailDrawer
        open
        title="任务"
        icon="★"
        subtitle="说明"
        badges="进行中"
        actions="编辑"
        tabs="日志"
        onClose={close}
        footer={<Button onClick={close}>完成</Button>}
      >
        详细记录
      </DetailDrawer>
    </SectionCard>,
  );
  expect(el.querySelector('h2')?.textContent).toBe('交付');
  expect(el.querySelector('.fr-stat-strip .fasrun-tabular-nums')?.textContent).toBe('0');
  expect(el.querySelector('.fr-metric-delta')?.getAttribute('style')).toContain('success-text');
  const dialog = document.querySelector('[role=dialog]')!;
  expect(dialog.querySelector('header')?.textContent).toContain('进行中');
  expect(dialog.querySelector('.fr-detail-tabs')?.textContent).toBe('日志');
  act(() => dialog.querySelector<HTMLButtonElement>('footer button')!.click());
  expect(close).toHaveBeenCalledOnce();
});
it.each([
  ['en', 'No data', 'Failed to load', 'Access denied'],
  ['zh-TW', '暫無資料', '載入失敗', '無權存取'],
  ['zh-CN', '暂无数据', '加载失败', '无权访问'],
] as const)('localizes state views in %s', (locale, ...labels) => {
  const el = mount(
    <FasrunConfigProvider locale={locale}>
      <StateView variant="empty" compact />
      <StateView variant="error" action={<Button>重试</Button>} />
      <StateView variant="forbidden" description="权限" compact />
    </FasrunConfigProvider>,
  );
  for (const label of labels) expect(el.textContent).toContain(label);
  expect(el.querySelector('[role=alert] button')?.textContent).toBe('重试');
});

it('keeps the root theme on html and renders plugin drawers outside containment', () => {
  const html = document.documentElement;
  const previous = [html.dataset.theme, html.style.colorScheme];
  const node = mount(
    <FasrunConfigProvider theme="dark">
      <FasrunConfigProvider theme="light">
        <span>Light sample</span>
      </FasrunConfigProvider>
      <PluginBoundary pluginId="sample" pluginName="Sample">
        <Drawer title="Details" mask layout="panel" size="lg" fullscreen footer={null} actions={<Button>Save</Button>}>
          <Progress value={3} max={5} aria-label="Tasks" />
        </Drawer>
      </PluginBoundary>
    </FasrunConfigProvider>,
  );
  expect([html.dataset.theme, html.style.colorScheme]).toEqual(['dark', 'dark']);
  const drawer = node.querySelector('[role="dialog"]')!;
  expect(drawer.closest('[data-fasrun-plugin-boundary]')).toBeNull();
  expect(drawer.hasAttribute('data-fullscreen')).toBe(true);
  expect(drawer.textContent).toContain('Save');
  expect(drawer.querySelector('footer')).toBeNull();
  const meter = drawer.querySelector('progress')!;
  expect([meter.value, meter.max, meter.getAttribute('aria-label')]).toEqual([3, 5, 'Tasks']);
  cleanup.pop()!();
  expect([html.dataset.theme, html.style.colorScheme]).toEqual(previous);
});

it.each(['horizontal', 'vertical'] as const)('roves %s tabs and skips disabled items', (orientation) => {
  const choose = vi.fn();
  const root = mount(
    <TabBar
      label="项目"
      orientation={orientation}
      variant="dialog"
      tabs={[
        { key: 'a', label: <strong>A</strong> },
        { key: 'b', label: 'B', disabled: true },
        { key: 'c', label: 'C' },
      ]}
      activeKey="a"
      onSelect={choose}
    />,
  );
  const [a, b, c] = root.querySelectorAll<HTMLButtonElement>('button');
  expect(b!.disabled).toBe(true);
  expect(a!.tabIndex).toBe(0);
  const move = (key: string) =>
    act(() => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    });
  a!.focus();
  move(orientation === 'vertical' ? 'ArrowDown' : 'ArrowRight');
  expect(document.activeElement).toBe(c);
  expect(choose).toHaveBeenCalledWith('c');
  move('Home');
  expect(document.activeElement).toBe(a);
  move('End');
  expect(document.activeElement).toBe(c);
  move(orientation === 'vertical' ? 'ArrowDown' : 'ArrowRight');
  expect(document.activeElement).toBe(a);
});
it('keeps the page heading accessible and separates field errors from dismissible notices', () => {
  const close = vi.fn(),
    action = vi.fn();
  const root = mount(
    <PageShell srOnlyTitle title="标题" density="compact" meta="昨日" tabs="分组" actions="菜单">
      <Alert title="提醒" closable onClose={close} action={<Button onClick={action}>重试</Button>}>
        内容
      </Alert>
      <FormError id="error">无效</FormError>
    </PageShell>,
  );
  expect(root.querySelector('h1')?.textContent).toBe('标题');
  expect(root.querySelector('#error')?.getAttribute('role')).toBe('alert');
  const [retry, dismiss] = root.querySelectorAll('button');
  act(() => retry!.click());
  expect(action).toHaveBeenCalledOnce();
  act(() => dismiss!.click());
  expect(close).toHaveBeenCalledOnce();
  expect(root.querySelector('.fr-alert')).toBeNull();
});
