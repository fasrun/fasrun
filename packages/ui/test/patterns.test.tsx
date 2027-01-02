// @vitest-environment happy-dom
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { it, expect, vi, afterEach } from 'vitest';
import {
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
import { PageShell, FilterBar, PageSkeleton, StatusBadge, DataTable } from '../src/patterns/index.js';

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
  expect(css).toMatch(/^@layer fasrun.reset, fasrun.tokens, fasrun.ui, fasrun.patterns, fasrun.shell, fasrun.page;/);
  expect(css).toMatch(/@scope \(\.fr-dialog\)[\s\S]*max-height: calc\(100dvh - 40px\) !important/);
  expect(css).toMatch(/@scope \(\.fr-drawer\)[\s\S]*height: 100dvh !important/);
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
