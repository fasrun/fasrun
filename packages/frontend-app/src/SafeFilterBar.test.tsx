// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { it, expect, vi } from 'vitest';
import { SafeFilterBar } from './SafeFilterBar.js';
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function clickText(text: string) {
  const target = Array.from(document.querySelectorAll<HTMLElement>('button,[role=option]')).find(
    (node) => node.textContent?.trim() === text,
  );
  expect(target, text).toBeTruthy();
  await act(async () => {
    await Promise.resolve();
    target!.click();
  });
}
function fill(label: string, text: string) {
  const node = document.querySelector<HTMLInputElement>('input[aria-label="' + label + '"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(node, text);
    node.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

it.each([false, true])(
  'validates AND/OR groups and saves personal or team views with scoped access (%s)',
  async (canShare) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const apply = vi.fn(),
      writes: object[] = [];
    const request = <T,>(url: string, method?: string, body?: object) => {
      expect(url).toContain('/saved-views');
      if (body) writes.push(body);
      return Promise.resolve(
        (method
          ? { id: 'one', ...body }
          : {
              items: [
                {
                  id: 'shared',
                  name: '交付',
                  scope: 'team',
                  teamId: 'dev',
                  isDefault: true,
                  filterAst: { field: 'status', op: 'eq', value: 'ready' },
                },
              ],
            }) as T,
      );
    };
    try {
      await act(async () => {
        await Promise.resolve();
        root.render(
          <SafeFilterBar target="works" teamId="dev" canShare={canShare} request={request} onApply={apply} />,
        );
      });
      await clickText('团队共享 · 交付默认');
      expect(apply).toHaveBeenCalledWith({ field: 'status', op: 'eq', value: 'ready' });
      expect(host.textContent?.includes('管理视图')).toBe(canShare);
      await clickText('全部（默认）');
      await clickText('筛选条件');
      fill('值 1', 'x'.repeat(8192));
      await clickText('应用条件');
      expect(host.textContent).toContain('8 KB');
      expect(apply).toHaveBeenLastCalledWith(null);
      fill('值 1', 'ready');
      await clickText('添加条件');
      fill('值 2', 'running');
      await clickText('应用条件');
      expect(apply).toHaveBeenLastCalledWith({
        and: [
          { field: 'status', op: 'eq', value: 'ready' },
          { field: 'status', op: 'eq', value: 'running' },
        ],
      });
      act(() => host.querySelector<HTMLElement>('[aria-label="组合方式"]')!.click());
      await clickText('满足任一 OR');
      await clickText('应用条件');
      expect(apply).toHaveBeenLastCalledWith({
        or: [
          { field: 'status', op: 'eq', value: 'ready' },
          { field: 'status', op: 'eq', value: 'running' },
        ],
      });
      act(() => host.querySelector<HTMLElement>('[aria-label="删除条件 2"]')!.click());
      await clickText('保存当前视图');
      fill('视图名称', '新视图');
      act(() => document.querySelector<HTMLElement>('[aria-label="视图作用域"]')!.click());
      expect(Array.from(document.querySelectorAll('[role=option]')).some((n) => n.textContent === '团队共享')).toBe(
        canShare,
      );
      await clickText(canShare ? '团队共享' : '个人私有');
      act(() => document.querySelector<HTMLInputElement>('[role=switch]')!.click());
      await clickText('保存');
      expect(writes[0]).toMatchObject({
        name: '新视图',
        target: 'works',
        scope: canShare ? 'team' : 'personal',
        isDefault: true,
        filterAst: { or: [{ field: 'status', op: 'eq', value: 'ready' }] },
      });
      if (canShare) expect(writes[0]).toHaveProperty('teamId', 'dev');
      else expect(writes[0]).not.toHaveProperty('teamId');
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  },
);

it('updates a personal default in place and deletes it without touching a team bucket', async () => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const view = {
    id: 'svw_a',
    scope: 'personal',
    name: '待处理',
    isDefault: false,
    filterAst: { field: 'action', op: 'eq', value: 'work.created' },
  };
  const writes: { path: string; method: string; body?: object | undefined }[] = [];
  const apply = vi.fn();
  const request = <T,>(path: string, method?: string, body?: object) => {
    if (method) writes.push({ path, method, body });
    return Promise.resolve((method ? { ...view, ...body } : { items: [view] }) as T);
  };
  try {
    await act(async () => {
      root.render(<SafeFilterBar lockedTeam target="audit" request={request} teamId="dev" onApply={apply} />);
      await Promise.resolve();
    });
    await clickText('个人 · 待处理');
    await clickText('管理视图');
    fill('视图名称', '工作创建');
    act(() => document.querySelector<HTMLInputElement>('[role=switch]')!.click());
    await clickText('保存');
    const path = '/api/entry/v1/saved-views/svw_a';
    expect(writes[0]).toEqual({
      path,
      method: 'PATCH',
      body: { name: '工作创建', isDefault: true, filterAst: view.filterAst },
    });
    await clickText('删除视图');
    await clickText('确认删除');
    expect(writes[1]).toMatchObject({ method: 'DELETE', path });
    expect(apply).toHaveBeenLastCalledWith(null);
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});

it('retains exists=false when editing another row, rejects blank contains and clears the final condition', async () => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const apply = vi.fn();
  const missing = { field: 'repo', op: 'exists', value: false };
  const view = {
    id: 'missing',
    scope: 'personal',
    name: '未关联仓库',
    filterAst: { and: [missing, { field: 'status', op: 'contains', value: 'old' }] },
  };
  try {
    await act(async () => {
      root.render(
        <SafeFilterBar target="works" request={<T,>() => Promise.resolve({ items: [view] } as T)} onApply={apply} />,
      );
      await Promise.resolve();
    });
    await clickText('个人 · 未关联仓库');
    await clickText('筛选条件');
    expect(host.querySelector('[aria-label="存在条件 1"]')?.textContent).toContain('不存在');
    fill('值 2', '   ');
    await clickText('应用条件');
    expect(apply).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain('请检查条件值');
    fill('值 2', 'ready');
    await clickText('应用条件');
    expect(apply).toHaveBeenLastCalledWith({ and: [missing, { field: 'status', op: 'contains', value: 'ready' }] });
    for (const index of [2, 1])
      act(() => host.querySelector<HTMLElement>('[aria-label="删除条件 ' + index + '"]')!.click());
    await clickText('应用条件');
    expect(apply).toHaveBeenLastCalledWith(null);
    expect(host.textContent).not.toContain('请检查条件值');
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});
