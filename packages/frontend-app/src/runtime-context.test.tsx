// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { it, expect, vi } from 'vitest';
import {
  ActionFlowRunner,
  AppShellContext,
  ScopeModelContext,
  ScopeModelProvider,
  DeclarativeCardRenderer,
} from './index.js';
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const shell = {
  theme: 'light',
  locale: 'zh-CN',
  timeZone: 'Asia/Taipei',
  navigate: vi.fn(),
  notify: vi.fn(),
  confirm: vi.fn(() => true),
} as const;
const scope = { orgId: 'org', activeTeamId: null, permissions: new Set(['read']), invalidate: vi.fn() };
it('binds scoped cards to the current team, cancelling stale work and rejecting server actions', async () => {
  const rootEl = document.createElement('div'),
    root = createRoot(rootEl);
  const read = vi
    .fn()
    .mockResolvedValueOnce([{ type: 'empty', title: '甲' }])
    .mockResolvedValueOnce([{ type: 'empty', title: '乙' }])
    .mockResolvedValue([{ type: 'actions', items: [{ label: '非法指令', actionId: 'bad' }] }]);
  const render = (activeTeamId: string) =>
    act(async () => {
      root.render(
        <AppShellContext.Provider value={shell}>
          <ScopeModelContext.Provider value={scope}>
            <ScopeModelProvider value={{ activeTeamId }}>
              <DeclarativeCardRenderer
                pluginName="test"
                pluginId="id"
                card={{
                  title: '动态',
                  sections: [{ type: 'empty', title: '未加载' }],
                  dataBinding: { endpoint: '/api/card', teamScoped: true },
                }}
                read={read}
              />
            </ScopeModelProvider>
          </ScopeModelContext.Provider>
        </AppShellContext.Provider>,
      );
      await Promise.resolve();
    });
  try {
    await render('a');
    expect(rootEl.textContent).toContain('甲');
    const card = rootEl.querySelector('.fr-live-card')!;
    expect(card.classList.length).toBeGreaterThan(1);
    expect(card.querySelector('style')).toBeNull();
    await render('b');
    expect(rootEl.textContent).toContain('乙');
    expect((read.mock.calls[0]![2] as AbortSignal).aborted).toBe(true);
    expect(read.mock.calls[1]![1]).toMatchObject({ orgId: 'org', activeTeamId: 'b' });
    await render('c');
    expect(rootEl.textContent).toContain('重试');
    expect(rootEl.textContent).not.toContain('非法指令');
  } finally {
    act(() => root.unmount());
  }
});
it('gates, confirms, suppresses duplicates and invalidates only after success', async () => {
  const runner = new ActionFlowRunner();
  const execute = vi.fn(),
    action = {
      key: 'go',
      permission: 'read',
      confirmMessage: '继续？',
      execute,
      invalidate: ['data'],
      success: '完成',
    };
  expect(await runner.run({ ...action, permission: 'write' }, shell, scope)).toBe(false);
  expect(shell.confirm).not.toHaveBeenCalled();
  shell.confirm.mockReturnValueOnce(false);
  expect(await runner.run(action, shell, scope)).toBe(false);
  expect(await Promise.all([runner.run(action, shell, scope), runner.run(action, shell, scope)])).toEqual([
    true,
    false,
  ]);
  expect(execute).toHaveBeenCalledTimes(1);
  expect(scope.invalidate).toHaveBeenCalledWith(['data']);
  expect(shell.notify).toHaveBeenLastCalledWith('完成', 'success');
  await runner.run(
    {
      ...action,
      execute() {
        throw Error('secret');
      },
    },
    shell,
    scope,
  );
  expect(shell.notify).toHaveBeenLastCalledWith('操作失败，请稍后重试', 'error');
});
