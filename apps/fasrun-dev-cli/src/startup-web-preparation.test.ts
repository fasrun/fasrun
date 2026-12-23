import { it, expect, vi } from 'vitest';
import { adapters, createPreparation } from './lib/startup-web-preparation.js';
import { startWizard } from './lib/startup-web.js';
import { scriptHash } from './lib/startup-web-client.js';

it('reports completed modules, sharing in-flight work across tabs and retrying only unfinished tasks', async () => {
  const delayed = Promise.withResolvers<void>();
  const slow = vi.fn(() => delayed.promise);
  const last = vi.fn().mockRejectedValueOnce(new Error('load failed')).mockResolvedValue(undefined);
  const prep = createPreparation([
    ['first', slow],
    ['last', last],
  ]);
  const a = vi.fn(),
    b = vi.fn();
  const first = prep.prepare(a),
    second = prep.prepare(b);
  await Promise.resolve();
  expect(a.mock.calls).toEqual([[0, 2, 'first']]);
  expect(b.mock.calls).toEqual(a.mock.calls);
  expect(slow).toHaveBeenCalledTimes(1);
  expect(last).not.toHaveBeenCalled();
  delayed.resolve();
  expect((await Promise.allSettled([first, second])).map((r) => r.status)).toEqual(['rejected', 'rejected']);
  expect(prep.ready).toBe(false);
  expect(a.mock.calls).toEqual([
    [0, 2, 'first'],
    [1, 2, 'last'],
  ]);
  expect(b.mock.calls).toEqual(a.mock.calls);
  const retry = vi.fn();
  await prep.prepare(retry);
  expect(retry.mock.calls).toEqual([
    [1, 2, 'last'],
    [2, 2, ''],
  ]);
  expect(prep.ready).toBe(true);
  await prep.prepare();
  expect(slow).toHaveBeenCalledTimes(1);
  expect(last).toHaveBeenCalledTimes(2);
});

it('streams actual module progress and shows just the ready frame on refresh', async () => {
  const wizard = await startWizard({ confirm: true }, {});
  try {
    const res = await fetch(wizard.origin);
    expect(res.headers.get('content-security-policy')).toContain("script-src 'sha256-" + scriptHash + "'");
    const cold = await res.text();
    const progress = [...cold.matchAll(/<progress [^>]*max="(\d+)" value="(\d+)"/g)].map((m) => [
      Number(m[1]),
      Number(m[2]),
    ]);
    expect(progress).toEqual([
      [4, 0],
      [4, 1],
      [4, 2],
      [4, 3],
      [4, 4],
    ]);
    expect(cold.lastIndexOf('<progress')).toBeLessThan(cold.indexOf('action="/unlock"'));
    expect(cold).not.toContain(wizard.keyFile);
    expect(cold).not.toContain('填入示例');
    const warm = await (await fetch(wizard.origin)).text();
    expect(warm.match(/<progress /g)).toHaveLength(1);
    expect(warm).toContain('max="4" value="4"');
    expect(warm).toContain('<span>准备就绪</span>');
    expect(cold).not.toMatch(/<\/progress>\s*<span>[^<]*\d+\/\d+/);
    expect(warm).not.toContain('正在准备');
    expect(warm).toContain('action="/unlock"');
    expect(warm).toContain('Fasrun 帆驭');
  } finally {
    wizard.close();
    await wizard.closed;
  }
});

it('keeps the failed stage visible without exposing loader errors and retries from that stage', async () => {
  const wizard = await startWizard({ confirm: true }, {});
  const loader = vi.spyOn(adapters, 'feishu').mockRejectedValueOnce(new Error('private loader details'));
  try {
    const failed = await (await fetch(wizard.origin)).text();
    expect(failed).toContain('飞书通讯录准备失败');
    expect(failed).not.toContain('private loader details');
    expect(failed).not.toContain('action="/unlock"');
    expect(failed).not.toContain('value="3"');
    expect(failed).toContain('href="/">重试');
    const retry = await (await fetch(wizard.origin)).text();
    expect(retry).toMatch(/<progress [^>]*max="4" value="2"/);
    expect(retry).not.toMatch(/<progress [^>]*value="0"/);
    expect(retry).toContain('action="/unlock"');
  } finally {
    loader.mockRestore();
    wizard.close();
    await wizard.closed;
  }
});
