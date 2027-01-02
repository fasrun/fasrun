// @vitest-environment happy-dom
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { it, vi, expect, afterEach } from 'vitest';
import { ConfigBundlePanel } from '@fasrun/plugin-governance-web';
import { LoginRedirect, ScopeChanged } from './web/api/login.js';
import { TaskTray, type TaskRow } from './web/TaskTray.js';
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const cleanup: Array<() => void> = [];
afterEach(() => cleanup.splice(0).forEach((fn) => fn()));
async function render(node: ReactElement) {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  cleanup.push(() => {
    act(() => root.unmount());
    el.remove();
  });
  await act(() => {
    root.render(node);
    return Promise.resolve();
  });
}
async function click(text: string, selector = 'button') {
  const el = Array.from(document.querySelectorAll<HTMLElement>(selector)).find(
    (x) => x.textContent?.trim() === text || x.getAttribute('aria-label') === text,
  );
  expect(el, text).toBeDefined();
  await act(() => {
    el!.click();
    return Promise.resolve();
  });
}
it('shows active task count, progress and refreshes after cancellation', async () => {
  const task: TaskRow = {
    id: 'atk_x',
    kind: 'audit_export',
    title: '导出审计日志',
    summary: '',
    progress: 33,
    finishedAt: null,
    status: 'running',
  };
  const api = {
    listTasks: vi.fn(() => Promise.resolve({ items: [task] })),
    cancelTask: vi.fn(() => {
      task.status = 'cancelled';
      return Promise.resolve();
    }),
  };
  await render(<TaskTray api={api} />);
  expect(document.body.textContent).toContain('1');
  await click('任务进度');
  expect(document.body.textContent).toContain('导出审计日志');
  await click('取消任务');
  expect(api.cancelTask).toHaveBeenCalledWith('atk_x');
  expect(document.body.textContent).toContain('已取消');
});
it.each([
  Object.assign(Error(), { status: 403 }),
  Object.assign(Error(), { status: 401 }),
  new ScopeChanged(),
  new LoginRedirect(),
])('stops polling on lost access %#', async (error) => {
  vi.useFakeTimers();
  try {
    const listTasks = vi.fn(() => Promise.reject(error));
    await render(<TaskTray api={{ listTasks, cancelTask: vi.fn() }} />);
    await click('任务进度');
    await act(() => vi.advanceTimersByTimeAsync(65000).then(() => undefined));
    expect(listTasks).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});
it('skips polling while the document is hidden and resumes when visible', async () => {
  vi.useFakeTimers();
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  try {
    const listTasks = vi.fn(() => Promise.resolve({ items: [] }));
    await render(<TaskTray api={{ listTasks, cancelTask: vi.fn() }} />);
    await act(() => vi.advanceTimersByTimeAsync(30000).then(() => undefined));
    expect(listTasks).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    await act(() => vi.advanceTimersByTimeAsync(30000).then(() => undefined));
    expect(listTasks).toHaveBeenCalledTimes(1);
  } finally {
    hidden.mockRestore();
    vi.useRealTimers();
  }
});
const diff = { added: ['a'], updated: [], skipped: [], requiresDualApproval: ['s'] };
const api = {
  exportBundle: vi.fn(),
  importBundle: vi.fn(() => Promise.resolve(diff)),
  rollbackSnapshot: vi.fn(() => Promise.resolve(diff)),
  listSnapshots: vi.fn(() =>
    Promise.resolve({
      items: [
        {
          id: 'cbs_x',
          label: '应用前',
          createdAt: new Date().toISOString(),
          appliedBy: 'user',
          diffSummary: { added: 1, updated: 0, skipped: 0, requiresDualApproval: 0 },
        },
      ],
    }),
  ),
};
it('requires explicit rollback confirmation and displays review result', async () => {
  await render(<ConfigBundlePanel api={api} />);
  await click('回滚到此快照');
  expect(api.rollbackSnapshot).not.toHaveBeenCalled();
  await click('确认回滚');
  expect(api.rollbackSnapshot).toHaveBeenCalledWith('cbs_x');
  expect(document.body.textContent).toContain('待复核项尚未生效');
});
it('accepts a 1 MiB bundle and rejects larger files before reading them', async () => {
  await render(<ConfigBundlePanel api={api} />);
  await click('导入预览');
  const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
  const select = (file: File) =>
    act(() => {
      Object.defineProperty(input, 'files', { configurable: true, value: [file] });
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return Promise.resolve();
    });
  const json = '{}'.padEnd(1024 * 1024);
  await select(new File([json], 'bundle.json'));
  const textarea = document.querySelector('textarea')!;
  expect(textarea.value.length).toBe(json.length);
  const oversized = new File([json, ' '], 'large.json');
  const read = vi.spyOn(oversized, 'text');
  await select(oversized);
  expect(read).not.toHaveBeenCalled();
  expect(textarea.value).toBe('');
  expect(document.body.textContent).toContain('1 MiB');
});
it.each(['[]', 'null', '1', '"text"'])('rejects non-object migration input %s', async (value) => {
  api.importBundle.mockClear();
  await render(<ConfigBundlePanel api={api} />);
  await click('导入预览');
  const textarea = document.querySelector('textarea')!;
  await act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(textarea, value);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    return Promise.resolve();
  });
  await click('预览差异');
  expect(api.importBundle).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain('1 MiB');
});
it('previews with section strategies and discards stale previews', async () => {
  await render(<ConfigBundlePanel api={api} />);
  await click('导入预览');
  const textarea = document.querySelector('textarea')!;
  await act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(textarea, '{"schemaVersion":1}');
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    return Promise.resolve();
  });
  await click('环境模板', '[role=combobox]');
  await click('仅新增', '[role=option]');
  await click('预览差异');
  expect(api.importBundle).toHaveBeenCalledWith({ schemaVersion: 1, strategy: { envTemplates: 'only_add' } }, false);
  expect(document.body.textContent).toContain('应用到当前组织');
  await click('环境模板', '[role=combobox]');
  await click('跳过', '[role=option]');
  expect(document.body.textContent).not.toContain('应用到当前组织');
});
