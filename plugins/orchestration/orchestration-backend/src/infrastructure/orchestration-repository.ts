// PostgreSQL repository for work, work_discussion_link, control_flow_version, step_run, and data_object (SF-5 T011, D-12).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type {
  ControlFlowSource,
  ControlFlowVersion,
  DiscussionLinkRole,
  OrchestrationDataObject,
  PendingHumanItem,
  PlanCacheEntry,
  PlanDocument,
  PlanPhase,
  PlanStepKind,
  StepRunRecord,
  StepRunStatus,
  WorkDiscussionLink,
  WorkRecord,
  WorkStatus,
} from '@fasrun/plugin-orchestration-common';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { controlFlowVersion, dataObject, planCache, stepRun, work, workDiscussionLink } from './schema/index.js';

function toWork(row: typeof work.$inferSelect): WorkRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    projectId: row.projectId,
    sourceEventKey: row.sourceEventKey,
    title: row.title,
    status: row.status as WorkStatus,
    phase: row.phase as PlanPhase,
    triggerMemberId: row.triggerMemberId,
    authorizationRecordId: row.authorizationRecordId,
    currentCfvId: row.currentCfvId,
    replanCount: row.replanCount,
    maxReplans: row.maxReplans,
    pendingHumanItems: [...row.pendingHumanItems],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toDiscussionLink(row: typeof workDiscussionLink.$inferSelect): WorkDiscussionLink {
  return {
    id: row.id,
    orgId: row.orgId,
    workId: row.workId,
    discussionId: row.discussionId,
    role: row.role as DiscussionLinkRole,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toCfv(row: typeof controlFlowVersion.$inferSelect): ControlFlowVersion {
  return {
    id: row.id,
    orgId: row.orgId,
    workId: row.workId,
    phase: row.phase as PlanPhase,
    versionNumber: row.versionNumber,
    source: row.source as ControlFlowSource,
    planDocument: row.planDocument,
    validationOk: row.validationOk,
    validationIssues: [...row.validationIssues],
    structureSignature: row.structureSignature,
    changeReason: row.changeReason,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy,
  };
}

function toStepRun(row: typeof stepRun.$inferSelect): StepRunRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    workId: row.workId,
    cfvId: row.cfvId,
    stepId: row.stepId,
    stepKind: row.stepKind as PlanStepKind,
    catalogKey: row.catalogKey,
    catalogVersion: row.catalogVersion,
    definitionHash: row.definitionHash,
    idempotencyKey: row.idempotencyKey,
    status: row.status as StepRunStatus,
    inputRefs: { ...row.inputRefs },
    outputRefs: { ...row.outputRefs },
    metadata: { ...row.metadata },
    deadlineAt: row.deadlineAt ? row.deadlineAt.toISOString() : null,
    reminderSentAt: row.reminderSentAt ? row.reminderSentAt.toISOString() : null,
    escalatedAt: row.escalatedAt ? row.escalatedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toDataObject(row: typeof dataObject.$inferSelect): OrchestrationDataObject {
  return {
    id: row.id,
    orgId: row.orgId,
    workId: row.workId,
    dataRef: row.dataRef,
    storageKey: row.storageKey,
    sourceLabel: row.sourceLabel,
    trust: row.trust as 'untrusted' | 'confirmed',
    isExcluded: row.isExcluded,
    readScope: [...row.readScope],
    sizeBytes: row.sizeBytes,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy,
  };
}

function toPlanCacheEntry(row: typeof planCache.$inferSelect): PlanCacheEntry {
  return {
    id: row.id,
    orgId: row.orgId,
    workflowVersion: row.workflowVersion,
    specStructureHash: row.specStructureHash,
    envTemplateVersion: row.envTemplateVersion,
    policyVersion: row.policyVersion,
    structureSignature: row.structureSignature,
    planTemplate: row.planTemplate,
    hitCount: row.hitCount,
    lastHitAt: row.lastHitAt ? row.lastHitAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface OrchestrationRepository {
  findWorkBySourceEventKey(orgId: string, sourceEventKey: string): Promise<WorkRecord | undefined>;
  findWorkById(orgId: string, workId: string): Promise<WorkRecord | undefined>;
  listWorks(orgId: string): Promise<readonly WorkRecord[]>;
  listActiveWorksByTriggerMember(orgId: string, triggerMemberId: string): Promise<readonly WorkRecord[]>;
  insertWork(input: {
    readonly orgId: string;
    readonly projectId: string;
    readonly sourceEventKey: string;
    readonly title: string;
    readonly status: WorkStatus;
    readonly phase: PlanPhase;
    readonly triggerMemberId: string;
    readonly authorizationRecordId: string;
    readonly maxReplans?: number;
    readonly createdBy: string;
  }): Promise<WorkRecord>;
  updateWork(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly status?: WorkStatus;
    readonly phase?: PlanPhase;
    readonly currentCfvId?: string;
    readonly replanCount?: number;
    readonly pendingHumanItems?: readonly PendingHumanItem[];
  }): Promise<WorkRecord | undefined>;
  linkDiscussion(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly discussionId: string;
    readonly role: DiscussionLinkRole;
    readonly createdBy: string;
  }): Promise<WorkDiscussionLink>;
  listDiscussionLinks(orgId: string, workId: string): Promise<readonly WorkDiscussionLink[]>;
  appendControlFlowVersion(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly phase: PlanPhase;
    readonly source: ControlFlowSource;
    readonly planDocument: PlanDocument;
    readonly validationOk: boolean;
    readonly validationIssues: readonly Record<string, unknown>[];
    readonly structureSignature: string;
    readonly changeReason: string;
    readonly createdBy: string;
  }): Promise<ControlFlowVersion>;
  findControlFlowVersionById(orgId: string, cfvId: string): Promise<ControlFlowVersion | undefined>;
  listControlFlowVersions(orgId: string, workId: string): Promise<readonly ControlFlowVersion[]>;
  upsertStepRun(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly cfvId: string;
    readonly stepId: string;
    readonly stepKind: PlanStepKind;
    readonly catalogKey: string;
    readonly catalogVersion: string;
    readonly definitionHash: string;
    readonly idempotencyKey: string;
    readonly status: StepRunStatus;
    readonly inputRefs?: Readonly<Record<string, string>>;
    readonly outputRefs?: Readonly<Record<string, string>>;
    readonly metadata?: Readonly<Record<string, unknown>>;
    readonly deadlineAt?: Date | null;
    readonly reminderSentAt?: Date | null;
    readonly escalatedAt?: Date | null;
    readonly createdBy: string;
  }): Promise<StepRunRecord>;
  listStepRunsByCfv(orgId: string, cfvId: string): Promise<readonly StepRunRecord[]>;
  findStepRun(orgId: string, cfvId: string, stepId: string): Promise<StepRunRecord | undefined>;
  listStepRunsByWork(orgId: string, workId: string): Promise<readonly StepRunRecord[]>;
  insertDataObject(input: {
    readonly orgId: string;
    readonly workId?: string | null;
    readonly dataRef: string;
    readonly storageKey: string;
    readonly sourceLabel: string;
    readonly trust: 'untrusted' | 'confirmed';
    readonly isExcluded: boolean;
    readonly readScope: readonly string[];
    readonly sizeBytes: number;
    readonly createdBy: string;
  }): Promise<OrchestrationDataObject>;
  findDataObjectByRef(orgId: string, dataRef: string): Promise<OrchestrationDataObject | undefined>;
  findPlanCache(key: {
    readonly orgId: string;
    readonly workflowVersion: string;
    readonly specStructureHash: string;
    readonly envTemplateVersion: string;
    readonly policyVersion: string;
  }): Promise<PlanCacheEntry | undefined>;
  upsertPlanCache(input: {
    readonly orgId: string;
    readonly workflowVersion: string;
    readonly specStructureHash: string;
    readonly envTemplateVersion: string;
    readonly policyVersion: string;
    readonly structureSignature: string;
    readonly planTemplate: PlanDocument;
    readonly createdBy: string;
  }): Promise<PlanCacheEntry>;
  recordPlanCacheHit(orgId: string, cacheId: string): Promise<PlanCacheEntry | undefined>;
}

export function createOrchestrationRepository(database: OrgScopedDatabaseService): OrchestrationRepository {
  return {
    async findWorkBySourceEventKey(orgId, sourceEventKey) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(work)
          .where(and(eq(work.orgId, orgId), eq(work.sourceEventKey, sourceEventKey)));
        return row ? toWork(row) : undefined;
      });
    },

    async findWorkById(orgId, workId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(work)
          .where(and(eq(work.orgId, orgId), eq(work.id, workId)));
        return row ? toWork(row) : undefined;
      });
    },

    async listWorks(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(work)
          .where(eq(work.orgId, orgId))
          .orderBy(desc(work.createdAt), desc(work.id));
        return rows.map(toWork);
      });
    },

    async listActiveWorksByTriggerMember(orgId, triggerMemberId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(work)
          .where(and(eq(work.orgId, orgId), eq(work.triggerMemberId, triggerMemberId)))
          .orderBy(desc(work.createdAt), desc(work.id));
        return rows
          .filter((r) => r.status !== 'completed' && r.status !== 'failed' && r.status !== 'cancelled')
          .map(toWork);
      });
    },

    async insertWork(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [created] = await tx
          .insert(work)
          .values({
            id: newId('wrk'),
            orgId: input.orgId,
            projectId: input.projectId,
            sourceEventKey: input.sourceEventKey,
            title: input.title,
            status: input.status,
            phase: input.phase,
            triggerMemberId: input.triggerMemberId,
            authorizationRecordId: input.authorizationRecordId,
            maxReplans: input.maxReplans ?? 3,
            createdBy: input.createdBy,
          })
          .returning();
        return toWork(created!);
      });
    },

    async updateWork(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [updated] = await tx
          .update(work)
          .set({
            ...(input.status !== undefined ? { status: input.status } : {}),
            ...(input.phase !== undefined ? { phase: input.phase } : {}),
            ...(input.currentCfvId !== undefined ? { currentCfvId: input.currentCfvId } : {}),
            ...(input.replanCount !== undefined ? { replanCount: input.replanCount } : {}),
            ...(input.pendingHumanItems !== undefined ? { pendingHumanItems: [...input.pendingHumanItems] } : {}),
            updatedAt: new Date(),
            version: sql`${work.version} + 1`,
          })
          .where(and(eq(work.orgId, input.orgId), eq(work.id, input.workId)))
          .returning();
        return updated ? toWork(updated) : undefined;
      });
    },

    async linkDiscussion(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(workDiscussionLink)
          .where(
            and(
              eq(workDiscussionLink.orgId, input.orgId),
              eq(workDiscussionLink.workId, input.workId),
              eq(workDiscussionLink.discussionId, input.discussionId),
            ),
          );
        if (existing) return toDiscussionLink(existing);
        const [created] = await tx
          .insert(workDiscussionLink)
          .values({
            id: newId('wdl'),
            orgId: input.orgId,
            workId: input.workId,
            discussionId: input.discussionId,
            role: input.role,
            createdBy: input.createdBy,
          })
          .returning();
        return toDiscussionLink(created!);
      });
    },

    async listDiscussionLinks(orgId, workId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(workDiscussionLink)
          .where(and(eq(workDiscussionLink.orgId, orgId), eq(workDiscussionLink.workId, workId)))
          .orderBy(asc(workDiscussionLink.createdAt));
        return rows.map(toDiscussionLink);
      });
    },

    async appendControlFlowVersion(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const existing = await tx
          .select({ versionNumber: controlFlowVersion.versionNumber })
          .from(controlFlowVersion)
          .where(and(eq(controlFlowVersion.orgId, input.orgId), eq(controlFlowVersion.workId, input.workId)))
          .orderBy(desc(controlFlowVersion.versionNumber))
          .limit(1);
        const nextVersion = (existing[0]?.versionNumber ?? 0) + 1;
        const [created] = await tx
          .insert(controlFlowVersion)
          .values({
            id: newId('cfv'),
            orgId: input.orgId,
            workId: input.workId,
            phase: input.phase,
            versionNumber: nextVersion,
            source: input.source,
            planDocument: input.planDocument,
            validationOk: input.validationOk,
            validationIssues: [...input.validationIssues],
            structureSignature: input.structureSignature,
            changeReason: input.changeReason,
            createdBy: input.createdBy,
          })
          .returning();
        return toCfv(created!);
      });
    },

    async findControlFlowVersionById(orgId, cfvId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(controlFlowVersion)
          .where(and(eq(controlFlowVersion.orgId, orgId), eq(controlFlowVersion.id, cfvId)));
        return row ? toCfv(row) : undefined;
      });
    },

    async listControlFlowVersions(orgId, workId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(controlFlowVersion)
          .where(and(eq(controlFlowVersion.orgId, orgId), eq(controlFlowVersion.workId, workId)))
          .orderBy(asc(controlFlowVersion.versionNumber));
        return rows.map(toCfv);
      });
    },

    async upsertStepRun(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(stepRun)
          .where(and(eq(stepRun.orgId, input.orgId), eq(stepRun.cfvId, input.cfvId), eq(stepRun.stepId, input.stepId)));
        if (existing) {
          const [updated] = await tx
            .update(stepRun)
            .set({
              status: input.status,
              ...(input.inputRefs ? { inputRefs: { ...input.inputRefs } } : {}),
              ...(input.outputRefs ? { outputRefs: { ...input.outputRefs } } : {}),
              ...(input.metadata ? { metadata: { ...existing.metadata, ...input.metadata } } : {}),
              ...(input.deadlineAt !== undefined ? { deadlineAt: input.deadlineAt } : {}),
              ...(input.reminderSentAt !== undefined ? { reminderSentAt: input.reminderSentAt } : {}),
              ...(input.escalatedAt !== undefined ? { escalatedAt: input.escalatedAt } : {}),
              updatedAt: new Date(),
              version: existing.version + 1,
            })
            .where(eq(stepRun.id, existing.id))
            .returning();
          return toStepRun(updated!);
        }

        const [created] = await tx
          .insert(stepRun)
          .values({
            id: newId('stp'),
            orgId: input.orgId,
            workId: input.workId,
            cfvId: input.cfvId,
            stepId: input.stepId,
            stepKind: input.stepKind,
            catalogKey: input.catalogKey,
            catalogVersion: input.catalogVersion,
            definitionHash: input.definitionHash,
            idempotencyKey: input.idempotencyKey,
            status: input.status,
            inputRefs: { ...(input.inputRefs ?? {}) },
            outputRefs: { ...(input.outputRefs ?? {}) },
            metadata: { ...(input.metadata ?? {}) },
            deadlineAt: input.deadlineAt ?? null,
            reminderSentAt: input.reminderSentAt ?? null,
            escalatedAt: input.escalatedAt ?? null,
            createdBy: input.createdBy,
          })
          .returning();
        return toStepRun(created!);
      });
    },

    async listStepRunsByCfv(orgId, cfvId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(stepRun)
          .where(and(eq(stepRun.orgId, orgId), eq(stepRun.cfvId, cfvId)))
          .orderBy(asc(stepRun.createdAt), asc(stepRun.id));
        return rows.map(toStepRun);
      });
    },

    async findStepRun(orgId, cfvId, stepId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(stepRun)
          .where(and(eq(stepRun.orgId, orgId), eq(stepRun.cfvId, cfvId), eq(stepRun.stepId, stepId)));
        return row ? toStepRun(row) : undefined;
      });
    },

    async listStepRunsByWork(orgId, workId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(stepRun)
          .where(and(eq(stepRun.orgId, orgId), eq(stepRun.workId, workId)))
          .orderBy(asc(stepRun.createdAt), asc(stepRun.id));
        return rows.map(toStepRun);
      });
    },

    async insertDataObject(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(dataObject)
          .where(and(eq(dataObject.orgId, input.orgId), eq(dataObject.dataRef, input.dataRef)));
        if (existing) return toDataObject(existing);

        const [created] = await tx
          .insert(dataObject)
          .values({
            id: newId('dat'),
            orgId: input.orgId,
            workId: input.workId ?? null,
            dataRef: input.dataRef,
            storageKey: input.storageKey,
            sourceLabel: input.sourceLabel,
            trust: input.trust,
            isExcluded: input.isExcluded,
            readScope: [...input.readScope],
            sizeBytes: input.sizeBytes,
            createdBy: input.createdBy,
          })
          .returning();
        return toDataObject(created!);
      });
    },

    async findDataObjectByRef(orgId, dataRef) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(dataObject)
          .where(and(eq(dataObject.orgId, orgId), eq(dataObject.dataRef, dataRef)));
        return row ? toDataObject(row) : undefined;
      });
    },

    async findPlanCache(key) {
      return database.withOrg(key.orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(planCache)
          .where(
            and(
              eq(planCache.orgId, key.orgId),
              eq(planCache.workflowVersion, key.workflowVersion),
              eq(planCache.specStructureHash, key.specStructureHash),
              eq(planCache.envTemplateVersion, key.envTemplateVersion),
              eq(planCache.policyVersion, key.policyVersion),
            ),
          );
        return row ? toPlanCacheEntry(row) : undefined;
      });
    },

    async upsertPlanCache(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(planCache)
          .where(
            and(
              eq(planCache.orgId, input.orgId),
              eq(planCache.workflowVersion, input.workflowVersion),
              eq(planCache.specStructureHash, input.specStructureHash),
              eq(planCache.envTemplateVersion, input.envTemplateVersion),
              eq(planCache.policyVersion, input.policyVersion),
            ),
          );
        if (existing) {
          const [updated] = await tx
            .update(planCache)
            .set({
              structureSignature: input.structureSignature,
              planTemplate: input.planTemplate,
              updatedAt: new Date(),
              version: existing.version + 1,
            })
            .where(eq(planCache.id, existing.id))
            .returning();
          return toPlanCacheEntry(updated!);
        }

        const [created] = await tx
          .insert(planCache)
          .values({
            id: newId('plc'),
            orgId: input.orgId,
            workflowVersion: input.workflowVersion,
            specStructureHash: input.specStructureHash,
            envTemplateVersion: input.envTemplateVersion,
            policyVersion: input.policyVersion,
            structureSignature: input.structureSignature,
            planTemplate: input.planTemplate,
            createdBy: input.createdBy,
          })
          .returning();
        return toPlanCacheEntry(created!);
      });
    },

    async recordPlanCacheHit(orgId, cacheId) {
      return database.withOrg(orgId, async (tx) => {
        const [updated] = await tx
          .update(planCache)
          .set({
            hitCount: sql`${planCache.hitCount} + 1`,
            lastHitAt: new Date(),
            updatedAt: new Date(),
            version: sql`${planCache.version} + 1`,
          })
          .where(and(eq(planCache.orgId, orgId), eq(planCache.id, cacheId)))
          .returning();
        return updated ? toPlanCacheEntry(updated) : undefined;
      });
    },
  };
}
