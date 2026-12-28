import { randomUUID } from 'node:crypto';
import { it, expect, vi } from 'vitest';
import { STEER_BOUNDARY, NodeStreamFrameSchema, type SteerReceipt } from '@fasrun/plugin-environment-common';
import { ExecutionInbox, JsonConversation, ProgressStream } from './executor-session.js';
import { CodexSession } from './codex-session.js';
import type { ExecutorInvocationContext } from '@fasrun/plugin-environment-node';

const message = () => ({
  messageId: randomUUID(),
  actorId: 'member',
  sentAt: new Date().toISOString(),
  text: '补一个测试',
});
function setup(agy = false) {
  const receipts: SteerReceipt[] = [];
  const inbox = new ExecutionInbox((r) => receipts.push(r));
  const write = vi.fn<(s: string) => boolean>().mockReturnValue(true);
  const end = vi.fn();
  const initial = randomUUID();
  const session = new JsonConversation(agy, JSON.stringify({ uuid: initial }), write, end, inbox);
  return { inbox, session, write, end, initial, receipts };
}
it('Claude tracks only matching replays and results, retaining stdin while queued', () => {
  const { inbox, session, write, end, initial, receipts } = setup();
  const m = message();
  inbox.receive(m);
  inbox.receive(m);
  expect(write).toHaveBeenCalledTimes(2);
  expect(JSON.parse(write.mock.calls[1]![0])).toMatchObject({
    uuid: m.messageId,
    message: { content: STEER_BOUNDARY + '\n' + m.text },
  });
  session.observe({ type: 'user', isReplay: true, uuid: randomUUID() });
  session.observe({ type: 'result', user_message_uuids: [initial], num_turns: 1, queued_turn_count: 1 });
  expect(end).not.toHaveBeenCalled();
  expect(receipts.map((r) => r.status)).toEqual(['delivered']);
  session.observe({ type: 'user', isReplay: true, uuid: m.messageId });
  session.observe({ type: 'result', num_turns: 1 });
  expect(receipts.map((r) => r.status)).toEqual(['delivered', 'acknowledged', 'applied']);
  expect(end).toHaveBeenCalledOnce();
});
it('answers an open question on the same pipe before closing', async () => {
  const { session, write, end, initial } = setup();
  session.question(Promise.resolve('继续验证'));
  session.observe({ type: 'result', user_message_uuids: [initial] });
  expect(end).not.toHaveBeenCalled();
  await Promise.resolve();
  expect(write.mock.calls.at(-1)?.[0]).toContain('继续验证');
  session.observe({ type: 'result', num_turns: 1 });
  expect(end).toHaveBeenCalledOnce();
});
it('AGY pairs the original and each follow-up with exactly one successful FIFO result', () => {
  const { session, inbox, receipts, end } = setup(true);
  const a = message(),
    b = message();
  inbox.receive(a);
  inbox.receive(b);
  const result = { event: 'result', result: { status: 'SUCCESS' } };
  session.observe(result);
  expect(receipts).toHaveLength(2);
  session.observe(result);
  expect(receipts.at(-1)).toEqual({ messageId: a.messageId, status: 'applied' });
  expect(end).not.toHaveBeenCalled();
  session.observe(result);
  expect(receipts.at(-1)).toEqual({ messageId: b.messageId, status: 'applied' });
  expect(end).toHaveBeenCalledOnce();
});
it('steers only the expected Codex turn, with no thread-level sandbox override', () => {
  const { inbox, receipts } = setup();
  inbox.detach();
  const send = vi.fn<(s: string) => boolean>().mockReturnValue(true);
  const rpc = new CodexSession(
    { worktreeDir: '/repo', tmpDir: '/tmp/work', allowedDomains: [] } as unknown as ExecutorInvocationContext,
    'goal',
    inbox,
    send,
    vi.fn(),
    vi.fn(),
  );
  rpc.observe({ id: 1, result: {} });
  rpc.observe({ id: 2, result: { thread: { id: 'th' } } });
  rpc.observe({ id: 3, result: { turn: { id: 'turn' } } });
  const m = message();
  inbox.receive(m);
  const frames = send.mock.calls.map(([s]) => JSON.parse(s) as { method: string; params: Record<string, unknown> });
  expect(frames.map((f) => f.method)).toEqual([
    'initialize',
    'initialized',
    'thread/start',
    'turn/start',
    'turn/steer',
  ]);
  expect(frames[2]!.params).not.toHaveProperty('sandbox');
  expect(frames[3]!.params).toMatchObject({ sandboxPolicy: { type: 'workspaceWrite' } });
  expect(frames[4]!.params).toMatchObject({ threadId: 'th', expectedTurnId: 'turn' });
  rpc.observe({ id: 4, result: { turnId: 'turn' } });
  rpc.observe({ method: 'turn/completed', params: { threadId: 'other', turn: { id: 'turn', status: 'completed' } } });
  expect(receipts.at(-1)?.status).toBe('acknowledged');
  rpc.observe({ method: 'turn/completed', params: { threadId: 'th', turn: { id: 'turn', status: 'completed' } } });
  expect(receipts.at(-1)?.status).toBe('applied');
});
it('defers single-turn messages and rejects malformed control frames', () => {
  const inbox = new ExecutionInbox(vi.fn());
  const m = message();
  inbox.receive(m);
  expect(inbox.deferred()).toEqual([m]);
  const frame = { kind: 'steer', seq: 1, timestamp: m.sentAt, nodeId: 'n', runId: 'r', payload: m };
  expect(NodeStreamFrameSchema.safeParse(frame).success).toBe(true);
  expect(NodeStreamFrameSchema.safeParse({ ...frame, payload: { ...m, permissions: ['admin'] } }).success).toBe(false);
  expect(
    NodeStreamFrameSchema.safeParse({
      ...frame,
      kind: 'status',
      payload: { receipt: { messageId: m.messageId, status: 'approve' } },
    }).success,
  ).toBe(false);
});
it('throttles Claude, AGY and both Codex progress protocols and flushes the trailing snapshot', () => {
  const emit = vi.fn();
  const stream = new ProgressStream(emit);
  stream.observe({
    message: {
      content: [
        { type: 'tool_use', name: 'TodoWrite', input: { todos: [{ content: '检查', status: 'in_progress' }] } },
      ],
    },
  });
  expect(emit).toHaveBeenCalledWith(expect.objectContaining({ currentStep: '检查' }));
  stream.observe({ event: 'step_update', step_update: { state: 'ACTIVE', step_type: 'tool', tool_name: 'read_file' } });
  expect(emit).toHaveBeenCalledOnce();
  stream.flush();
  expect(emit).toHaveBeenLastCalledWith(expect.objectContaining({ activeTool: 'read_file' }));
  stream.observe({ type: 'item.completed', item: { type: 'todo_list', items: [{ text: '构建', completed: false }] } });
  expect(emit).toHaveBeenLastCalledWith(expect.objectContaining({ currentStep: '构建' }));
  stream.observe({ method: 'turn/plan/updated', params: { plan: [{ step: '发布', status: 'inProgress' }] } });
  stream.flush();
  expect(emit).toHaveBeenLastCalledWith(expect.objectContaining({ currentStep: '发布' }));
});
