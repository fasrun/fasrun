import { expect, it, vi } from 'vitest';
import { createEventsService } from './events.js';

it('isolates throwing and rejecting subscribers, preserving ordered delivery and event ID deduplication', async () => {
  const relay = vi.fn().mockResolvedValue(undefined);
  const subscriber = vi.fn().mockResolvedValue(undefined);
  const wildcard = vi.fn().mockResolvedValue(undefined);
  const report = vi.fn(() => {
    throw new Error('diagnostic sink failed');
  });
  const bus = createEventsService({ relay, onHandlerError: report });
  const first = new Error('first');
  const second = new Error('second');
  bus.subscribe('work.created', () => {
    throw first;
  });
  bus.subscribe('work.created', subscriber);
  bus.subscribe('*', () => Promise.reject(second));
  bus.subscribe('*', wildcard);
  const payload = { workId: 'work' };
  const options = { eventId: 'evt_1', orgId: 'org' };
  await bus.publish('work.created', payload, options);
  await bus.publish('work.created', payload, options);
  const meta: unknown = expect.objectContaining({ ...options, topic: 'work.created' });
  expect(report).toHaveBeenNthCalledWith(1, first, meta);
  expect(report).toHaveBeenNthCalledWith(2, second, meta);
  expect(subscriber).toHaveBeenCalledExactlyOnceWith(payload, meta);
  expect(wildcard).toHaveBeenCalledExactlyOnceWith(payload, meta);
  expect(relay).toHaveBeenCalledExactlyOnceWith(meta, payload);
  expect(subscriber).toHaveBeenCalledBefore(wildcard);
  expect(wildcard).toHaveBeenCalledBefore(relay);
  expect(bus.handlerErrorCount).toBe(2);
  expect(bus.deliveredCount).toBe(1);
});

it('keeps relay failure visible and separate from subscriber errors without a reporter', async () => {
  const offline = new Error('relay offline');
  const bus = createEventsService({ relay: () => Promise.reject(offline) });
  bus.subscribe('topic', () => Promise.reject(new Error('subscriber')));
  await expect(bus.publish('topic', {})).rejects.toBe(offline);
  expect(bus.handlerErrorCount).toBe(1);
});
