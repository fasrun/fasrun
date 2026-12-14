// Unit tests for pre-execution cost reminder, AI review non-approval guard, check pipeline, and repair loop (SF-6 T010, D-10, R-orchestration-008).
// TC-ORCHESTRATION-011 — R-orchestration-008.S1: non-blocking pre-execution cost estimate reminder emitted with retry ceiling breakdown.
// TC-MRG-001 — R-orchestration-008.S1 & R-orchestration-008.S2: Fasfile review_rules blocking issues trigger repair loop; passing AI review posts COMMENT only, never counts as human approval, and rejects agent/AI approval attempts.
import { createInMemoryAuditService } from '@fasrun/backend-defaults';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import type { ConnectWritebackService } from '@fasrun/plugin-connect-node';
import type { AiReviewRuleInput, PlanDocument } from '@fasrun/plugin-orchestration-common';
import type { AiReviewerAdapter } from '@fasrun/plugin-orchestration-node';
import { describe, expect, it } from 'vitest';
import { createStepCatalogRegistry } from './catalog-registry.js';
import {
  assertHumanApprovalActor,
  createAiReviewStepEntry,
  createCheckPipelineService,
  matchReviewRulesForPaths,
} from './check-pipeline.js';
import { buildWorkCostEstimateReminder } from './cost-reminder.js';

describe('TC-ORCHESTRATION-011 & TC-MRG-001 cost reminder, AI review, and repair loop (R-orchestration-008)', () => {
  it('TC-ORCHESTRATION-011: computes non-blocking pre-execution cost estimate including step retry ceilings', () => {
    const plan: PlanDocument = {
      schemaVersion: 1,
      phase: 'execution',
      workflowVersion: 'wf@1',
      initialInputs: {},
      steps: [
        {
          id: 'code_t1',
          catalogKey: 'env.execute',
          catalogVersion: '1.0.0',
          kind: 'agent',
          dependsOn: [],
          inputs: {},
          outputs: {},
          requiredPermissions: ['work.view'],
          taskRef: 'T010',
          estimatedCostCents: 150,
          retry: { maxRetries: 3, backoffSeconds: 10 },
        },
        {
          id: 'ai_review',
          catalogKey: 'review.ai_review',
          catalogVersion: '1.0.0',
          kind: 'agent',
          dependsOn: ['code_t1'],
          inputs: {},
          outputs: {},
          requiredPermissions: ['pr.comment'],
          estimatedCostCents: 40,
          retry: { maxRetries: 1, backoffSeconds: 5 },
        },
      ],
    };

    const reminder = buildWorkCostEstimateReminder({
      orgId: newId('org'),
      workId: newId('wrk'),
      triggerMemberId: 'usr_trigger',
      cfvId: newId('cfv'),
      plan,
      now: new Date('2026-12-14T12:00:00.000Z'),
    });

    expect(reminder.nonBlocking).toBe(true);
    expect(reminder.triggerMemberId).toBe('usr_trigger');
    // 150 * (1 + 3) + 40 * (1 + 1) = 600 + 80 = 680 cents
    expect(reminder.estimatedTotalCostCents).toBe(680);
    expect(reminder.stepBreakdown).toEqual([
      { stepId: 'code_t1', stepKey: 'env.execute', baseCostCents: 150, maxAttempts: 4, maxCostCents: 600 },
      { stepId: 'ai_review', stepKey: 'review.ai_review', baseCostCents: 40, maxAttempts: 2, maxCostCents: 80 },
    ]);
  });

  it('TC-MRG-001: applies Fasfile review_rules, blocks on severe findings into repair loop, posts COMMENT only on pass, and never counts AI review as human approval', async () => {
    const audit = createInMemoryAuditService();
    const stepCatalog = createStepCatalogRegistry();
    const writebackActions: string[] = [];

    const fakeWriteback: ConnectWritebackService = {
      executeWriteback(req) {
        writebackActions.push(req.payload.actionKind);
        return Promise.resolve({
          receiptId: newId('wbk'),
          idempotencyKey: req.idempotencyKey,
          actionKind: req.payload.actionKind,
          externalObjectId: '1001',
          externalNumber: 42,
          deduplicated: false,
          recoveredViaFallbackQuery: false,
          responseSummary: { commentId: 1001 },
        });
      },
      reconcileRepository() {
        return Promise.reject(new Error('not used'));
      },
    };

    const rules: AiReviewRuleInput[] = [
      {
        id: 'sec-rbac',
        domain: 'security',
        match_paths: ['plugins/orchestration/**'],
        instructions: 'Never allow unguarded SQL string interpolation.',
        severity: 'blocking',
      },
      {
        id: 'docs-only',
        domain: 'docs',
        match_paths: ['docs/**'],
        instructions: 'Check spelling.',
        severity: 'info',
      },
    ];

    expect(matchReviewRulesForPaths(rules, ['plugins/orchestration/src/a.ts']).map((r) => r.id)).toEqual(['sec-rbac']);

    // Deterministic AI reviewer: flags blocking SQL issue if diff contains `RAW_SQL`, otherwise returns info only.
    const reviewer: AiReviewerAdapter = {
      review(input) {
        const hasRule = input.matchedReviewRules.some((r) => r.id === 'sec-rbac');
        if (hasRule && input.diff.includes('RAW_SQL')) {
          return Promise.resolve({
            summary: 'Found blocking security violation from Fasfile review_rules.',
            findings: [
              {
                file: 'plugins/orchestration/src/query.ts',
                line: 18,
                severity: 'blocking',
                ruleId: 'sec-rbac',
                domain: 'security',
                message: 'Raw SQL interpolation violates sec-rbac rule.',
                suggestion: 'Use parameterized drizzle sql template.',
              },
            ],
          });
        }
        return Promise.resolve({
          summary: 'Clean diff with minor style note.',
          findings: [
            {
              file: 'plugins/orchestration/src/query.ts',
              line: 22,
              severity: 'warning',
              ruleId: 'sec-rbac',
              domain: 'security',
              message: 'Consider adding JSDoc comment.',
            },
          ],
        });
      },
    };

    stepCatalog.registerStep(
      createAiReviewStepEntry({
        getReviewer: () => reviewer,
        getWriteback: () => fakeWriteback,
        getAudit: () => audit,
      }),
    );

    const pipeline = createCheckPipelineService({ stepCatalog, audit });
    const orgId = newId('org');
    const workId = newId('wrk');
    const receivedFeedback: Array<string | undefined> = [];

    const loopResult = await pipeline.runExecutionWithRepairLoop({
      orgId,
      workId,
      repo: 'fasrun/fasrun',
      integrationId: newId('int'),
      actorId: 'usr_trigger',
      requestId: 'req_loop_1',
      executorChain: [
        { executor: 'claude-code', maxAttempts: 2 },
        { executor: 'codex', maxAttempts: 2 },
      ],
      reviewRules: rules,
      runCodingAttempt({ attemptNumber, repairFeedback }) {
        receivedFeedback.push(repairFeedback);
        return Promise.resolve({
          pullNumber: 42,
          ciPassed: true,
          changedFiles: ['plugins/orchestration/src/query.ts'],
          diff: attemptNumber === 1 ? '+ const q = RAW_SQL + userInput;' : '+ const q = parameterized(userInput);',
        });
      },
    });

    // Attempt 1 failed AI review (blocking) -> repair loop fed feedback into Attempt 2 -> passed awaiting human review!
    expect(loopResult.status).toBe('awaiting_human_review');
    expect(loopResult.totalAttempts).toBe(2);
    expect(loopResult.attempts[0]!.checkOutcome.passed).toBe(false);
    expect(loopResult.attempts[0]!.checkOutcome.stage).toBe('ai_review');
    expect(receivedFeedback[1]).toContain('Raw SQL interpolation violates sec-rbac rule');

    // Attempt 2 passed, but AI review MUST NEVER count as human approval!
    expect(loopResult.finalCheckOutcome.passed).toBe(true);
    expect(loopResult.finalCheckOutcome.aiReview?.reviewKind).toBe('ai_review');
    expect(loopResult.finalCheckOutcome.aiReview?.event).toBe('COMMENT');
    expect(loopResult.finalCheckOutcome.aiReview?.approved).toBe(false);
    expect(loopResult.humanApprovalState).toEqual({
      aiCountsAsApproval: false,
      independentReviewerApproved: false,
      mergeApproverApproved: false,
      readyForHumanReview: true,
    });

    // Every writeback was strictly `issue_comment` (COMMENT), NEVER any approval action!
    expect(writebackActions).toEqual(['issue_comment', 'issue_comment']);

    // Hard non-approval guard rejects AI/agent approval attempts!
    expect(() => assertHumanApprovalActor({ actorId: 'usr_human', reviewKind: 'ai_review' })).toThrow(FasrunError);
    expect(() => assertHumanApprovalActor({ actorId: 'agt_01abc', actorKind: 'agent' })).toThrow(FasrunError);
    expect(() =>
      assertHumanApprovalActor({ actorId: 'usr_reviewer', actorKind: 'member', reviewKind: 'human_review' }),
    ).not.toThrow();

    // Audit clearly distinguishes ai_review with countsAsHumanApproval: false.
    const auditLogs = (await audit.list?.(orgId)) ?? [];
    const aiEvents = auditLogs.filter((r) => r.action === 'orchestration.ai_review.completed');
    expect(aiEvents).toHaveLength(2);
    expect(aiEvents[1]!.details['reviewKind']).toBe('ai_review');
    expect(aiEvents[1]!.details['countsAsHumanApproval']).toBe(false);
  });

  it('TC-MRG-001: escalates to needs_human when repair loop exhausts entire executor chain', async () => {
    const audit = createInMemoryAuditService();
    const stepCatalog = createStepCatalogRegistry();
    stepCatalog.registerStep(
      createAiReviewStepEntry({
        getReviewer: () => ({
          review: () =>
            Promise.resolve({
              findings: [{ file: 'src/a.ts', severity: 'blocking', message: 'Persistent critical bug' }],
            }),
        }),
        getAudit: () => audit,
      }),
    );

    const pipeline = createCheckPipelineService({ stepCatalog, audit });
    const res = await pipeline.runExecutionWithRepairLoop({
      orgId: newId('org'),
      workId: newId('wrk'),
      repo: 'fasrun/fasrun',
      actorId: 'usr_trigger',
      requestId: 'req_exhaust',
      executorChain: [
        { executor: 'claude-code', maxAttempts: 1 },
        { executor: 'codex', maxAttempts: 1 },
        { executor: 'agy', maxAttempts: 1 },
      ],
      runCodingAttempt: () => Promise.resolve({ ciPassed: true, changedFiles: ['src/a.ts'], diff: '+ bad' }),
    });

    expect(res.status).toBe('needs_human');
    expect(res.totalAttempts).toBe(3);
    expect(res.attempts.map((a) => a.executor)).toEqual(['claude-code', 'codex', 'agy']);
    expect(res.humanApprovalState.readyForHumanReview).toBe(false);

    // Non-approval error code check.
    try {
      assertHumanApprovalActor({ actorId: 'agt_bot', reviewKind: 'ai_review' });
    } catch (err) {
      expect(err).toBeInstanceOf(FasrunError);
      expect((err as FasrunError).code).toBe(ErrorCodes.FORBIDDEN);
      expect((err as FasrunError).details?.['problemCode']).toBe('orchestration.ai_review_cannot_approve');
    }
  });
});
