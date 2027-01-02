// Org-scoped real-time Server-Sent Events (SSE) hub for todo counts, notifications, and execution updates (SF-7 T004, D-4, R-entry-004).
import type { EntrySseEvent, EntrySseEventType } from '@fasrun/plugin-entry-common';
import type { EntryEventStreamHub } from '@fasrun/plugin-entry-node';

export function createEntryEventStreamHub(
  relay?: (event: EntrySseEvent) => void,
): EntryEventStreamHub & { receive(event: EntrySseEvent): void } {
  const listenersByOrg = new Map<string, Set<(event: EntrySseEvent) => void>>();
  let seq = 0;

  const highWater = new Map<string, number>();
  const buffers = new Map<string, EntrySseEvent[]>();
  function receive(event: EntrySseEvent) {
    if (!Number.isSafeInteger(event.seq) || event.seq < 0) return;
    seq = Math.max(seq, event.seq);
    highWater.set(event.orgId, Math.max(highWater.get(event.orgId) ?? 0, event.seq));
    const buffer = buffers.get(event.orgId) ?? [];
    buffer.push(event);
    if (buffer.length > 256) buffer.shift();
    buffers.set(event.orgId, buffer);
    for (const listen of listenersByOrg.get(event.orgId) ?? []) listen(event);
  }
  return {
    receive,
    lastSeq: (org) => highWater.get(org) ?? 0,
    publish(orgId: string, type: EntrySseEventType, payload: Readonly<Record<string, unknown>>): EntrySseEvent {
      seq = relay ? Math.max(seq + 1, Date.now() * 1000) : seq + 1;
      const event: EntrySseEvent = {
        seq,
        type,
        orgId,
        occurredAt: new Date().toISOString(),
        payload,
      };
      receive(event);
      relay?.(event);
      return event;
    },

    subscribe(orgId: string, listener: (event: EntrySseEvent) => void, afterSeq?: number): () => void {
      let set = listenersByOrg.get(orgId);
      if (!set) {
        set = new Set();
        listenersByOrg.set(orgId, set);
      }
      set.add(listener);
      if (afterSeq !== undefined)
        for (const event of buffers.get(orgId) ?? []) if (event.seq > afterSeq) listener(event);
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
