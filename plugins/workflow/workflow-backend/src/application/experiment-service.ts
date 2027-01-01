import { createHash } from 'node:crypto';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId, redactSecretString } from '@fasrun/contracts-core';
import {
  AutopilotPolicyCeilingSchema,
  ExperimentRunSchema,
  ExperimentAttemptSchema,
  RecordAttemptSchema,
  StartExperimentSchema,
  VerificationPreviewRequestSchema,
  VerificationPreviewResultSchema,
  GuidanceSchema,
  checkFrozenFileIntegrity,
  clampAutopilotConfigByPolicy,
  evaluateAutopilotStopReason,
  evaluateRatchetDecision,
  type AutopilotWorkSummary,
  type ExperimentRun,
  type VerificationPreviewRequest,
} from '@fasrun/plugin-workflow-common';
import type {
  AutopilotMergePromoter,
  AutopilotPreviewProvider,
  AutopilotPolicyResolver,
} from '@fasrun/plugin-workflow-node';
import type { ExperimentRepository } from '../infrastructure/experiments.js';
import { invalid, conflict } from '../infrastructure/repository.js';

export interface ExperimentActor {
  orgId: string;
  actorId: string;
  actorKind: string;
  requestId: string;
}
interface Options {
  repository: ExperimentRepository;
  audit: AuditService;
  policyResolver?: AutopilotPolicyResolver;
  previewProvider?: AutopilotPreviewProvider;
  promoter?: AutopilotMergePromoter;
  broadcast?: (orgId: string, runId: string, slot: number, guidance: string) => Promise<void>;
}
const forbidden = () => new FasrunError(ErrorCodes.FORBIDDEN, 'Experiment operation denied');
function human(ctx: ExperimentActor) {
  if (ctx.actorKind !== 'human' || /^(agt_|ai_review)/i.test(ctx.actorId)) throw forbidden();
}
const placeholder = (p: string) =>
  createHash('sha256')
    .update('preview-only:' + p)
    .digest('hex');
const inside = (p: string, base: string) => p === base || p.startsWith(base + '/');
const command = /^(?:go test \.\/\.\.\.|(?:npm|pnpm|yarn) test|(?:python3? -m )?pytest)$/;
function validateCommand(input: { verifyCommand?: string | undefined; verificationMode: string }) {
  if ((input.verificationMode === 'custom' || input.verifyCommand) && !command.test(input.verifyCommand ?? ''))
    throw invalid();
}
export const staticAutopilotPreview: AutopilotPreviewProvider = {
  previewVerification({ request: r }) {
    validateCommand(r);
    const stack =
      r.stack ??
      (r.files.includes('go.mod') ? 'go' : r.files.some((p) => /\.py$|pyproject\.toml$/.test(p)) ? 'python' : 'node');
    const derivedCommand =
      r.verifyCommand ??
      (stack === 'go'
        ? 'go test ./...'
        : stack === 'python'
          ? 'python -m pytest'
          : r.files.includes('pnpm-lock.yaml')
            ? 'pnpm test'
            : 'npm test');
    const frozen = [
      ...new Set([
        ...r.immutableEvalPaths,
        ...r.files.filter((p) => /(^|[/_.-])(tests?|spec|eval|bench)([/_.-]|$)/i.test(p)),
      ]),
    ];
    return Promise.resolve({
      derivedCommand,
      dryRunPassed: false,
      durationMs: 0,
      baselineMetric: null,
      testsPassedCount: 0,
      testsTotalCount: 0,
      suggestedFrozenPaths: frozen,
      suggestedWritablePaths: (r.writablePaths.length ? r.writablePaths : r.files).filter(
        (p) => !frozen.some((f) => inside(p, f)),
      ),
      frozenSha256Map: Object.fromEntries(frozen.map((p) => [p, placeholder(p)])),
      warnings: ['静态推导，尚未在沙箱运行。占位摘要不可用于启动实验。'],
    });
  },
};
function clean(text: string | null) {
  return text === null
    ? null
    : redactSecretString(text).replace(
        /(?:authorization|password|token|api[_-]?key|secret|cookie)\s*[:=][^\r\n]*/gi,
        '[REDACTED]',
      );
}
function archive(run: ExperimentRun, no: number) {
  const key = /^[a-zA-Z0-9_-]+$/.test(run.workKey) ? run.workKey : run.id;
  return 'refs/fasrun/attempts/' + key + '/' + run.id + '/' + String(no);
}
function transition(run: ExperimentRun, status: ExperimentRun['status']) {
  run.status = status;
  run.updatedAt = new Date().toISOString();
  for (const b of run.activeBranches) b.status = status === 'running' || status === 'paused' ? status : 'stopped';
}
export function createExperimentService(opts: Options) {
  const { repository: repo } = opts;
  const ceiling = async (orgId: string, teamId: string) =>
    AutopilotPolicyCeilingSchema.parse((await opts.policyResolver?.resolveAutopilotCeiling({ orgId, teamId })) ?? {});
  async function recheck(run: ExperimentRun) {
    const { config } = clampAutopilotConfigByPolicy(run.config, await ceiling(run.orgId, run.teamId));
    if (
      !config.enabled ||
      config.freezeEvalFiles !== run.config.freezeEvalFiles ||
      config.independentReview !== run.config.independentReview
    )
      throw forbidden();
    run.config = config;
    run.activeBranches = run.activeBranches.slice(0, config.parallelBranches);
  }
  const audit = (ctx: ExperimentActor, run: ExperimentRun, event: string, details: Record<string, unknown> = {}) =>
    opts.audit.record(ctx, 'workflow.experiment.' + event, {
      teamId: run.teamId,
      workId: run.workId,
      experimentRunId: run.id,
      ...details,
    });
  async function previewVerification(orgId: string, teamId: string, request: VerificationPreviewRequest) {
    if (!(await ceiling(orgId, teamId)).enabled) throw forbidden();
    validateCommand(request);
    const result = await (opts.previewProvider ?? staticAutopilotPreview).previewVerification({
      orgId,
      teamId,
      request,
      ...(request.workId ? { workId: request.workId } : {}),
      ...(request.repoRef ? { repoRef: request.repoRef } : {}),
    });
    const preview = VerificationPreviewResultSchema.parse(result);
    // The adapter can suggest an entry point, never arbitrary command text.
    validateCommand({ verificationMode: 'custom', verifyCommand: preview.derivedCommand });
    return preview;
  }
  async function startExperiment(
    ctx: ExperimentActor,
    work: { teamId: string; workKey: string; workId: string },
    raw: unknown,
  ) {
    const input = StartExperimentSchema.parse(raw);
    if (input.workId !== work.workId || (input.teamId && input.teamId !== work.teamId)) throw forbidden();
    const { config, clampedFields } = clampAutopilotConfigByPolicy(input.config, await ceiling(ctx.orgId, work.teamId));
    if (!config.enabled) throw forbidden();
    validateCommand(config);
    let frozenSha256Map = input.frozenSha256Map ?? {};
    let metric = input.baselineMetric ?? null;
    // The inline Work flow supplies configuration only. Missing checksums must come
    // from a successful host verification, never from the static preview.
    if (config.freezeEvalFiles && config.immutableEvalPaths.length && !input.frozenSha256Map) {
      const preview = await previewVerification(
        ctx.orgId,
        work.teamId,
        VerificationPreviewRequestSchema.strip().parse({ ...config, workId: work.workId }),
      );
      if (
        !preview.dryRunPassed ||
        preview.testsPassedCount !== preview.testsTotalCount ||
        (config.verifyCommand && config.verifyCommand !== preview.derivedCommand)
      )
        throw invalid();
      config.verifyCommand = preview.derivedCommand;
      frozenSha256Map = preview.frozenSha256Map;
      metric = preview.baselineMetric;
    }
    if (
      config.freezeEvalFiles &&
      (config.immutableEvalPaths.some((p) => !Object.keys(frozenSha256Map).some((f) => inside(f, p))) ||
        Object.entries(frozenSha256Map).some(([p, h]) => h === placeholder(p)))
    )
      throw invalid();
    const id = newId('wfe'),
      at = new Date().toISOString();
    const run = ExperimentRunSchema.parse({
      ...work,
      id,
      orgId: ctx.orgId,
      config,
      status: 'running',
      workflowRunId: input.workflowRunId ?? null,
      baselineMetric: metric,
      bestMetric: metric,
      bestAttemptNo: 0,
      totalAttempts: 0,
      keptAttempts: 0,
      discardedAttempts: 0,
      failedAttempts: 0,
      consecutiveNoImprove: 0,
      accumulatedCostUsd: 0,
      stopReason: null,
      frozenSha256Map,
      activeBranches: Array.from({ length: config.parallelBranches }, (_, i) => ({
        branchSlot: i + 1,
        worktreeRef: 'worktrees/' + id + '/' + String(i + 1),
        status: 'running',
        guidance: null,
        parentAttemptNo: 0,
      })),
      createdAt: at,
      updatedAt: at,
    });
    const baseline = ExperimentAttemptSchema.parse({
      id: newId('wfa'),
      experimentRunId: id,
      workId: work.workId,
      attemptNo: 0,
      parentAttemptNo: null,
      branchSlot: null,
      worktreeRef: null,
      gitArchiveRef: archive(run, 0),
      executorModel: 'baseline',
      reviewerModel: null,
      hypothesis: '初始基线',
      status: 'baseline',
      discardReason: null,
      metricValue: metric,
      metricDelta: null,
      bestMetricAfter: metric,
      diffStat: null,
      changedFiles: [],
      diffPatch: null,
      verifyLog: null,
      reviewDecision: null,
      reviewSummary: null,
      frozenChecksumOk: true,
      costUsd: 0,
      durationMs: 0,
      createdAt: at,
      completedAt: at,
    });
    await repo.create(run, baseline, ctx.actorId);
    await audit(ctx, run, 'started', { clampedFields });
    return { run, clampedFields };
  }
  function recordAttempt(ctx: ExperimentActor, id: string, raw: unknown) {
    const input = RecordAttemptSchema.parse(raw);
    return repo.mutate(ctx.orgId, id, ctx.actorId, async (run, lookup) => {
      if (run.status !== 'running') throw conflict();
      await recheck(run);
      const config = run.config;
      if (
        run.totalAttempts >= config.stopLimits.maxIterations ||
        run.accumulatedCostUsd >= config.stopLimits.maxRunCostUsd
      )
        throw conflict();
      const branch = run.activeBranches.find((b) => b.branchSlot === input.branchSlot);
      if (!branch) throw invalid();
      const parent = input.parentAttemptNo ?? branch.parentAttemptNo;
      if (parent !== 0 && (await lookup(parent))?.status !== 'kept') throw invalid();
      const { actualSha256Map, testsPassed, timedOut, crashed, ...evidence } = input;
      const locked = [...config.immutableEvalPaths, ...Object.keys(run.frozenSha256Map)];
      const integrity = checkFrozenFileIntegrity(run.frozenSha256Map, actualSha256Map);
      const violations = new Set(config.freezeEvalFiles ? integrity.violatedPaths : []);
      const paths = new Set(input.changedFiles);
      // Include both sides of unified patches, even when the file list omitted a deletion.
      for (const match of (input.diffPatch ?? '').matchAll(/^(?:---|\+\+\+) [ab]\/([^\r\n\t]+)/gm))
        paths.add(match[1]!);
      for (const path of paths) {
        if (
          (config.freezeEvalFiles && locked.some((f) => inside(path, f))) ||
          (config.writablePaths.length && !config.writablePaths.some((f) => inside(path, f)))
        )
          violations.add(path);
      }
      const frozenChecksumOk = violations.size === 0;
      const decision = evaluateRatchetDecision({
        ...config,
        ...input,
        frozenChecksumOk,
        testsPassed,
        crashed,
        timedOut: timedOut || input.durationMs > config.stopLimits.perIterationTimeoutSec * 1000,
        reviewPassed: input.reviewDecision === 'approved',
        currentBest: run.bestMetric,
        baselineMetric: run.baselineMetric,
      });
      const no = ++run.totalAttempts,
        at = new Date().toISOString();
      const attempt = ExperimentAttemptSchema.parse({
        ...evidence,
        ...decision,
        id: newId('wfa'),
        experimentRunId: id,
        workId: run.workId,
        attemptNo: no,
        parentAttemptNo: parent,
        worktreeRef: branch.worktreeRef,
        gitArchiveRef: archive(run, no),
        hypothesis: clean(input.hypothesis),
        diffPatch: clean(input.diffPatch),
        verifyLog: clean(input.verifyLog),
        reviewSummary: clean(input.reviewSummary),
        diffStat: clean(input.diffStat),
        metricDelta:
          input.metricValue !== null && run.baselineMetric !== null ? input.metricValue - run.baselineMetric : null,
        frozenChecksumOk,
        createdAt: at,
        completedAt: at,
      });
      if (attempt.status === 'kept') {
        run.bestAttemptNo = no;
        run.bestMetric = attempt.metricValue;
        run.keptAttempts++;
        run.consecutiveNoImprove = 0;
      } else {
        run.consecutiveNoImprove++;
        if (attempt.status === 'discarded') run.discardedAttempts++;
        else run.failedAttempts++;
      }
      // Bound binary floating-point noise at sub-microdollar precision.
      run.accumulatedCostUsd = Number((run.accumulatedCostUsd + attempt.costUsd).toPrecision(15));
      run.updatedAt = at;
      branch.parentAttemptNo = run.bestAttemptNo;
      branch.guidance = null;
      run.stopReason = evaluateAutopilotStopReason(run, config);
      if (run.stopReason)
        transition(run, run.stopReason === 'target_reached_waiting_merge' ? 'waiting_human_merge' : 'stopped');
      await audit(ctx, run, frozenChecksumOk ? 'attempt_recorded' : 'frozen_file_violation', {
        attemptNo: no,
        status: attempt.status,
        reason: attempt.discardReason,
        ...(!frozenChecksumOk ? { priority: 'high', violations: violations.size } : {}),
      });
      return { attempt, result: { run, attempt } };
    });
  }
  async function injectBranchGuidance(ctx: ExperimentActor, id: string, slot: number, value: string) {
    human(ctx);
    const guidance = clean(GuidanceSchema.parse({ guidance: value }).guidance)!;
    const updated = await repo.mutate(ctx.orgId, id, ctx.actorId, async (run) => {
      if (!['paused', 'running'].includes(run.status)) throw conflict();
      await recheck(run);
      const branch = run.activeBranches.find((b) => b.branchSlot === slot);
      if (!branch) throw invalid();
      branch.guidance = guidance;
      run.updatedAt = new Date().toISOString();
      await audit(ctx, run, 'guidance_injected', { branchSlot: slot });
      return { result: run };
    });
    await opts.broadcast?.(ctx.orgId, id, slot, guidance);
    return updated;
  }
  function sendExperimentCommand(
    ctx: ExperimentActor,
    id: string,
    cmd: 'pause' | 'resume' | 'abort',
    forward?: (workflowRunId: string) => Promise<unknown>,
  ) {
    return repo.mutate(ctx.orgId, id, ctx.actorId, async (run) => {
      if (
        cmd === 'abort'
          ? !['running', 'paused', 'waiting_human_merge'].includes(run.status)
          : run.status !== (cmd === 'pause' ? 'running' : 'paused')
      )
        throw conflict();
      if (cmd === 'resume') await recheck(run);
      if (run.workflowRunId) {
        if (!forward) throw invalid();
        await forward(run.workflowRunId);
      }
      transition(run, cmd === 'resume' ? 'running' : cmd === 'pause' ? 'paused' : 'stopped');
      if (cmd === 'abort') run.stopReason = 'aborted';
      await audit(ctx, run, 'commanded', { command: cmd });
      return { result: run };
    });
  }
  async function promoteToHumanReview(ctx: ExperimentActor, id: string, note?: string) {
    human(ctx);
    return repo.mutate(ctx.orgId, id, ctx.actorId, async (run, lookup) => {
      if (
        !opts.promoter ||
        run.status === 'completed' ||
        run.status === 'failed' ||
        run.stopReason === 'aborted' ||
        !run.bestAttemptNo
      )
        throw conflict();
      await recheck(run);
      const bestAttempt = await lookup(run.bestAttemptNo);
      if (!bestAttempt?.frozenChecksumOk || bestAttempt.status !== 'kept' || bestAttempt.metricValue !== run.bestMetric)
        throw conflict();
      const result = await opts.promoter.promoteBestAttemptToReview({
        orgId: ctx.orgId,
        teamId: run.teamId,
        workId: run.workId,
        experimentRunId: id,
        bestAttempt,
        actorMemberId: ctx.actorId,
        actorKind: ctx.actorKind,
        ...(note ? { note: clean(note)! } : {}),
      });
      transition(run, 'completed');
      run.stopReason = 'submitted_for_review';
      await audit(ctx, run, 'review_requested', { reviewId: result.reviewId, attemptNo: run.bestAttemptNo });
      return { result };
    });
  }
  async function summarizeByWorkIds(
    org: string,
    ids: readonly string[],
  ): Promise<Record<string, AutopilotWorkSummary>> {
    return Object.fromEntries(
      (await repo.latest(org, ids)).map((r) => [
        r.workId,
        {
          experimentRunId: r.id,
          status: r.status,
          metricName: r.config.metricName,
          metricUnit: r.config.metricUnit ?? null,
          baselineMetric: r.baselineMetric,
          bestMetric: r.bestMetric,
          keptAttempts: r.keptAttempts,
          totalAttempts: r.totalAttempts,
          pendingHumanMerge: r.status === 'waiting_human_merge',
        },
      ]),
    );
  }
  return {
    repository: repo,
    previewVerification,
    startExperiment,
    recordAttempt,
    injectBranchGuidance,
    sendExperimentCommand,
    promoteToHumanReview,
    summarizeByWorkIds,
  };
}
export type ExperimentService = ReturnType<typeof createExperimentService>;
