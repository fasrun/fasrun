import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { WorkflowTriggerSchema, type WorkflowTrigger } from '@fasrun/plugin-workflow-common';
import { and, eq, sql } from 'drizzle-orm';
import type { Run } from './repository.js';
import { workflowTrigger as t, webhookRoute, workflowRun } from './schema/index.js';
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
  persistent?: boolean;
  route(id: string): Promise<string | undefined>;
  list(org: string, id?: string): Promise<StoredTrigger[]>;
  insert(item: StoredTrigger): Promise<void>;
  change(
    org: string,
    id: string,
    version: number,
    fn: (row: StoredTrigger) => StoredTrigger | null,
    launch?: { run: Run; create: (run: Run) => Promise<void> },
  ): Promise<void>;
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
    persistent: true,
    route: (id) =>
      db.db.transaction(async (tx) => {
        await tx.execute(sql`select set_config('fasrun.webhook_trigger_id', ${id}, true)`);
        const [match] = await tx
          .select({ orgId: webhookRoute.orgId })
          .from(webhookRoute)
          .where(eq(webhookRoute.id, id));
        return match?.orgId;
      }),
    list: (org, id) => db.withOrg(org, async (tx) => (await tx.select().from(t).where(where(org, id))).map(stored)),
    insert: (item) =>
      db.withOrg(item.orgId, async (tx) => {
        await tx.insert(t).values(values(item));
        if (item.trigger.kind === 'webhook')
          await tx.insert(webhookRoute).values({ orgId: item.orgId, id: item.trigger.id });
      }),
    change: (org, id, version, fn, launch) =>
      db.withOrg(org, async (tx) => {
        const [row] = await tx.select().from(t).where(where(org, id)).for('update');
        if (!row || row.version !== version) throw conflict();
        const next = fn(stored(row));
        // Commit the replay receipt and the run together, before driving any node.
        if (launch) await tx.insert(workflowRun).values(launch.run);
        if (next) await tx.update(t).set(values(next)).where(where(org, id));
        else await tx.delete(t).where(where(org, id));
      }),
  };
}
export function createMemoryTriggerStore(): TriggerStore {
  const data = new Map<string, StoredTrigger>();
  return {
    route: (id) => Promise.resolve(data.get(id)?.orgId),
    list: (org, id) =>
      Promise.resolve(
        structuredClone([...data.values()].filter((r) => r.orgId === org && (!id || r.trigger.id === id))),
      ),
    insert(item) {
      if (data.has(item.trigger.id)) throw conflict();
      data.set(item.trigger.id, structuredClone(item));
      return Promise.resolve();
    },
    async change(org, id, version, fn, launch) {
      const row = data.get(id);
      if (!row || row.orgId !== org || row.version !== version) throw conflict();
      const next = fn(structuredClone(row));
      if (next) data.set(id, next);
      if (launch)
        try {
          await launch.create(launch.run);
        } catch (error) {
          data.set(id, row);
          throw error;
        }
      if (!next) data.delete(id);
      return Promise.resolve();
    },
  };
}
