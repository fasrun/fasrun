import { describe, it, expect, vi } from 'vitest';
import { StallWatchdog, observeActivity } from './stall-watchdog.js';
import { nodeProcessScope } from './process-scope.js';

describe('stall watchdog', () => {
  function fixture() {
    let time = 0;
    const fail = vi.fn();
    const watchdog = new StallWatchdog({ clock: () => time, tickMs: 1000, timeoutMs: 4000, onStall: fail });
    const advance = (ms: number) => {
      time += ms;
      return watchdog.stallCheck();
    };
    return { watchdog, fail, advance };
  }
  it('discounts sleep from the shared active clock and excludes waiting_input', () => {
    const { watchdog, fail, advance } = fixture();
    advance(1000);
    expect(advance(3600000)?.quietSeconds).toBe(2);
    expect(watchdog.now()).toBe(2000);
    watchdog.pause();
    for (let i = 0; i < 8; i++) advance(1000);
    watchdog.resume();
    expect(advance(3000)?.state).toBe('quiet_warning');
    expect(fail).not.toHaveBeenCalled();
    expect(advance(1000)?.state).toBe('stalled');
    expect(fail).toHaveBeenCalledOnce();
  });
  it('tracks overlapping subagents and test commands without leaking arguments', () => {
    const { watchdog, fail, advance } = fixture();
    observeActivity(
      { type: 'item.started', item: { id: 'a', type: 'command_execution', command: 'pnpm typecheck --token=secret' } },
      watchdog.activity,
    );
    observeActivity(
      { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Agent', id: 'b' }] } },
      watchdog.activity,
    );
    expect(advance(1000)).toMatchObject({
      state: 'running_subagent',
      inFlightTools: ['运行 pnpm typecheck', '运行 Agent'],
    });
    observeActivity(
      { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'b' }] } },
      watchdog.activity,
    );
    advance(3000);
    expect(advance(3000)?.state).toBe('running_tool');
    advance(3000);
    advance(3000);
    expect(fail).toHaveBeenCalledWith('执行器连续 12 秒无响应，最后操作：运行 pnpm typecheck');
  });
  it('closes AGY tools and reports last visible progress at the hard deadline', () => {
    const { watchdog, fail } = fixture();
    for (const state of ['ACTIVE', 'DONE'])
      observeActivity(
        { event: 'step_update', step_update: { state, step_type: 'tool', tool_name: 'read_file', step_index: 2 } },
        watchdog.activity,
      );
    observeActivity(
      { event: 'step_update', step_update: { step_type: 'agent_response', text_delta: '正在验证' } },
      watchdog.activity,
    );
    expect(watchdog.stallCheck(true)).toMatchObject({
      state: 'timed_out',
      inFlightTools: [],
      lastActivity: '正在验证',
    });
    expect(fail).toHaveBeenCalledWith('执行器已超过执行时限，最后操作：正在验证');
  });
});
it('scopes only on supported Linux user managers and cleans up only this node', async () => {
  const probe = vi.fn<(command: string, args: string[]) => Promise<boolean>>().mockResolvedValue(true);
  expect(await nodeProcessScope('one', 'darwin', probe)).toBeUndefined();
  expect(probe).not.toHaveBeenCalled();
  expect(await nodeProcessScope('one', 'linux', () => Promise.resolve(false))).toBeUndefined();
  const scope = await nodeProcessScope('one', 'linux', probe);
  const wrapped = scope!.wrap({
    command: '/usr/bin/bwrap',
    args: ['--', 'cli'],
    env: { XDG_RUNTIME_DIR: '/private', SECRET: 'never-pass-in-argv' },
    sandboxHomeDir: '/private',
    mode: 'linux_bubblewrap',
  });
  expect(wrapped.args).toEqual(
    expect.arrayContaining([
      '--user',
      '--scope',
      '--quiet',
      '--collect',
      '--expand-environment=no',
      '--property=TimeoutStopSec=10',
      '--property=OOMPolicy=continue',
    ]),
  );
  expect(wrapped.args.slice(-3)).toEqual(['/usr/bin/bwrap', '--', 'cli']);
  expect(wrapped.args.join(' ')).not.toContain('never-pass-in-argv');
  await scope!.cleanup();
  const selector = probe.mock.calls.at(-1)![1][2]!;
  expect(selector).toMatch(/^fasrun-[a-f0-9]{24}-\*\.scope$/);
  expect(wrapped.args.join(' ')).toContain(selector.split('*')[0]);
  await (await nodeProcessScope('two', 'linux', probe))!.cleanup();
  expect(probe.mock.calls.at(-1)![1][2]).not.toBe(selector);
});
