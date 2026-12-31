import { afterEach, expect, it, vi } from 'vitest';
import { createFeishuConnectionManager, createEventDispatcher, type FeishuSocketFactory } from './long-connection.js';

const ref = { orgId: 'org_a', integrationId: 'int_a', version: 1 };
const card = {
  operator: { open_id: 'ou_a' },
  context: { open_message_id: 'om_a' },
  action: { value: { todoId: 'todo' }, form_value: { answer: 'ok' } },
};
const answer = { toast: { type: 'success', content: '已处理' }, card: { type: 'raw', data: { schema: '2.0' } } };
const credentials = { appId: 'cli_test', appSecret: 'secret', international: false, scope: ['oc_allowed'] };
function setup() {
  const seen = new Set<string>();
  const list = vi.fn().mockResolvedValue([ref]);
  const onEvent = vi.fn(),
    warn = vi.fn(),
    action = vi.fn().mockResolvedValue(answer),
    groupMessage = vi.fn(),
    question = vi.fn();
  const start = vi.fn(),
    close = vi.fn();
  const state = vi.fn().mockReturnValue('connected');
  const factory = vi.fn<FeishuSocketFactory>().mockResolvedValue({ start, close, state });
  const manager = createFeishuConnectionManager({
    list,
    credentials: () => Promise.resolve({ ...credentials, proactiveChatIds: ['oc_watched', 'oc_allowed'] }),
    active: () => Promise.resolve(true),
    warn,
    onEvent,
    factory,
    hooks: {
      claim(org, id, event) {
        expect([org, id]).toEqual([ref.orgId, ref.integrationId]);
        if (seen.has(event)) return Promise.resolve(undefined);
        seen.add(event);
        return Promise.resolve(event);
      },
      release(_org, _id, event) {
        seen.delete(event);
        return Promise.resolve();
      },
      action,
      groupMessage,
      question,
    },
  });
  manager.start();
  return { list, manager, warn, start, close, factory, action, groupMessage, question, state, onEvent };
}
afterEach(() => vi.useRealTimers());

it('starts once, hot swaps versions, rejects obsolete listeners, retries terminal failures and closes removed bindings', async () => {
  vi.useFakeTimers();
  const { list, manager, start, close, factory, action, state } = setup();
  try {
    await manager.refresh();
    expect(start).toHaveBeenCalledTimes(1);
    const dispatch = factory.mock.calls[0]![1];
    state.mockReturnValue('reconnecting');
    expect(manager.status(ref).state).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(10000);
    expect(start).toHaveBeenCalledTimes(1);
    list.mockResolvedValue([{ ...ref, version: 2 }]);
    await vi.advanceTimersByTimeAsync(10000);
    expect(close).toHaveBeenCalledOnce();
    expect(start).toHaveBeenCalledTimes(2);
    expect(
      await dispatch('card.action.trigger', { app_id: credentials.appId, event_id: 'evt', ...card }),
    ).toMatchObject({ toast: { type: 'error' } });
    expect(action).not.toHaveBeenCalled();
    state.mockReturnValue('failed');
    await vi.advanceTimersByTimeAsync(10000);
    expect(manager.status({ ...ref, version: 2 })).toEqual({ state: 'failed', reason: 'connection' });
    state.mockReturnValue('connected');
    await vi.advanceTimersByTimeAsync(30000);
    expect(start).toHaveBeenCalledTimes(3);
    list.mockResolvedValue([]);
    await vi.advanceTimersByTimeAsync(10000);
    expect(manager.status({ ...ref, version: 2 }).state).not.toBe('connected');
    expect(close).toHaveBeenCalledTimes(3);
    list.mockResolvedValue([ref]);
    await vi.advanceTimersByTimeAsync(10000);
    expect(manager.status(ref).state).toBe('connected');
    manager.stop();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    manager.stop();
  }
});

it('uses the SDK dispatcher for v2 callbacks, returns the updated card, and deduplicates both event types through the inbox', async () => {
  const { manager, factory, question, groupMessage, action, warn, onEvent } = setup();
  try {
    await manager.refresh();
    const dispatcher = await createEventDispatcher(factory.mock.calls[0]![1]);
    const invoke = (event_type: string, event_id: string, event: object, app_id = 'cli_test') =>
      dispatcher.invoke({ schema: '2.0', header: { app_id, event_type, event_id }, event }, { needCheck: false });
    expect(await invoke('card.action.trigger', 'evt', card, 'cli_wrong')).toMatchObject({ toast: { type: 'error' } });
    expect(onEvent).not.toHaveBeenCalled();
    action.mockRejectedValueOnce(Error('secret'));
    expect(await invoke('card.action.trigger', 'evt', card)).toMatchObject({ toast: { type: 'error' } });
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret');
    expect(await invoke('card.action.trigger', 'evt', card)).toEqual(answer);
    expect(await invoke('card.action.trigger', 'evt', card)).toMatchObject({ toast: { type: 'info' } });
    expect(action).toHaveBeenCalledTimes(2);
    expect(action).toHaveBeenLastCalledWith(
      expect.objectContaining({
        orgId: ref.orgId,
        integrationId: ref.integrationId,
        answer: 'ok',
        messageId: 'om_a',
        openId: 'ou_a',
      }),
    );
    const message = (chat_id: string) =>
      invoke('im.message.receive_v1', 'msg', {
        sender: { sender_type: 'user', sender_id: { open_id: 'ou_a' } },
        message: {
          chat_id,
          chat_type: 'group',
          message_id: 'om_1',
          message_type: 'text',
          content: '{"text":"@_user_1 问题"}',
          mentions: [{ key: '@_user_1', name: 'Fasrun' }],
        },
      });
    await expect(message('oc_denied')).rejects.toThrow('dispatch failed');
    await Promise.all([message('oc_allowed'), message('oc_allowed')]);
    expect(onEvent).toHaveBeenCalledWith('card.action.trigger', ref);
    expect(onEvent).toHaveBeenCalledWith('im.message.receive_v1', ref);
    expect(question).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ text: '@Fasrun 问题', chatId: 'oc_allowed', senderOpenId: 'ou_a' }),
    );
    expect(groupMessage).not.toHaveBeenCalled();
    const signal = (chat_id: string, sender_type = 'user', chat_type = 'group') =>
      invoke('im.message.receive_v1', chat_type + '-signal', {
        sender: { sender_type, sender_id: { open_id: 'ou_a' } },
        message: {
          chat_id,
          chat_type,
          message_id: 'om_2',
          message_type: 'text',
          content: '{"text":"构建失败"}',
        },
      });
    await signal('oc_other');
    await signal('oc_watched', 'app');
    await signal('oc_watched', 'user', 'p2p');
    expect(groupMessage).not.toHaveBeenCalled();
    expect(question).toHaveBeenCalledTimes(2);
    expect(question).toHaveBeenLastCalledWith(expect.objectContaining({ chatType: 'p2p' }));
    await Promise.all([signal('oc_watched'), signal('oc_watched')]);
    expect(groupMessage).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ chatId: 'oc_watched', text: '构建失败', messageId: 'om_2', mentionedBot: false }),
    );
    expect(question).toHaveBeenCalledTimes(2);
  } finally {
    manager.stop();
  }
});

it('acknowledges a slow approval within three seconds without releasing its claim', async () => {
  vi.useFakeTimers();
  const { manager, factory, action } = setup();
  try {
    await manager.refresh();
    action.mockImplementationOnce(() => new Promise((resolve) => setTimeout(() => resolve(answer), 5000)));
    const dispatch = () =>
      factory.mock.calls[0]![1]('card.action.trigger', { ...card, app_id: 'cli_test', event_id: 'evt' });
    const pending = dispatch();
    await vi.advanceTimersByTimeAsync(2500);
    expect(await pending).toMatchObject({ toast: { type: 'info', content: '正在处理，请前往工作台确认结果' } });
    await vi.advanceTimersByTimeAsync(3000);
    await dispatch();
    expect(action).toHaveBeenCalledOnce();
  } finally {
    manager.stop();
  }
});
