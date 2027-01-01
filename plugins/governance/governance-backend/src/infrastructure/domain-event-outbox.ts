import {
  applyFieldRedaction,
  type OrgScopedDatabaseService,
  type DomainEventOutboxStore,
  type DomainEventRecord,
} from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import { and, asc, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import { domainEventOutbox as t } from './schema/index.js';

const leaseMs = 60000;
function record(row: typeof t.$inferSelect): DomainEventRecord {
  return {
    meta: { orgId: row.orgId, eventId: row.eventId, topic: row.topic, publishedAt: row.createdAt.toISOString() },
    payload: row.payloadJson,
    attempts: row.attempts,
    dead: row.status === 'dead',
    lastError: row.lastError ? 'delivery_failed' : null,
    leaseVersion: row.version,
    nextAttemptAt: row.nextAttemptAt.toISOString(),
  };
}
export function createPostgresDomainEventOutboxStore(db: OrgScopedDatabaseService) {
  async function settle(
    id: string,
    event?: DomainEventRecord,
    failure?: Pick<DomainEventRecord, 'attempts' | 'nextAttemptAt' | 'dead'>,
  ) {
    const org = event?.meta.orgId;
    if (!org || !event.leaseVersion) throw Error('Missing tenant event lease');
    await db.withOrg(org, (tx) =>
      tx
        .update(t)
        .set({
          status: failure ? (failure.dead ? 'dead' : 'pending') : 'delivered',
          updatedAt: new Date(),
          ...(failure
            ? {
                attempts: failure.attempts,
                nextAttemptAt: new Date(failure.nextAttemptAt),
                lastError: 'delivery_failed',
              }
            : { deliveredAt: new Date(), lastError: null }),
          version: sql`${t.version}+1`,
        })
        .where(and(eq(t.orgId, org), eq(t.eventId, id), eq(t.status, 'pending'), eq(t.version, event.leaseVersion!))),
    );
  }
  const store: DomainEventOutboxStore = {
    async enqueue(event) {
      const { orgId, eventId, topic, publishedAt } = event.meta;
      if (!orgId) throw Error('Missing event organization');
      const added = await db.withOrg(orgId, (tx) =>
        tx
          .insert(t)
          .values({
            id: newId('deo'),
            orgId,
            eventId,
            topic,
            createdAt: new Date(publishedAt),
            createdBy: 'system',
            payloadJson: sql`${JSON.stringify(applyFieldRedaction(event.payload, ['secret_material']) ?? null)}::jsonb`,
            nextAttemptAt: new Date(Date.parse(event.nextAttemptAt) + leaseMs),
          })
          .onConflictDoNothing({ target: [t.orgId, t.eventId] })
          .returning({ version: t.version }),
      );
      if (!added[0]) return false;
      event.leaseVersion = added[0].version;
      return true;
    },
    async listPending(now, limit, dead, org, id) {
      if (!org) throw Error('Missing dispatch organization');
      return db.withOrg(org, async (tx) => {
        if (dead)
          return (
            await tx
              .select()
              .from(t)
              .where(and(eq(t.orgId, org), eq(t.status, 'dead')))
              .orderBy(desc(t.createdAt))
              .limit(limit)
          ).map(record);
        const rows = await tx
          .select()
          .from(t)
          .where(
            and(
              eq(t.orgId, org),
              eq(t.status, 'pending'),
              lte(t.nextAttemptAt, new Date(now)),
              id ? eq(t.eventId, id) : undefined,
            ),
          )
          .orderBy(asc(t.nextAttemptAt), asc(t.id))
          .limit(limit)
          .for('update', { skipLocked: true });
        if (rows.length)
          await tx
            .update(t)
            .set({
              version: sql`${t.version}+1`,
              updatedAt: new Date(now),
              nextAttemptAt: new Date(Date.parse(now) + leaseMs),
            })
            .where(
              and(
                eq(t.orgId, org),
                inArray(
                  t.id,
                  rows.map((r) => r.id),
                ),
              ),
            );
        return rows.map((r) => record({ ...r, version: r.version + 1 }));
      });
    },
    markDelivered: (id, event) => settle(id, event),
    markFailed: (id, failure, event) => settle(id, event, failure),
  };
  return {
    ...store,
    async counts(org: string) {
      const rows = await db.withOrg(org, (tx) =>
        tx
          .select({ status: t.status, n: sql<number>`count(*)::int` })
          .from(t)
          .where(and(eq(t.orgId, org), inArray(t.status, ['pending', 'dead'])))
          .groupBy(t.status),
      );
      return {
        pending: rows.find((r) => r.status === 'pending')?.n ?? 0,
        dead: rows.find((r) => r.status === 'dead')?.n ?? 0,
      };
    },
    async requeueDeadLetter(org: string, id: string) {
      const rows = await db.withOrg(org, (tx) =>
        tx
          .update(t)
          .set({
            status: 'pending',
            attempts: 0,
            lastError: null,
            nextAttemptAt: new Date(),
            updatedAt: new Date(),
            version: sql`${t.version}+1`,
          })
          .where(and(eq(t.orgId, org), eq(t.status, 'dead'), eq(t.eventId, id)))
          .returning({ id: t.id }),
      );
      return rows.length === 1;
    },
  };
}
