import { it, expect, vi } from 'vitest';
import { canDeliverFeishuBatch } from './feishu-notifications.js';

it('rechecks the normalized Feishu preference for each item, even in a mixed mandatory card', async () => {
  const lookup = vi.fn((topic: string) =>
    Promise.resolve(topic === 'todo.review' ? { mandatory: false, channels: ['workbench'] } : undefined),
  );
  const required = { topic: 'member.welcome' };
  const transfer = { topic: 'todo.work_transfer' };
  expect(await canDeliverFeishuBatch([required], lookup)).toBe(true);
  expect(await canDeliverFeishuBatch([required, transfer], lookup)).toBe(false);
  expect(lookup).toHaveBeenCalledWith('todo.review');
  expect(
    await canDeliverFeishuBatch([transfer], () => Promise.resolve({ mandatory: false, channels: ['feishu'] })),
  ).toBe(true);
});
