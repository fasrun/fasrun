// PostgreSQL repository for orchestration.merge_auto_rule and orchestration.merge_risk_assessment
// with forced org RLS via withOrg (SF-9 T004, D-4, R-orchestration-012).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type {
  DeterministicRiskSignals,
  MandatoryManualReason,
  MergeAssessmentDecision,
  MergeAutoRuleRecord,
  MergePrKind,
  MergeRiskAssessmentRecord,
  MergeRuleMode,
  MergeRuleScopeType,
} from '@fasrun/plugin-orchestration-common';
import { and, desc, eq } from 'drizzle-orm';
import { mergeAutoRule, mergeRiskAssessment } from './schema/index.js';

function toRule(row: typeof mergeAutoRule.$inferSelect): MergeAutoRuleRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    scopeType: row.scopeType as MergeRuleScopeType,
    scopeRefId: row.scopeRefId,
    name: row.name,
    ruleVersion: row.ruleVersion,
    mode: row.mode as MergeRuleMode,
    maxRiskScore: row.maxRiskScore,
    extraHighRiskPaths: [...row.extraHighRiskPaths],
    orgMaxThreshold: row.orgMaxThreshold,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toAssessment(row: typeof mergeRiskAssessment.$inferSelect): MergeRiskAssessmentRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    workId: row.workId,
    teamId: row.teamId,
    ruleId: row.ruleId,
    ruleName: row.ruleName,
    ruleVersion: row.ruleVersion,
    repo: row.repo,
    pullNumber: row.pullNumber,
    prKind: row.prKind as MergePrKind,
    deterministicFloor: row.deterministicFloor,
    aiDelta: row.aiDelta,
    aiBlockingIssues: row.aiBlockingIssues,
    countsAsHumanApproval: false,
    finalScore: row.finalScore,
    matchedHighRiskPaths: [...row.matchedHighRiskPaths],
    matchedReviewRuleIds: [...row.matchedReviewRuleIds],
    signals: { ...row.signals },
    decision: row.decision as MergeAssessmentDecision,
    mandatoryManualReasons: [...row.mandatoryManualReasons] as MandatoryManualReason[],
    approvalComment: row.approvalComment,
    enqueuedMergeQueue: row.enqueuedMergeQueue,
    reverted: row.reverted,
    linkedDefectId: row.linkedDefectId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface RiskMergeRepository {
  listRules(orgId: string): Promise<readonly MergeAutoRuleRecord[]>;
  getRule(orgId: string, scopeType: MergeRuleScopeType, scopeRefId: string): Promise<MergeAutoRuleRecord | undefined>;
  upsertRule(input: {
    readonly orgId: string;
    readonly scopeType: MergeRuleScopeType;
    readonly scopeRefId: string;
    readonly name: string;
    readonly ruleVersion: string;
    readonly mode: MergeRuleMode;
    readonly maxRiskScore: number;
    readonly extraHighRiskPaths: readonly string[];
    readonly orgMaxThreshold: number | null;
    readonly actorId: string;
  }): Promise<MergeAutoRuleRecord>;

  listAssessments(
    orgId: string,
    filter?: { readonly teamId?: string; readonly workId?: string },
  ): Promise<readonly MergeRiskAssessmentRecord[]>;
  countObservedAssessments(orgId: string, scopeType: MergeRuleScopeType, scopeRefId: string): Promise<number>;
  insertAssessment(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly teamId: string;
    readonly ruleId: string | null;
    readonly ruleName: string;
    readonly ruleVersion: string;
    readonly repo: string;
    readonly pullNumber: number;
    readonly prKind: MergePrKind;
    readonly deterministicFloor: number;
    readonly aiDelta: number;
    readonly aiBlockingIssues: number;
    readonly finalScore: number;
    readonly matchedHighRiskPaths: readonly string[];
    readonly matchedReviewRuleIds: readonly string[];
    readonly signals: DeterministicRiskSignals;
    readonly decision: MergeAssessmentDecision;
    readonly mandatoryManualReasons: readonly MandatoryManualReason[];
    readonly approvalComment: string | null;
    readonly enqueuedMergeQueue: boolean;
    readonly createdBy: string;
  }): Promise<MergeRiskAssessmentRecord>;
  updateOutcomeTracking(input: {
    readonly orgId: string;
    readonly assessmentId: string;
    readonly reverted?: boolean;
    readonly linkedDefectId?: string | null;
  }): Promise<MergeRiskAssessmentRecord | undefined>;
}

export function createRiskMergeRepository(db: OrgScopedDatabaseService): RiskMergeRepository {
  return {
    listRules(orgId) {
      return db.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(mergeAutoRule)
          .where(eq(mergeAutoRule.orgId, orgId))
          .orderBy(desc(mergeAutoRule.updatedAt));
        return rows.map(toRule);
      });
    },

    getRule(orgId, scopeType, scopeRefId) {
      return db.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(mergeAutoRule)
          .where(
            and(
              eq(mergeAutoRule.orgId, orgId),
              eq(mergeAutoRule.scopeType, scopeType),
              eq(mergeAutoRule.scopeRefId, scopeRefId),
            ),
          )
          .limit(1);
        return row ? toRule(row) : undefined;
      });
    },

    upsertRule(input) {
      return db.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(mergeAutoRule)
          .where(
            and(
              eq(mergeAutoRule.orgId, input.orgId),
              eq(mergeAutoRule.scopeType, input.scopeType),
              eq(mergeAutoRule.scopeRefId, input.scopeRefId),
            ),
          )
          .limit(1);
        if (existing) {
          const [updated] = await tx
            .update(mergeAutoRule)
            .set({
              name: input.name,
              ruleVersion: input.ruleVersion,
              mode: input.mode,
              maxRiskScore: input.maxRiskScore,
              extraHighRiskPaths: [...input.extraHighRiskPaths],
              orgMaxThreshold: input.orgMaxThreshold,
              updatedAt: new Date(),
              version: existing.version + 1,
            })
            .where(and(eq(mergeAutoRule.orgId, input.orgId), eq(mergeAutoRule.id, existing.id)))
            .returning();
          return toRule(updated!);
        }
        const [inserted] = await tx
          .insert(mergeAutoRule)
          .values({
            id: newId('mar'),
            orgId: input.orgId,
            scopeType: input.scopeType,
            scopeRefId: input.scopeRefId,
            name: input.name,
            ruleVersion: input.ruleVersion,
            mode: input.mode,
            maxRiskScore: input.maxRiskScore,
            extraHighRiskPaths: [...input.extraHighRiskPaths],
            orgMaxThreshold: input.orgMaxThreshold,
            createdBy: input.actorId,
          })
          .returning();
        return toRule(inserted!);
      });
    },

    listAssessments(orgId, filter) {
      return db.withOrg(orgId, async (tx) => {
        const conds = [eq(mergeRiskAssessment.orgId, orgId)];
        if (filter?.teamId) conds.push(eq(mergeRiskAssessment.teamId, filter.teamId));
        if (filter?.workId) conds.push(eq(mergeRiskAssessment.workId, filter.workId));
        const rows = await tx
          .select()
          .from(mergeRiskAssessment)
          .where(and(...conds))
          .orderBy(desc(mergeRiskAssessment.createdAt));
        return rows.map(toAssessment);
      });
    },

    countObservedAssessments(orgId, scopeType, scopeRefId) {
      return db.withOrg(orgId, async (tx) => {
        const conds = [eq(mergeRiskAssessment.orgId, orgId)];
        if (scopeType === 'team') conds.push(eq(mergeRiskAssessment.teamId, scopeRefId));
        const rows = await tx
          .select({ id: mergeRiskAssessment.id })
          .from(mergeRiskAssessment)
          .where(and(...conds));
        return rows.length;
      });
    },

    insertAssessment(input) {
      return db.withOrg(input.orgId, async (tx) => {
        const [inserted] = await tx
          .insert(mergeRiskAssessment)
          .values({
            id: newId('mra'),
            orgId: input.orgId,
            workId: input.workId,
            teamId: input.teamId,
            ruleId: input.ruleId,
            ruleName: input.ruleName,
            ruleVersion: input.ruleVersion,
            repo: input.repo,
            pullNumber: input.pullNumber,
            prKind: input.prKind,
            deterministicFloor: input.deterministicFloor,
            aiDelta: input.aiDelta,
            aiBlockingIssues: input.aiBlockingIssues,
            countsAsHumanApproval: false,
            finalScore: input.finalScore,
            matchedHighRiskPaths: [...input.matchedHighRiskPaths],
            matchedReviewRuleIds: [...input.matchedReviewRuleIds],
            signals: { ...input.signals },
            decision: input.decision,
            mandatoryManualReasons: [...input.mandatoryManualReasons],
            approvalComment: input.approvalComment,
            enqueuedMergeQueue: input.enqueuedMergeQueue,
            createdBy: input.createdBy,
          })
          .returning();
        return toAssessment(inserted!);
      });
    },

    updateOutcomeTracking(input) {
      return db.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(mergeRiskAssessment)
          .where(and(eq(mergeRiskAssessment.orgId, input.orgId), eq(mergeRiskAssessment.id, input.assessmentId)))
          .limit(1);
        if (!existing) return undefined;
        const [updated] = await tx
          .update(mergeRiskAssessment)
          .set({
            ...(input.reverted !== undefined ? { reverted: input.reverted } : {}),
            ...(input.linkedDefectId !== undefined ? { linkedDefectId: input.linkedDefectId } : {}),
            updatedAt: new Date(),
            version: existing.version + 1,
          })
          .where(and(eq(mergeRiskAssessment.orgId, input.orgId), eq(mergeRiskAssessment.id, input.assessmentId)))
          .returning();
        return updated ? toAssessment(updated) : undefined;
      });
    },
  };
}
