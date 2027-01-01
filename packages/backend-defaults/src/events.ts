// In-process event bus with event-ID deduplication and optional HTTP relay (SF-5 D-1).
import type { EventMeta, EventsService, PublishEventOptions } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';

type EventHandler = (payload: unknown, meta?: EventMeta) => Promise<void>;

export interface DomainEventRecord {
  meta: EventMeta;
  payload: unknown;
  attempts: number;
  nextAttemptAt: string;
  dead: boolean;
  lastError?: string | null;
  leaseVersion?: number;
}
// Durable adapters must enforce uniqueness on (orgId, eventId) and lease rows when polling concurrently.
export interface DomainEventOutboxStore {
  enqueue(event: DomainEventRecord): Promise<void | boolean>;
  listPending(
    now: string,
    limit: number,
    dead?: boolean,
    orgId?: string,
    onlyEventId?: string,
  ): Promise<readonly DomainEventRecord[]>;
  markDelivered(eventId: string, event?: DomainEventRecord): Promise<void>;
  markFailed(
    eventId: string,
    state: Pick<DomainEventRecord, 'attempts' | 'nextAttemptAt' | 'dead'>,
    event?: DomainEventRecord,
  ): Promise<void>;
}
export interface DefaultEventsService extends EventsService {
  /** Number of unique event IDs seen by this bus instance. */
  readonly deliveredCount: number;
  /** Subscriber failures, excluding relay and diagnostic callback failures. */
  readonly handlerErrorCount: number;
  retryPending(limit?: number, orgId?: string, onlyEventId?: string): Promise<void>;
  listDeadLetters(limit?: number, orgId?: string): Promise<readonly DomainEventRecord[]>;
}

export interface CreateEventsServiceOptions {
  /** Optional bounded capacity of the deduplication set (defaults to 10_000). */
  maxSeenIds?: number;
  tenantEventsOnly?: boolean;
  outboxStore?: DomainEventOutboxStore;
  maxAttempts?: number;
  clock?: () => Date;
  /** Subscribers are observers. Rejecting a command requires a synchronous check before publication. */
  onHandlerError?: (error: unknown, meta: EventMeta) => void;
  /** Invoked once per unique event. Relay failures still reject publish(). */
  relay?: (meta: EventMeta, payload: unknown) => Promise<void>;
}

/** Creates an EventsService with idempotent event-ID deduplication. */
export function createEventsService(options: CreateEventsServiceOptions = {}): DefaultEventsService {
  const maxSeen = options.maxSeenIds ?? 10_000;
  let handlerErrorCount = 0;
  const seen = new Set<string>();
  const handlers = new Map<string, EventHandler[]>();

  function remember(eventId: string): boolean {
    if (seen.has(eventId)) return false;
    seen.add(eventId);
    if (seen.size > maxSeen) {
      const oldest = seen.values().next().value;
      if (oldest !== undefined) seen.delete(oldest);
    }
    return true;
  }

  const store = options.outboxStore;
  const now = () => options.clock?.() ?? new Date();
  async function deliver(event: DomainEventRecord) {
    const { meta, payload, attempts } = event;
    let failed = false;
    const topic = meta.topic;
    const targets = [...(handlers.get(topic) ?? []), ...(handlers.get('*') ?? [])];
    for (const handler of targets) {
      try {
        await handler(payload, meta);
      } catch (error) {
        failed = true;
        handlerErrorCount++;
        try {
          await Promise.resolve(options.onHandlerError?.(error, meta));
        } catch {
          // Diagnostics must not interrupt delivery either.
        }
      }
    }
    if (options.relay) {
      try {
        await options.relay(meta, payload);
      } catch (error) {
        if (!store) throw error;
        failed = true;
      }
    }
    if (!store || (!meta.orgId && options.tenantEventsOnly)) return;
    if (!failed) return store.markDelivered(meta.eventId, event);
    await store.markFailed(
      meta.eventId,
      {
        attempts: attempts + 1,
        dead: attempts + 1 >= (options.maxAttempts ?? 5),
        nextAttemptAt: new Date(now().getTime() + Math.min(3600000, 1000 * 2 ** attempts)).toISOString(),
      },
      event,
    );
  }
  return {
    async retryPending(limit = 100, orgId, onlyEventId) {
      for (const event of (await store?.listPending(now().toISOString(), limit, false, orgId, onlyEventId)) ?? [])
        if (!event.dead && event.nextAttemptAt <= now().toISOString()) await deliver(event);
    },
    async listDeadLetters(limit = 100, orgId) {
      return store ? (await store.listPending(now().toISOString(), limit, true, orgId)).filter((e) => e.dead) : [];
    },
    get handlerErrorCount() {
      return handlerErrorCount;
    },
    get deliveredCount() {
      return seen.size;
    },

    async publish(topic: string, payload: unknown, publishOptions?: PublishEventOptions): Promise<void> {
      const eventId = publishOptions?.eventId ?? newId('evt');
      const dedupeKey = JSON.stringify([publishOptions?.orgId, eventId]);
      if (!remember(dedupeKey)) return;

      const meta: EventMeta = {
        eventId,
        topic,
        ...(publishOptions?.orgId ? { orgId: publishOptions.orgId } : {}),
        publishedAt: now().toISOString(),
      };

      const event = { meta, payload, attempts: 0, nextAttemptAt: meta.publishedAt, dead: false };
      if (store && (meta.orgId || !options.tenantEventsOnly)) {
        try {
          if ((await store.enqueue(event)) === false) return;
        } catch (error) {
          seen.delete(dedupeKey);
          throw error;
        }
      }
      await deliver(event);
    },

    subscribe(topic: string, handler: EventHandler): void {
      const list = handlers.get(topic);
      if (list) list.push(handler);
      else handlers.set(topic, [handler]);
    },
  };
}
