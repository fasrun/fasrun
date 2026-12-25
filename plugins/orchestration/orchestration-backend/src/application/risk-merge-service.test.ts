// Unit & HTTP route tests for Risk-Graded Auto-Merge Engine & Service (SF-9 T004, D-4, R-orchestration-012, TC-MRG-002, TC-MRG-003).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import type { MergeAutoRuleRecord, MergeRiskAssessmentRecord } from '@fasrun/plugin-orchestration-common';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import type { RiskMergeRepository } from '../infrastructure/risk-merge-repository.js';
import {
  computeDeterministicRiskFloor,
  createRiskScoreStepEntry,
  evaluateAiReviewRiskAdjustment,
  evaluateMandatoryManualGuards,
  matchesHighRiskPattern,
} from './risk-merge-engine.js';
import { registerRiskMergeRoutes } from './risk-merge-routes.js';
import { createRiskGradedMergeService, type AutoApproveAndEnqueueInput } from './risk-merge-service.js';

function createInMemoryRiskMergeRepo(): RiskMergeRepository {
  const rules = new Map<string, MergeAutoRuleRecord>();
  const assessments = new Map<string, MergeRiskAssessmentRecord>();

  return {
    listRules: (orgId) => Promise.resolve([...rules.values()].filter((r) => r.orgId === orgId)),
    getRule: (orgId, scopeType, scopeRefId) => Promise.resolve(rules.get(`${orgId}:${scopeType}:${scopeRefId}`)),
    upsertRule: (input) => {
      const key = `${input.orgId}:${input.scopeType}:${input.scopeRefId}`;
      const existing = rules.get(key);
      const now = new Date().toISOString();
      const rec: MergeAutoRuleRecord = {
        id: existing?.id ?? newId('mar'),
        orgId: input.orgId,
        scopeType: input.scopeType,
        scopeRefId: input.scopeRefId,
        name: input.name,
        ruleVersion: input.ruleVersion,
        mode: input.mode,
        maxRiskScore: input.maxRiskScore,
        extraHighRiskPaths: [...input.extraHighRiskPaths],
        orgMaxThreshold: input.orgMaxThreshold,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        createdBy: existing?.createdBy ?? input.actorId,
        version: (existing?.version ?? 0) + 1,
      };
      rules.set(key, rec);
      return Promise.resolve(rec);
    },
    listAssessments: (orgId, filter) =>
      Promise.resolve(
        [...assessments.values()].filter(
          (a) =>
            a.orgId === orgId &&
            (!filter?.teamId || a.teamId === filter.teamId) &&
            (!filter?.workId || a.workId === filter.workId),
        ),
      ),
    countObservedAssessments: (orgId, scopeType, scopeRefId) =>
      Promise.resolve(
        [...assessments.values()].filter(
          (a) => a.orgId === orgId && (scopeType === 'organization' || a.teamId === scopeRefId),
        ).length,
      ),
    insertAssessment: (input) => {
      const now = new Date().toISOString();
      const rec: MergeRiskAssessmentRecord = {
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
        reverted: false,
        linkedDefectId: null,
        createdAt: now,
        updatedAt: now,
        createdBy: input.createdBy,
        version: 1,
      };
      assessments.set(rec.id, rec);
      return Promise.resolve(rec);
    },
    updateOutcomeTracking: (input) => {
      const existing = assessments.get(input.assessmentId);
      if (!existing || existing.orgId !== input.orgId) return Promise.resolve(undefined);
      const updated: MergeRiskAssessmentRecord = {
        ...existing,
        ...(input.reverted !== undefined ? { reverted: input.reverted } : {}),
        ...(input.linkedDefectId !== undefined ? { linkedDefectId: input.linkedDefectId } : {}),
        updatedAt: new Date().toISOString(),
        version: existing.version + 1,
      };
      assessments.set(updated.id, updated);
      return Promise.resolve(updated);
    },
  };
}

function createFakeAudit(): { audit: AuditService; actions: string[] } {
  const actions: string[] = [];
  const audit: AuditService = {
    record(_ctx, action) {
      actions.push(action);
      return Promise.resolve();
    },
    verifyChain: () => Promise.resolve({ ok: true, checkedCount: actions.length }),
  };
  return { audit, actions };
}

describe('TC-MRG-002 & TC-MRG-003 Risk-Graded Auto-Merge Engine & Service (R-orchestration-012)', () => {
  it('TC-MRG-002 enforces deterministic floor >= 0, clamps negative AI delta to 0, blocks on AI blocking findings, enforces Fasfile rules, and requires observations before auto mode', async () => {
    // Pure pattern & step unit checks
    expect(matchesHighRiskPattern('', 'migrations/')).toBe(false);
    expect(matchesHighRiskPattern('plugins/a/migrations/001.sql', '**/migrations/**')).toBe(true);
    expect(matchesHighRiskPattern('plugins/auth/rbac.ts', 'plugins/auth/')).toBe(true);
    expect(matchesHighRiskPattern('package.json', 'package.json')).toBe(true);
    expect(matchesHighRiskPattern('src/util.ts', 'migrations/')).toBe(false);

    const highSignals = computeDeterministicRiskFloor({
      changedFiles: ['migrations/001.sql', 'src/a.ts'],
      linesChanged: 200,
      coverageDeltaPercent: -2.5,
      testsAddedOrModified: false,
      highRiskPatterns: ['migrations/'],
    });
    expect(highSignals.deterministicFloor).toBeGreaterThanOrEqual(45);
    expect(highSignals.matchedHighRiskPaths).toEqual(['migrations/001.sql']);

    // Deterministic system step `orchestration.risk_score@1.0.0`
    const step = createRiskScoreStepEntry();
    expect(step.deterministic).toBe(true);
    const stepOut = await step.execute({
      orgId: newId('org'),
      workId: newId('wrk'),
      stepId: 'risk_1',
      inputs: {
        changedFiles: ['src/calc.ts'],
        linesChanged: 20,
        coverageDeltaPercent: 0.5,
        testsAddedOrModified: true,
        highRiskPatterns: ['migrations/'],
      },
      inputLabels: {},
      actorId: 'sys',
      requestId: newId('req'),
    });
    expect(stepOut.outputs['deterministicFloor']).toBe(2);
    // Fallback defaults when inputs omitted
    const emptyStepOut = await step.execute({
      orgId: newId('org'),
      workId: newId('wrk'),
      stepId: 'risk_2',
      inputs: {},
      inputLabels: {},
      actorId: 'sys',
      requestId: newId('req'),
    });
    expect(emptyStepOut.outputs['deterministicFloor']).toBe(0);

    // AI review CANNOT lower deterministic floor even with negative requestedScoreDelta!
    const clampedAdj = evaluateAiReviewRiskAdjustment(18, {
      findings: [
        { file: 'src/a.ts', severity: 'warning', message: 'Check null' },
        { file: 'src/a.ts', severity: 'info', message: 'Style tip' },
      ],
      requestedScoreDelta: -15,
    });
    expect(clampedAdj.aiDelta).toBe(0);
    expect(clampedAdj.finalScore).toBe(18);
    expect(clampedAdj.countsAsHumanApproval).toBe(false);

    const derivedAdj = evaluateAiReviewRiskAdjustment(10, {
      findings: [
        { file: 'src/a.ts', severity: 'warning', message: 'Check edge case' },
        { file: 'src/a.ts', severity: 'info', message: 'Rename var' },
      ],
    });
    expect(derivedAdj.aiDelta).toBe(6);
    expect(derivedAdj.finalScore).toBe(16);

    // Service-level observation mode & org ceiling tests
    const orgId = newId('org');
    const teamId = newId('tem');
    const repo = createInMemoryRiskMergeRepo();
    const { audit } = createFakeAudit();
    const svc = createRiskGradedMergeService({ repository: repo, audit });

    // Non-org_admin trying to set org rule -> 403
    await expect(
      svc.upsertRule({
        orgId,
        actorId: 'mem_lead',
        actorRoles: ['team_lead'],
        requestId: newId('req'),
        payload: {
          scopeType: 'organization',
          scopeRefId: orgId,
          name: 'Org Rule',
          ruleVersion: '1.0.0',
          mode: 'observe',
          maxRiskScore: 30,
          extraHighRiskPaths: [],
          orgMaxThreshold: 30,
        },
      }),
    ).rejects.toThrow(/organization administrators/i);

    // Org disables auto-merge -> team cannot enable observe/auto
    await svc.upsertRule({
      orgId,
      actorId: 'mem_admin',
      actorRoles: ['org_admin'],
      requestId: newId('req'),
      payload: {
        scopeType: 'organization',
        scopeRefId: orgId,
        name: 'Org Disabled',
        ruleVersion: '1.0.0',
        mode: 'disabled',
        maxRiskScore: 20,
        extraHighRiskPaths: [],
        orgMaxThreshold: 20,
      },
    });
    await expect(
      svc.upsertRule({
        orgId,
        actorId: 'mem_lead',
        actorRoles: ['team_lead'],
        requestId: newId('req'),
        payload: {
          scopeType: 'team',
          scopeRefId: teamId,
          name: 'Team Try',
          ruleVersion: '1.0.0',
          mode: 'observe',
          maxRiskScore: 15,
          extraHighRiskPaths: [],
        },
      }),
    ).rejects.toThrow(/disabled/i);

    // Org switches to observe ceiling 30 -> team cannot exceed 30, and CANNOT jump straight to auto without observation records!
    await svc.upsertRule({
      orgId,
      actorId: 'mem_admin',
      actorRoles: ['org_admin'],
      requestId: newId('req'),
      payload: {
        scopeType: 'organization',
        scopeRefId: orgId,
        name: 'Org Observe Ceiling',
        ruleVersion: '1.0.0',
        mode: 'observe',
        maxRiskScore: 30,
        extraHighRiskPaths: [],
        orgMaxThreshold: 30,
      },
    });
    await expect(
      svc.upsertRule({
        orgId,
        actorId: 'mem_lead',
        actorRoles: ['team_lead'],
        requestId: newId('req'),
        payload: {
          scopeType: 'team',
          scopeRefId: teamId,
          name: 'Team Loose',
          ruleVersion: '1.0.0',
          mode: 'observe',
          maxRiskScore: 50,
          extraHighRiskPaths: [],
        },
      }),
    ).rejects.toThrow(/cannot exceed organization ceiling/i);
    await expect(
      svc.upsertRule({
        orgId,
        actorId: 'mem_lead',
        actorRoles: ['team_lead'],
        requestId: newId('req'),
        payload: {
          scopeType: 'team',
          scopeRefId: teamId,
          name: 'Team Auto Early',
          ruleVersion: '1.0.0',
          mode: 'auto',
          maxRiskScore: 25,
          extraHighRiskPaths: [],
        },
      }),
    ).rejects.toThrow(/at least one observation/i);

    // Create team observe rule & evaluate low-risk PR with negative AI delta -> observed_candidate, score >= floor
    await svc.upsertRule({
      orgId,
      actorId: 'mem_lead',
      actorRoles: ['team_lead'],
      requestId: newId('req'),
      payload: {
        scopeType: 'team',
        scopeRefId: teamId,
        name: 'Team Low-Risk Rule',
        ruleVersion: '2.1.0',
        mode: 'observe',
        maxRiskScore: 25,
        extraHighRiskPaths: ['infra/terraform/'],
      },
    });

    const obsEval = await svc.evaluatePullRequest({
      orgId,
      actorId: 'sys',
      requestId: newId('req'),
      payload: {
        workId: 'wrk_1',
        teamId,
        repo: 'xinghe/payment',
        pullNumber: 41,
        prKind: 'code',
        repoAutonomyLevel: 'L3',
        isUpstreamFork: false,
        taskSpecConfirmedByHuman: true,
        allChecksPassed: true,
        changedFiles: ['src/format.ts'],
        linesChanged: 30,
        coverageDeltaPercent: 0,
        testsAddedOrModified: true,
        fasfileHighRiskPaths: ['migrations/'],
        fasfileReviewRules: [
          {
            id: 'rule-format',
            domain: 'formatting',
            match_paths: ['src/**'],
            instructions: 'Check pure formatting',
            severity: 'info',
          },
        ],
        aiReview: { findings: [], requestedScoreDelta: -10 },
      },
    });
    expect(obsEval.assessment.decision).toBe('observed_candidate');
    expect(obsEval.assessment.enqueuedMergeQueue).toBe(false);
    expect(obsEval.assessment.aiDelta).toBe(0);
    expect(obsEval.assessment.finalScore).toBe(obsEval.assessment.deterministicFloor);
    expect(obsEval.assessment.countsAsHumanApproval).toBe(false);
    expect(obsEval.assessment.matchedReviewRuleIds).toEqual(['rule-format']);

    // AI blocking finding -> blocked_by_ai + repair loop + countsAsHumanApproval: false
    const aiBlockEval = await svc.evaluatePullRequest({
      orgId,
      actorId: 'sys',
      requestId: newId('req'),
      payload: {
        workId: 'wrk_2',
        teamId,
        repo: 'xinghe/payment',
        pullNumber: 42,
        prKind: 'code',
        repoAutonomyLevel: 'L3',
        isUpstreamFork: false,
        taskSpecConfirmedByHuman: true,
        allChecksPassed: true,
        changedFiles: ['src/pay.ts'],
        linesChanged: 40,
        coverageDeltaPercent: 0,
        testsAddedOrModified: true,
        fasfileHighRiskPaths: [],
        fasfileReviewRules: [
          {
            domain: 'payment',
            match_paths: ['src/pay.ts'],
            instructions: 'Check idempotency',
            severity: 'blocking',
          },
        ],
        aiReview: {
          findings: [{ file: 'src/pay.ts', line: 12, severity: 'blocking', message: 'Missing idempotency key check' }],
        },
      },
    });
    expect(aiBlockEval.assessment.decision).toBe('blocked_by_ai');
    expect(aiBlockEval.requiresRepair).toBe(true);
    expect(aiBlockEval.assessment.countsAsHumanApproval).toBe(false);

    // Track revert/defect on observation record
    const tracked = await svc.recordOutcomeTracking({
      orgId,
      assessmentId: obsEval.assessment.id,
      actorId: 'mem_lead',
      requestId: newId('req'),
      payload: { reverted: true, linkedDefectId: 'BUG-900' },
    });
    expect(tracked.reverted).toBe(true);
    expect(tracked.linkedDefectId).toBe('BUG-900');
    await expect(
      svc.recordOutcomeTracking({
        orgId,
        assessmentId: 'mra_missing',
        actorId: 'mem_lead',
        requestId: newId('req'),
        payload: { reverted: false },
      }),
    ).rejects.toThrow(/not found/i);
  });

  it('TC-MRG-003 auto-approves L3 low-risk PR citing ruleName/ruleVersion/score and forces manual approval for all 5 mandatory classes + HTTP routes', async () => {
    // Direct check of all mandatory manual reasons
    const allGuards = evaluateMandatoryManualGuards({
      prKind: 'spec',
      changedFiles: ['.github/workflows/ci.yml', 'migrations/001.sql'],
      isUpstreamFork: true,
      matchedHighRiskPaths: ['migrations/001.sql'],
      multiRepoGroup: {
        groupId: 'grp_1',
        peers: [{ repo: 'xinghe/core', pullNumber: 9, eligibleForAutoMerge: false }],
      },
      repoAutonomyLevel: 'L2',
      taskSpecConfirmedByHuman: false,
      allChecksPassed: false,
      finalScore: 90,
      maxRiskScore: 25,
      ruleDisabled: true,
    });
    expect(allGuards).toEqual(
      expect.arrayContaining([
        'spec_pr',
        'ci_config_modified',
        'upstream_fork_pr',
        'high_risk_path_touched',
        'multi_repo_group_ineligible',
        'rule_disabled',
        'autonomy_not_l3',
        'task_spec_unconfirmed',
        'checks_not_passed',
        'score_exceeds_threshold',
      ]),
    );

    const orgId = newId('org');
    const teamId = newId('tem');
    const repo = createInMemoryRiskMergeRepo();
    const { audit, actions } = createFakeAudit();
    const enqueuedCalls: AutoApproveAndEnqueueInput[] = [];
    const svc = createRiskGradedMergeService({
      repository: repo,
      audit,
      onAutoApproveAndEnqueueMerge: (call) => {
        enqueuedCalls.push(call);
        return Promise.resolve({ enqueued: true });
      },
    });

    // First accumulate one observation so switching to auto is permitted
    await svc.evaluatePullRequest({
      orgId,
      actorId: 'sys',
      requestId: newId('req'),
      payload: {
        workId: 'wrk_seed',
        teamId,
        repo: 'xinghe/ui',
        pullNumber: 1,
        prKind: 'code',
        repoAutonomyLevel: 'L3',
        isUpstreamFork: false,
        taskSpecConfirmedByHuman: true,
        allChecksPassed: true,
        changedFiles: ['src/button.tsx'],
        linesChanged: 12,
        coverageDeltaPercent: 0,
        testsAddedOrModified: true,
        fasfileHighRiskPaths: [],
        fasfileReviewRules: [],
        aiReview: { findings: [] },
      },
    });

    await svc.upsertRule({
      orgId,
      actorId: 'mem_lead',
      actorRoles: ['team_lead'],
      requestId: newId('req'),
      payload: {
        scopeType: 'team',
        scopeRefId: teamId,
        name: 'L3-FastTrack-LowRisk',
        ruleVersion: '3.0.0',
        mode: 'auto',
        maxRiskScore: 25,
        extraHighRiskPaths: ['migrations/'],
      },
    });

    // Qualifying L3 low-risk code PR -> auto_approved + enqueued with ruleName, ruleVersion, finalScore!
    const okAuto = await svc.evaluatePullRequest({
      orgId,
      actorId: 'sys',
      requestId: newId('req'),
      payload: {
        workId: 'wrk_auto',
        teamId,
        repo: 'xinghe/ui',
        pullNumber: 10,
        prKind: 'code',
        repoAutonomyLevel: 'L3',
        isUpstreamFork: false,
        taskSpecConfirmedByHuman: true,
        allChecksPassed: true,
        changedFiles: ['src/label.tsx'],
        linesChanged: 10,
        coverageDeltaPercent: 0,
        testsAddedOrModified: true,
        fasfileHighRiskPaths: ['migrations/'],
        fasfileReviewRules: [],
        aiReview: { findings: [] },
      },
    });
    expect(okAuto.assessment.decision).toBe('auto_approved');
    expect(okAuto.assessment.enqueuedMergeQueue).toBe(true);
    expect(okAuto.assessment.approvalComment).toContain('L3-FastTrack-LowRisk');
    expect(okAuto.assessment.approvalComment).toContain('v3.0.0');
    expect(enqueuedCalls).toHaveLength(1);
    expect(actions).toContain('orchestration.merge.auto_approved');

    // Also test default fallback when onAutoApproveAndEnqueueMerge is omitted
    const svcNoHook = createRiskGradedMergeService({ repository: repo, audit });
    const okNoHook = await svcNoHook.evaluatePullRequest({
      orgId,
      actorId: 'sys',
      requestId: newId('req'),
      payload: {
        workId: 'wrk_auto2',
        teamId,
        repo: 'xinghe/ui',
        pullNumber: 11,
        prKind: 'code',
        repoAutonomyLevel: 'L3',
        isUpstreamFork: false,
        taskSpecConfirmedByHuman: true,
        allChecksPassed: true,
        changedFiles: ['src/icon.tsx'],
        linesChanged: 5,
        coverageDeltaPercent: 0,
        testsAddedOrModified: true,
        fasfileHighRiskPaths: [],
        fasfileReviewRules: [],
        aiReview: { findings: [] },
      },
    });
    expect(okNoHook.assessment.enqueuedMergeQueue).toBe(false);

    // Exercise HTTP routes
    const app = Fastify({ logger: false });
    let actor: { orgId: string; memberId: string; roles: string[] } | undefined;
    app.addHook('onRequest', (request, _reply, done) => {
      if (actor) {
        (request as unknown as { fasrunPrincipal?: unknown }).fasrunPrincipal = {
          orgId: actor.orgId,
          principalId: actor.memberId,
          memberId: actor.memberId,
          roles: actor.roles,
        };
      }
      done();
    });
    registerRiskMergeRoutes(app, { prefix: '/api/orchestration/v1', riskGradedMergeService: svc });
    await app.ready();

    try {
      expect((await app.inject({ method: 'GET', url: '/api/orchestration/v1/merge-rules' })).statusCode).toBe(401);
      actor = { orgId, memberId: 'mem_admin', roles: ['org_admin'] };
      expect((await app.inject({ method: 'GET', url: '/api/orchestration/v1/merge-rules' })).statusCode).toBe(200);
      expect(
        (await app.inject({ method: 'PUT', url: '/api/orchestration/v1/merge-rules', payload: { bad: 1 } })).statusCode,
      ).toBe(422);
      expect(
        (
          await app.inject({
            method: 'PUT',
            url: '/api/orchestration/v1/merge-rules',
            payload: {
              scopeType: 'organization',
              scopeRefId: orgId,
              name: 'Org Ceiling',
              mode: 'observe',
              maxRiskScore: 30,
            },
          })
        ).statusCode,
      ).toBe(200);
      const evalRes = await app.inject({
        method: 'POST',
        url: '/api/orchestration/v1/merge-assessments/evaluate',
        payload: { workId: 'wrk_http', teamId, repo: 'xinghe/ui', pullNumber: 12, prKind: 'spec' },
      });
      expect(evalRes.statusCode).toBe(200);
      const mraId = evalRes.json<{ assessment: { id: string; decision: string } }>().assessment.id;
      expect(evalRes.json<{ assessment: { decision: string } }>().assessment.decision).toBe('manual_required');
      expect(
        (
          await app.inject({
            method: 'GET',
            url: `/api/orchestration/v1/merge-assessments?teamId=${teamId}&workId=wrk_http`,
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await app.inject({
            method: 'PATCH',
            url: `/api/orchestration/v1/merge-assessments/${mraId}/outcome`,
            payload: { reverted: false },
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await app.inject({
            method: 'PATCH',
            url: '/api/orchestration/v1/merge-assessments/mra_missing/outcome',
            payload: { reverted: true },
          })
        ).statusCode,
      ).toBe(404);
    } finally {
      await app.close();
    }
  });
});
