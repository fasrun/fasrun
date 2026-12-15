// Org-scoped real-time Server-Sent Events (SSE) hub for todo counts, notifications, and execution updates (SF-7 T004, D-4, R-entry-004).
import type { EntrySseEvent, EntrySseEventType } from '@fasrun/plugin-entry-common';
import type { EntryEventStreamHub } from '@fasrun/plugin-entry-node';

export function createEntryEventStreamHub(): EntryEventStreamHub {
  const listenersByOrg = new Map<string, Set<(event: EntrySseEvent) => void>>();
  let seq = 0;

  return {
    publish(orgId: string, type: EntrySseEventType, payload: Readonly<Record<string, unknown>>): EntrySseEvent {
      seq += 1;
      const event: EntrySseEvent = {
        seq,
        type,
        orgId,
        occurredAt: new Date().toISOString(),
        payload,
      };
      const subscribers = listenersByOrg.get(orgId);
      if (subscribers) {
        for (const listener of subscribers) {
          listener(event);
        }
      }
      return event;
    },

    subscribe(orgId: string, listener: (event: EntrySseEvent) => void): () => void {
      let set = listenersByOrg.get(orgId);
      if (!set) {
        set = new Set();
        listenersByOrg.set(orgId, set);
      }
      set.add(listener);
      return () => {
        set.delete(listener);
        if (set.size === 0) {
          listenersByOrg.delete(orgId);
        }
      };
    },

    getSubscriberCount(orgId?: string): number {
      if (orgId) return listenersByOrg.get(orgId)?.size ?? 0;
      let total = 0;
      for (const set of listenersByOrg.values()) total += set.size;
      return total;
    },
  };
}
