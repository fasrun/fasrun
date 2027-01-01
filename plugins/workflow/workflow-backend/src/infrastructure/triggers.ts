import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { WorkflowTriggerSchema, type WorkflowTrigger } from '@fasrun/plugin-workflow-common';
import { and, eq } from 'drizzle-orm';
import { workflowTrigger as t } from './schema/index.js';
import type { Envelope } from '../application/sealed.js';
import { conflict } from './repository.js';
export interface StoredTrigger {
  orgId: string;
  trigger: WorkflowTrigger;
  createdBy: string;
  version: number;
  webhookSecretEnvelope: Envelope | null;
  receipts: Record<string, number>;
  lastTriggeredAt: Date | null;
}
export interface TriggerStore {
  list(org: string, id?: string): Promise<StoredTrigger[]>;
  insert(item: StoredTrigger): Promise<void>;
  change(org: string, id: string, version: number, fn: (row: StoredTrigger) => StoredTrigger | null): Promise<void>;
}
function stored(row: typeof t.$inferSelect): StoredTrigger {
  const {
    orgId,
    createdBy,
    version,
    lastTriggeredAt,
    webhookSecretEnvelope,
    receipts,
    id,
    definitionId,
    teamId,
    kind,
    config,
    enabled,
  } = row;
  return {
    orgId,
    createdBy,
    version,
    lastTriggeredAt,
    webhookSecretEnvelope: webhookSecretEnvelope as Envelope | null,
    receipts: receipts as Record<string, number>,
    trigger: WorkflowTriggerSchema.parse({ id, definitionId, teamId, kind, config, enabled }),
  };
}
export function createPostgresTriggerStore(db: OrgScopedDatabaseService): TriggerStore {
  const where = (org: string, id?: string) => and(eq(t.orgId, org), id ? eq(t.id, id) : undefined);
  function values({ trigger, ...item }: StoredTrigger) {
    return { ...item, ...trigger, updatedAt: new Date() };
  }
  return {
    list: (org, id) => db.withOrg(org, async (tx) => (await tx.select().from(t).where(where(org, id))).map(stored)),
    insert: (item) =>
      db.withOrg(item.orgId, async (tx) => {
        await tx.insert(t).values(values(item));
      }),
    change: (org, id, version, fn) =>
      db.withOrg(org, async (tx) => {
        const [row] = await tx.select().from(t).where(where(org, id)).for('update');
        if (!row || row.version !== version) throw conflict();
        const next = fn(stored(row));
        if (next) await tx.update(t).set(values(next)).where(where(org, id));
        else await tx.delete(t).where(where(org, id));
      }),
  };
}
export function createMemoryTriggerStore(): TriggerStore {
  const data = new Map<string, StoredTrigger>();
  return {
    list: (org, id) =>
      Promise.resolve(
        structuredClone([...data.values()].filter((r) => r.orgId === org && (!id || r.trigger.id === id))),
      ),
    insert(item) {
      if (data.has(item.trigger.id)) throw conflict();
      data.set(item.trigger.id, structuredClone(item));
      return Promise.resolve();
    },
    change(org, id, version, fn) {
      const row = data.get(id);
      if (!row || row.orgId !== org || row.version !== version) throw conflict();
      const next = fn(structuredClone(row));
      if (next) data.set(id, next);
      else data.delete(id);
      return Promise.resolve();
    },
  };
}
