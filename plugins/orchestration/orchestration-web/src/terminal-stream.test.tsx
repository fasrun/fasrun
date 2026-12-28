// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { RunTerminal } from './RunTerminal.js';
import { terminalEntries, terminalIdentity, type LogFrame } from './terminal-stream.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const start = {
  seq: 1,
  timestamp: '2026-12-24T05:00:00.000Z',
  stream: 'stdout',
  text: JSON.stringify({
    type: 'item.started',
    item: { type: 'command_execution', id: 'call1', command: '/bin/zsh -lc \'echo "a;b"\ngit diff\'' },
  }),
};
const finish = {
  seq: 3,
  timestamp: '2026-12-24T05:00:01.300Z',
  stream: 'stdout',
  text: JSON.stringify({
    type: 'item.completed',
    item: { type: 'command_execution', id: 'call1', aggregated_output: '+ new line\n- removed line', exit_code: 1 },
  }),
};
const message = { seq: 2, stream: 'stdout', text: '已更新 `JOIN.md`。' };

it('matches interleaved command output by item id and keeps the original frames', () => {
  const entries = terminalEntries([start, message, finish]);
  expect(entries).toHaveLength(2);
  expect(entries[0]).toMatchObject({
    kind: 'cmd',
    command: 'echo "a;b"\ngit diff',
    frames: [start, finish],
    status: 'failed',
    exit: 1,
    elapsed: 1300,
    output: '+ new line\n- removed line',
  });
  expect(entries[1]?.output).toBe(message.text);
});
it('distinguishes rejected commands, warnings and incomplete lines without inferring success', () => {
  const cmd = JSON.stringify(JSON.stringify('/bin/zsh -lc "echo a\necho b"')).slice(1, -1);
  const diagnostic =
    'ERROR CreateProcess { message: "Rejected(`' + cmd + '` rejected: policy blocked this command")" }';
  const entries = terminalEntries([
    start,
    { seq: 2, stream: 'stdout', text: '[command_execution]' },
    { seq: 3, stream: 'stderr', text: diagnostic },
    { seq: 4, stream: 'stderr', text: 'WARNING: check' },
    { seq: 5, stream: 'stdout', text: '{"type":"item.' },
  ]);
  expect(entries[0]?.status).toBeUndefined();
  expect(entries[1]?.kind).toBe('noise');
  expect(entries[2]).toMatchObject({
    kind: 'err',
    command: 'echo a\necho b',
    output: 'policy blocked this command',
    status: 'blocked',
  });
  expect(entries[3]?.label).toBe('Warn');
  expect(entries[4]?.output).toBe('{"type":"item.');
});
it('recognizes tool markers and associates read and write events with their results', () => {
  const rows = [
    '[tool_use:Bash]',
    JSON.stringify({ type: 'tool_use', name: 'Read', id: 'r', input: { file_path: 'src/index.ts' } }),
    JSON.stringify({ type: 'tool_use', name: 'Write', id: 'w', input: { file_path: 'README.md' } }),
    JSON.stringify({ type: 'tool_result', tool_use_id: 'r', content: 'test' }),
  ].map((text, seq) => ({ seq, stream: 'stdout', text }));
  expect(terminalEntries(rows)).toMatchObject([
    { label: 'Bash' },
    { label: 'Read', command: 'src/index.ts', output: 'test' },
    { label: 'Write', command: 'README.md' },
  ]);
});

it('streams new frames, filters, folds and replays only the local snapshot', () => {
  vi.useFakeTimers();
  const host = document.createElement('div');
  const root = createRoot(host);
  const frames = [
    start,
    message,
    finish,
    { seq: 4, stream: 'stdout', text: '[command_execution]' },
    { seq: 5, stream: 'stdout', text: '<img src=x> [x]' },
  ];
  const onQuery = vi.fn();
  const show = (logs: LogFrame[], query = '', live = false) =>
    act(() =>
      root.render(
        <RunTerminal
          onQuery={onQuery}
          logs={logs}
          empty="暂无执行日志"
          query={query}
          live={live}
          running={live ? '执行中' : null}
        />,
      ),
    );
  const click = (label: string) =>
    act(() =>
      Array.from(host.querySelectorAll('button'))
        .find((b) => b.textContent === label)!
        .click(),
    );
  try {
    show([start], '', true);
    expect(host.querySelector('.wt-time')?.textContent).toBe('运行中');
    expect(host.querySelector('.wt-time .fr-execution-spinner')).toBeTruthy();
    expect(host.querySelector('.wt-live .fr-execution-spinner')).toBeTruthy();
    expect(host.querySelector('.wt-live')?.textContent).toBe('执行中');
    show(frames);
    expect(host.querySelector('.wt-time')?.textContent).toContain('退出码 1 · 1.3s');
    expect(host.querySelector('.wt-live')).toBeNull();
    expect(host.querySelector('.wt-time .fr-execution-spinner')).toBeNull();
    expect(host.querySelectorAll('.wt-entry')).toHaveLength(3);
    expect(host.querySelector('img')).toBeNull();
    expect(host.textContent).not.toContain('item.started');
    expect(host.querySelector('.wt-views [aria-pressed=true]')?.textContent).toBe('[1] 终端结构化');
    expect(host.querySelector('.wt-filters [aria-pressed=true]')?.textContent).toBe('[all]');
    click('去噪(1):开');
    expect(host.querySelectorAll('.wt-entry')).toHaveLength(4);
    click('去噪(1):关');
    click('err');
    expect(host.querySelector('.wt-filters [aria-pressed=true]')?.textContent).toBe('[err]');
    expect(host.querySelectorAll('.wt-entry')).toHaveLength(1);
    click('all');
    click('折叠全部');
    expect(host.querySelector('.wt-tree')).toBeNull();
    show(frames, '[x]');
    expect(host.querySelector('mark')?.textContent).toBe('[x]');
    show(frames);
    const input = host.querySelector<HTMLInputElement>('input[placeholder="grep..."]')!;
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: '2', bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onQuery).toHaveBeenCalledWith('');
    expect(host.querySelector('.wt-views [aria-pressed=true]')?.textContent).toBe('[1] 终端结构化');
    click('[2] 原始流');
    expect(Array.from(host.querySelectorAll('.wt-raw code'), (n) => n.textContent)).toEqual(frames.map((f) => f.text));
    click('重放');
    expect(host.querySelector('.wt-live .fr-execution-spinner')).toBeNull();
    expect(host.querySelectorAll('.wt-raw')).toHaveLength(1);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(host.querySelectorAll('.wt-raw')).toHaveLength(2);
    click('停止重放');
    expect(host.querySelectorAll('.wt-raw')).toHaveLength(5);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    act(() => root.unmount());
    vi.useRealTimers();
  }
});

it('uses reported runtime details and separates agent messages from tool events and placeholders', () => {
  const logs = [
    JSON.stringify({ type: 'system', subtype: 'init', model: 'sonnet', claude_code_version: '2.0.1' }),
    '已开始',
    JSON.stringify({
      type: 'item.started',
      item: { type: 'file_change', changes: [{ path: 'JOIN.md', kind: 'update' }] },
    }),
    '[file_change]',
    JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', model: 'new-model', text: '更新完成' } }),
  ].map((text, seq) => ({ seq, stream: 'stdout', text }));
  expect(terminalIdentity(logs)).toEqual({ version: '2.0.1', model: 'new-model' });
  const entries = terminalEntries(logs, 'Claude Code');
  expect(entries.filter((e) => e.kind === 'agent')).toMatchObject([
    { label: 'Claude Code · sonnet', output: '已开始' },
    { label: 'Claude Code · new-model', output: '更新完成' },
  ]);
  expect(entries[2]).toMatchObject({ kind: 'cmd', label: 'Write', command: 'JOIN.md', output: 'update' });
  expect(terminalEntries([message], 'codex')[0]?.label).toBe('codex');
});

it('renders numbered commands, source-aware rejection details and plain agent lists', async () => {
  const command = 'git diff --check; grep "a;b" a.md | head; echo a\\;b';
  const rejected = JSON.stringify(JSON.stringify('/bin/zsh -lc "set -eu\nrm -rf tmp\nls"')).slice(1, -1);
  const logs = [
    JSON.stringify({
      type: 'item.started',
      item: {
        id: 'item_11',
        type: 'command_execution',
        command: "/bin/zsh -lc '" + command + "'",
        status: 'in_progress',
      },
    }),
    '[command_execution]',
    '[command_execution]',
    '2026-12-24T16:23:45.070384Z ERROR codex_core::tools::router: Rejected(\x60' +
      rejected +
      '\x60 rejected: rm -f style commands are not permitted")',
    '完成\n- 更新说明',
    '[file_change]',
  ].map((text, seq) => ({ seq, stream: seq === 3 ? 'stderr' : 'stdout', text }));
  const host = document.createElement('div');
  const root = createRoot(host);
  const writeText = vi.fn().mockResolvedValue(undefined);
  const clipboard = vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(writeText);
  const click = (selector: string) => act(() => host.querySelector<HTMLButtonElement>(selector)!.click());
  try {
    act(() =>
      root.render(
        <RunTerminal
          executor="codex"
          model="model-1"
          logs={logs}
          empty=""
          query=""
          onQuery={() => {}}
          live={false}
          running={null}
        />,
      ),
    );
    click('[data-filter=cmd]');
    expect(host.querySelector('.wt-title strong')?.textContent).toBe('exec #11');
    expect(host.querySelector('.wt-title')?.textContent).toContain('zsh');
    expect(Array.from(host.querySelectorAll('.wt-row code'), (e) => e.textContent)).toEqual([
      'git diff --check',
      'grep "a;b" a.md | head',
      'echo a\\;b',
    ]);
    expect(host.querySelector('[data-token=flag]')?.textContent).toBe('--check');
    expect(host.querySelector('.wt-folded')?.textContent).toContain('folded 2 × [command_execution]');
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[aria-label="复制命令"]')!.click();
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledWith(command);
    click('[data-filter=err]');
    expect(host.querySelector('.wt-title')?.textContent).toContain('REJECTED');
    expect(host.querySelector('time')?.textContent).toBe('16:23:45.070');
    expect(host.querySelector('.wt-module')?.textContent).toBe('codex_core::tools::router');
    expect(host.querySelector('.wt-reason')?.textContent).toContain('rm -f style');
    expect(host.querySelectorAll('[data-blocked=true]')).toHaveLength(1);
    expect(host.querySelector('[data-blocked=true] code')?.textContent).toContain('rm -rf tmp');
    click('[aria-label="折叠"]');
    expect(host.querySelector('.wt-reason')).toBeTruthy();
    expect(host.querySelector('.wt-row')).toBeNull();
    click('.wt-actions button[aria-pressed]');
    expect(host.querySelector('.wt-raw code')?.textContent).toBe(logs[3]!.text);
    click('[data-filter=agent]');
    expect(host.querySelectorAll('.wt-entry')).toHaveLength(1);
    expect(host.querySelector('.wt-title')?.textContent).toBe('codex · model-1');
    expect(host.querySelector('.wt-tree [data-tone=remove]')).toBeNull();
  } finally {
    clipboard.mockRestore();
    act(() => root.unmount());
  }
});

it('keeps readable Codex commands, exit status and changed files visible', () => {
  expect(
    terminalEntries([
      { ...start, text: '$ pnpm test (exit 1)\nfailed' },
      { ...finish, text: '修改文件: src/index.ts (update)' },
    ]),
  ).toMatchObject([
    { kind: 'cmd', command: 'pnpm test', exit: 1, status: 'failed', output: 'failed' },
    { kind: 'cmd', label: 'Write', command: 'src/index.ts (update)' },
  ]);
});
