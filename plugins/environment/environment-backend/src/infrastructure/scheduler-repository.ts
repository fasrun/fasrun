import type { ExecutionModelFields } from '@fasrun/plugin-environment-common';
// Transactional PostgreSQL repository for 3-tier concurrency scheduling, node slot claims, and quota cooldowns (SF-6 T003, D-3, R-environment-003).
import { executionCodeFor } from './environment-repository.js';
import type { DatabaseTransaction, OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type {
  CallMode,
  ExecutionNodeRecord,
  ExecutionRunRecord,
  ExecutionRunStatus,
  ExecutorKey,
  NodeStatus,
  QueueReason,
} from '@fasrun/plugin-environment-common';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { ActiveConcurrencySnapshot } from '../application/scheduler-policy.js';
import { executionNode, executionRun } from './schema/index.js';

function toNodeRecord(row: typeof executionNode.$inferSelect): ExecutionNodeRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    ownerMemberId: row.ownerMemberId,
    teamIds: [...row.teamIds],
    name: row.name,
    nodeVersion: row.nodeVersion,
    status: row.status as NodeStatus,
    executors: row.executors.map((e) => ({ ...e })),
    enabledCallModes: [...row.enabledCallModes],
    personalQuotaCooldownUntil: row.personalQuotaCooldownUntil ? row.personalQuotaCooldownUntil.toISOString() : null,
    labels: { ...row.labels },
    cachedRepos: [...row.cachedRepos],
    maxConcurrency: row.maxConcurrency,
    activeRuns: row.activeRuns,
    certFingerprint: row.certFingerprint,
    certRevokedAt: row.certRevokedAt ? row.certRevokedAt.toISOString() : null,
    lastSeenAt: row.lastSeenAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toRunRecord(row: typeof executionRun.$inferSelect): ExecutionRunRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    workId: row.workId,
    stepRunId: row.stepRunId,
    teamId: row.teamId,
    executionCode: row.executionCode,
    attemptNumber: row.attemptNumber,
    executorKey: row.executorKey as ExecutorKey,
    callMode: row.callMode as CallMode,
    nodeId: row.nodeId,
    branchName: row.branchName,
    status: row.status as ExecutionRunStatus,
    queueReason: (row.queueReason as QueueReason | null) ?? null,
    infraRetryCount: row.infraRetryCount,
    activeElapsedMs: row.activeElapsedMs,
    lastSeqAcked: row.lastSeqAcked,
    agentIdentityId: row.agentIdentityId,
    modelKeyId: row.modelKeyId,
    requestedModel: row.requestedModel,
    resolvedModel: row.resolvedModel,
    actualModel: row.actualModel,
    reasoningEffort: row.reasoningEffort,
    modelTier: row.modelTier,
    modelRoutingReason: row.modelRoutingReason,
    usageSummary: row.usageSummary ? { ...row.usageSummary } : null,
    outputDataRef: row.outputDataRef,
    evidenceRefs: [...row.evidenceRefs],
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface ClaimAndUpsertRunInput {
  readonly runId?: string;
  readonly orgId: string;
  readonly workId: string;
  readonly stepRunId: string;
  readonly teamId: string | null;
  readonly workSeq?: number | undefined;
  readonly attemptNumber: number;
  readonly executorKey: ExecutorKey;
  readonly callMode: CallMode;
  readonly nodeId: string;
  readonly routing?: ExecutionModelFields | undefined;
  readonly branchName: string;
  readonly createdBy: string;
  readonly now: Date;
}

export interface UpsertQueuedRunInput {
  readonly runId?: string;
  readonly orgId: string;
  readonly workId: string;
  readonly stepRunId: string;
  readonly teamId: string | null;
  readonly workSeq?: number | undefined;
  readonly attemptNumber: number;
  readonly executorKey: ExecutorKey;
  readonly callMode: CallMode;
  readonly routing?: ExecutionModelFields | undefined;
  readonly branchName: string;
  readonly queueReason: QueueReason;
  readonly createdBy: string;
  readonly now: Date;
}

export interface SchedulerTxRepository {
  listOrgNodes(): Promise<readonly ExecutionNodeRecord[]>;
  getActiveConcurrency(): Promise<ActiveConcurrencySnapshot>;
  claimNodeAndUpsertRun(input: ClaimAndUpsertRunInput): Promise<ExecutionRunRecord>;
  upsertQueuedRun(input: UpsertQueuedRunInput): Promise<ExecutionRunRecord>;
}

export interface SchedulerRepository {
  withOrgDispatchLock<T>(orgId: string, fn: (txRepo: SchedulerTxRepository) => Promise<T>): Promise<T>;
  setNodePersonalQuotaCooldown(
    orgId: string,
    nodeId: string,
    cooldownUntil: Date | null,
    now?: Date,
  ): Promise<ExecutionNodeRecord | undefined>;
  releaseRunSlot(
    orgId: string,
    runId: string,
    finalStatus: 'completed' | 'failed' | 'cancelled' | 'taken_over',
    now?: Date,
  ): Promise<ExecutionRunRecord | undefined>;
}

const ACTIVE_RUN_STATUSES: ExecutionRunStatus[] = ['preparing', 'running', 'waiting_input'];

async function activeConcurrency(tx: DatabaseTransaction, orgId: string) {
  const rows = await tx
    .select({ teamId: executionRun.teamId, count: sql<number>`count(*)::int` })
    .from(executionRun)
    .where(and(eq(executionRun.orgId, orgId), inArray(executionRun.status, ACTIVE_RUN_STATUSES)))
    .groupBy(executionRun.teamId);
  return {
    orgActiveRuns: rows.reduce((sum, row) => sum + row.count, 0),
    activeRunsByTeam: Object.fromEntries(rows.flatMap((row) => (row.teamId ? [[row.teamId, row.count]] : []))),
  };
}
export function readActiveConcurrency(database: OrgScopedDatabaseService, orgId: string) {
  return database.withOrg(orgId, (tx) => activeConcurrency(tx, orgId));
}
export function createSchedulerRepository(database: OrgScopedDatabaseService): SchedulerRepository {
  return {
    async withOrgDispatchLock(orgId, fn) {
      return database.withOrg(orgId, async (tx) => {
        // Serialize concurrent scheduling decisions within the same organization without cross-org contention.
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`env_sched:${orgId}`}))`);

        const txRepo: SchedulerTxRepository = {
          async listOrgNodes() {
            const rows = await tx
              .select()
              .from(executionNode)
              .where(eq(executionNode.orgId, orgId))
              .orderBy(asc(executionNode.createdAt), asc(executionNode.id));
            return rows.map(toNodeRecord);
          },

          getActiveConcurrency: () => activeConcurrency(tx, orgId),
          async claimNodeAndUpsertRun(input) {
            await tx
              .update(executionNode)
              .set({
                activeRuns: sql`${executionNode.activeRuns} + 1`,
                updatedAt: input.now,
                version: sql`${executionNode.version} + 1`,
              })
              .where(and(eq(executionNode.orgId, orgId), eq(executionNode.id, input.nodeId)));

            if (input.runId) {
              const [updated] = await tx
                .update(executionRun)
                .set({
                  ...input.routing,
                  nodeId: input.nodeId,
                  callMode: input.callMode,
                  status: 'preparing',
                  queueReason: null,
                  startedAt: input.now,
                  updatedAt: input.now,
                  version: sql`${executionRun.version} + 1`,
                })
                .where(and(eq(executionRun.orgId, orgId), eq(executionRun.id, input.runId)))
                .returning();
              if (updated) return toRunRecord(updated);
            }

            const [created] = await tx
              .insert(executionRun)
              .values({
                id: input.runId ?? newId('run'),
                orgId,
                workId: input.workId,
                stepRunId: input.stepRunId,
                teamId: input.teamId,
                executionCode: await executionCodeFor(tx, input),
                attemptNumber: input.attemptNumber,
                executorKey: input.executorKey,
                callMode: input.callMode,
                nodeId: input.nodeId,
                branchName: input.branchName,
                ...input.routing,
                status: 'preparing',
                queueReason: null,
                startedAt: input.now,
                createdAt: input.now,
                updatedAt: input.now,
                createdBy: input.createdBy,
              })
              .returning();
            return toRunRecord(created!);
          },

          async upsertQueuedRun(input) {
            if (input.runId) {
              const [updated] = await tx
                .update(executionRun)
                .set({
                  ...input.routing,
                  nodeId: null,
                  status: 'queued',
                  queueReason: input.queueReason,
                  updatedAt: input.now,
                  version: sql`${executionRun.version} + 1`,
                })
                .where(and(eq(executionRun.orgId, orgId), eq(executionRun.id, input.runId)))
                .returning();
              if (updated) return toRunRecord(updated);
            }

            const [created] = await tx
              .insert(executionRun)
              .values({
                id: input.runId ?? newId('run'),
                orgId,
                workId: input.workId,
                stepRunId: input.stepRunId,
                teamId: input.teamId,
                executionCode: await executionCodeFor(tx, input),
                attemptNumber: input.attemptNumber,
                executorKey: input.executorKey,
                callMode: input.callMode,
                nodeId: null,
                branchName: input.branchName,
                ...input.routing,
                status: 'queued',
                queueReason: input.queueReason,
                createdAt: input.now,
                updatedAt: input.now,
                createdBy: input.createdBy,
              })
              .returning();
            return toRunRecord(created!);
          },
        };

        return fn(txRepo);
      });
    },

    async setNodePersonalQuotaCooldown(orgId, nodeId, cooldownUntil, now = new Date()) {
      return database.withOrg(orgId, async (tx) => {
        const [updated] = await tx
          .update(executionNode)
          .set({
            personalQuotaCooldownUntil: cooldownUntil,
            updatedAt: now,
            version: sql`${executionNode.version} + 1`,
          })
          .where(and(eq(executionNode.orgId, orgId), eq(executionNode.id, nodeId)))
          .returning();
        return updated ? toNodeRecord(updated) : undefined;
      });
    },

    async releaseRunSlot(orgId, runId, finalStatus, now = new Date()) {
      return database.withOrg(orgId, async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`env_sched:${orgId}`}))`);
        const [existing] = await tx
          .select()
          .from(executionRun)
          .where(and(eq(executionRun.orgId, orgId), eq(executionRun.id, runId)));
        // Infra exhaustion detaches the node and releases the slot before notifying
        // the lifecycle. A pending manual takeover must still be able to finish.
        if (
          !existing ||
          (['completed', 'failed', 'cancelled', 'taken_over'].includes(existing.status) &&
            !(
              finalStatus === 'taken_over' &&
              existing.status === 'failed' &&
              !existing.nodeId &&
              existing.infraRetryCount > 0
            ))
        )
          return undefined;

        const [updated] = await tx
          .update(executionRun)
          .set({
            status: finalStatus,
            queueReason: null,
            finishedAt: now,
            updatedAt: now,
            version: sql`${executionRun.version} + 1`,
          })
          .where(and(eq(executionRun.orgId, orgId), eq(executionRun.id, runId)))
          .returning();

        if (existing.nodeId && ACTIVE_RUN_STATUSES.includes(existing.status as ExecutionRunStatus)) {
          await tx
            .update(executionNode)
            .set({
              activeRuns: sql`GREATEST(${executionNode.activeRuns} - 1, 0)`,
              updatedAt: now,
              version: sql`${executionNode.version} + 1`,
            })
            .where(and(eq(executionNode.orgId, orgId), eq(executionNode.id, existing.nodeId)));
        }

        return toRunRecord(updated!);
      });
    },
  };
}
