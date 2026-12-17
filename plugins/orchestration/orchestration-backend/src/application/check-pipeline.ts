// Execution check pipeline (`spec.check_execution_scope@1.0.0` + CI + replaceable `review.ai_review@1.0.0`), non-approval guard, and repair-loop orchestrator (SF-6 T010, D-10, R-orchestration-008, TC-MRG-001).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { ConnectWritebackService } from '@fasrun/plugin-connect-node';
import type {
  AiReviewFinding,
  AiReviewResult,
  AiReviewRuleInput,
  CheckPipelineOutcome,
  ExternalCheckOutcomeItem,
} from '@fasrun/plugin-orchestration-common';
import type { AiReviewerAdapter, StepCatalogEntry, StepCatalogExtensionPoint } from '@fasrun/plugin-orchestration-node';

export const AI_REVIEW_STEP_KEY = 'review.ai_review';
export const AI_REVIEW_STEP_VERSION = '1.0.0';

function normalizePath(value: string): string {
  return value.replaceAll('\\', '/').replace(/^\.\//, '');
}

function globToRegExp(glob: string): RegExp {
  let out = '^';
  for (let i = 0; i < glob.length; i += 1) {
    const ch = glob[i]!;
    if (ch === '*') {
      if (glob[i + 1] === '*') {
        if (glob[i + 2] === '/') {
          out += '(?:.*/)?';
          i += 2;
        } else {
          out += '.*';
          i += 1;
        }
      } else {
        out += '[^/]*';
      }
    } else if (ch === '?') {
      out += '[^/]';
    } else if (/[.+^${}()|[\]\\]/.test(ch)) {
      out += `\\${ch}`;
    } else {
      out += ch;
    }
  }
  out += '$';
  return new RegExp(out);
}

function matchesRulePath(filePath: string, pattern: string): boolean {
  const normPath = normalizePath(filePath);
  const normPattern = normalizePath(pattern);
  if (!normPath || !normPattern) return false;
  if (normPattern.includes('*') || normPattern.includes('?')) {
    return globToRegExp(normPattern).test(normPath);
  }
  if (normPattern.endsWith('/')) {
    return normPath === normPattern.slice(0, -1) || normPath.startsWith(normPattern);
  }
  return normPath === normPattern || normPath.startsWith(`${normPattern}/`);
}

/** Filters `Fasfile.review_rules` down to domain rules applicable to the PR's changed file paths. */
export function matchReviewRulesForPaths(
  rules: readonly AiReviewRuleInput[],
  changedFiles: readonly string[],
): readonly AiReviewRuleInput[] {
  return rules.filter(
    (rule) =>
      rule.match_paths.length === 0 ||
      rule.match_paths.some((pattern) => changedFiles.some((file) => matchesRulePath(file, pattern))),
  );
}

/**
 * Hard separation guard: AI review and agent principals can NEVER count as human PR approvals (D-10, R-orchestration-008.S2, TC-MRG-001).
 */
export function assertHumanApprovalActor(input: {
  readonly actorId: string;
  readonly actorKind?: 'member' | 'agent' | 'service' | 'local_admin';
  readonly reviewKind?: 'human_review' | 'ai_review';
}): void {
  if (input.reviewKind === 'ai_review' || input.actorKind === 'agent' || input.actorId.startsWith('agt_')) {
    throw new FasrunError(
      ErrorCodes.FORBIDDEN,
      'AI review or agent principal cannot approve a PR or count toward human approval gates (R-orchestration-008)',
      {
        problemCode: 'orchestration.ai_review_cannot_approve',
        actorId: input.actorId,
        ...(input.actorKind ? { actorKind: input.actorKind } : {}),
        ...(input.reviewKind ? { reviewKind: input.reviewKind } : {}),
      },
    );
  }
}

/** Renders graded line-by-line AI review findings into a PR comment body with an explicit non-approval notice. */
export function renderAiReviewMarkdown(
  findings: readonly AiReviewFinding[],
  matchedRules: readonly AiReviewRuleInput[],
  options?: { readonly summary?: string },
): string {
  const lines: string[] = [
    '## AI Code Review',
    '',
    '> **Informational Check Only (`reviewKind: ai_review`, `event: COMMENT`)**: AI review never approves PRs and never counts toward human independent-review or merge-approval gates.',
  ];

  if (options?.summary) {
    lines.push('', options.summary);
  }

  if (matchedRules.length > 0) {
    lines.push('', `Applied Fasfile review rules: ${matchedRules.map((r) => `\`${r.id ?? r.domain}\``).join(', ')}`);
  }

  if (findings.length === 0) {
    lines.push('', 'No issues found. Ready for human independent review.');
    return lines.join('\n');
  }

  lines.push('', '| Severity | File | Line | Rule / Domain | Comment |', '| --- | --- | ---: | --- | --- |');
  for (const f of findings) {
    const loc = f.line !== undefined ? String(f.line) : '—';
    const ruleTag = f.ruleId ?? f.domain ?? 'general';
    const suggestion = f.suggestion ? ` Suggestion: ${f.suggestion}` : '';
    lines.push(
      `| **${f.severity.toUpperCase()}** | \`${f.file}\` | ${loc} | \`${ruleTag}\` | ${f.message}${suggestion} |`,
    );
  }
  return lines.join('\n');
}

/**
 * Creates the replaceable `review.ai_review@1.0.0` agent step entry (D-10, R-orchestration-008):
 * - Requests ONLY `pr.comment` (never `pr.review` or `pr.merge`);
 * - Evaluates PR diff with `Fasfile.review_rules` matched to `changedFiles`;
 * - Strictly posts `COMMENT` (`issue_comment`) — never `APPROVE`;
 * - Always returns `reviewKind: 'ai_review'`, `event: 'COMMENT'`, `approved: false`;
 * - Audits every review run with `reviewKind: 'ai_review'` and `countsAsHumanApproval: false`.
 */
export function createAiReviewStepEntry(deps: {
  readonly getReviewer: () => AiReviewerAdapter | undefined;
  readonly getWriteback?: () => ConnectWritebackService | undefined;
  readonly getAudit?: () => AuditService | undefined;
}): StepCatalogEntry {
  return {
    key: AI_REVIEW_STEP_KEY,
    version: AI_REVIEW_STEP_VERSION,
    kind: 'agent',
    description:
      'Replaceable AI code review agent step producing graded line-by-line COMMENT feedback from PR diff and Fasfile review_rules (never approves).',
    deterministic: false,
    requiredPermissions: ['pr.comment'],
    async execute(ctx) {
      const reviewer = deps.getReviewer();
      if (!reviewer) {
        throw new FasrunError(
          ErrorCodes.SERVICE_NOT_IMPLEMENTED,
          'No AiReviewerAdapter is registered for review.ai_review@1.0.0',
          { problemCode: 'orchestration.ai_reviewer_not_configured' },
        );
      }

      const repo = typeof ctx.inputs['repo'] === 'string' ? ctx.inputs['repo'] : '';
      const pullNumber = typeof ctx.inputs['pullNumber'] === 'number' ? ctx.inputs['pullNumber'] : undefined;
      const diff = typeof ctx.inputs['diff'] === 'string' ? ctx.inputs['diff'] : '';
      const changedFiles = Array.isArray(ctx.inputs['changedFiles'])
        ? ctx.inputs['changedFiles'].filter((v): v is string => typeof v === 'string')
        : [];
      const reviewRules = Array.isArray(ctx.inputs['reviewRules'])
        ? (ctx.inputs['reviewRules'] as readonly AiReviewRuleInput[])
        : [];
      const fasfileConstraintsSummary =
        typeof ctx.inputs['fasfileConstraintsSummary'] === 'string'
          ? ctx.inputs['fasfileConstraintsSummary']
          : undefined;
      const integrationId = typeof ctx.inputs['integrationId'] === 'string' ? ctx.inputs['integrationId'] : undefined;
      const attemptNumber = typeof ctx.inputs['attemptNumber'] === 'number' ? ctx.inputs['attemptNumber'] : 1;

      const matchedRules = matchReviewRulesForPaths(reviewRules, changedFiles);
      const rawReview = await reviewer.review({
        orgId: ctx.orgId,
        workId: ctx.workId,
        repo,
        ...(pullNumber !== undefined ? { pullNumber } : {}),
        diff,
        changedFiles,
        matchedReviewRules: matchedRules,
        ...(fasfileConstraintsSummary ? { fasfileConstraintsSummary } : {}),
      });

      const findings = [...rawReview.findings];
      const blockingCount = findings.filter((f) => f.severity === 'blocking').length;
      const warningCount = findings.filter((f) => f.severity === 'warning').length;
      const infoCount = findings.filter((f) => f.severity === 'info').length;
      const matchedRuleIds = matchedRules.map((r) => r.id ?? r.domain);
      const markdownBody = renderAiReviewMarkdown(findings, matchedRules, {
        ...(rawReview.summary ? { summary: rawReview.summary } : {}),
      });

      // Strictly COMMENT writeback ONLY (`issue_comment`) — AI review can NEVER issue an APPROVE review event!
      let writebackReceiptId: string | undefined;
      const writeback = deps.getWriteback?.();
      if (writeback && integrationId && repo && pullNumber !== undefined) {
        const receipt = await writeback.executeWriteback({
          orgId: ctx.orgId,
          integrationId,
          idempotencyKey: `ai-review:${ctx.workId}:${repo}#${String(pullNumber)}:attempt-${String(attemptNumber)}`,
          actorId: ctx.actorId,
          payload: {
            actionKind: 'issue_comment',
            repo,
            issueNumber: pullNumber,
            body: markdownBody,
          },
        });
        writebackReceiptId = receipt.receiptId;
      }

      const result: AiReviewResult = {
        reviewKind: 'ai_review',
        event: 'COMMENT',
        approved: false,
        passed: blockingCount === 0,
        blockingCount,
        warningCount,
        infoCount,
        matchedRuleIds,
        findings,
        markdownBody,
        ...(writebackReceiptId ? { writebackReceiptId } : {}),
      };

      const audit = deps.getAudit?.();
      if (audit) {
        await audit.record(
          { orgId: ctx.orgId, actorId: ctx.actorId, requestId: ctx.requestId },
          'orchestration.ai_review.completed',
          {
            workId: ctx.workId,
            repo,
            ...(pullNumber !== undefined ? { pullNumber } : {}),
            attemptNumber,
            reviewKind: 'ai_review',
            event: 'COMMENT',
            countsAsHumanApproval: false,
            passed: result.passed,
            blockingCount,
            warningCount,
            infoCount,
            matchedRuleIds,
            ...(writebackReceiptId ? { writebackReceiptId } : {}),
          },
        );
      }

      return {
        outputs: {
          reviewKind: result.reviewKind,
          event: result.event,
          approved: result.approved,
          passed: result.passed,
          blockingCount: result.blockingCount,
          warningCount: result.warningCount,
          infoCount: result.infoCount,
          matchedRuleIds: result.matchedRuleIds,
          findings: result.findings,
          markdownBody: result.markdownBody,
          ...(writebackReceiptId ? { writebackReceiptId } : {}),
        },
        metadata: {
          reviewKind: 'ai_review',
          countsAsHumanApproval: false,
          blockingCount,
        },
      };
    },
  };
}

export interface RunCheckPipelineInput {
  readonly orgId: string;
  readonly workId: string;
  readonly repo: string;
  readonly pullNumber?: number;
  readonly integrationId?: string;
  readonly attemptNumber: number;
  readonly actorId: string;
  readonly requestId: string;
  readonly ciPassed: boolean;
  readonly ciSummary?: string;
  readonly changedFiles: readonly string[];
  readonly diff: string;
  readonly allowedPaths?: readonly string[];
  readonly sharedAllowedPaths?: readonly string[];
  readonly fasrunYaml?: string;
  readonly forbiddenPaths?: readonly string[];
  readonly expectedTestCases?: readonly string[];
  readonly testFiles?: Readonly<Record<string, string>>;
  readonly changedFileContents?: Readonly<Record<string, string>>;
  readonly reviewRules?: readonly AiReviewRuleInput[];
  readonly fasfileConstraintsSummary?: string;
  /** Optional pre-evaluated external check outcomes or adapter keys to evaluate via externalCheckRunner (R-connect-009.S1). */
  readonly externalChecks?: readonly ExternalCheckOutcomeItem[] | undefined;
  readonly externalCheckAdapterKeys?: readonly string[] | undefined;
  readonly externalCheckIntegrationId?: string | undefined;
}

export interface ExecutorChainSlot {
  readonly executor: string;
  readonly maxAttempts: number;
}

export interface RepairLoopAttemptOutput {
  readonly changedFiles: readonly string[];
  readonly diff: string;
  readonly ciPassed: boolean;
  readonly ciSummary?: string;
  readonly testFiles?: Readonly<Record<string, string>>;
  readonly changedFileContents?: Readonly<Record<string, string>>;
  readonly pullNumber?: number;
}

export interface RunRepairLoopInput {
  readonly orgId: string;
  readonly workId: string;
  readonly repo: string;
  readonly integrationId?: string;
  readonly actorId: string;
  readonly requestId: string;
  readonly executorChain: readonly ExecutorChainSlot[];
  readonly allowedPaths?: readonly string[];
  readonly sharedAllowedPaths?: readonly string[];
  readonly fasrunYaml?: string;
  readonly forbiddenPaths?: readonly string[];
  readonly expectedTestCases?: readonly string[];
  readonly reviewRules?: readonly AiReviewRuleInput[];
  readonly fasfileConstraintsSummary?: string;
  readonly externalCheckAdapterKeys?: readonly string[] | undefined;
  readonly externalCheckIntegrationId?: string | undefined;
  readonly runCodingAttempt: (ctx: {
    readonly attemptNumber: number;
    readonly executor: string;
    readonly executorAttempt: number;
    readonly repairFeedback?: string;
  }) => Promise<RepairLoopAttemptOutput>;
}

export interface RunRepairLoopResult {
  readonly status: 'awaiting_human_review' | 'needs_human';
  readonly totalAttempts: number;
  readonly attempts: readonly {
    readonly attemptNumber: number;
    readonly executor: string;
    readonly executorAttempt: number;
    readonly checkOutcome: CheckPipelineOutcome;
  }[];
  readonly finalCheckOutcome: CheckPipelineOutcome;
  readonly humanApprovalState: CheckPipelineOutcome['humanApprovalState'];
}

export interface CheckPipelineService {
  runCheckPipeline(input: RunCheckPipelineInput): Promise<CheckPipelineOutcome>;
  runExecutionWithRepairLoop(input: RunRepairLoopInput): Promise<RunRepairLoopResult>;
}

export type ExternalCheckRunner = (input: {
  readonly orgId: string;
  readonly workId: string;
  readonly repo: string;
  readonly pullNumber?: number | undefined;
  readonly changedFiles: readonly string[];
  readonly adapterKeys?: readonly string[] | undefined;
  readonly integrationId?: string | undefined;
  readonly actorId: string;
  readonly requestId: string;
}) => Promise<readonly ExternalCheckOutcomeItem[]>;

function renderExternalChecksMarkdown(results: readonly ExternalCheckOutcomeItem[]): string {
  if (results.length === 0) return '## External Checks\n\nNo external checks configured.';
  const blocked = results.some((r) => r.status === 'fail');
  const lines = [
    '## External Checks',
    '',
    blocked
      ? '> **Status: BLOCKED** — External check failure blocks PR merge.'
      : '> **Status: PASSED** — All external checks passed.',
    '',
    '| Check | Status | Summary | Details |',
    '| --- | --- | --- | --- |',
  ];
  for (const r of results) {
    const statusLabel = r.status === 'fail' ? 'FAIL' : r.status === 'warn' ? 'WARN' : 'PASS';
    const summaryText = r.reason ? `${r.summary} (${r.reason})` : r.summary;
    const link = r.detailsUrl ? `[View Details](${r.detailsUrl})` : '—';
    lines.push(`| ${r.checkName} | **${statusLabel}** | ${summaryText} | ${link} |`);
  }
  return lines.join('\n');
}

/**
 * Orchestrates the execution check pipeline (CI + `spec.check_execution_scope@1.0.0` + `review.ai_review@1.0.0` + external checks)
 * and automatic repair loop along the executor chain (D-10, R-orchestration-008, R-connect-009.S1, TC-MRG-001, TC-EXT-001).
 */
export function createCheckPipelineService(deps: {
  readonly stepCatalog: StepCatalogExtensionPoint;
  readonly audit?: AuditService;
  readonly externalCheckRunner?: ExternalCheckRunner | undefined;
  readonly writeback?: ConnectWritebackService | undefined;
}): CheckPipelineService {
  async function runCheckPipeline(input: RunCheckPipelineInput): Promise<CheckPipelineOutcome> {
    const baseHumanApprovalState = {
      aiCountsAsApproval: false as const,
      independentReviewerApproved: false,
      mergeApproverApproved: false,
      readyForHumanReview: false,
    };

    // 1. CI / build check
    const ciCheck = {
      ok: input.ciPassed,
      summary: input.ciSummary ?? (input.ciPassed ? 'CI passed' : 'CI failed'),
    };
    if (!input.ciPassed) {
      return {
        passed: false,
        stage: 'ci',
        requiresRepair: true,
        repairFeedback: `CI/build check failed: ${ciCheck.summary}`,
        ciCheck,
        humanApprovalState: baseHumanApprovalState,
      };
    }

    // 2. Deterministic execution scope check (`spec.check_execution_scope@1.0.0`)
    let scopeCheck: CheckPipelineOutcome['scopeCheck'];
    const scopeStep = deps.stepCatalog.getStep('spec.check_execution_scope', '1.0.0');
    if (scopeStep && input.allowedPaths) {
      const scopeRes = await scopeStep.execute({
        orgId: input.orgId,
        workId: input.workId,
        stepId: `scope_check_attempt_${String(input.attemptNumber)}`,
        inputs: {
          changedFiles: input.changedFiles,
          allowedPaths: input.allowedPaths,
          ...(input.sharedAllowedPaths ? { sharedAllowedPaths: input.sharedAllowedPaths } : {}),
          ...(input.fasrunYaml ? { fasrunYaml: input.fasrunYaml } : {}),
          ...(input.forbiddenPaths ? { forbiddenPaths: input.forbiddenPaths } : {}),
          ...(input.expectedTestCases ? { expectedTestCases: input.expectedTestCases } : {}),
          ...(input.testFiles ? { testFiles: input.testFiles } : {}),
          ...(input.changedFileContents ? { changedFileContents: input.changedFileContents } : {}),
        },
        inputLabels: {},
        actorId: input.actorId,
        requestId: input.requestId,
      });

      const ok = Boolean(scopeRes.outputs['ok']);
      scopeCheck = {
        ok,
        forbiddenHits: Array.isArray(scopeRes.outputs['forbiddenHits']) ? scopeRes.outputs['forbiddenHits'] : [],
        outOfScopeFiles: Array.isArray(scopeRes.outputs['outOfScopeFiles'])
          ? (scopeRes.outputs['outOfScopeFiles'] as string[])
          : [],
        missingTestCases: Array.isArray(scopeRes.outputs['missingTestCases'])
          ? (scopeRes.outputs['missingTestCases'] as string[])
          : [],
        summary: typeof scopeRes.outputs['summary'] === 'string' ? scopeRes.outputs['summary'] : '',
      };

      if (!ok) {
        return {
          passed: false,
          stage: 'execution_scope',
          requiresRepair: true,
          repairFeedback: `Execution scope check failed: ${scopeCheck.summary}`,
          ciCheck,
          scopeCheck,
          humanApprovalState: baseHumanApprovalState,
        };
      }
    }

    // 3. Replaceable AI review agent step (`review.ai_review@1.0.0`)
    const aiStep = deps.stepCatalog.getStep(AI_REVIEW_STEP_KEY, AI_REVIEW_STEP_VERSION);
    if (!aiStep) {
      throw new FasrunError(
        ErrorCodes.SERVICE_NOT_IMPLEMENTED,
        'Step review.ai_review@1.0.0 is not registered in stepCatalog',
        { problemCode: 'orchestration.ai_review_step_missing' },
      );
    }

    const aiRes = await aiStep.execute({
      orgId: input.orgId,
      workId: input.workId,
      stepId: `ai_review_attempt_${String(input.attemptNumber)}`,
      inputs: {
        repo: input.repo,
        ...(input.pullNumber !== undefined ? { pullNumber: input.pullNumber } : {}),
        ...(input.integrationId ? { integrationId: input.integrationId } : {}),
        attemptNumber: input.attemptNumber,
        diff: input.diff,
        changedFiles: input.changedFiles,
        reviewRules: input.reviewRules ?? [],
        ...(input.fasfileConstraintsSummary ? { fasfileConstraintsSummary: input.fasfileConstraintsSummary } : {}),
      },
      inputLabels: {},
      actorId: input.actorId,
      requestId: input.requestId,
    });

    const aiReview: AiReviewResult = {
      reviewKind: 'ai_review',
      event: 'COMMENT',
      approved: false,
      passed: Boolean(aiRes.outputs['passed']),
      blockingCount: Number(aiRes.outputs['blockingCount'] ?? 0),
      warningCount: Number(aiRes.outputs['warningCount'] ?? 0),
      infoCount: Number(aiRes.outputs['infoCount'] ?? 0),
      matchedRuleIds: Array.isArray(aiRes.outputs['matchedRuleIds'])
        ? (aiRes.outputs['matchedRuleIds'] as string[])
        : [],
      findings: Array.isArray(aiRes.outputs['findings']) ? (aiRes.outputs['findings'] as AiReviewFinding[]) : [],
      markdownBody: typeof aiRes.outputs['markdownBody'] === 'string' ? aiRes.outputs['markdownBody'] : '',
      ...(typeof aiRes.outputs['writebackReceiptId'] === 'string'
        ? { writebackReceiptId: aiRes.outputs['writebackReceiptId'] }
        : {}),
    };

    if (!aiReview.passed) {
      const blockingMessages = aiReview.findings
        .filter((f) => f.severity === 'blocking')
        .map((f) => `${f.file}${f.line !== undefined ? `:${String(f.line)}` : ''}: ${f.message}`)
        .join('; ');
      return {
        passed: false,
        stage: 'ai_review',
        requiresRepair: true,
        repairFeedback: `AI review reported ${String(aiReview.blockingCount)} blocking issue(s): ${blockingMessages}`,
        ciCheck,
        ...(scopeCheck ? { scopeCheck } : {}),
        aiReview,
        humanApprovalState: baseHumanApprovalState,
      };
    }

    // 4. Registered external governance / scorecard checks (R-connect-009.S1, TC-EXT-001)
    let externalChecks: CheckPipelineOutcome['externalChecks'];
    let externalResults: readonly ExternalCheckOutcomeItem[] = input.externalChecks ?? [];
    if (externalResults.length === 0 && deps.externalCheckRunner) {
      externalResults = await deps.externalCheckRunner({
        orgId: input.orgId,
        workId: input.workId,
        repo: input.repo,
        ...(input.pullNumber !== undefined ? { pullNumber: input.pullNumber } : {}),
        changedFiles: input.changedFiles,
        ...(input.externalCheckAdapterKeys ? { adapterKeys: input.externalCheckAdapterKeys } : {}),
        ...(input.externalCheckIntegrationId ? { integrationId: input.externalCheckIntegrationId } : {}),
        actorId: input.actorId,
        requestId: input.requestId,
      });
    }
    if (externalResults.length > 0) {
      const failedExternal = externalResults.filter((r) => r.status === 'fail');
      const ok = failedExternal.length === 0;
      const summaryMarkdown = renderExternalChecksMarkdown(externalResults);
      externalChecks = {
        ok,
        results: externalResults,
        summaryMarkdown,
      };
      if (deps.writeback && input.integrationId && input.repo && input.pullNumber !== undefined) {
        await deps.writeback.executeWriteback({
          orgId: input.orgId,
          integrationId: input.integrationId,
          idempotencyKey: `ext-checks:${input.workId}:${input.repo}#${String(input.pullNumber)}:attempt-${String(input.attemptNumber)}`,
          actorId: input.actorId,
          payload: {
            actionKind: 'issue_comment',
            repo: input.repo,
            issueNumber: input.pullNumber,
            body: summaryMarkdown,
          },
        });
      }
      if (!ok) {
        const failureSummary = failedExternal
          .map((r) => `${r.checkName}: ${r.reason ?? r.summary}${r.detailsUrl ? ` (${r.detailsUrl})` : ''}`)
          .join('; ');
        return {
          passed: false,
          stage: 'external_checks',
          requiresRepair: true,
          repairFeedback: `External check(s) failed and block merge: ${failureSummary}`,
          ciCheck,
          ...(scopeCheck ? { scopeCheck } : {}),
          aiReview,
          externalChecks,
          humanApprovalState: baseHumanApprovalState,
        };
      }
    }

    // All checks passed: PR is ready for HUMAN independent review (AI review NEVER counts as human approval!).
    return {
      passed: true,
      stage: 'completed',
      requiresRepair: false,
      ciCheck,
      ...(scopeCheck ? { scopeCheck } : {}),
      aiReview,
      ...(externalChecks ? { externalChecks } : {}),
      humanApprovalState: {
        aiCountsAsApproval: false,
        independentReviewerApproved: false,
        mergeApproverApproved: false,
        readyForHumanReview: true,
      },
    };
  }

  return {
    runCheckPipeline,

    async runExecutionWithRepairLoop(input) {
      if (input.executorChain.length === 0) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'executorChain must contain at least one executor');
      }

      const attempts: Array<{
        readonly attemptNumber: number;
        readonly executor: string;
        readonly executorAttempt: number;
        readonly checkOutcome: CheckPipelineOutcome;
      }> = [];

      let globalAttempt = 0;
      let repairFeedback: string | undefined;
      let lastOutcome: CheckPipelineOutcome | undefined;

      for (const slot of input.executorChain) {
        for (let executorAttempt = 1; executorAttempt <= slot.maxAttempts; executorAttempt += 1) {
          globalAttempt += 1;
          const codingOut = await input.runCodingAttempt({
            attemptNumber: globalAttempt,
            executor: slot.executor,
            executorAttempt,
            ...(repairFeedback ? { repairFeedback } : {}),
          });

          const checkOutcome = await runCheckPipeline({
            orgId: input.orgId,
            workId: input.workId,
            repo: input.repo,
            ...(codingOut.pullNumber !== undefined ? { pullNumber: codingOut.pullNumber } : {}),
            ...(input.integrationId ? { integrationId: input.integrationId } : {}),
            attemptNumber: globalAttempt,
            actorId: input.actorId,
            requestId: input.requestId,
            ciPassed: codingOut.ciPassed,
            ...(codingOut.ciSummary ? { ciSummary: codingOut.ciSummary } : {}),
            changedFiles: codingOut.changedFiles,
            diff: codingOut.diff,
            ...(input.allowedPaths ? { allowedPaths: input.allowedPaths } : {}),
            ...(input.sharedAllowedPaths ? { sharedAllowedPaths: input.sharedAllowedPaths } : {}),
            ...(input.fasrunYaml ? { fasrunYaml: input.fasrunYaml } : {}),
            ...(input.forbiddenPaths ? { forbiddenPaths: input.forbiddenPaths } : {}),
            ...(input.expectedTestCases ? { expectedTestCases: input.expectedTestCases } : {}),
            ...(codingOut.testFiles ? { testFiles: codingOut.testFiles } : {}),
            ...(codingOut.changedFileContents ? { changedFileContents: codingOut.changedFileContents } : {}),
            ...(input.reviewRules ? { reviewRules: input.reviewRules } : {}),
            ...(input.fasfileConstraintsSummary ? { fasfileConstraintsSummary: input.fasfileConstraintsSummary } : {}),
            ...(input.externalCheckAdapterKeys ? { externalCheckAdapterKeys: input.externalCheckAdapterKeys } : {}),
            ...(input.externalCheckIntegrationId
              ? { externalCheckIntegrationId: input.externalCheckIntegrationId }
              : {}),
          });

          attempts.push({
            attemptNumber: globalAttempt,
            executor: slot.executor,
            executorAttempt,
            checkOutcome,
          });
          lastOutcome = checkOutcome;

          if (checkOutcome.passed) {
            if (deps.audit) {
              await deps.audit.record(
                { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
                'orchestration.check_pipeline.passed_awaiting_human_review',
                {
                  workId: input.workId,
                  attemptNumber: globalAttempt,
                  executor: slot.executor,
                  aiCountsAsApproval: false,
                },
              );
            }
            return {
              status: 'awaiting_human_review',
              totalAttempts: globalAttempt,
              attempts,
              finalCheckOutcome: checkOutcome,
              humanApprovalState: checkOutcome.humanApprovalState,
            };
          }

          repairFeedback = checkOutcome.repairFeedback;
          if (deps.audit) {
            await deps.audit.record(
              { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
              'orchestration.repair_loop.retry',
              {
                workId: input.workId,
                attemptNumber: globalAttempt,
                executor: slot.executor,
                executorAttempt,
                failedStage: checkOutcome.stage,
                repairFeedback,
              },
            );
          }
        }
      }

      if (deps.audit) {
        await deps.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'orchestration.repair_loop.exhausted_needs_human',
          {
            workId: input.workId,
            totalAttempts: globalAttempt,
            lastStage: lastOutcome?.stage,
            repairFeedback,
          },
        );
      }

      return {
        status: 'needs_human',
        totalAttempts: globalAttempt,
        attempts,
        finalCheckOutcome: lastOutcome!,
        humanApprovalState: lastOutcome!.humanApprovalState,
      };
    },
  };
}
