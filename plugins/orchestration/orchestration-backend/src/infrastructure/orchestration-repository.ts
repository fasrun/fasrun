// PostgreSQL repository for work, work_discussion_link, control_flow_version, step_run, and data_object (SF-5 T011, D-12).
import { createOrganizationExecutionPolicyRepository } from './organization-execution-policy.js';
import { createTeamExecutionPolicyRepository } from './team-execution-policy.js';
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { routedFrontPlan, type WorkflowDecision } from '../application/intake-service.js';
import { computeStructureSignature, type WorkLaunch } from '@fasrun/plugin-orchestration-common';
import { formatWorkKey, newId } from '@fasrun/contracts-core';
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
  ScheduleRuleRecord,
  StepRunRecord,
  StepRunStatus,
  TriageConfidenceLevel,
  WorkCallMode,
  WorkDiscussionLink,
  WorkRecord,
  WorkListOptions,
  WorkSource,
  WorkStatus,
  WorkType,
} from '@fasrun/plugin-orchestration-common';
import { and, asc, desc, eq, getTableColumns, ilike, inArray, ne, or, isNull, notInArray, sql } from 'drizzle-orm';
import {
  controlFlowVersion,
  dataObject,
  planCache,
  scheduleRule,
  stepRun,
  work,
  workDiscussionLink,
} from './schema/index.js';

function workScope(orgId: string, options?: WorkListOptions) {
  const visible = options?.visibleTeamIds;
  return and(
    eq(work.orgId, orgId),
    options?.teamId ? eq(work.teamId, options.teamId) : undefined,
    visible
      ? or(
          options.memberId ? and(isNull(work.teamId), eq(work.triggerMemberId, options.memberId)) : undefined,
          inArray(work.teamId, [...visible]),
        )
      : undefined,
  );
}

function toWork(row: typeof work.$inferSelect): WorkRecord {
  return {
    id: row.id,
    workSeq: row.workSeq,
    workKey: row.workKey,
    orgId: row.orgId,
    projectId: row.projectId,
    sourceEventKey: row.sourceEventKey,
    title: row.title,
    ...(row.description != null ? { description: row.description } : {}),
    workType: row.workType as WorkType,
    source: row.source as WorkSource,
    callMode: row.callMode as WorkCallMode,
    teamId: row.teamId,
    repo: row.repo,
    processTemplateId: row.processTemplateId,
    scheduleRuleId: row.scheduleRuleId,
    dispatchPriority: row.dispatchPriority,
    triageConfidence: (row.triageConfidence as TriageConfidenceLevel | null) ?? null,
    triageConfidenceReason: row.triageConfidenceReason ?? null,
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

function toScheduleRule(row: typeof scheduleRule.$inferSelect): ScheduleRuleRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    teamId: row.teamId,
    projectId: row.projectId,
    repo: row.repo,
    name: row.name,
    cronExpr: row.cronExpr,
    timezone: row.timezone,
    processTemplateId: row.processTemplateId,
    serviceAccountId: row.serviceAccountId,
    enabled: row.enabled,
    preAuthorizedBy: row.preAuthorizedBy,
    preAuthorizationRecordId: row.preAuthorizationRecordId,
    lastTriggeredAt: row.lastTriggeredAt ? row.lastTriggeredAt.toISOString() : null,
    lastWorkId: row.lastWorkId,
    lastSkipReason: row.lastSkipReason,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface OrchestrationRepository {
  findWorkBySourceEventKey(orgId: string, sourceEventKey: string): Promise<WorkRecord | undefined>;
  workLabels(
    orgId: string,
    ids: readonly string[],
  ): Promise<
    Map<
      string,
      Pick<
        WorkRecord,
        | 'dispatchPriority'
        | 'scheduleRuleId'
        | 'status'
        | 'workKey'
        | 'title'
        | 'teamId'
        | 'projectId'
        | 'sourceEventKey'
        | 'repo'
        | 'triggerMemberId'
      >
    >
  >;
  findWorkByKey(orgId: string, workKey: string): Promise<WorkRecord | undefined>;
  findWorkById(orgId: string, workId: string): Promise<WorkRecord | undefined>;
  listWorks(orgId: string, options?: WorkListOptions): Promise<readonly WorkRecord[]>;
  listActiveWorksByTriggerMember(orgId: string, triggerMemberId?: string): Promise<readonly WorkRecord[]>;
  insertWork(input: {
    readonly description?: string | null;
    readonly orgId: string;
    readonly projectId: string;
    readonly sourceEventKey: string;
    readonly title: string;
    readonly workType?: WorkType;
    readonly source?: WorkSource;
    readonly callMode?: WorkCallMode;
    readonly teamId?: string | null;
    readonly repo?: string | null;
    readonly processTemplateId?: string | null;
    readonly scheduleRuleId?: string | null;
    readonly dispatchPriority?: number;
    readonly triageConfidence?: TriageConfidenceLevel | null;
    readonly triageConfidenceReason?: string | null;
    readonly status: WorkStatus;
    readonly phase: PlanPhase;
    readonly triggerMemberId: string;
    readonly authorizationRecordId: string;
    readonly maxReplans?: number;
    readonly createdBy: string;
  }): Promise<WorkRecord>;
  editWorkDetails(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly version: number;
    readonly title: string;
    readonly description: string;
    readonly revision?: {
      launch: WorkLaunch;
      workflow: WorkflowDecision | string | undefined;
      workType: WorkType;
      callMode: WorkCallMode;
      maxReplans: number;
      actorId: string;
    };
  }): Promise<WorkRecord | undefined>;
  updateWork(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly status?: WorkStatus;
    readonly phase?: PlanPhase;
    readonly triggerMemberId?: string;
    readonly authorizationRecordId?: string;
    readonly dispatchPriority?: number;
    readonly triageConfidence?: TriageConfidenceLevel | null;
    readonly triageConfidenceReason?: string | null;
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
  listStepRunsByWork(orgId: string, workId: string | readonly string[]): Promise<readonly StepRunRecord[]>;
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
  deleteScheduleRule(orgId: string, ruleId: string): Promise<boolean>;
  insertScheduleRule(input: {
    readonly orgId: string;
    readonly teamId: string;
    readonly projectId: string;
    readonly repo: string;
    readonly name: string;
    readonly cronExpr: string;
    readonly timezone: string;
    readonly processTemplateId: string | null;
    readonly serviceAccountId: string;
    readonly enabled: boolean;
    readonly preAuthorizedBy: string;
    readonly preAuthorizationRecordId: string;
    readonly createdBy: string;
  }): Promise<ScheduleRuleRecord>;
  getScheduleRuleById(orgId: string, ruleId: string): Promise<ScheduleRuleRecord | undefined>;
  listScheduleRules(orgId: string, filter?: { readonly teamId?: string }): Promise<readonly ScheduleRuleRecord[]>;
  updateScheduleRule(input: {
    readonly orgId: string;
    readonly ruleId: string;
    readonly name?: string;
    readonly cronExpr?: string;
    readonly timezone?: string;
    readonly processTemplateId?: string | null;
    readonly serviceAccountId?: string;
    readonly enabled?: boolean;
  }): Promise<ScheduleRuleRecord | undefined>;
  recordScheduleRuleOutcome(input: {
    readonly orgId: string;
    readonly ruleId: string;
    readonly lastTriggeredAt?: Date;
    readonly lastWorkId?: string | null;
    readonly lastSkipReason: string | null;
  }): Promise<ScheduleRuleRecord | undefined>;
}

export function createOrchestrationRepository(database: OrgScopedDatabaseService): OrchestrationRepository &
  ReturnType<typeof createTeamExecutionPolicyRepository> &
  ReturnType<typeof createOrganizationExecutionPolicyRepository> & {
    listLaunchTickets(
      orgId: string,
      teamId: string,
    ): Promise<
      readonly (Pick<WorkRecord, 'id' | 'projectId' | 'repo' | 'sourceEventKey' | 'title' | 'workType'> & {
        webhook: boolean;
        specLevel: string | null;
      })[]
    >;
    countCompletedToday(
      orgId: string,
      teamIds: string[],
      timezone: string,
      scope: { memberId: string; managedTeamIds: string[] },
    ): Promise<number>;
    countActiveWorks(orgId: string, options: WorkListOptions): Promise<number>;
    listProgress(
      orgId: string,
      teamId?: string,
      ids?: string[],
    ): Promise<
      ReadonlyMap<
        string,
        {
          workKey: string;
          specLevel: string | null;
          mergedPr: { prNumber: number; mergedAt: string | null; mergeMethod: string | null } | null;
          referenceKind: string | null;
          paused: boolean;
          retryable: boolean;
          endMode: string | null;
          traceId: string | null;
          activeKey: string | null;
          total: number;
          completed: number;
          failed: number;
          checks: number;
          passedChecks: number;
          failedChecks: number;
        }
      >
    >;
  } {
  return {
    ...createTeamExecutionPolicyRepository(database),
    ...createOrganizationExecutionPolicyRepository(database),
    async listLaunchTickets(orgId, teamId) {
      return database.withOrg(orgId, async (tx) =>
        tx
          .select({
            id: work.id,
            projectId: work.projectId,
            repo: work.repo,
            sourceEventKey: work.sourceEventKey,
            title: work.title,
            specLevel: sql<string | null>`${controlFlowVersion.planDocument}->'metadata'->>'specLevel'`,
            workType: sql<WorkType>`${work.workType}`,
            webhook: sql<boolean>`coalesce(${controlFlowVersion.planDocument}->'metadata'->>'intakeChannel' = 'github_webhook',false)`,
          })
          .from(work)
          .leftJoin(
            controlFlowVersion,
            and(
              eq(controlFlowVersion.orgId, orgId),
              eq(controlFlowVersion.workId, work.id),
              eq(controlFlowVersion.phase, 'front'),
              eq(controlFlowVersion.versionNumber, 1),
            ),
          )
          .where(and(eq(work.orgId, orgId), eq(work.teamId, teamId), eq(work.source, 'external_ticket')))
          .orderBy(desc(work.updatedAt)),
      );
    },
    async findWorkBySourceEventKey(orgId, sourceEventKey) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(work)
          .where(and(eq(work.orgId, orgId), eq(work.sourceEventKey, sourceEventKey)));
        return row ? toWork(row) : undefined;
      });
    },

    async workLabels(orgId, ids) {
      if (!ids.length) return new Map();
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select({
            id: work.id,
            workKey: work.workKey,
            dispatchPriority: work.dispatchPriority,
            scheduleRuleId: work.scheduleRuleId,
            status: work.status,
            title: work.title,
            repo: work.repo,
            triggerMemberId: work.triggerMemberId,
            teamId: work.teamId,
            projectId: work.projectId,
            sourceEventKey: work.sourceEventKey,
          })
          .from(work)
          .where(and(eq(work.orgId, orgId), inArray(work.id, [...ids])));
        return new Map(rows.map((r) => [r.id, r]));
      });
    },

    async findWorkByKey(orgId, workKey) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(work)
          .where(and(eq(work.orgId, orgId), eq(work.workKey, workKey.trim().toUpperCase())));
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

    // Restrict progress to the current plan so replanning never doubles counts.
    async countActiveWorks(orgId, options) {
      return database.withOrg(orgId, async (tx) => {
        const [result] = await tx
          .select({ total: sql<number>`count(*)::int` })
          .from(work)
          .where(and(workScope(orgId, options), notInArray(work.status, ['completed', 'cancelled'])));
        return result?.total ?? 0;
      });
    },
    async listProgress(orgId, teamId, ids) {
      return database.withOrg(orgId, async (tx) => {
        const paused = sql`coalesce(bool_or(${stepRun.metadata}->'paused' = 'true'::jsonb), false)`;
        const exhausted = sql`${work.replanCount} >= ${work.maxReplans} and coalesce(bool_or(${stepRun.metadata}->'replanExhausted' = 'true'::jsonb), false)`;
        const check = sql`${stepRun.catalogKey} in ('spec.check_execution_scope','review.ai_review')`;
        const rows = await tx
          .select({
            workId: work.id,
            workKey: work.workKey,
            specLevel: sql<
              string | null
            >`max(coalesce(${controlFlowVersion.planDocument}->'metadata'->'launch'->>'specLevel',${controlFlowVersion.planDocument}->'metadata'->>'specLevel'))`,
            referenceKind: sql<
              string | null
            >`max(${controlFlowVersion.planDocument}#>>'{metadata,launch,reference,kind}')`,
            paused: sql<boolean>`${paused}`,
            retryable: sql<boolean>`not (${exhausted}) and coalesce(bool_or(${stepRun.stepId} in ('execute_work','front_draft_spec')), false)`,
            // Project only merged code PR facts, never expose the step metadata.
            mergedPr: sql<{
              prNumber: number;
              mergedAt: string | null;
              mergeMethod: string | null;
            } | null>`(jsonb_agg(jsonb_build_object(
             'prNumber', ${stepRun.metadata}#>'{pr,prNumber}',
             'mergedAt', ${stepRun.metadata}#>>'{pr,mergedAt}',
             'mergeMethod',coalesce(${stepRun.metadata}#>>'{pr,mergeMethod}',case when ${stepRun.metadata}#>>'{riskAssessment,autoMerged}'='true' then 'auto' end))
             order by ${stepRun.updatedAt} desc) filter(where ${stepRun.stepId}='open_code_pr'
              and (${stepRun.metadata}#>>'{pr,status}'='merged' or ${stepRun.metadata}#>>'{pr,merged}'='true')
              and jsonb_typeof(${stepRun.metadata}#>'{pr,prNumber}')='number'))->0`,
            // Use the latest front PR until the current execution has its own checks.
            prChecks: sql<unknown[] | null>`(select candidate.checks
              from orchestration.step_run s
              cross join lateral (values (1, s.metadata#>'{pr,checks}'),(2, s.metadata#>'{pr,externalChecks}')) candidate(priority, checks)
              where s.org_id=${work.orgId} and s.work_id=${work.id}
              and ((s.step_id='front_draft_spec' and s.cfv_id=${controlFlowVersion.id})
                or (${work.phase}='execution' and s.step_id='open_code_pr' and s.cfv_id=${work.currentCfvId}))
              and jsonb_typeof(candidate.checks)='array' and candidate.checks <> '[]'::jsonb
              order by (s.step_id='open_code_pr') desc, candidate.priority limit 1)`,
            endMode: sql<string | null>`max(${controlFlowVersion.planDocument}->'metadata'->'launch'->>'endMode')`,
            traceId: sql<string | null>`max(${stepRun.metadata}->>'traceId')`,
            activeKey: sql<
              string | null
            >`(array_agg(${stepRun.catalogKey} order by ${stepRun.updatedAt} desc,${stepRun.id} desc) filter(where ${stepRun.status} in ('failed','waiting_gate','running','blocked')))[1]`,
            total: sql<number>`count(${stepRun.id})::int`,
            completed: sql<number>`(count(*) filter(where ${stepRun.status} in ('completed','skipped')))::int`,
            failed: sql<number>`(count(*) filter(where ${stepRun.status}='failed'))::int`,
            checks: sql<number>`(count(*) filter(where ${check} and ${stepRun.status}<>'skipped'))::int`,
            passedChecks: sql<number>`(count(*) filter(where ${check} and ${stepRun.status}='completed'))::int`,
            failedChecks: sql<number>`(count(*) filter(where ${check} and ${stepRun.status}='failed'))::int`,
          })
          .from(work)
          .leftJoin(
            stepRun,
            and(eq(stepRun.workId, work.id), eq(stepRun.cfvId, work.currentCfvId), eq(stepRun.orgId, orgId)),
          )
          .leftJoin(
            controlFlowVersion,
            and(
              eq(controlFlowVersion.orgId, orgId),
              eq(controlFlowVersion.workId, work.id),
              eq(controlFlowVersion.phase, 'front'),
              sql`${controlFlowVersion.versionNumber} = (select max(front.version_number) from orchestration.control_flow_version front where front.org_id = ${work.orgId} and front.work_id = ${work.id} and front.phase = 'front')`,
            ),
          )
          .where(
            and(
              eq(work.orgId, orgId),
              teamId ? eq(work.teamId, teamId) : undefined,
              ids ? inArray(work.id, ids) : undefined,
            ),
          )
          .groupBy(work.id, controlFlowVersion.id);
        return new Map(
          rows.map(({ workId, prChecks, ...value }) => {
            for (const item of prChecks ?? []) {
              if (!item || typeof item !== 'object' || !('status' in item)) continue;
              value.checks++;
              if (item.status === 'passed') value.passedChecks++;
              if (item.status === 'failed') value.failedChecks++;
            }
            return [workId, value];
          }),
        );
      });
    },
    async countCompletedToday(orgId, teamIds, timezone, scope) {
      if (!teamIds.length) return 0;
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select({ n: sql<number>`count(*)::int` })
          .from(work)
          .where(
            and(
              eq(work.orgId, orgId),
              inArray(work.teamId, teamIds),
              or(inArray(work.teamId, scope.managedTeamIds), eq(work.triggerMemberId, scope.memberId)),
              eq(work.status, 'completed'),
              sql`(${work.updatedAt} at time zone ${timezone})::date = (now() at time zone ${timezone})::date`,
            ),
          );
        return row?.n ?? 0;
      });
    },
    async listWorks(orgId, options) {
      return database.withOrg(orgId, async (tx) => {
        const scope = workScope(orgId, options);
        const rank =
          options?.sort === 'confidence'
            ? sql`case ${work.triageConfidence} when 'low' then 3 when 'medium' then 2 when 'high' then 1 else 0 end`
            : sql`0::int`;
        const timestamp = options?.limit ? work.updatedAt : work.createdAt;
        const order = sql`${rank},${work.dispatchPriority},${timestamp},${work.id}`;
        const cursor = options?.after;
        const after = cursor
          ? sql`(${order}) < (${cursor.r}::int,${cursor.p}::int,${cursor.t}::timestamptz,${cursor.id}::text)`
          : undefined;
        const q = options?.q;
        // Match literal user input. Keep exact display-code lookups distinct from substring search.
        const pattern = q && '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
        const related = options?.relatedWorkIds;
        const search =
          pattern && q
            ? (or(
                /^wrk-\d+$/i.test(q)
                  ? eq(work.workKey, q.toUpperCase())
                  : /^exe-\d+(-\d+)?$/i.test(q)
                    ? undefined
                    : or(
                        ilike(work.workKey, pattern),
                        ilike(work.title, pattern),
                        ilike(work.repo, pattern),
                        ilike(work.id, pattern),
                        sql`substring(${work.sourceEventKey} from '^github:issue:(.+#[0-9]+)$') ilike ${pattern}`,
                      ),
                related?.length ? sql`${work.id} = any(${sql.param(related)}::text[])` : undefined,
              ) ?? sql`false`)
            : undefined;
        const query = tx
          .select({
            ...getTableColumns(work),
            // PostgreSQL stores microseconds. A JS Date alone would move the cursor boundary.
            exactTime: options?.limit
              ? sql<string>`to_char(${work.updatedAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`
              : sql<null>`null`,
          })
          .from(work)
          // An anchor demoted after the last request must not reappear as the next row.
          .where(
            and(
              scope,
              after,
              cursor ? ne(work.id, cursor.id) : undefined,
              search,
              options?.waitingForChange
                ? and(
                    eq(work.repo, options.waitingForChange.repo),
                    eq(work.status, 'waiting_human_gate'),
                    inArray(
                      work.currentCfvId,
                      tx
                        .select({ id: controlFlowVersion.id })
                        .from(controlFlowVersion)
                        .where(
                          and(
                            eq(controlFlowVersion.orgId, orgId),
                            sql`${controlFlowVersion.planDocument}->'metadata'->>'specChangeDir' = ${options.waitingForChange.changeDir}`,
                          ),
                        ),
                    ),
                  )
                : undefined,
            ),
          )
          .orderBy(desc(rank), desc(work.dispatchPriority), desc(timestamp), desc(work.id));
        const rows = await (options?.limit ? query.limit(options.limit) : query);
        return rows.map((row) => (row.exactTime ? { ...toWork(row), updatedAt: row.exactTime } : toWork(row)));
      });
    },

    async listActiveWorksByTriggerMember(orgId, triggerMemberId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(work)
          .where(and(eq(work.orgId, orgId), triggerMemberId ? eq(work.triggerMemberId, triggerMemberId) : undefined))
          .orderBy(desc(work.createdAt), desc(work.id));
        return rows
          .filter((r) => r.status !== 'completed' && r.status !== 'failed' && r.status !== 'cancelled')
          .map(toWork);
      });
    },

    async insertWork(input) {
      return database.withOrg(input.orgId, async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${'work_seq:' + input.orgId}, 0))`);
        const [next] = await tx
          .select({ seq: sql<number>`coalesce(max(${work.workSeq}), 1000) + 1` })
          .from(work)
          .where(eq(work.orgId, input.orgId));
        const workSeq = next!.seq;
        const [created] = await tx
          .insert(work)
          .values({
            id: newId('wrk'),
            workSeq,
            workKey: formatWorkKey(workSeq),
            orgId: input.orgId,
            projectId: input.projectId,
            sourceEventKey: input.sourceEventKey,
            title: input.title,
            description: input.description ?? null,
            ...(input.workType ? { workType: input.workType } : {}),
            ...(input.source ? { source: input.source } : {}),
            ...(input.callMode ? { callMode: input.callMode } : {}),
            ...(input.teamId !== undefined ? { teamId: input.teamId } : {}),
            ...(input.repo !== undefined ? { repo: input.repo } : {}),
            ...(input.processTemplateId !== undefined ? { processTemplateId: input.processTemplateId } : {}),
            ...(input.scheduleRuleId !== undefined ? { scheduleRuleId: input.scheduleRuleId } : {}),
            ...(input.dispatchPriority !== undefined ? { dispatchPriority: input.dispatchPriority } : {}),
            ...(input.triageConfidence !== undefined ? { triageConfidence: input.triageConfidence } : {}),
            ...(input.triageConfidenceReason !== undefined
              ? { triageConfidenceReason: input.triageConfidenceReason }
              : {}),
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

    async editWorkDetails({ orgId, workId, version, title, description, revision }) {
      // The caller holds the same organization transaction and lock as lifecycle dispatch.
      let config = {};
      if (revision) {
        const { launch, workflow, callMode, workType, maxReplans, actorId } = revision;
        const processTemplateId = typeof workflow === 'string' ? workflow : (workflow?.id ?? null);
        const plan = routedFrontPlan(processTemplateId ?? 'wf-front-1.0.0', launch.specLevel, launch);
        if (typeof workflow === 'object') plan.metadata = { ...plan.metadata, workflowMatch: workflow };
        const cfv = await this.appendControlFlowVersion({
          orgId,
          workId,
          phase: 'front',
          source: 'workflow',
          planDocument: plan,
          validationOk: true,
          validationIssues: [],
          structureSignature: computeStructureSignature(plan),
          changeReason: 'workbench_configuration_updated',
          createdBy: actorId,
        });
        config = { currentCfvId: cfv.id, processTemplateId, workType, callMode, maxReplans };
      }
      return database.withOrg(orgId, async (tx) => {
        const [updated] = await tx
          .update(work)
          .set({ ...config, title, description, updatedAt: new Date(), version: version + 1 })
          .where(
            and(
              eq(work.orgId, orgId),
              eq(work.id, workId),
              eq(work.version, version),
              notInArray(work.status, ['completed', 'cancelled']),
            ),
          )
          .returning();
        return updated ? toWork(updated) : undefined;
      });
    },

    async updateWork(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [updated] = await tx
          .update(work)
          .set({
            ...(input.status !== undefined ? { status: input.status } : {}),
            ...(input.phase !== undefined ? { phase: input.phase } : {}),
            ...(input.triggerMemberId !== undefined ? { triggerMemberId: input.triggerMemberId } : {}),
            ...(input.authorizationRecordId !== undefined
              ? { authorizationRecordId: input.authorizationRecordId }
              : {}),
            ...(input.dispatchPriority !== undefined ? { dispatchPriority: input.dispatchPriority } : {}),
            ...(input.triageConfidence !== undefined ? { triageConfidence: input.triageConfidence } : {}),
            ...(input.triageConfidenceReason !== undefined
              ? { triageConfidenceReason: input.triageConfidenceReason }
              : {}),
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
        // Steps are created together before execution. Only a transition starts or stops the clock.
        const now = new Date();
        const metadata: Record<string, unknown> = { ...existing?.metadata, ...input.metadata };
        if (existing?.status !== input.status) {
          const active = (status?: string) => status === 'running' || status === 'waiting_gate';
          if (active(input.status) && !active(existing?.status)) {
            metadata['startedAt'] = now.toISOString();
            delete metadata['finishedAt'];
          } else if (['completed', 'failed', 'skipped'].includes(input.status)) {
            metadata['startedAt'] ??=
              existing && active(existing.status) ? existing.updatedAt.toISOString() : now.toISOString();
            metadata['finishedAt'] = now.toISOString();
          }
        }
        if (existing) {
          const [updated] = await tx
            .update(stepRun)
            .set({
              status: input.status,
              ...(input.inputRefs ? { inputRefs: { ...input.inputRefs } } : {}),
              ...(input.outputRefs ? { outputRefs: { ...input.outputRefs } } : {}),
              metadata,
              ...(input.deadlineAt !== undefined ? { deadlineAt: input.deadlineAt } : {}),
              ...(input.reminderSentAt !== undefined ? { reminderSentAt: input.reminderSentAt } : {}),
              ...(input.escalatedAt !== undefined ? { escalatedAt: input.escalatedAt } : {}),
              updatedAt: now,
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
            metadata,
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
          .where(
            and(
              eq(stepRun.orgId, orgId),
              typeof workId === 'string' ? eq(stepRun.workId, workId) : inArray(stepRun.workId, [...workId]),
            ),
          )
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

    deleteScheduleRule(orgId, ruleId) {
      return database.withOrg(
        orgId,
        async (tx) =>
          (
            await tx
              .delete(scheduleRule)
              .where(and(eq(scheduleRule.orgId, orgId), eq(scheduleRule.id, ruleId)))
              .returning({ id: scheduleRule.id })
          ).length > 0,
      );
    },
    async insertScheduleRule(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [inserted] = await tx
          .insert(scheduleRule)
          .values({
            id: newId('scr'),
            orgId: input.orgId,
            teamId: input.teamId,
            projectId: input.projectId,
            repo: input.repo,
            name: input.name,
            cronExpr: input.cronExpr,
            timezone: input.timezone,
            processTemplateId: input.processTemplateId,
            serviceAccountId: input.serviceAccountId,
            enabled: input.enabled,
            preAuthorizedBy: input.preAuthorizedBy,
            preAuthorizationRecordId: input.preAuthorizationRecordId,
            createdBy: input.createdBy,
          })
          .returning();
        return toScheduleRule(inserted!);
      });
    },

    async getScheduleRuleById(orgId, ruleId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(scheduleRule)
          .where(and(eq(scheduleRule.orgId, orgId), eq(scheduleRule.id, ruleId)));
        return row ? toScheduleRule(row) : undefined;
      });
    },

    async listScheduleRules(orgId, filter) {
      return database.withOrg(orgId, async (tx) => {
        const conditions = [eq(scheduleRule.orgId, orgId)];
        if (filter?.teamId) conditions.push(eq(scheduleRule.teamId, filter.teamId));
        const rows = await tx
          .select()
          .from(scheduleRule)
          .where(and(...conditions))
          .orderBy(desc(scheduleRule.createdAt), desc(scheduleRule.id));
        return rows.map(toScheduleRule);
      });
    },

    async updateScheduleRule(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(scheduleRule)
          .where(and(eq(scheduleRule.orgId, input.orgId), eq(scheduleRule.id, input.ruleId)));
        if (!existing) return undefined;
        const [updated] = await tx
          .update(scheduleRule)
          .set({
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.cronExpr !== undefined ? { cronExpr: input.cronExpr } : {}),
            ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
            ...(input.processTemplateId !== undefined ? { processTemplateId: input.processTemplateId } : {}),
            ...(input.serviceAccountId !== undefined ? { serviceAccountId: input.serviceAccountId } : {}),
            ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
            updatedAt: new Date(),
            version: existing.version + 1,
          })
          .where(eq(scheduleRule.id, existing.id))
          .returning();
        return updated ? toScheduleRule(updated) : undefined;
      });
    },

    async recordScheduleRuleOutcome(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(scheduleRule)
          .where(and(eq(scheduleRule.orgId, input.orgId), eq(scheduleRule.id, input.ruleId)));
        if (!existing) return undefined;
        const [updated] = await tx
          .update(scheduleRule)
          .set({
            ...(input.lastTriggeredAt !== undefined ? { lastTriggeredAt: input.lastTriggeredAt } : {}),
            ...(input.lastWorkId !== undefined ? { lastWorkId: input.lastWorkId } : {}),
            lastSkipReason: input.lastSkipReason,
            updatedAt: new Date(),
            version: existing.version + 1,
          })
          .where(eq(scheduleRule.id, existing.id))
          .returning();
        return updated ? toScheduleRule(updated) : undefined;
      });
    },
  };
}

export function repositoryActivity(
  database: OrgScopedDatabaseService,
  orgId: string,
  repos: readonly string[],
  lockForUnbind = false,
) {
  if (!repos.length) return Promise.resolve([]);
  return database.withOrg(orgId, async (tx) => {
    // Serialize the final unbind check with insertWork in the surrounding transaction.
    if (lockForUnbind) await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${'work_seq:' + orgId}, 0))`);
    return (
      await tx.execute<{
        repo: string;
        teamId: string | null;
        workKey: string;
        title: string;
        phase: string;
        total: number;
      }>(sql`
 select * from (select repo,team_id as "teamId", work_key as "workKey",title,phase,
 count(*) over(partition by repo)::int as total,row_number() over(partition by repo order by updated_at desc,id desc) as position
 from ${work} where org_id=${orgId} and ${inArray(work.repo, [...repos])} and status not in ('completed','cancelled','no_action_needed')) ranked
 where position<=10 order by position`)
    ).rows;
  });
}

// Projection composed by Core with the specification proposal and layer queries.
export function repositoryWorkQuery(orgId: string, repo: string, teamId: string | null) {
  return sql`select id,work_key,title,status from ${work} where org_id=${orgId} and repo=${repo}
 and team_id is not distinct from ${teamId}`;
}

// Keep historical versions distinct. A team's dashboard must not count another team's work.
export function listProcessUsage(database: OrgScopedDatabaseService, orgId: string, teamId?: string | null) {
  return database.withOrg(
    orgId,
    async (tx) =>
      (
        await tx.execute<{ id: string; usage30d: number; activeCount: number }>(sql`
 select process_template_id as id,
 count(*) filter(where created_at >= current_timestamp - interval '30 days')::int as "usage30d",
 count(*) filter(where status not in ('completed','failed','cancelled','no_action_needed'))::int as "activeCount"
 from ${work} where org_id=${orgId} and process_template_id is not null
 ${teamId ? sql`and team_id=${teamId}` : sql``} group by process_template_id`)
      ).rows,
  );
}

export async function visibleTeamWorkIds(db: OrgScopedDatabaseService, orgId: string, teamId: string, ids: string[]) {
  if (!ids.length) return new Set<string>();
  const rows = await db.withOrg(orgId, async (tx) =>
    tx
      .select({ id: work.id })
      .from(work)
      .where(and(eq(work.orgId, orgId), eq(work.teamId, teamId), inArray(work.id, ids))),
  );
  return new Set(rows.map((row) => row.id));
}
