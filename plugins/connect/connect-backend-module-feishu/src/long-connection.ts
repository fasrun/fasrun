// Resumable Feishu long-connection client with exponential-backoff reconnect, cursor replay, idempotent event deduplication, and expiry guard (SF-7 T003, D-3, R-connect-007.S2, TC-REL-003).
import type { FeishuCardActionEvent, FeishuCardActionOutcome } from '@fasrun/plugin-connect-common';
import { RecentEvents } from './recent-events.js';
import type { FeishuConnectAdapter } from './feishu-client.js';

export const DEFAULT_FEISHU_CALLBACK_MAX_AGE_MS = 5 * 60 * 1000;
export const DEFAULT_RECONNECT_BASE_DELAY_MS = 40;
export const DEFAULT_RECONNECT_MAX_DELAY_MS = 2000;

export interface FeishuLongConnectionState {
  readonly connected: boolean;
  readonly lastSeq: number;
  readonly reconnectCount: number;
  readonly processedEventCount: number;
}

export interface FeishuLongConnectionClientOptions {
  readonly adapter: FeishuConnectAdapter;
  readonly onCardAction: (event: FeishuCardActionEvent) => Promise<FeishuCardActionOutcome>;
  readonly onEventRejected?: (event: FeishuCardActionEvent, reason: 'duplicate' | 'expired') => Promise<void> | void;
  readonly baseReconnectDelayMs?: number;
  readonly maxReconnectDelayMs?: number;
  readonly maxCallbackAgeMs?: number;
  readonly fetchFn?: typeof fetch;
  readonly clock?: () => Date;
}

export interface FeishuLongConnectionClient {
  start(): Promise<void>;
  stop(): Promise<void>;
  handleIncomingEvent(event: FeishuCardActionEvent): Promise<FeishuCardActionOutcome>;
  getState(): FeishuLongConnectionState;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export function createFeishuLongConnectionClient(
  options: FeishuLongConnectionClientOptions,
): FeishuLongConnectionClient {
  const fetchImpl = options.fetchFn ?? fetch;
  const clock = options.clock ?? (() => new Date());
  const baseDelayMs = options.baseReconnectDelayMs ?? DEFAULT_RECONNECT_BASE_DELAY_MS;
  const maxDelayMs = options.maxReconnectDelayMs ?? DEFAULT_RECONNECT_MAX_DELAY_MS;
  const maxCallbackAgeMs = options.maxCallbackAgeMs ?? DEFAULT_FEISHU_CALLBACK_MAX_AGE_MS;

  const seenEventIds = new RecentEvents();
  let running = false;
  let connected = false;
  let lastSeq = 0;
  let reconnectCount = 0;
  let processedEventCount = 0;
  let abortController: AbortController | undefined;
  let loopPromise: Promise<void> | undefined;

  async function handleIncomingEvent(event: FeishuCardActionEvent): Promise<FeishuCardActionOutcome> {
    if (event.seq > lastSeq) {
      lastSeq = event.seq;
    }
    const eventKey = JSON.stringify([event.integrationId, event.eventId]);
    if (seenEventIds.has(eventKey)) {
      await options.onEventRejected?.(event, 'duplicate');
      return {
        accepted: false,
        status: 'duplicate',
        reason: `Duplicate Feishu card action event "${event.eventId}" ignored`,
      };
    }

    const occurredMs = Date.parse(event.occurredAt);
    if (!Number.isFinite(occurredMs) || Math.abs(clock().getTime() - occurredMs) > maxCallbackAgeMs) {
      seenEventIds.add(eventKey);
      await options.onEventRejected?.(event, 'expired');
      return {
        accepted: false,
        status: 'expired',
        reason: `Feishu card action event "${event.eventId}" is outside the allowed callback time window`,
      };
    }

    seenEventIds.add(eventKey);
    processedEventCount += 1;
    return options.onCardAction(event);
  }

  async function consumeSseBody(body: ReadableStream<Uint8Array>): Promise<void> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      while (running) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const frame = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          boundary = buffer.indexOf('\n\n');

          const dataLines = frame
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim());
          if (dataLines.length === 0) continue;

          const parsed = JSON.parse(dataLines.join('\n')) as FeishuCardActionEvent;
          await handleIncomingEvent(parsed);
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  return {
    async start(): Promise<void> {
      if (running) return;
      running = true;
      abortController = new AbortController();
      const signal = abortController.signal;

      let resolveFirstConnect!: () => void;
      let firstConnectSettled = false;
      const firstConnectPromise = new Promise<void>((resolve) => {
        resolveFirstConnect = resolve;
      });

      loopPromise = (async () => {
        let attempt = 0;
        let hasConnectedOnce = false;
        while (running && !signal.aborted) {
          try {
            const token = await options.adapter.getTenantAccessToken();
            const streamUrl = `${options.adapter.apiBaseUrl}/open-apis/ws/events?cursor=${String(lastSeq)}`;
            const response = await fetchImpl(streamUrl, {
              method: 'GET',
              headers: {
                authorization: `Bearer ${token}`,
                accept: 'text/event-stream',
              },
              signal,
            });
            if (!response.ok || !response.body) {
              throw new Error(`Feishu event stream returned HTTP ${String(response.status)}`);
            }
            connected = true;
            if (hasConnectedOnce) {
              reconnectCount += 1;
            }
            hasConnectedOnce = true;
            attempt = 0;
            if (!firstConnectSettled) {
              firstConnectSettled = true;
              resolveFirstConnect();
            }
            await consumeSseBody(response.body);
          } catch {
            // Expected on abort or simulated disconnect; retry with exponential backoff if still running.
          } finally {
            connected = false;
          }

          if (!running || signal.aborted) break;
          attempt += 1;
          const delayMs = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
          await sleep(delayMs, signal);
        }
        if (!firstConnectSettled) {
          firstConnectSettled = true;
          resolveFirstConnect();
        }
      })();

      await firstConnectPromise;
    },

    async stop(): Promise<void> {
      running = false;
      connected = false;
      abortController?.abort();
      if (loopPromise) {
        await loopPromise.catch(() => undefined);
      }
    },

    handleIncomingEvent,

    getState(): FeishuLongConnectionState {
      return {
        connected,
        lastSeq,
        reconnectCount,
        processedEventCount,
      };
    },
  };
}
