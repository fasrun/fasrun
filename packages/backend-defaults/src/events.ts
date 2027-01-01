// In-process event bus with event-ID deduplication and optional HTTP relay (SF-5 D-1).
import type { EventMeta, EventsService, PublishEventOptions } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';

type EventHandler = (payload: unknown, meta?: EventMeta) => Promise<void>;

export interface DefaultEventsService extends EventsService {
  /** Number of unique event IDs seen by this bus instance. */
  readonly deliveredCount: number;
  /** Subscriber failures, excluding relay and diagnostic callback failures. */
  readonly handlerErrorCount: number;
}

export interface CreateEventsServiceOptions {
  /** Optional bounded capacity of the deduplication set (defaults to 10_000). */
  maxSeenIds?: number;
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

  return {
    get handlerErrorCount() {
      return handlerErrorCount;
    },
    get deliveredCount() {
      return seen.size;
    },

    async publish(topic: string, payload: unknown, publishOptions?: PublishEventOptions): Promise<void> {
      const eventId = publishOptions?.eventId ?? newId('evt');
      if (!remember(eventId)) return;

      const meta: EventMeta = {
        eventId,
        topic,
        ...(publishOptions?.orgId ? { orgId: publishOptions.orgId } : {}),
        publishedAt: new Date().toISOString(),
      };

      const targets = [...(handlers.get(topic) ?? []), ...(handlers.get('*') ?? [])];
      for (const handler of targets) {
        try {
          await handler(payload, meta);
        } catch (error) {
          handlerErrorCount++;
          try {
            await Promise.resolve(options.onHandlerError?.(error, meta));
          } catch {
            // Diagnostics must not interrupt delivery either.
          }
        }
      }
      if (options.relay) {
        await options.relay(meta, payload);
      }
    },

    subscribe(topic: string, handler: EventHandler): void {
      const list = handlers.get(topic);
      if (list) list.push(handler);
      else handlers.set(topic, [handler]);
    },
  };
}
