import { formatEnvTemplateCode } from '@fasrun/contracts-core';
import { nextDisplaySequence } from '@fasrun/backend-defaults';
import { formatExecutionCode, parseDisplayCode, formatNodeCode } from '@fasrun/contracts-core';
// PostgreSQL repository for environment.* tables (SF-6 T001, D-1, R-environment-001).
// Runs ONLY on fasrun-core-svc; all queries execute inside `database.withOrg(orgId, ...)` and zero row types leave this layer.
import type { DatabaseTransaction, OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId, ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type {
  CallMode,
  CallModePreference,
  ExecutionEnvTemplateInput,
  ExecutionEnvTemplateRecord,
  ExecutionNodeDeclaration,
  ExecutionNodeRecord,
  ExecutionRunRecord,
  ExecutionRunStatus,
  ExecutorKey,
  NodeCertificateRevocationRecord,
  NodeStatus,
  QueueReason,
} from '@fasrun/plugin-environment-common';
import { MemberLabelsSchema } from '@fasrun/plugin-environment-common';
import { assertNoLocalCredentialFields } from '../application/scheduler-policy.js';
import { and, asc, desc, eq, gte, or, inArray, isNull, sql } from 'drizzle-orm';
import { executionEnvTemplate, executionNode, executionRun, nodeCertificateRevocation } from './schema/index.js';

function toEnvTemplateRecord(row: typeof executionEnvTemplate.$inferSelect): ExecutionEnvTemplateRecord {
  return {
    templateCode: row.templateCode,
    id: row.id,
    orgId: row.orgId,
    name: row.name,
    templateVersion: row.templateVersion,
    ...(row.modelRouting ? { modelRouting: row.modelRouting } : {}),
    executorChain: [...row.executorChain],
    // Compatibility for the original, unedited system sandboxes only.
    callModePreference:
      /^system:org-defaults(?::|$)/.test(row.createdBy) && row.version === 1 && row.templateVersion === '1.0.0'
        ? 'personal_first'
        : (row.callModePreference as CallModePreference),
    allowApiFallback: row.allowApiFallback,
    requiredLabels: { ...row.requiredLabels },
    allowedDomains: [...row.allowedDomains],
    allowedTools: [...row.allowedTools],
    allowedModels: [...row.allowedModels],
    preHooks: [...row.preHooks],
    postHooks: [...row.postHooks],
    e2eConfig: row.e2eConfig ? { ...row.e2eConfig } : null,
    timeoutSeconds: row.timeoutSeconds,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toNodeRecord(row: typeof executionNode.$inferSelect): ExecutionNodeRecord {
  return {
    nodeCode: row.nodeCode,
    id: row.id,
    orgId: row.orgId,
    ownerMemberId: row.ownerMemberId,
    settingsRevision: row.settingsRevision,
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

function toExecutionRunRecord(row: typeof executionRun.$inferSelect): ExecutionRunRecord {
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

function toCertRevocationRecord(row: typeof nodeCertificateRevocation.$inferSelect): NodeCertificateRevocationRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    nodeId: row.nodeId,
    certFingerprint: row.certFingerprint,
    reason: row.reason,
    revokedBy: row.revokedBy,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy,
  };
}

// Standalone environment tests can enqueue runs without an orchestration work.
export async function executionCodeFor(
  tx: DatabaseTransaction,
  input: { orgId: string; workSeq?: number | undefined; attemptNumber: number },
) {
  if (input.workSeq !== undefined) return formatExecutionCode(input.workSeq, input.attemptNumber);
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'env_code:' + input.orgId},0))`);
  const [next] = await tx
    .select({ seq: sql<number>`coalesce(max(split_part(${executionRun.executionCode}, '-', 3)::integer), 0)+1` })
    .from(executionRun)
    .where(and(eq(executionRun.orgId, input.orgId), sql`${executionRun.executionCode} like 'EXE-0-%'`));
  return formatExecutionCode(0, next!.seq);
}

export interface CreateExecutionRunInput {
  readonly orgId: string;
  readonly workId: string;
  readonly stepRunId: string;
  readonly teamId?: string | null;
  readonly workSeq?: number | undefined;
  readonly attemptNumber: number;
  readonly executorKey: ExecutorKey;
  readonly callMode: CallMode;
  readonly nodeId?: string | null;
  readonly branchName: string;
  readonly status?: ExecutionRunStatus;
  readonly queueReason?: QueueReason | null;
  readonly createdBy: string;
}

export interface EnvironmentRepository {
  recordRunProgress(
    orgId: string,
    runId: string,
    nodeId: string,
    progress: {
      status?: 'running' | 'waiting_input';
      activeElapsedMs?: number;
      actualModel?: string;
      usageSummary?: ExecutionRunRecord['usageSummary'];
      outputDataRef?: string;
    },
  ): Promise<boolean>;
  createEnvTemplate(input: {
    readonly insertOnly?: boolean;
    readonly orgId: string;
    readonly template: ExecutionEnvTemplateInput;
    readonly createdBy: string;
  }): Promise<ExecutionEnvTemplateRecord>;
  updateTemplateModels(
    orgId: string,
    id: string,
    version: number,
    config: Pick<ExecutionEnvTemplateInput, 'modelRouting' | 'executorChain' | 'allowedModels' | 'callModePreference'> &
      Partial<Pick<ExecutionEnvTemplateInput, 'timeoutSeconds'>>,
  ): Promise<boolean>;
  findEnvTemplateById(orgId: string, templateId: string): Promise<ExecutionEnvTemplateRecord | undefined>;
  listEnvTemplates(orgId: string): Promise<readonly ExecutionEnvTemplateRecord[]>;

  upsertNodeByCertFingerprint(input: {
    readonly orgId: string;
    readonly certExpiresAt?: Date;
    readonly declaration: ExecutionNodeDeclaration;
    readonly status: NodeStatus;
    readonly createdBy: string;
    readonly now?: Date;
  }): Promise<ExecutionNodeRecord>;
  findNodeByCode(orgId: string, code: string): Promise<ExecutionNodeRecord | undefined>;
  findNodeById(orgId: string, nodeId: string): Promise<ExecutionNodeRecord | undefined>;
  findNodeByCertFingerprint(orgId: string, certFingerprint: string): Promise<ExecutionNodeRecord | undefined>;
  listNodes(orgId: string, filter?: { readonly status?: NodeStatus }): Promise<readonly ExecutionNodeRecord[]>;
  listEligibleOnlineNodes(orgId: string): Promise<readonly ExecutionNodeRecord[]>;
  updateNodeStatus(
    orgId: string,
    nodeId: string,
    status: NodeStatus,
    now?: Date,
  ): Promise<ExecutionNodeRecord | undefined>;
  touchNodeHeartbeat(
    orgId: string,
    nodeId: string,
    now?: Date,
    executors?: ExecutionNodeRecord['executors'],
  ): Promise<ExecutionNodeRecord | undefined>;

  revokeNodeCertificate(input: {
    readonly orgId: string;
    readonly nodeId: string;
    readonly certFingerprint: string;
    readonly reason: string;
    readonly revokedBy: string;
    readonly clearTeamIds?: boolean;
    readonly ownerRevision?: number;
    readonly now?: Date;
  }): Promise<NodeCertificateRevocationRecord>;
  isCertificateRevoked(orgId: string, certFingerprint: string): Promise<boolean>;
  listCertificateRevocations(orgId: string, nodeId?: string): Promise<readonly NodeCertificateRevocationRecord[]>;

  createRun(input: CreateExecutionRunInput): Promise<ExecutionRunRecord>;
  runsForNode(orgId: string, nodeId: string): Promise<string[]>;
  runLabels(
    orgId: string,
    ids: readonly string[],
  ): Promise<
    Map<string, Pick<ExecutionRunRecord, 'workId' | 'executionCode' | 'teamId'> & { nodeCode: string | null }>
  >;
  findRunByExecutionCode(orgId: string, executionCode: string): Promise<ExecutionRunRecord | undefined>;
  findRunById(orgId: string, runId: string): Promise<ExecutionRunRecord | undefined>;
  clearBudgetHold(orgId: string, workId: string, runId: string): Promise<boolean>;
  listOperationalRuns(orgId: string, teamId: string | undefined, since: Date): Promise<readonly ExecutionRunRecord[]>;
  listRunsByWork(orgId: string, workId: string | readonly string[]): Promise<readonly ExecutionRunRecord[]>;
  listActiveRunsForNode(orgId: string, nodeId: string): Promise<readonly ExecutionRunRecord[]>;
  updateRunAckSeq(orgId: string, runId: string, lastSeqAcked: number, now?: Date): Promise<void>;
  updateRunEvidenceRefs(
    orgId: string,
    runId: string,
    evidenceRefs: readonly string[],
    now?: Date,
  ): Promise<ExecutionRunRecord | undefined>;
  markRunInfraRetry(input: {
    readonly orgId: string;
    readonly runId: string;
    readonly maxInfraRetries?: number;
    readonly now?: Date;
  }): Promise<{ readonly run: ExecutionRunRecord; readonly exhausted: boolean } | undefined>;
}

export function countOnlineNodes(db: OrgScopedDatabaseService, orgId: string, since: Date) {
  return db.withOrg(orgId, async (tx) =>
    tx.$count(
      executionNode,
      and(
        eq(executionNode.orgId, orgId),
        eq(executionNode.status, 'online'),
        isNull(executionNode.certRevokedAt),
        gte(executionNode.lastSeenAt, since),
      ),
    ),
  );
}

export function createEnvironmentRepository(
  database: OrgScopedDatabaseService,
  resolveWorkSeq?: (orgId: string, workId: string) => Promise<number | undefined>,
): EnvironmentRepository {
  return {
    async createEnvTemplate(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const templateSeq = await nextDisplaySequence(
          tx,
          input.orgId,
          executionEnvTemplate,
          executionEnvTemplate.templateSeq,
          0,
        );
        const insert = tx.insert(executionEnvTemplate).values({
          templateSeq,
          templateCode: formatEnvTemplateCode(templateSeq),
          id: newId('env'),
          orgId: input.orgId,
          name: input.template.name,
          templateVersion: input.template.templateVersion,
          modelRouting: input.template.modelRouting ?? null,
          executorChain: [...input.template.executorChain],
          callModePreference: input.template.callModePreference,
          allowApiFallback: input.template.allowApiFallback,
          requiredLabels: { ...input.template.requiredLabels },
          allowedDomains: [...input.template.allowedDomains],
          allowedTools: [...input.template.allowedTools],
          allowedModels: [...input.template.allowedModels],
          preHooks: [...input.template.preHooks],
          postHooks: [...input.template.postHooks],
          e2eConfig: input.template.e2eConfig ? { ...input.template.e2eConfig } : null,
          timeoutSeconds: input.template.timeoutSeconds,
          createdBy: input.createdBy,
        });
        const [created] = await (input.insertOnly ? insert.onConflictDoNothing() : insert).returning();
        if (created) return toEnvTemplateRecord(created);
        const [saved] = await tx
          .select()
          .from(executionEnvTemplate)
          .where(
            and(
              eq(executionEnvTemplate.orgId, input.orgId),
              eq(executionEnvTemplate.name, input.template.name),
              eq(executionEnvTemplate.templateVersion, input.template.templateVersion),
            ),
          );
        if (!saved) throw new Error('Missing organization baseline after conflict');
        return toEnvTemplateRecord(saved);
      });
    },

    async updateTemplateModels(orgId, id, version, config) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .update(executionEnvTemplate)
          .set({ ...config, version: version + 1, updatedAt: new Date() })
          .where(
            and(
              eq(executionEnvTemplate.id, id),
              eq(executionEnvTemplate.orgId, orgId),
              eq(executionEnvTemplate.version, version),
            ),
          )
          .returning({ id: executionEnvTemplate.id });
        return rows.length === 1;
      });
    },
    async findEnvTemplateById(orgId, templateId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(executionEnvTemplate)
          .where(and(eq(executionEnvTemplate.orgId, orgId), eq(executionEnvTemplate.id, templateId)));
        return row ? toEnvTemplateRecord(row) : undefined;
      });
    },

    async listEnvTemplates(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(executionEnvTemplate)
          .where(eq(executionEnvTemplate.orgId, orgId))
          .orderBy(asc(executionEnvTemplate.createdAt), asc(executionEnvTemplate.id));
        return rows.map(toEnvTemplateRecord);
      });
    },

    async upsertNodeByCertFingerprint(input) {
      const now = input.now ?? new Date();
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(executionNode)
          .where(
            and(
              eq(executionNode.orgId, input.orgId),
              eq(executionNode.certFingerprint, input.declaration.certFingerprint),
            ),
          )
          .for('update');

        // Admission is an owner setting. A new hello must neither set nor clear it.
        const labels = { ...input.declaration.labels };
        delete labels['fasrun.paused'];
        delete labels['fasrun.memberLabels'];
        const managed = existing?.labels['fasrun.memberLabels'];
        if (existing && managed) {
          labels['fasrun.memberLabels'] = managed;
          for (const key of managed.split(','))
            if (existing.labels[key] !== undefined) labels[key] = existing.labels[key];
        }
        // Trust only the issuer or the authenticated peer certificate, never a node-supplied label.
        const expiry = input.certExpiresAt?.toISOString() ?? existing?.labels['fasrun.certExpiresAt'];
        if (expiry) labels['fasrun.certExpiresAt'] = expiry;
        else delete labels['fasrun.certExpiresAt'];
        if (existing) {
          if (existing.labels['fasrun.paused'] === 'true') labels['fasrun.paused'] = 'true';
          if (existing.ownerMemberId !== input.declaration.ownerMemberId)
            throw new FasrunError(ErrorCodes.FORBIDDEN, '节点归属与登记不符');
          const nextStatus: NodeStatus =
            existing.certRevokedAt || existing.status === 'revoked' ? 'revoked' : input.status;
          const [updated] = await tx
            .update(executionNode)
            .set({
              ...(existing.settingsRevision === 0
                ? { teamIds: [...input.declaration.teamIds], enabledCallModes: [...input.declaration.enabledCallModes] }
                : {}),
              name: existing.settingsRevision ? existing.name : input.declaration.name,
              nodeVersion: input.declaration.nodeVersion,
              status: nextStatus,
              executors: input.declaration.executors.map((e) => ({ ...e })),
              labels,
              cachedRepos: [...input.declaration.cachedRepos],
              maxConcurrency: existing.settingsRevision ? existing.maxConcurrency : input.declaration.maxConcurrency,
              lastSeenAt: now,
              updatedAt: now,
              version: sql`${executionNode.version} + 1`,
            })
            .where(and(eq(executionNode.orgId, input.orgId), eq(executionNode.id, existing.id)))
            .returning();
          return toNodeRecord(updated!);
        }

        const nodeSeq = await nextDisplaySequence(tx, input.orgId, executionNode, executionNode.nodeSeq, 0);
        const [created] = await tx
          .insert(executionNode)
          .values({
            nodeSeq,
            nodeCode: formatNodeCode(nodeSeq),
            id: newId('nod'),
            orgId: input.orgId,
            ownerMemberId: input.declaration.ownerMemberId,
            teamIds: [...input.declaration.teamIds],
            name: input.declaration.name,
            nodeVersion: input.declaration.nodeVersion,
            status: input.status,
            executors: input.declaration.executors.map((e) => ({ ...e })),
            enabledCallModes: [...input.declaration.enabledCallModes],
            labels,
            cachedRepos: [...input.declaration.cachedRepos],
            maxConcurrency: input.declaration.maxConcurrency,
            certFingerprint: input.declaration.certFingerprint,
            lastSeenAt: now,
            createdAt: now,
            updatedAt: now,
            createdBy: input.createdBy,
          })
          .returning();
        return toNodeRecord(created!);
      });
    },

    async findNodeById(orgId, nodeId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(executionNode)
          .where(and(eq(executionNode.orgId, orgId), eq(executionNode.id, nodeId)));
        return row ? toNodeRecord(row) : undefined;
      });
    },

    async findNodeByCode(orgId, nodeId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(executionNode)
          .where(and(eq(executionNode.orgId, orgId), eq(executionNode.nodeCode, parseDisplayCode(nodeId)?.code ?? '')));
        return row ? toNodeRecord(row) : undefined;
      });
    },

    async findNodeByCertFingerprint(orgId, certFingerprint) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(executionNode)
          .where(and(eq(executionNode.orgId, orgId), eq(executionNode.certFingerprint, certFingerprint)));
        return row ? toNodeRecord(row) : undefined;
      });
    },

    async listNodes(orgId, filter) {
      return database.withOrg(orgId, async (tx) => {
        const conditions = [eq(executionNode.orgId, orgId)];
        if (filter?.status) {
          conditions.push(eq(executionNode.status, filter.status));
        }
        const rows = await tx
          .select()
          .from(executionNode)
          .where(and(...conditions))
          .orderBy(asc(executionNode.createdAt), asc(executionNode.id));
        return rows.map(toNodeRecord);
      });
    },

    async listEligibleOnlineNodes(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(executionNode)
          .where(
            and(
              eq(executionNode.orgId, orgId),
              eq(executionNode.status, 'online'),
              isNull(executionNode.certRevokedAt),
            ),
          )
          .orderBy(asc(executionNode.createdAt), asc(executionNode.id));
        return rows.map(toNodeRecord);
      });
    },

    async updateNodeStatus(orgId, nodeId, status, now = new Date()) {
      return database.withOrg(orgId, async (tx) => {
        const [updated] = await tx
          .update(executionNode)
          .set({
            status,
            updatedAt: now,
            version: sql`${executionNode.version} + 1`,
          })
          .where(and(eq(executionNode.orgId, orgId), eq(executionNode.id, nodeId), isNull(executionNode.certRevokedAt)))
          .returning();
        return updated ? toNodeRecord(updated) : undefined;
      });
    },

    async touchNodeHeartbeat(orgId, nodeId, now = new Date(), executors) {
      return database.withOrg(orgId, async (tx) => {
        const [updated] = await tx
          .update(executionNode)
          .set({
            ...(executors ? { executors: [...executors] } : {}),
            lastSeenAt: now,
            updatedAt: now,
            version: sql`${executionNode.version} + 1`,
          })
          .where(and(eq(executionNode.orgId, orgId), eq(executionNode.id, nodeId), isNull(executionNode.certRevokedAt)))
          .returning();
        return updated ? toNodeRecord(updated) : undefined;
      });
    },

    async revokeNodeCertificate(input) {
      const now = input.now ?? new Date();
      return database.withOrg(input.orgId, async (tx) => {
        if (input.ownerRevision !== undefined) {
          // Serialize owner removal with node claims. Do not interrupt a running work.
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${'env_sched:' + input.orgId}))`);
          const [node] = await tx
            .select()
            .from(executionNode)
            .where(
              and(
                eq(executionNode.orgId, input.orgId),
                eq(executionNode.id, input.nodeId),
                eq(executionNode.ownerMemberId, input.revokedBy),
                isNull(executionNode.certRevokedAt),
              ),
            )
            .for('update');
          const [active] = await tx
            .select({ id: executionRun.id })
            .from(executionRun)
            .where(
              and(
                eq(executionRun.orgId, input.orgId),
                eq(executionRun.nodeId, input.nodeId),
                inArray(executionRun.status, ['queued', 'preparing', 'running', 'waiting_input']),
              ),
            )
            .limit(1);
          if (!node || node.settingsRevision !== input.ownerRevision || node.activeRuns || active)
            throw new FasrunError(ErrorCodes.CONFLICT, '节点状态已变更或仍有执行任务，请刷新后重试。');
        }
        const [revocation] = await tx
          .insert(nodeCertificateRevocation)
          .values({
            id: newId('ncr'),
            orgId: input.orgId,
            nodeId: input.nodeId,
            certFingerprint: input.certFingerprint,
            reason: input.reason,
            revokedBy: input.revokedBy,
            createdAt: now,
            createdBy: input.revokedBy,
          })
          .returning();

        await tx
          .update(executionNode)
          .set({
            status: 'revoked',
            certRevokedAt: now,
            ...(input.clearTeamIds
              ? {
                  teamIds: [],
                  labels: sql`jsonb_set(${executionNode.labels},'{fasrun.revokedTeams}',to_jsonb(${executionNode.teamIds}::text))`,
                }
              : {}),
            updatedAt: now,
            version: sql`${executionNode.version} + 1`,
          })
          .where(and(eq(executionNode.orgId, input.orgId), eq(executionNode.id, input.nodeId)));

        return toCertRevocationRecord(revocation!);
      });
    },

    async isCertificateRevoked(orgId, certFingerprint) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select({ id: nodeCertificateRevocation.id })
          .from(nodeCertificateRevocation)
          .where(
            and(
              eq(nodeCertificateRevocation.orgId, orgId),
              eq(nodeCertificateRevocation.certFingerprint, certFingerprint),
            ),
          );
        return row !== undefined;
      });
    },

    async listCertificateRevocations(orgId, nodeId) {
      return database.withOrg(orgId, async (tx) => {
        const conditions = [eq(nodeCertificateRevocation.orgId, orgId)];
        if (nodeId) {
          conditions.push(eq(nodeCertificateRevocation.nodeId, nodeId));
        }
        const rows = await tx
          .select()
          .from(nodeCertificateRevocation)
          .where(and(...conditions))
          .orderBy(asc(nodeCertificateRevocation.createdAt), asc(nodeCertificateRevocation.id));
        return rows.map(toCertRevocationRecord);
      });
    },

    async createRun(input) {
      const workSeq = input.workSeq ?? (await resolveWorkSeq?.(input.orgId, input.workId));
      return database.withOrg(input.orgId, async (tx) => {
        const [created] = await tx
          .insert(executionRun)
          .values({
            id: newId('run'),
            orgId: input.orgId,
            workId: input.workId,
            stepRunId: input.stepRunId,
            teamId: input.teamId ?? null,
            executionCode: await executionCodeFor(tx, { ...input, workSeq }),
            attemptNumber: input.attemptNumber,
            executorKey: input.executorKey,
            callMode: input.callMode,
            nodeId: input.nodeId ?? null,
            branchName: input.branchName,
            status: input.status ?? 'queued',
            queueReason: input.queueReason ?? null,
            createdBy: input.createdBy,
          })
          .returning();
        return toExecutionRunRecord(created!);
      });
    },

    async runsForNode(orgId, nodeId) {
      return database.withOrg(orgId, async (tx) =>
        (
          await tx
            .select({ id: executionRun.id })
            .from(executionRun)
            .where(and(eq(executionRun.orgId, orgId), eq(executionRun.nodeId, nodeId)))
        ).map((r) => r.id),
      );
    },
    async runLabels(orgId, ids) {
      if (!ids.length) return new Map();
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select({
            id: executionRun.id,
            workId: executionRun.workId,
            executionCode: executionRun.executionCode,
            teamId: executionRun.teamId,
            nodeCode: executionNode.nodeCode,
          })
          .from(executionRun)
          .leftJoin(
            executionNode,
            and(eq(executionNode.id, executionRun.nodeId), eq(executionNode.orgId, executionRun.orgId)),
          )
          .where(and(eq(executionRun.orgId, orgId), inArray(executionRun.id, [...ids])));
        return new Map(rows.map((r) => [r.id, r]));
      });
    },
    async findRunByExecutionCode(orgId, executionCode) {
      const code = parseDisplayCode(executionCode)?.code ?? '';
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(executionRun)
          .where(and(eq(executionRun.orgId, orgId), eq(executionRun.executionCode, code)));
        return row ? toExecutionRunRecord(row) : undefined;
      });
    },

    async findRunById(orgId, runId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(executionRun)
          .where(and(eq(executionRun.orgId, orgId), eq(executionRun.id, runId)));
        return row ? toExecutionRunRecord(row) : undefined;
      });
    },

    async clearBudgetHold(orgId, workId, runId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .update(executionRun)
          .set({ queueReason: null, updatedAt: new Date(), version: sql`${executionRun.version} + 1` })
          .where(
            and(
              eq(executionRun.orgId, orgId),
              eq(executionRun.workId, workId),
              eq(executionRun.id, runId),
              eq(executionRun.status, 'queued'),
              eq(executionRun.queueReason, 'budget_hold'),
            ),
          )
          .returning({ id: executionRun.id });
        return rows.length === 1;
      });
    },
    async listOperationalRuns(orgId, teamId, since) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(executionRun)
          .where(
            and(
              eq(executionRun.orgId, orgId),
              teamId ? eq(executionRun.teamId, teamId) : undefined,
              or(
                inArray(executionRun.status, ['queued', 'preparing', 'running']),
                and(eq(executionRun.status, 'failed'), gte(executionRun.finishedAt, since)),
              ),
            ),
          )
          .orderBy(asc(executionRun.createdAt), asc(executionRun.id));
        return rows.map(toExecutionRunRecord);
      });
    },
    async listRunsByWork(orgId, workId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(executionRun)
          .where(
            and(
              eq(executionRun.orgId, orgId),
              typeof workId === 'string' ? eq(executionRun.workId, workId) : inArray(executionRun.workId, [...workId]),
            ),
          )
          .orderBy(asc(executionRun.attemptNumber), asc(executionRun.createdAt));
        return rows.map(toExecutionRunRecord);
      });
    },

    async listActiveRunsForNode(orgId, nodeId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(executionRun)
          .where(
            and(
              eq(executionRun.orgId, orgId),
              eq(executionRun.nodeId, nodeId),
              inArray(executionRun.status, ['preparing', 'running', 'waiting_input']),
            ),
          )
          .orderBy(asc(executionRun.createdAt), asc(executionRun.id));
        return rows.map(toExecutionRunRecord);
      });
    },

    async recordRunProgress(orgId, runId, nodeId, progress) {
      return database.withOrg(orgId, async (tx) => {
        const now = new Date();
        const updated = await tx
          .update(executionRun)
          .set({
            ...progress,
            startedAt: sql`coalesce(${executionRun.startedAt},now())`,
            updatedAt: now,
            version: sql`${executionRun.version}+1`,
          })
          .where(
            and(
              eq(executionRun.orgId, orgId),
              eq(executionRun.id, runId),
              eq(executionRun.nodeId, nodeId),
              inArray(executionRun.status, ['preparing', 'running', 'waiting_input']),
            ),
          )
          .returning({ id: executionRun.id });
        return updated.length === 1;
      });
    },
    async updateRunAckSeq(orgId, runId, lastSeqAcked, now = new Date()) {
      await database.withOrg(orgId, async (tx) => {
        await tx
          .update(executionRun)
          .set({
            lastSeqAcked: sql`GREATEST(${executionRun.lastSeqAcked}, ${lastSeqAcked})`,
            updatedAt: now,
          })
          .where(and(eq(executionRun.orgId, orgId), eq(executionRun.id, runId)));
      });
    },

    async updateRunEvidenceRefs(orgId, runId, evidenceRefs, now = new Date()) {
      return database.withOrg(orgId, async (tx) => {
        const [updated] = await tx
          .update(executionRun)
          .set({
            evidenceRefs: [...evidenceRefs],
            updatedAt: now,
            version: sql`${executionRun.version} + 1`,
          })
          .where(and(eq(executionRun.orgId, orgId), eq(executionRun.id, runId)))
          .returning();
        return updated ? toExecutionRunRecord(updated) : undefined;
      });
    },

    async markRunInfraRetry(input) {
      const now = input.now ?? new Date();
      const maxInfraRetries = input.maxInfraRetries ?? 3;
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(executionRun)
          .where(and(eq(executionRun.orgId, input.orgId), eq(executionRun.id, input.runId)))
          .for('update');
        if (!existing || !['preparing', 'running', 'waiting_input'].includes(existing.status)) return undefined;

        const nextInfraRetryCount = existing.infraRetryCount + 1;
        const exhausted = nextInfraRetryCount > maxInfraRetries;
        const nextStatus: ExecutionRunStatus = exhausted ? 'failed' : 'queued';

        const [updated] = await tx
          .update(executionRun)
          .set({
            infraRetryCount: nextInfraRetryCount,
            status: nextStatus,
            nodeId: null,
            queueReason: null,
            ...(exhausted ? { finishedAt: now } : {}),
            updatedAt: now,
            version: sql`${executionRun.version} + 1`,
          })
          .where(and(eq(executionRun.orgId, input.orgId), eq(executionRun.id, input.runId)))
          .returning();

        if (existing.nodeId) {
          await tx
            .update(executionNode)
            .set({
              activeRuns: sql`GREATEST(${executionNode.activeRuns} - 1, 0)`,
              updatedAt: now,
              version: sql`${executionNode.version} + 1`,
            })
            .where(and(eq(executionNode.orgId, input.orgId), eq(executionNode.id, existing.nodeId)));
        }

        return {
          run: toExecutionRunRecord(updated!),
          exhausted,
        };
      });
    },
  };
}

export async function detachExecutionTeam(db: OrgScopedDatabaseService, orgId: string, teamId: string, owner?: string) {
  return db.withOrg(orgId, (tx) =>
    tx
      .update(executionNode)
      .set({
        teamIds: sql`${executionNode.teamIds} - ${teamId}::text`,
        updatedAt: new Date(),
        version: sql`${executionNode.version}+1`,
      })
      .where(
        and(
          eq(executionNode.orgId, orgId),
          owner ? eq(executionNode.ownerMemberId, owner) : undefined,
          sql`${executionNode.teamIds} ? ${teamId}`,
        ),
      )
      .returning({ id: executionNode.id }),
  );
}

export async function configureMemberNode(
  db: OrgScopedDatabaseService,
  orgId: string,
  memberId: string,
  nodeId: string,
  settings: {
    teamIds: string[];
    enabledCallModes: CallMode[];
    revision: number;
    name?: string | undefined;
    maxConcurrency?: number | undefined;
    labels?: Record<string, string> | undefined;
    paused?: boolean | undefined;
  },
) {
  return db.withOrg(orgId, async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${'env_sched:' + orgId}))`);
    let labels: Record<string, string> | undefined;
    if (settings.labels !== undefined || settings.paused !== undefined) {
      const [node] = await tx
        .select({ labels: executionNode.labels })
        .from(executionNode)
        .where(
          and(eq(executionNode.orgId, orgId), eq(executionNode.id, nodeId), eq(executionNode.ownerMemberId, memberId)),
        )
        .for('update');
      if (!node) return undefined;
      labels = { ...node.labels };
      if (settings.labels !== undefined) {
        assertNoLocalCredentialFields(settings.labels);
        const custom = MemberLabelsSchema.parse(settings.labels);
        for (const key of labels['fasrun.memberLabels']?.split(',') ?? []) delete labels[key];
        Object.assign(labels, custom);
        labels['fasrun.memberLabels'] = Object.keys(custom).join(',');
      }
      if (settings.paused) labels['fasrun.paused'] = 'true';
      else if (settings.paused === false) delete labels['fasrun.paused'];
    }
    const [row] = await tx
      .update(executionNode)
      .set({
        ...(labels ? { labels } : {}),
        ...(settings.name ? { name: settings.name } : {}),
        ...(settings.maxConcurrency ? { maxConcurrency: settings.maxConcurrency } : {}),
        teamIds: settings.teamIds,
        enabledCallModes: settings.enabledCallModes,
        settingsRevision: settings.revision + 1,
        version: sql`${executionNode.version}+1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(executionNode.orgId, orgId),
          eq(executionNode.id, nodeId),
          eq(executionNode.ownerMemberId, memberId),
          eq(executionNode.settingsRevision, settings.revision),
          isNull(executionNode.certRevokedAt),
        ),
      )
      .returning({ revision: executionNode.settingsRevision });
    return row;
  });
}
export async function memberNodeRuns(db: OrgScopedDatabaseService, orgId: string, nodeId: string, teamIds: string[]) {
  if (!teamIds.length) return [];
  return db.withOrg(orgId, (tx) =>
    tx
      .select({
        id: executionRun.id,
        workId: executionRun.workId,
        status: executionRun.status,
        executionCode: executionRun.executionCode,
        infraRetryCount: executionRun.infraRetryCount,
        modelTier: executionRun.modelTier,
        branch: executionRun.branchName,
        attemptNumber: executionRun.attemptNumber,
        startedAt: executionRun.startedAt,
        executor: executionRun.executorKey,
        model: sql<string | null>`coalesce(${executionRun.actualModel},${executionRun.resolvedModel})`,
        callMode: executionRun.callMode,
        createdAt: executionRun.createdAt,
        finishedAt: executionRun.finishedAt,
      })
      .from(executionRun)
      .where(and(eq(executionRun.orgId, orgId), eq(executionRun.nodeId, nodeId), inArray(executionRun.teamId, teamIds)))
      .orderBy(
        sql`case when ${executionRun.status} in ('preparing','running','queued') then 0 else 1 end`,
        desc(executionRun.createdAt),
        desc(executionRun.id),
      )
      .limit(30),
  );
}

export async function matchingExecutionWorkIds(
  db: OrgScopedDatabaseService,
  orgId: string,
  q: string,
  teams?: readonly string[],
) {
  const code = /^exe-\d+(-\d+)?$/i.test(q);
  return db.withOrg(orgId, async (tx) => {
    const rows = await tx
      .selectDistinct({ workId: executionRun.workId })
      .from(executionRun)
      .where(
        and(
          eq(executionRun.orgId, orgId),
          teams ? or(isNull(executionRun.teamId), inArray(executionRun.teamId, [...teams])) : undefined,
          code ? eq(executionRun.executionCode, q.toUpperCase()) : sql`strpos(lower(${executionRun.id}),${q}) > 0`,
        ),
      );
    return rows.map((row) => row.workId);
  });
}

// Select the latest visible attempt before testing its status. Successful retries clear prior failures.
export async function latestWorkRuns(
  db: OrgScopedDatabaseService,
  orgId: string,
  items: readonly { id: string; teamId?: string | null }[],
) {
  if (!items.length)
    return new Map<
      string,
      {
        id: string;
        status: string;
        attemptNumber: number;
        executionCode: string;
        executionCodes: string[];
        executionIds: string[];
        nodeCode: string | null;
      }
    >();
  return db.withOrg(orgId, async (tx) => {
    const rows = await tx
      .selectDistinctOn([executionRun.workId, executionRun.teamId], {
        nodeCode: executionNode.nodeCode,
        executionCodes: sql<
          string[]
        >`array_agg(${executionRun.executionCode}) over(partition by ${executionRun.workId},${executionRun.teamId})`,
        executionIds: sql<
          string[]
        >`array_agg(${executionRun.id}) over(partition by ${executionRun.workId},${executionRun.teamId})`,
        id: executionRun.id,
        workId: executionRun.workId,
        teamId: executionRun.teamId,
        status: executionRun.status,
        executionCode: executionRun.executionCode,
        attemptNumber: executionRun.attemptNumber,
      })
      .from(executionRun)
      .leftJoin(
        executionNode,
        and(eq(executionNode.id, executionRun.nodeId), eq(executionNode.orgId, executionRun.orgId)),
      )
      .where(
        and(
          eq(executionRun.orgId, orgId),
          inArray(
            executionRun.workId,
            items.map((w) => w.id),
          ),
        ),
      )
      .orderBy(
        executionRun.workId,
        executionRun.teamId,
        desc(executionRun.attemptNumber),
        desc(executionRun.createdAt),
        desc(executionRun.id),
      );
    const teams = new Map(items.map((w) => [w.id, w.teamId ?? null]));
    return new Map(rows.filter((r) => teams.get(r.workId) === r.teamId).map(({ workId, ...run }) => [workId, run]));
  });
}
