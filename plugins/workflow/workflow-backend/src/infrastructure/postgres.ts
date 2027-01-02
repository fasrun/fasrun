import { checkWait, checkpointState } from './repository.js';
import type { OrgScopedDatabaseService, DatabaseTransaction } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import {
  ApprovalFormSchema,
  WorkflowDefinitionSchema,
  type WorkflowNodeExecution,
} from '@fasrun/plugin-workflow-common';
import { and, eq, desc, lte, or, inArray } from 'drizzle-orm';
import {
  workflowDefinition as d,
  workflowRun as r,
  workflowNodeExecution as n,
  workflowWaitCheckpoint as w,
} from './schema/index.js';
import { conflict, missing, type WorkflowRepository, type Run, type Definition } from './repository.js';
import type { Session } from '../application/graph-runner.js';

function definition(row: typeof d.$inferSelect): Definition {
  return {
    ...WorkflowDefinitionSchema.parse({
      id: row.id,
      name: row.name,
      teamId: row.teamId,
      version: row.publishedVersion,
      status: row.status,
      graph: row.draftGraph,
      limits: row.limits,
      webhookMode: row.webhookMode ?? undefined,
    }),
    orgId: row.orgId,
    createdBy: row.createdBy,
    revision: row.version,
    published: row.publishedGraph ? WorkflowDefinitionSchema.parse(row.publishedGraph) : null,
  };
}
function run(row: typeof r.$inferSelect): Run {
  const { orgId, id, teamId, definitionId, definitionVersion, createdBy, triggerKind, durationMs } = row;
  return {
    orgId,
    id,
    teamId,
    definitionId,
    definitionVersion,
    createdBy,
    triggerKind,
    durationMs,
    status: row.status as Run['status'],
    commandState: row.commandState as Run['commandState'],
    summary: row.summary as Run['summary'],
  };
}
const active = (org: string, id: string) => and(eq(w.orgId, org), eq(w.runId, id), eq(w.status, 'waiting'));
export function createPostgresWorkflowRepository(
  db: OrgScopedDatabaseService,
  invalidate?: (tx: DatabaseTransaction, org: string, id: string) => Promise<void>,
): WorkflowRepository {
  async function endWaits(tx: DatabaseTransaction, org: string, id: string) {
    const expired = await tx
      .update(w)
      .set({ status: 'expired', graphState: {}, updatedAt: new Date() })
      .where(active(org, id))
      .returning({ kind: w.waitKind });
    if (expired.some((row) => row.kind === 'human')) await invalidate?.(tx, org, id);
  }
  return {
    persistent: true,
    definitions: (org) =>
      db.withOrg(org, async (tx) =>
        (await tx.select().from(d).where(eq(d.orgId, org)).orderBy(desc(d.createdAt))).map(definition),
      ),
    definition: (org, id) =>
      db.withOrg(
        org,
        async (tx) =>
          (
            await tx
              .select()
              .from(d)
              .where(and(eq(d.orgId, org), eq(d.id, id)))
          ).map(definition)[0],
      ),
    saveDefinition: (def) =>
      db.withOrg(def.orgId, async (tx) => {
        const values = {
          status: def.status,
          draftGraph: def.graph,
          publishedVersion: def.version,
          publishedGraph: def.published,
          limits: def.limits,
          webhookMode: def.webhookMode ?? null,
        };
        const [row] =
          def.revision === 0
            ? await tx
                .insert(d)
                .values({
                  ...values,
                  id: def.id,
                  name: def.name,
                  orgId: def.orgId,
                  teamId: def.teamId,
                  createdBy: def.createdBy,
                })
                .returning()
            : await tx
                .update(d)
                .set({ ...values, version: def.revision + 1, updatedAt: new Date() })
                .where(and(eq(d.orgId, def.orgId), eq(d.id, def.id), eq(d.version, def.revision)))
                .returning();
        if (!row) throw conflict();
        return definition(row);
      }),
    runs: (org) =>
      db.withOrg(org, async (tx) =>
        (await tx.select().from(r).where(eq(r.orgId, org)).orderBy(desc(r.createdAt))).map(run),
      ),
    run: (org, id) =>
      db.withOrg(
        org,
        async (tx) =>
          (
            await tx
              .select()
              .from(r)
              .where(and(eq(r.orgId, org), eq(r.id, id)))
          ).map(run)[0],
      ),
    create: (row) =>
      db.withOrg(row.orgId, async (tx) => {
        await tx.insert(r).values(row);
      }),
    command: (org, id, commandState, expectedWaitId) =>
      db.withOrg(org, async (tx) => {
        const [old] = await tx
          .select()
          .from(r)
          .where(and(eq(r.orgId, org), eq(r.id, id)))
          .for('update');
        if (!old) throw missing();
        if (expectedWaitId) {
          const [pending] = await tx
            .select({ timeout: w.timeoutAt })
            .from(w)
            .where(and(active(org, id), eq(w.id, expectedWaitId), eq(w.waitKind, 'human')))
            .for('update');
          if (!pending || (pending.timeout && pending.timeout.getTime() <= Date.now())) throw conflict();
        }
        if (old.commandState === commandState) return;
        if (!['running', 'waiting'].includes(old.status)) throw conflict();
        if (commandState === 'aborted') await endWaits(tx, org, id);
        await tx
          .update(r)
          .set({ commandState, ...(commandState === 'aborted' ? { status: 'aborted' } : {}), updatedAt: new Date() })
          .where(and(eq(r.orgId, org), eq(r.id, id)));
      }),
    append: (row, node) =>
      db.withOrg(row.orgId, async (tx) => {
        await tx
          .insert(n)
          .values({ ...node, id: newId('wfn'), orgId: row.orgId, runId: row.id, createdBy: row.createdBy });
      }),
    nodes: (org, id) =>
      db.withOrg(org, async (tx) =>
        (
          await tx
            .select()
            .from(n)
            .where(and(eq(n.orgId, org), eq(n.runId, id)))
            .orderBy(n.createdAt, n.id)
        ).map(
          ({ nodeId, nodeKind, status, inputsSummary, outputsSummary, tainted, errorCode, errorKind, durationMs }) =>
            ({
              nodeId,
              nodeKind,
              status,
              inputsSummary,
              outputsSummary,
              tainted,
              durationMs,
              ...(errorCode ? { errorCode, errorKind } : {}),
            }) as WorkflowNodeExecution,
        ),
      ),
    settle: (row, waits, state) =>
      db.withOrg(row.orgId, async (tx) => {
        const { orgId, id, status, durationMs, summary } = row;
        const changed = await tx
          .update(r)
          .set({ status, durationMs, summary, updatedAt: new Date() })
          .where(and(eq(r.orgId, orgId), eq(r.id, id), eq(r.status, 'running')))
          .returning();
        if (!changed.length) throw conflict();
        if (!waits.length) {
          await endWaits(tx, orgId, id);
          return;
        }
        const graphState = checkpointState(state);
        for (const item of waits) {
          const saved = await tx
            .insert(w)
            .values({
              ...item,
              timeoutAt: new Date(item.timeoutAt),
              id: item.id,
              resumeAt: item.resumeAt ? new Date(item.resumeAt) : null,
              orgId,
              runId: id,
              status: 'waiting',
              createdBy: row.createdBy,
              graphState,
            })
            .onConflictDoUpdate({
              target: [w.orgId, w.tokenDigest],
              set: { graphState, updatedAt: new Date() },
              setWhere: active(orgId, id)!,
            })
            .returning({ id: w.id });
          if (!saved.length) throw conflict();
        }
      }),
    lookup: (org, h) =>
      db.withOrg(org, async (tx) => {
        const [item] = await tx
          .select({ run: r, waitKind: w.waitKind })
          .from(w)
          .innerJoin(r, and(eq(w.orgId, r.orgId), eq(w.runId, r.id)))
          .where(and(eq(w.orgId, org), eq(w.tokenDigest, h)));
        return item ? { ...run(item.run), waitKind: item.waitKind } : undefined;
      }),
    fail: (org, id, waitId) =>
      db.withOrg(org, async (tx) => {
        const cond = and(eq(r.orgId, org), eq(r.id, id), inArray(r.status, ['running', 'waiting']));
        const [row] = await tx.select({ id: r.id }).from(r).where(cond).for('update');
        if (!row) return;
        if (
          waitId &&
          !(
            await tx
              .select({ id: w.id })
              .from(w)
              .where(and(active(org, id), eq(w.id, waitId)))
          ).length
        )
          return;
        await tx.update(r).set({ status: 'failed', updatedAt: new Date() }).where(cond);
        await endWaits(tx, org, id);
      }),
    // Claim one locked run and consume its due checkpoint in this same transaction.
    // No executor or external authorization calls while holding row locks.
    takeDue: (org, now) =>
      db.withOrg(org, async (tx) => {
        const at = new Date(now);
        const [item] = await tx
          .select({ record: r, waitId: w.id, timeout: w.timeoutAt, state: w.graphState })
          .from(r)
          .innerJoin(w, and(eq(w.orgId, r.orgId), eq(w.runId, r.id)))
          .where(
            and(
              eq(r.orgId, org),
              eq(w.orgId, org),
              eq(r.status, 'waiting'),
              eq(w.status, 'waiting'),
              or(
                and(inArray(w.waitKind, ['timer', 'human']), lte(w.timeoutAt, at)),
                and(eq(r.commandState, 'running'), eq(w.waitKind, 'timer'), lte(w.resumeAt, at)),
              ),
            ),
          )
          .orderBy(w.resumeAt, w.id)
          .limit(1)
          .for('update', { skipLocked: true });
        if (!item) return;
        const { record, waitId } = item;
        const expired = !item.timeout || item.timeout <= at;
        record.status = expired ? 'failed' : 'running';
        await tx
          .update(r)
          .set({ status: record.status, updatedAt: at })
          .where(and(eq(r.orgId, org), eq(r.id, record.id)));
        if (expired) await endWaits(tx, org, record.id);
        else
          await tx
            .update(w)
            .set({ status: 'consumed', graphState: {}, updatedAt: at })
            .where(and(eq(w.orgId, org), eq(w.id, waitId)));
        return { run: run(record), waitId, ...(expired ? {} : { state: item.state as Session }) };
      }),
    listDueTimerWaits: (org, nowIso, limit) =>
      db.withOrg(org, async (tx) =>
        (
          await tx
            .select({ id: w.id })
            .from(w)
            .innerJoin(r, and(eq(r.orgId, w.orgId), eq(r.id, w.runId)))
            .where(
              and(
                eq(w.orgId, org),
                eq(r.status, 'waiting'),
                eq(r.commandState, 'running'),
                eq(w.status, 'waiting'),
                eq(w.waitKind, 'timer'),
                lte(w.resumeAt, new Date(nowIso)),
              ),
            )
            .orderBy(w.resumeAt, w.id)
            .limit(limit)
            .for('update', { skipLocked: true })
        ).map((x) => x.id),
      ),
    wait: (org, id) =>
      db.withOrg(org, async (tx) => {
        const [row] = await tx
          .select({ run: r, graph: w.graphState })
          .from(w)
          .innerJoin(r, and(eq(w.orgId, r.orgId), eq(w.runId, r.id)))
          .where(and(eq(w.orgId, org), eq(w.id, id), eq(w.status, 'waiting')));
        if (!row) return;
        const wait = Object.values((row.graph as Session).journal).find((j) => j.wait?.id === id)?.wait;
        return wait ? { run: run(row.run), wait } : undefined;
      }),
    async claim(org, h, now, payload, rework) {
      const state = await db.withOrg(org, async (tx) => {
        const match = and(eq(w.orgId, org), eq(w.tokenDigest, h));
        const [item] = await tx.select({ id: w.runId }).from(w).where(match);
        if (!item) throw missing();
        // Lock the run before its checkpoints, including concurrent sibling resumes.
        const filter = and(eq(r.orgId, org), eq(r.id, item.id), eq(r.commandState, 'running'), eq(r.status, 'waiting'));
        const [locked] = await tx.select().from(r).where(filter).for('update');
        if (!locked) throw conflict();
        const [wait] = await tx
          .select()
          .from(w)
          .where(and(match, eq(w.status, 'waiting')));
        if (!wait) throw conflict();
        checkWait(
          {
            resumeAt: wait.resumeAt?.toISOString(),
            formSchema: wait.formSchema ? ApprovalFormSchema.parse(wait.formSchema) : null,
          },
          now,
          payload,
          rework && wait.waitKind === 'human',
        );
        const expired = wait.timeoutAt && wait.timeoutAt.getTime() <= now;
        await tx
          .update(r)
          .set({ status: expired ? 'failed' : 'running', updatedAt: new Date() })
          .where(filter);
        await tx
          .update(w)
          .set({ status: expired ? 'expired' : 'consumed', graphState: {}, updatedAt: new Date() })
          .where(expired ? active(org, item.id) : match);
        if (expired) await invalidate?.(tx, org, item.id);
        return expired ? null : (wait.graphState as Session);
      });
      if (!state) throw conflict();
      return state;
    },
  };
}
