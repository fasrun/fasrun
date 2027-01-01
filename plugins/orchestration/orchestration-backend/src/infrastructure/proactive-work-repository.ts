import type { QuietHours } from '@fasrun/contracts-core';
import { formatObservationCode } from '@fasrun/contracts-core';
import { nextDisplaySequence } from '@fasrun/backend-defaults';
// PostgreSQL repository for orchestration.proactive_policy, orchestration.proactive_rule,
// and orchestration.proactive_observation with forced org RLS via withOrg (SF-9 T003, D-3, R-orchestration-011).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type {
  ProactiveConfidence,
  ProactiveMode,
  ProactiveObservationRecord,
  ProactiveObservationStatus,
  ProactivePolicyRecord,
  ProactiveRuleRecord,
  ProactiveScopeType,
} from '@fasrun/plugin-orchestration-common';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import {
  ProactiveRuleRunSchema,
  type ProactiveRuleRun,
  type ProactiveRunFilter,
} from '@fasrun/plugin-orchestration-common';
import { proactiveRuleRun, proactiveObservation, proactivePolicy, proactiveRule, work } from './schema/index.js';

function toPolicy(row: typeof proactivePolicy.$inferSelect): ProactivePolicyRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    scopeType: row.scopeType as ProactiveScopeType,
    scopeRefId: row.scopeRefId,
    mode: row.mode as ProactiveMode,
    ...(row.quietHours ? { quietHours: row.quietHours } : {}),
    ...(row.maxAutoTriggersPerHour ? { maxAutoTriggersPerHour: row.maxAutoTriggersPerHour } : {}),
    highConfidenceOnly: row.highConfidenceOnly,
    orgAdminConfirmedBy: row.orgAdminConfirmedBy,
    orgAdminConfirmedAt: row.orgAdminConfirmedAt ? row.orgAdminConfirmedAt.toISOString() : null,
    auditRequestId: row.auditRequestId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toRule(row: typeof proactiveRule.$inferSelect): ProactiveRuleRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    teamId: row.teamId,
    projectId: row.projectId,
    name: row.name,
    sourceSystem: row.sourceSystem,
    repoPattern: row.repoPattern,
    conditionGroup: row.conditionGroup,
    autoMinConfidence: row.autoMinConfidence as 'medium' | 'high',
    cooldownMinutes: row.cooldownMinutes,
    dailyLimit: row.dailyLimit,
    matchLabels: [...row.matchLabels],
    matchFields: { ...row.matchFields },
    processTemplateId: row.processTemplateId,
    priority: row.priority,
    enabled: row.enabled,
    preAuthorizedBy: row.preAuthorizedBy,
    preAuthorizationRecordId: row.preAuthorizationRecordId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toObservation(row: typeof proactiveObservation.$inferSelect): ProactiveObservationRecord {
  return {
    observationCode: row.observationCode,
    id: row.id,
    orgId: row.orgId,
    teamId: row.teamId,
    ruleId: row.ruleId,
    ruleName: row.ruleName,
    sourceSystem: row.sourceSystem,
    externalEventId:
      row.sourceSystem === 'feishu_group' && typeof row.payload.providerEventId === 'string'
        ? row.payload.providerEventId
        : row.externalEventId,
    repo: row.repo,
    title: row.title,
    predictedProcessTemplateId: row.predictedProcessTemplateId,
    confidence: row.confidence as ProactiveConfidence,
    fingerprint: row.fingerprint,
    degradedReason: row.degradedReason,
    status: row.status as ProactiveObservationStatus,
    decidedBy: row.decidedBy,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    decisionReason: row.decisionReason,
    convertedWorkId: row.convertedWorkId,
    payload: { ...row.payload },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface ProactiveWorkRepository {
  listRuleRuns(orgId: string, filter: ProactiveRunFilter): Promise<ProactiveRuleRun[]>;
  insertRuleRun(run: Omit<ProactiveRuleRun, 'id'>): Promise<void>;
  listPolicies(orgId: string): Promise<readonly ProactivePolicyRecord[]>;
  getPolicy(
    orgId: string,
    scopeType: ProactiveScopeType,
    scopeRefId: string,
  ): Promise<ProactivePolicyRecord | undefined>;
  ensureObservePolicy?(orgId: string, actorId: string, requestId: string, teamId?: string): Promise<void>;
  upsertPolicy(input: {
    readonly orgId: string;
    readonly scopeType: ProactiveScopeType;
    readonly scopeRefId: string;
    readonly mode: ProactiveMode;
    readonly quietHours?: QuietHours;
    readonly maxAutoTriggersPerHour?: number | null;
    readonly highConfidenceOnly?: boolean;
    readonly orgAdminConfirmedBy: string | null;
    readonly orgAdminConfirmedAt: Date | null;
    readonly auditRequestId: string | null;
    readonly actorId: string;
  }): Promise<ProactivePolicyRecord>;

  lockRule?(orgId: string, id: string): Promise<ProactiveRuleRecord | undefined>;
  recentWork?(
    orgId: string,
    teamId: string,
    repo: string,
    since: Date,
    fingerprint: string,
  ): Promise<Array<{ workId: string; workKey: string; title: string; status: string; sameFingerprint: boolean }>>;
  countOrgAuto?(orgId: string, since: Date): Promise<number>;
  guardUsage?(
    orgId: string,
    ruleId: string,
    fingerprint: string,
    exclude: string,
    daily: Date,
    cooldown: Date,
  ): Promise<{ count: number; duplicate: boolean }>;
  listRules(orgId: string, filter?: { readonly teamId?: string }): Promise<readonly ProactiveRuleRecord[]>;
  getRuleById(orgId: string, ruleId: string): Promise<ProactiveRuleRecord | undefined>;
  deleteRule(orgId: string, ruleId: string): Promise<boolean>;
  insertRule(input: {
    readonly orgId: string;
    readonly teamId: string;
    readonly projectId: string;
    readonly name: string;
    readonly sourceSystem: string;
    readonly repoPattern: string;
    readonly conditionGroup?: ProactiveRuleRecord['conditionGroup'];
    readonly autoMinConfidence?: ProactiveRuleRecord['autoMinConfidence'];
    readonly cooldownMinutes?: ProactiveRuleRecord['cooldownMinutes'];
    readonly dailyLimit?: ProactiveRuleRecord['dailyLimit'];
    readonly matchLabels: readonly string[];
    readonly matchFields: Readonly<Record<string, string>>;
    readonly processTemplateId: string | null;
    readonly priority: number;
    readonly enabled: boolean;
    readonly preAuthorizedBy: string;
    readonly preAuthorizationRecordId: string;
    readonly createdBy: string;
  }): Promise<ProactiveRuleRecord>;
  updateRule(input: {
    readonly orgId: string;
    readonly ruleId: string;
    readonly projectId?: string;
    readonly preAuthorizedBy?: string;
    readonly preAuthorizationRecordId?: string;
    readonly name?: string;
    readonly repoPattern?: string;
    readonly conditionGroup?: ProactiveRuleRecord['conditionGroup'];
    readonly autoMinConfidence?: ProactiveRuleRecord['autoMinConfidence'];
    readonly cooldownMinutes?: ProactiveRuleRecord['cooldownMinutes'];
    readonly dailyLimit?: ProactiveRuleRecord['dailyLimit'];
    readonly matchLabels?: readonly string[];
    readonly matchFields?: Readonly<Record<string, string>>;
    readonly processTemplateId?: string | null;
    readonly priority?: number;
    readonly enabled?: boolean;
  }): Promise<ProactiveRuleRecord | undefined>;

  listObservations(
    orgId: string,
    filter?: { readonly teamId?: string; readonly status?: ProactiveObservationStatus; since?: Date; limit?: number },
  ): Promise<readonly ProactiveObservationRecord[]>;
  getObservationById(orgId: string, observationId: string): Promise<ProactiveObservationRecord | undefined>;
  getObservationByEvent(
    orgId: string,
    sourceSystem: string,
    externalEventId: string,
  ): Promise<ProactiveObservationRecord | undefined>;
  insertObservation(input: {
    readonly orgId: string;
    readonly teamId: string;
    readonly ruleId: string;
    readonly ruleName: string;
    readonly sourceSystem: string;
    readonly externalEventId: string;
    readonly repo: string;
    readonly title: string;
    readonly fingerprint?: string | null;
    readonly degradedReason?: string | null;
    readonly predictedProcessTemplateId: string | null;
    readonly confidence: ProactiveConfidence;
    readonly payload: Readonly<Record<string, unknown>>;
    readonly createdBy: string;
  }): Promise<ProactiveObservationRecord>;
  recordFallback(
    orgId: string,
    id: string,
    payload: Record<string, unknown>,
    degradedReason?: string | null,
    fingerprint?: string,
    confidence?: ProactiveConfidence,
  ): Promise<ProactiveObservationRecord>;
  updateObservationDecision(input: {
    readonly orgId: string;
    readonly observationId: string;
    readonly status: 'converted' | 'ignored';
    readonly decidedBy: string;
    readonly decidedAt: Date;
    readonly decisionReason: string | null;
    readonly convertedWorkId: string | null;
  }): Promise<ProactiveObservationRecord | undefined>;
}

export function createProactiveWorkRepository(db: OrgScopedDatabaseService): ProactiveWorkRepository {
  return {
    listPolicies(orgId) {
      return db.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(proactivePolicy)
          .where(eq(proactivePolicy.orgId, orgId))
          .orderBy(desc(proactivePolicy.updatedAt));
        return rows.map(toPolicy);
      });
    },

    getPolicy(orgId, scopeType, scopeRefId) {
      return db.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(proactivePolicy)
          .where(
            and(
              eq(proactivePolicy.orgId, orgId),
              eq(proactivePolicy.scopeType, scopeType),
              eq(proactivePolicy.scopeRefId, scopeRefId),
            ),
          )
          .limit(1);
        return row ? toPolicy(row) : undefined;
      });
    },

    async insertRuleRun(run) {
      await db.withOrg(run.orgId, async (tx) => {
        await tx.insert(proactiveRuleRun).values({ ...run, id: newId('prr'), createdAt: new Date(run.createdAt) });
      });
    },
    async listRuleRuns(orgId, filter) {
      return db.withOrg(orgId, async (tx) => {
        const t = proactiveRuleRun;
        const rows = await tx
          .select()
          .from(t)
          .where(
            and(
              eq(t.orgId, orgId),
              filter.teamId ? eq(t.teamId, filter.teamId) : undefined,
              filter.id ? eq(t.id, filter.id) : undefined,
              filter.ruleId ? eq(t.ruleId, filter.ruleId) : undefined,
              filter.decision ? eq(t.decision, filter.decision) : undefined,
            ),
          )
          .orderBy(desc(t.createdAt), desc(t.id))
          .limit(Math.min(filter.limit ?? 50, 100));
        return rows.map((row) =>
          ProactiveRuleRunSchema.strip().parse({ ...row, createdAt: row.createdAt.toISOString() }),
        );
      });
    },
    async ensureObservePolicy(orgId, actorId, requestId, teamId) {
      await db.withOrg(orgId, async (tx) => {
        await tx
          .insert(proactivePolicy)
          .values({
            id: newId('prp'),
            orgId,
            scopeType: teamId ? 'team' : 'organization',
            scopeRefId: teamId ?? orgId,
            mode: 'observe',
            auditRequestId: requestId,
            createdBy: actorId,
          })
          .onConflictDoNothing({
            target: [proactivePolicy.orgId, proactivePolicy.scopeType, proactivePolicy.scopeRefId],
          });
      });
    },
    upsertPolicy(input) {
      return db.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(proactivePolicy)
          .where(
            and(
              eq(proactivePolicy.orgId, input.orgId),
              eq(proactivePolicy.scopeType, input.scopeType),
              eq(proactivePolicy.scopeRefId, input.scopeRefId),
            ),
          )
          .limit(1);
        if (existing) {
          const [updated] = await tx
            .update(proactivePolicy)
            .set({
              mode: input.mode,
              quietHours: input.quietHours,
              maxAutoTriggersPerHour: input.maxAutoTriggersPerHour,
              highConfidenceOnly: input.highConfidenceOnly ?? false,
              orgAdminConfirmedBy: input.orgAdminConfirmedBy,
              orgAdminConfirmedAt: input.orgAdminConfirmedAt,
              auditRequestId: input.auditRequestId,
              updatedAt: new Date(),
              version: existing.version + 1,
            })
            .where(and(eq(proactivePolicy.orgId, input.orgId), eq(proactivePolicy.id, existing.id)))
            .returning();
          return toPolicy(updated!);
        }
        const [inserted] = await tx
          .insert(proactivePolicy)
          .values({
            id: newId('prp'),
            orgId: input.orgId,
            scopeType: input.scopeType,
            scopeRefId: input.scopeRefId,
            mode: input.mode,
            quietHours: input.quietHours,
            maxAutoTriggersPerHour: input.maxAutoTriggersPerHour,
            highConfidenceOnly: input.highConfidenceOnly ?? false,
            orgAdminConfirmedBy: input.orgAdminConfirmedBy,
            orgAdminConfirmedAt: input.orgAdminConfirmedAt,
            auditRequestId: input.auditRequestId,
            createdBy: input.actorId,
          })
          .returning();
        return toPolicy(inserted!);
      });
    },

    lockRule(orgId, id) {
      return db.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(proactiveRule)
          .where(and(eq(proactiveRule.orgId, orgId), eq(proactiveRule.id, id)))
          .for('update');
        return row ? toRule(row) : undefined;
      });
    },
    recentWork(orgId: string, teamId: string, repo: string, since: Date, fingerprint: string) {
      return db.withOrg(orgId, async (tx) => {
        const o = proactiveObservation;
        return tx
          .select({
            workId: work.id,
            workKey: work.workKey,
            title: work.title,
            status: work.status,
            sameFingerprint: sql<boolean>`${work.id} in (select ${o.convertedWorkId} from ${o} where ${o.orgId} = ${orgId} and ${o.teamId} = ${teamId} and ${o.fingerprint} = ${fingerprint} and ${o.convertedWorkId} is not null)`,
          })
          .from(work)
          .where(
            and(
              eq(work.orgId, orgId),
              eq(work.teamId, teamId),
              eq(work.repo, repo),
              gte(work.createdAt, since),
              sql`${work.status} not in ('cancelled','failed')`,
            ),
          )
          .orderBy(desc(work.createdAt), desc(work.id))
          .limit(100);
      });
    },
    countOrgAuto(orgId, since) {
      return db.withOrg(orgId, async (tx) => {
        // Serialize only budgeted admissions across teams, inside the existing event transaction.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${orgId + ':proactive-org-admission'},0))`);
        const o = proactiveObservation;
        const [row] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(o)
          .where(
            and(
              eq(o.orgId, orgId),
              eq(o.status, 'converted'),
              eq(o.decidedBy, 'system:proactive'),
              gte(o.decidedAt, since),
            ),
          );
        return row?.count ?? 0;
      });
    },
    guardUsage(orgId, ruleId, fingerprint, exclude, daily, cooldown) {
      return db.withOrg(orgId, async (tx) => {
        const o = proactiveObservation;
        const base = and(eq(o.orgId, orgId), eq(o.ruleId, ruleId));
        const auto = and(eq(o.status, 'converted'), eq(o.decidedBy, 'system:proactive'));
        const [row] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(o)
          .where(and(base, auto, gte(o.decidedAt, daily)));
        const duplicate = await tx
          .select({ id: o.id })
          .from(o)
          .where(
            and(
              base,
              eq(o.fingerprint, fingerprint),
              sql`${o.id} <> ${exclude}`,
              sql`${o.degradedReason} is distinct from 'cooldown_deduped'`,
              sql`((${o.status} in ('converted','ignored') and ${o.decidedAt} >= ${cooldown})
                or (${o.status}='pending' and ${o.createdAt} >= ${cooldown}))`,
            ),
          )
          .limit(1);
        return { count: row?.count ?? 0, duplicate: duplicate.length > 0 };
      });
    },
    listRules(orgId, filter) {
      return db.withOrg(orgId, async (tx) => {
        const conds = [eq(proactiveRule.orgId, orgId)];
        if (filter?.teamId) conds.push(eq(proactiveRule.teamId, filter.teamId));
        const rows = await tx
          .select()
          .from(proactiveRule)
          .where(and(...conds))
          .orderBy(desc(proactiveRule.priority), desc(proactiveRule.createdAt));
        return rows.map(toRule);
      });
    },

    getRuleById(orgId, ruleId) {
      return db.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(proactiveRule)
          .where(and(eq(proactiveRule.orgId, orgId), eq(proactiveRule.id, ruleId)))
          .limit(1);
        return row ? toRule(row) : undefined;
      });
    },

    deleteRule(orgId, ruleId) {
      return db.withOrg(
        orgId,
        async (tx) =>
          (
            await tx
              .delete(proactiveRule)
              .where(and(eq(proactiveRule.orgId, orgId), eq(proactiveRule.id, ruleId)))
              .returning({ id: proactiveRule.id })
          ).length > 0,
      );
    },
    insertRule(input) {
      return db.withOrg(input.orgId, async (tx) => {
        const [inserted] = await tx
          .insert(proactiveRule)
          .values({
            id: newId('prr'),
            orgId: input.orgId,
            teamId: input.teamId,
            projectId: input.projectId,
            name: input.name,
            sourceSystem: input.sourceSystem,
            repoPattern: input.repoPattern,
            conditionGroup: input.conditionGroup,
            autoMinConfidence: input.autoMinConfidence,
            cooldownMinutes: input.cooldownMinutes,
            dailyLimit: input.dailyLimit,
            matchLabels: [...input.matchLabels],
            matchFields: { ...input.matchFields },
            processTemplateId: input.processTemplateId,
            priority: input.priority,
            enabled: input.enabled,
            preAuthorizedBy: input.preAuthorizedBy,
            preAuthorizationRecordId: input.preAuthorizationRecordId,
            createdBy: input.createdBy,
          })
          .returning();
        return toRule(inserted!);
      });
    },

    updateRule(input) {
      return db.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(proactiveRule)
          .where(and(eq(proactiveRule.orgId, input.orgId), eq(proactiveRule.id, input.ruleId)))
          .limit(1);
        if (!existing) return undefined;
        const [updated] = await tx
          .update(proactiveRule)
          .set({
            ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
            ...(input.preAuthorizedBy !== undefined ? { preAuthorizedBy: input.preAuthorizedBy } : {}),
            ...(input.preAuthorizationRecordId !== undefined
              ? { preAuthorizationRecordId: input.preAuthorizationRecordId }
              : {}),
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.repoPattern !== undefined ? { repoPattern: input.repoPattern } : {}),
            ...(input.conditionGroup !== undefined ? { conditionGroup: input.conditionGroup } : {}),
            ...(input.autoMinConfidence !== undefined ? { autoMinConfidence: input.autoMinConfidence } : {}),
            ...(input.cooldownMinutes !== undefined ? { cooldownMinutes: input.cooldownMinutes } : {}),
            ...(input.dailyLimit !== undefined ? { dailyLimit: input.dailyLimit } : {}),
            ...(input.matchLabels !== undefined ? { matchLabels: [...input.matchLabels] } : {}),
            ...(input.matchFields !== undefined ? { matchFields: { ...input.matchFields } } : {}),
            ...(input.processTemplateId !== undefined ? { processTemplateId: input.processTemplateId } : {}),
            ...(input.priority !== undefined ? { priority: input.priority } : {}),
            ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
            updatedAt: new Date(),
            version: existing.version + 1,
          })
          .where(and(eq(proactiveRule.orgId, input.orgId), eq(proactiveRule.id, input.ruleId)))
          .returning();
        return updated ? toRule(updated) : undefined;
      });
    },

    listObservations(orgId, filter) {
      return db.withOrg(orgId, async (tx) => {
        const conds = [eq(proactiveObservation.orgId, orgId)];
        if (filter?.teamId) conds.push(eq(proactiveObservation.teamId, filter.teamId));
        if (filter?.since) conds.push(gte(proactiveObservation.createdAt, filter.since));
        if (filter?.status) conds.push(eq(proactiveObservation.status, filter.status));
        const rows = await tx
          .select()
          .from(proactiveObservation)
          .where(and(...conds))
          .orderBy(desc(proactiveObservation.createdAt))
          .limit(filter?.limit ?? 2147483647);
        return rows.map(toObservation);
      });
    },

    getObservationById(orgId, observationId) {
      return db.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(proactiveObservation)
          .where(and(eq(proactiveObservation.orgId, orgId), eq(proactiveObservation.id, observationId)))
          .limit(1);
        return row ? toObservation(row) : undefined;
      });
    },

    getObservationByEvent(orgId, sourceSystem, externalEventId) {
      return db.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(proactiveObservation)
          .where(
            and(
              eq(proactiveObservation.orgId, orgId),
              eq(proactiveObservation.sourceSystem, sourceSystem),
              eq(proactiveObservation.externalEventId, externalEventId),
            ),
          )
          .limit(1);
        return row ? toObservation(row) : undefined;
      });
    },

    insertObservation(input) {
      return db.withOrg(input.orgId, async (tx) => {
        const observationSeq = await nextDisplaySequence(
          tx,
          input.orgId,
          proactiveObservation,
          proactiveObservation.observationSeq,
          1000,
        );
        const [inserted] = await tx
          .insert(proactiveObservation)
          .values({
            observationSeq,
            observationCode: formatObservationCode(observationSeq),
            id: newId('pro'),
            orgId: input.orgId,
            teamId: input.teamId,
            ruleId: input.ruleId,
            ruleName: input.ruleName,
            sourceSystem: input.sourceSystem,
            externalEventId: input.externalEventId,
            repo: input.repo,
            title: input.title,
            predictedProcessTemplateId: input.predictedProcessTemplateId,
            confidence: input.confidence,
            fingerprint: input.fingerprint,
            degradedReason: input.degradedReason,
            status: 'pending',
            payload: { ...input.payload },
            createdBy: input.createdBy,
          })
          .returning();
        return toObservation(inserted!);
      });
    },

    recordFallback(orgId, id, payload, degradedReason, fingerprint, confidence) {
      return db.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .update(proactiveObservation)
          .set({ payload, degradedReason, fingerprint, confidence, updatedAt: new Date() })
          .where(
            and(
              eq(proactiveObservation.orgId, orgId),
              eq(proactiveObservation.id, id),
              eq(proactiveObservation.status, 'pending'),
            ),
          )
          .returning();
        if (!row) throw new Error('Observation already decided');
        return toObservation(row);
      });
    },
    updateObservationDecision(input) {
      return db.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(proactiveObservation)
          .where(and(eq(proactiveObservation.orgId, input.orgId), eq(proactiveObservation.id, input.observationId)))
          .limit(1);
        if (!existing) return undefined;
        const [updated] = await tx
          .update(proactiveObservation)
          .set({
            status: input.status,
            decidedBy: input.decidedBy,
            decidedAt: input.decidedAt,
            decisionReason: input.decisionReason,
            convertedWorkId: input.convertedWorkId,
            updatedAt: new Date(),
            version: existing.version + 1,
          })
          .where(
            and(
              eq(proactiveObservation.orgId, input.orgId),
              eq(proactiveObservation.id, input.observationId),
              eq(proactiveObservation.status, 'pending'),
            ),
          )
          .returning();
        return updated ? toObservation(updated) : undefined;
      });
    },
  };
}
