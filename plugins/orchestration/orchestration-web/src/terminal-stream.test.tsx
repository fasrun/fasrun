// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { RunTerminal } from './RunTerminal.js';
import { terminalEntries, type LogFrame } from './terminal-stream.js';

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
  const show = (logs: LogFrame[], query = '', live = false) =>
    act(() =>
      root.render(
        <RunTerminal logs={logs} empty="暂无执行日志" query={query} live={live} running={live ? '执行中' : null} />,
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
    expect(host.querySelector('.wt-live')?.textContent).toBe('执行中');
    show(frames);
    expect(host.querySelector('.wt-time')?.textContent).toContain('退出码 1 · 1.3s');
    expect(host.querySelector('.wt-live')).toBeNull();
    expect(host.querySelectorAll('.wt-entry')).toHaveLength(3);
    expect(host.querySelector('img')).toBeNull();
    expect(host.textContent).not.toContain('item.started');
    click('异常');
    expect(host.querySelectorAll('.wt-entry')).toHaveLength(1);
    click('全部');
    click('折叠全部');
    expect(host.querySelector('.wt-tree')).toBeNull();
    show(frames, '[x]');
    expect(host.querySelector('mark')?.textContent).toBe('[x]');
    show(frames);
    click('原始流');
    expect(Array.from(host.querySelectorAll('.wt-raw code'), (n) => n.textContent)).toEqual(frames.map((f) => f.text));
    click('重放');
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
