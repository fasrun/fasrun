import { dispatchFeishuEvent, type FeishuEventHooks } from './webhook.js';

export interface FeishuConnectionRef {
  orgId: string;
  integrationId: string;
  version: number;
}

interface Credentials {
  appId: string;
  appSecret: string;
  scope: readonly string[];
  proactiveChatIds?: readonly string[];
  international: boolean;
}

type State = 'connecting' | 'connected' | 'reconnecting' | 'failed';
type EventType = 'im.message.receive_v1' | 'card.action.trigger';
type Dispatch = (type: EventType, data: Record<string, unknown>) => Promise<unknown>;
interface Socket {
  start(): Promise<void>;
  close(): void;
  state(): State;
}
export type FeishuSocketFactory = (credentials: Credentials, dispatch: Dispatch) => Promise<Socket>;

// Never forward SDK logs: even debug frames and handshake URLs can contain credentials.
const silent = () => undefined;
const logger = { trace: silent, debug: silent, info: silent, warn: silent, error: silent };

export async function createEventDispatcher(dispatch: Dispatch) {
  const { EventDispatcher } = await import('@larksuiteoapi/node-sdk');
  return new EventDispatcher({ logger }).register({
    'im.message.receive_v1': async (data) => {
      await dispatch('im.message.receive_v1', data);
    },
    'card.action.trigger': (data: Record<string, unknown>) => dispatch('card.action.trigger', data),
  });
}

const openSocket: FeishuSocketFactory = async ({ appId, appSecret, international }, dispatch) => {
  const { WSClient, Domain } = await import('@larksuiteoapi/node-sdk');
  const eventDispatcher = await createEventDispatcher(dispatch);
  const client = new WSClient({
    appId,
    appSecret,
    domain: international ? Domain.Lark : Domain.Feishu,
    autoReconnect: true,
    handshakeTimeoutMs: 10000,
    wsConfig: { pingTimeout: 15 },
    logger,
  });
  return {
    start: () => client.start({ eventDispatcher }),
    close: () => client.close({ force: true }),
    state() {
      const { state, reconnectAttempts } = client.getConnectionStatus();
      // The SDK returns from start() without throwing for a malformed App ID.
      if (state === 'idle') return 'failed';
      return state === 'connecting' && reconnectAttempts > 0 ? 'reconnecting' : state;
    },
  };
};

interface ManagerOptions {
  list(): Promise<readonly FeishuConnectionRef[]>;
  credentials(ref: FeishuConnectionRef): Promise<Credentials>;
  active(ref: FeishuConnectionRef): Promise<boolean>;
  hooks: FeishuEventHooks;
  onEvent?: (eventType: EventType, ref: FeishuConnectionRef) => void;
  warn: (reason: string, ref?: FeishuConnectionRef) => void;
  factory?: FeishuSocketFactory;
}

interface Slot {
  ref: FeishuConnectionRef;
  socket?: Socket;
  failure?: 'credentials' | 'connection';
  retryAt?: number;
}
const key = (ref: FeishuConnectionRef) => ref.orgId + ':' + ref.integrationId;

// Allow for frame encoding and network latency. A late approval may still commit;
// do not release its claim or encourage a second submission on timeout.
async function cardResponse(action: Promise<unknown>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      action,
      new Promise((resolve) => {
        timer = setTimeout(() => resolve({ toast: { type: 'info', content: '正在处理，请前往工作台确认结果' } }), 2400);
      }),
    ]);
  } catch {
    return { toast: { type: 'error', content: '无法处理，请前往工作台确认待办状态' } };
  } finally {
    clearTimeout(timer);
  }
}

export function createFeishuConnectionManager(options: ManagerOptions) {
  const slots = new Map<string, Slot>();
  let poll: ReturnType<typeof setInterval> | undefined;
  let pending: Promise<void> | undefined;
  let discoveryFailed = false;
  const current = (slot: Slot) => slots.get(key(slot.ref)) === slot;
  function close(slot: Slot) {
    slots.delete(key(slot.ref));
    slot.socket?.close();
  }
  function fail(slot: Slot, reason: NonNullable<Slot['failure']>) {
    if (!current(slot) || slot.failure) return;
    slot.failure = reason;
    slot.retryAt = Date.now() + 30000;
    slot.socket?.close();
    delete slot.socket;
    options.warn(reason, slot.ref);
  }
  async function launch(slot: Slot) {
    const { ref } = slot;
    let credentials: Credentials;
    try {
      credentials = await options.credentials(ref);
    } catch {
      fail(slot, 'credentials');
      return;
    }
    if (!current(slot)) return;
    const { appId, scope } = credentials;
    // EventDispatcher flattens the v2 header and event. Tenant identity always
    // comes from the local binding, never from user-controlled card values.
    async function handle(type: EventType, data: Record<string, unknown>) {
      if (data.app_id !== appId || !current(slot) || slot.failure || !(await options.active(ref)) || !current(slot))
        throw Error('Inactive Feishu binding');
      options.onEvent?.(type, ref);
      return dispatchFeishuEvent(
        options.hooks,
        ref.orgId,
        ref.integrationId,
        scope,
        {
          header: { event_type: type, event_id: data.event_id },
          event: data,
        },
        credentials.proactiveChatIds,
      );
    }
    try {
      const socket = await (options.factory ?? openSocket)(credentials, (type, data) => {
        const result = handle(type, data).catch(() => {
          options.warn('dispatch', ref);
          throw Error('Feishu event dispatch failed');
        });
        return type === 'card.action.trigger' ? cardResponse(result) : result;
      });
      if (!current(slot)) {
        socket.close();
        return;
      }
      slot.socket = socket;
      await socket.start();
      if (socket.state() === 'failed') fail(slot, 'connection');
    } catch {
      fail(slot, 'connection');
    }
  }
  async function reconcile() {
    const refs = await options.list();
    discoveryFailed = false;
    if (!poll) return;
    const desired = new Map(refs.map((ref) => [key(ref), ref]));
    for (const [id, slot] of slots) {
      if (desired.get(id)?.version !== slot.ref.version || (slot.retryAt && slot.retryAt <= Date.now())) close(slot);
      else if (slot.socket?.state() === 'failed') fail(slot, 'connection');
    }
    for (const [id, ref] of desired) {
      if (slots.has(id)) continue;
      const slot = { ref };
      slots.set(id, slot);
      void launch(slot);
    }
  }
  function refresh() {
    pending ??= reconcile()
      .catch(() => {
        if (!discoveryFailed) options.warn('discovery');
        discoveryFailed = true;
      })
      .finally(() => {
        pending = undefined;
      });
    return pending;
  }
  return {
    start() {
      if (poll) return;
      poll = setInterval(() => {
        void refresh();
      }, 10000);
      poll.unref();
      void refresh();
    },
    refresh,
    status(ref: FeishuConnectionRef) {
      const slot = slots.get(key(ref));
      if (!slot || slot.ref.version !== ref.version) return { state: discoveryFailed ? 'unavailable' : 'connecting' };
      if (slot.failure) return { state: 'failed', reason: slot.failure };
      return { state: slot.socket?.state() ?? 'connecting' };
    },
    stop() {
      clearInterval(poll);
      poll = undefined;
      for (const slot of slots.values()) close(slot);
    },
  };
}
