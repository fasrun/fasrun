import { EventEmitter } from 'node:events';
import type pg from 'pg';
import { expect, it, vi } from 'vitest';
import { listenForEntryEvents } from './entry-listener.js';

it('retries LISTEN after errors and socket closure, without duplicate retries or retries after shutdown', async () => {
  vi.useFakeTimers();
  try {
    const query = vi.fn(async () => {});
    const create = vi.fn(() =>
      Object.assign(new EventEmitter(), { connect: async () => {}, end: async () => {}, query }),
    );
    const receive = vi.fn(),
      warn = vi.fn();
    const close = listenForEntryEvents(() => create() as unknown as pg.Client, receive, warn);
    await vi.advanceTimersByTimeAsync(0);
    expect(query).toHaveBeenCalledWith('LISTEN fasrun_entry');
    const first = create.mock.results[0]!.value as EventEmitter;
    first.emit('error', new Error('connection lost'));
    first.emit('end');
    first.emit('notification', {});
    await vi.advanceTimersByTimeAsync(250);
    expect(create).toHaveBeenCalledTimes(2);
    const next = create.mock.results[1]!.value as EventEmitter;
    next.emit('notification', {});
    expect(receive).toHaveBeenCalledTimes(1);
    next.emit('end');
    await vi.advanceTimersByTimeAsync(250);
    expect(query).toHaveBeenCalledTimes(3);
    expect(warn).toHaveBeenCalledTimes(2);
    await close();
    (create.mock.results[2]!.value as EventEmitter).emit('end');
    await vi.advanceTimersByTimeAsync(30000);
    expect(create).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
  }
});
