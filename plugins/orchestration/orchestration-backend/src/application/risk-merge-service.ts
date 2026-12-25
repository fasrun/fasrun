// Risk-graded auto-merge service: org/team hierarchy, observation-before-auto guard, Fasfile review rule matching,
// deterministic floor + non-negative AI delta, 5 mandatory manual guards, and platform auto-approval + merge queue hook
// (SF-9 T004, D-4, R-orchestration-012, TC-MRG-002, TC-MRG-003).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import { renderRiskGradedAutoApprovalComment } from '@fasrun/plugin-connect-common';
import type { MergeAssessmentDecision, MergeRuleMode } from '@fasrun/plugin-orchestration-common';
import type { RiskGradedMergeService } from '@fasrun/plugin-orchestration-node';
import type { RiskMergeRepository } from '../infrastructure/risk-merge-repository.js';
import { matchReviewRulesForPaths } from './check-pipeline.js';
import {
  computeDeterministicRiskFloor,
  evaluateAiReviewRiskAdjustment,
  evaluateMandatoryManualGuards,
} from './risk-merge-engine.js';

export interface AutoApproveAndEnqueueInput {
  readonly orgId: string;
  readonly workId: string;
  readonly repo: string;
  readonly pullNumber: number;
  readonly ruleName: string;
  readonly ruleVersion: string;
  readonly finalScore: number;
  readonly approvalComment: string;
  readonly requestId: string;
}

export interface CreateRiskGradedMergeServiceOptions {
  readonly repository: RiskMergeRepository;
  readonly audit: AuditService;
  readonly resolveIsOrgAdmin?: (orgId: string, actorId: string) => Promise<boolean>;
  readonly onAutoApproveAndEnqueueMerge?: (
    input: AutoApproveAndEnqueueInput,
  ) => Promise<{ readonly enqueued: boolean }>;
}

export function createRiskGradedMergeService(options: CreateRiskGradedMergeServiceOptions): RiskGradedMergeService {
  return {
    listRules: (orgId) => options.repository.listRules(orgId),

    async upsertRule({ orgId, payload, actorId, actorRoles, requestId }) {
      const isOrgAdmin = options.resolveIsOrgAdmin
        ? await options.resolveIsOrgAdmin(orgId, actorId)
        : actorRoles.includes('org_admin');

      if (payload.scopeType === 'organization' && !isOrgAdmin) {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          'Only organization administrators may configure organization-level risk-graded merge rules',
          { problemCode: 'orchestration.merge_rule_org_admin_required' },
        );
      }

      if (payload.scopeType === 'team') {
        const orgRule = await options.repository.getRule(orgId, 'organization', orgId);
        if (orgRule?.mode === 'disabled' && payload.mode !== 'disabled') {
          throw new FasrunError(
            ErrorCodes.VALIDATION_FAILED,
            'Organization has disabled risk-graded auto-merge; teams cannot override',
            { problemCode: 'orchestration.merge_rule_org_disabled' },
          );
        }
        const orgCeiling = orgRule?.orgMaxThreshold ?? orgRule?.maxRiskScore;
        if (orgCeiling !== undefined && payload.maxRiskScore > orgCeiling) {
          throw new FasrunError(
            ErrorCodes.VALIDATION_FAILED,
            `Team maxRiskScore (${String(payload.maxRiskScore)}) cannot exceed organization ceiling (${String(orgCeiling)})`,
            {
              teamMaxRiskScore: payload.maxRiskScore,
              orgMaxThreshold: orgCeiling,
              problemCode: 'orchestration.merge_rule_threshold_exceeds_org',
            },
          );
        }
      }

      if (payload.mode === 'auto') {
        const observedCount = await options.repository.countObservedAssessments(
          orgId,
          payload.scopeType,
          payload.scopeRefId,
        );
        if (observedCount < 1) {
          throw new FasrunError(
            ErrorCodes.VALIDATION_FAILED,
            'Cannot switch risk-graded merge rule to "auto" before accumulating at least one observation assessment record',
            {
              scopeType: payload.scopeType,
              scopeRefId: payload.scopeRefId,
              observedCount,
              problemCode: 'orchestration.merge_rule_observation_required',
            },
          );
        }
      }

      const saved = await options.repository.upsertRule({
        orgId,
        scopeType: payload.scopeType,
        scopeRefId: payload.scopeRefId,
        name: payload.name,
        ruleVersion: payload.ruleVersion,
        mode: payload.mode,
        maxRiskScore: payload.maxRiskScore,
        extraHighRiskPaths: payload.extraHighRiskPaths,
        orgMaxThreshold:
          payload.scopeType === 'organization' ? (payload.orgMaxThreshold ?? payload.maxRiskScore) : null,
        actorId,
      });

      await options.audit.record({ orgId, actorId, requestId }, 'orchestration.merge_rule.upserted', {
        ruleId: saved.id,
        scopeType: saved.scopeType,
        scopeRefId: saved.scopeRefId,
        name: saved.name,
        ruleVersion: saved.ruleVersion,
        mode: saved.mode,
        maxRiskScore: saved.maxRiskScore,
      });

      return saved;
    },

    listAssessments: (orgId, filter) => options.repository.listAssessments(orgId, filter),

    async evaluatePullRequest({ orgId, payload, actorId, requestId }) {
      const orgRule = await options.repository.getRule(orgId, 'organization', orgId);
      const teamRule = await options.repository.getRule(orgId, 'team', payload.teamId);

      const effectiveRule = teamRule ?? orgRule;
      const effectiveMode: MergeRuleMode =
        orgRule?.mode === 'disabled' ? 'disabled' : (teamRule?.mode ?? orgRule?.mode ?? 'observe');
      const orgCeiling = orgRule?.orgMaxThreshold ?? orgRule?.maxRiskScore;
      const rawThreshold = effectiveRule?.maxRiskScore ?? 25;
      const effectiveThreshold = orgCeiling !== undefined ? Math.min(rawThreshold, orgCeiling) : rawThreshold;

      const ruleName = effectiveRule?.name ?? 'default-observe-merge-rule';
      const ruleVersion = effectiveRule?.ruleVersion ?? '1.0.0';

      const combinedHighRiskPaths = [
        ...payload.fasfileHighRiskPaths,
        ...(orgRule?.extraHighRiskPaths ?? []),
        ...(teamRule?.extraHighRiskPaths ?? []),
      ];

      // Step 1: Deterministic risk floor (pure)
      const signals = computeDeterministicRiskFloor({
        changedFiles: payload.changedFiles,
        linesChanged: payload.linesChanged,
        coverageDeltaPercent: payload.coverageDeltaPercent,
        testsAddedOrModified: payload.testsAddedOrModified,
        highRiskPatterns: combinedHighRiskPaths,
      });

      // Step 2: Match Fasfile domain review rules & compute non-negative AI review adjustment
      const matchedFasfileRules = matchReviewRulesForPaths(payload.fasfileReviewRules, payload.changedFiles);
      const matchedReviewRuleIds = matchedFasfileRules.map((r) => r.id ?? r.domain);
      const aiAdj = evaluateAiReviewRiskAdjustment(signals.deterministicFloor, {
        findings: payload.aiReview.findings,
        ...(payload.aiReview.requestedScoreDelta !== undefined
          ? { requestedScoreDelta: payload.aiReview.requestedScoreDelta }
          : {}),
      });

      // Step 3: Evaluate all 5 unconditional mandatory manual interception guards + eligibility checks
      const manualReasons = evaluateMandatoryManualGuards({
        prKind: payload.prKind,
        changedFiles: payload.changedFiles,
        isUpstreamFork: payload.isUpstreamFork,
        matchedHighRiskPaths: signals.matchedHighRiskPaths,
        ...(payload.multiRepoGroup ? { multiRepoGroup: payload.multiRepoGroup } : {}),
        repoAutonomyLevel: payload.repoAutonomyLevel,
        taskSpecConfirmedByHuman: payload.taskSpecConfirmedByHuman,
        allChecksPassed: payload.allChecksPassed,
        finalScore: aiAdj.finalScore,
        maxRiskScore: effectiveThreshold,
        ruleDisabled: effectiveMode === 'disabled',
      });

      let decision: MergeAssessmentDecision;
      let requiresRepair = false;
      let repairFeedback: string | undefined;
      let approvalComment: string | null = null;
      let enqueuedMergeQueue = false;

      if (aiAdj.hasBlockingIssues) {
        decision = 'blocked_by_ai';
        requiresRepair = true;
        repairFeedback = `AI review reported ${String(aiAdj.blockingCount)} blocking issue(s); check failed and returned to repair loop (AI review never counts as human approval).`;
      } else if (manualReasons.length > 0) {
        decision = 'manual_required';
      } else if (effectiveMode === 'observe') {
        decision = 'observed_candidate';
      } else {
        decision = 'auto_approved';
        approvalComment = renderRiskGradedAutoApprovalComment({
          ruleName,
          ruleVersion,
          finalScore: aiAdj.finalScore,
          deterministicFloor: signals.deterministicFloor,
          aiDelta: aiAdj.aiDelta,
          maxRiskScore: effectiveThreshold,
          repo: payload.repo,
          pullNumber: payload.pullNumber,
        });
        if (options.onAutoApproveAndEnqueueMerge) {
          const enqueueRes = await options.onAutoApproveAndEnqueueMerge({
            orgId,
            workId: payload.workId,
            repo: payload.repo,
            pullNumber: payload.pullNumber,
            ruleName,
            ruleVersion,
            finalScore: aiAdj.finalScore,
            approvalComment,
            requestId,
          });
          enqueuedMergeQueue = enqueueRes.enqueued;
        } else {
          enqueuedMergeQueue = false;
        }
      }

      const assessment = await options.repository.insertAssessment({
        orgId,
        workId: payload.workId,
        teamId: payload.teamId,
        ruleId: effectiveRule?.id ?? null,
        ruleName,
        ruleVersion,
        repo: payload.repo,
        pullNumber: payload.pullNumber,
        prKind: payload.prKind,
        deterministicFloor: signals.deterministicFloor,
        aiDelta: aiAdj.aiDelta,
        aiBlockingIssues: aiAdj.blockingCount,
        finalScore: aiAdj.finalScore,
        matchedHighRiskPaths: signals.matchedHighRiskPaths,
        matchedReviewRuleIds,
        signals,
        decision,
        mandatoryManualReasons: manualReasons,
        approvalComment,
        enqueuedMergeQueue,
        createdBy: actorId,
      });

      await options.audit.record(
        { orgId, actorId, requestId },
        decision === 'auto_approved' ? 'orchestration.merge.auto_approved' : 'orchestration.merge.risk_assessed',
        {
          assessmentId: assessment.id,
          workId: payload.workId,
          repo: payload.repo,
          pullNumber: payload.pullNumber,
          ruleName,
          ruleVersion,
          deterministicFloor: signals.deterministicFloor,
          aiDelta: aiAdj.aiDelta,
          finalScore: aiAdj.finalScore,
          decision,
          mandatoryManualReasons: manualReasons,
          enqueuedMergeQueue,
        },
      );

      return {
        threshold: effectiveThreshold,
        assessment,
        requiresRepair,
        ...(repairFeedback ? { repairFeedback } : {}),
        matchedFasfileRules,
        aiFindings: payload.aiReview.findings,
      };
    },

    async recordOutcomeTracking({ orgId, assessmentId, payload, actorId, requestId }) {
      const updated = await options.repository.updateOutcomeTracking({
        orgId,
        assessmentId,
        ...(payload.reverted !== undefined ? { reverted: payload.reverted } : {}),
        ...(payload.linkedDefectId !== undefined ? { linkedDefectId: payload.linkedDefectId } : {}),
      });
      if (!updated) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Merge risk assessment "${assessmentId}" not found`, {
          assessmentId,
          problemCode: 'orchestration.merge_assessment_not_found',
        });
      }
      await options.audit.record({ orgId, actorId, requestId }, 'orchestration.merge.outcome_tracked', {
        assessmentId: updated.id,
        reverted: updated.reverted,
        linkedDefectId: updated.linkedDefectId,
      });
      return updated;
    },
  };
}
