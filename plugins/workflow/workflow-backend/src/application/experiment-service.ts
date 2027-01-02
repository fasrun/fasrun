import { extractGitDiffPaths } from './git-diff-paths.js';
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
  type AutopilotPolicyCeiling,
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
  afterCommit?: (effect: () => Promise<void>) => void;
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
  function recheck(run: ExperimentRun, policy: AutopilotPolicyCeiling) {
    const { config } = clampAutopilotConfigByPolicy(run.config, policy);
    if (
      !config.enabled ||
      config.freezeEvalFiles !== run.config.freezeEvalFiles ||
      (config.freezeEvalFiles && (!config.immutableEvalPaths.length || !Object.keys(run.frozenSha256Map).length)) ||
      config.independentReview !== run.config.independentReview
    )
      throw forbidden();
    run.config = config;
    run.activeBranches = run.activeBranches.slice(0, config.parallelBranches);
  }
  const audit = (ctx: ExperimentActor, run: ExperimentRun, event: string, details: Record<string, unknown> = {}) => {
    const write = () =>
      opts.audit.record(ctx, 'workflow.experiment.' + event, {
        teamId: run.teamId,
        workId: run.workId,
        experimentRunId: run.id,
        ...details,
      });
    if (opts.afterCommit) {
      opts.afterCommit(write);
      return Promise.resolve();
    }
    return write();
  };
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
  // The prepared closure holds server evidence only. It is never serialized or
  // accepted from an HTTP client, and can be bound to the Work insertion transaction.
  async function prepareExperiment(
    ctx: ExperimentActor,
    scope: { teamId: string; repoRef?: string; workId?: string },
    raw: unknown,
  ) {
    if (ctx.actorKind === 'service') throw forbidden();
    const input = StartExperimentSchema.partial({ workId: true }).parse(raw);
    if (input.teamId && input.teamId !== scope.teamId) throw forbidden();
    const { config, clampedFields } = clampAutopilotConfigByPolicy(
      input.config,
      await ceiling(ctx.orgId, scope.teamId),
    );
    if (!config.enabled) throw forbidden();
    validateCommand(config);
    config.acceptanceCriteria = clean(config.acceptanceCriteria)!;
    let frozenSha256Map: Record<string, string> = {};
    let metric = input.baselineMetric ?? null;
    if (config.freezeEvalFiles) {
      const preview = await previewVerification(
        ctx.orgId,
        scope.teamId,
        VerificationPreviewRequestSchema.strip().parse({ ...config, ...scope }),
      );
      const files = Object.keys(preview.frozenSha256Map);
      const locked = config.immutableEvalPaths.length
        ? config.immutableEvalPaths
        : preview.suggestedFrozenPaths.length
          ? preview.suggestedFrozenPaths
          : files;
      if (
        !preview.dryRunPassed ||
        preview.testsPassedCount !== preview.testsTotalCount ||
        !files.length ||
        (config.verifyCommand && config.verifyCommand !== preview.derivedCommand) ||
        locked.some((path) => !files.some((file) => inside(file, path))) ||
        files.some((path) => preview.frozenSha256Map[path] === placeholder(path)) ||
        (input.frozenSha256Map && !checkFrozenFileIntegrity(preview.frozenSha256Map, input.frozenSha256Map).ok)
      )
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请先完成有效试跑预览并锁定至少一个冻结评测文件', {
          problemCode: 'workflow.preview_required',
        });
      config.immutableEvalPaths = [...new Set(locked)];
      config.verifyCommand = preview.derivedCommand;
      frozenSha256Map = preview.frozenSha256Map;
      metric = preview.baselineMetric;
    }
    return async function persist(
      work: { teamId: string; workKey: string; workId: string },
      storage: ExperimentRepository = repo,
      afterCommit?: Options['afterCommit'],
    ) {
      if (work.teamId !== scope.teamId || (scope.workId && scope.workId !== work.workId)) throw forbidden();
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
      await storage.create(run, baseline, ctx.actorId);
      const started = () => audit(ctx, run, 'started', { clampedFields });
      if (afterCommit) afterCommit(started);
      else await started();
      return { run, clampedFields };
    };
  }
  async function startExperiment(
    ctx: ExperimentActor,
    work: { teamId: string; workKey: string; workId: string; repoRef?: string },
    raw: unknown,
  ) {
    const input = StartExperimentSchema.parse(raw);
    if (input.workId !== work.workId) throw forbidden();
    const { teamId, workId, workKey, repoRef } = work;
    const persist = await prepareExperiment(ctx, { teamId, workId, ...(repoRef ? { repoRef } : {}) }, input);
    return persist({ teamId, workId, workKey });
  }
  async function recordAttempt(ctx: ExperimentActor, id: string, raw: unknown) {
    const input = RecordAttemptSchema.parse(raw);
    const limits = await ceiling(ctx.orgId, (await repo.get(ctx.orgId, id)).teamId);
    const outcome = await repo.mutate(ctx.orgId, id, ctx.actorId, async (run, lookup) => {
      if (run.pendingOperation || run.status !== 'running') throw conflict();
      recheck(run, limits);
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
      const { paths, invalid: unsafe } = extractGitDiffPaths(input.diffPatch ?? '', input.changedFiles);
      if (unsafe) violations.add('invalid_path');
      for (const path of paths) {
        if (
          (config.freezeEvalFiles && locked.some((f) => inside(path, f) || inside(f, path))) ||
          (config.writablePaths.length && !config.writablePaths.some((f) => inside(path, f)))
        )
          violations.add(path);
      }
      const frozenChecksumOk = violations.size === 0;
      const { improved, ...decision } = evaluateRatchetDecision({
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
        changedFiles: paths,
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
          input.metricValue !== null && run.baselineMetric !== null
            ? Number((input.metricValue - run.baselineMetric).toPrecision(15))
            : null,
        frozenChecksumOk,
        createdAt: at,
        completedAt: at,
      });
      if (improved) {
        run.bestAttemptNo = no;
        run.bestMetric = attempt.metricValue;

        run.consecutiveNoImprove = 0;
      } else run.consecutiveNoImprove++;
      if (attempt.status === 'kept') run.keptAttempts++;
      else if (attempt.status === 'discarded') run.discardedAttempts++;
      else run.failedAttempts++;
      // Bound binary floating-point noise at sub-microdollar precision.
      run.accumulatedCostUsd = Number((run.accumulatedCostUsd + attempt.costUsd).toPrecision(15));
      run.updatedAt = at;
      branch.parentAttemptNo = run.bestAttemptNo;
      branch.guidance = null;
      run.stopReason = evaluateAutopilotStopReason(run, config);
      if (run.stopReason)
        transition(run, run.stopReason === 'target_reached_waiting_merge' ? 'waiting_human_merge' : 'stopped');
      return { attempt, result: { run, attempt, violationCount: violations.size } };
    });
    const { run, attempt, violationCount } = outcome;
    await audit(ctx, run, attempt.frozenChecksumOk ? 'attempt_recorded' : 'frozen_file_violation', {
      attemptNo: attempt.attemptNo,
      status: attempt.status,
      reason: attempt.discardReason,
      ...(violationCount ? { priority: 'high', violations: violationCount } : {}),
    });
    return { run, attempt };
  }
  async function injectBranchGuidance(ctx: ExperimentActor, id: string, slot: number, value: string) {
    human(ctx);
    const guidance = clean(GuidanceSchema.parse({ guidance: value }).guidance)!;
    const limits = await ceiling(ctx.orgId, (await repo.get(ctx.orgId, id)).teamId);
    const updated = await repo.mutate(ctx.orgId, id, ctx.actorId, (run) => {
      if (run.pendingOperation) throw conflict();
      if (!['paused', 'running'].includes(run.status)) throw conflict();
      recheck(run, limits);
      const branch = run.activeBranches.find((b) => b.branchSlot === slot);
      if (!branch) throw invalid();
      branch.guidance = guidance;
      run.updatedAt = new Date().toISOString();
      return Promise.resolve({ result: run });
    });
    await audit(ctx, updated, 'guidance_injected', { branchSlot: slot });
    await opts.broadcast?.(ctx.orgId, id, slot, guidance);
    return updated;
  }
  async function sendExperimentCommand(
    ctx: ExperimentActor,
    id: string,
    cmd: 'pause' | 'resume' | 'abort',
    forward?: (workflowRunId: string) => Promise<unknown>,
  ) {
    const reservation = newId('cmd');
    const state = await repo.get(ctx.orgId, id);
    const limits = cmd === 'resume' ? await ceiling(ctx.orgId, state.teamId) : undefined;
    function apply(run: ExperimentRun) {
      transition(run, cmd === 'resume' ? 'running' : cmd === 'pause' ? 'paused' : 'stopped');
      if (cmd === 'abort') run.stopReason = 'aborted';
      if (cmd === 'resume') run.stopReason = null;
    }
    const initial = await repo.mutate(ctx.orgId, id, ctx.actorId, (run) => {
      if (
        run.pendingOperation ||
        (cmd === 'abort'
          ? !['running', 'paused', 'waiting_human_merge'].includes(run.status)
          : run.status !== (cmd === 'pause' ? 'running' : 'paused'))
      )
        throw conflict();
      if (limits) recheck(run, limits);
      if (run.workflowRunId) {
        if (!forward) throw invalid();
        run.pendingOperation = { kind: 'command', command: cmd, id: reservation };
      } else apply(run);
      return Promise.resolve({ result: run });
    });
    async function finish(success: boolean) {
      return repo.mutate(ctx.orgId, id, ctx.actorId, (run) => {
        if (run.pendingOperation?.kind !== 'command' || run.pendingOperation.id !== reservation) throw conflict();
        run.pendingOperation = null;
        if (success) apply(run);
        return Promise.resolve({ result: run });
      });
    }
    let result = initial;
    if (initial.workflowRunId) {
      try {
        await forward!(initial.workflowRunId);
      } catch (error) {
        await finish(false);
        throw error;
      }
      result = await finish(true);
    }
    await audit(ctx, result, 'commanded', { command: cmd });
    return result;
  }
  async function promoteToHumanReview(
    ctx: ExperimentActor,
    id: string,
    note?: string,
    requireInactive?: (workflowId: string) => Promise<void>,
  ) {
    human(ctx);
    const promoter = opts.promoter;
    if (!promoter) throw conflict();
    const state = await repo.get(ctx.orgId, id);
    const limits = await ceiling(ctx.orgId, state.teamId);
    const gateId = 'experiment-review:' + id + ':' + newId('rev');
    const safeNote = clean(note ?? null);
    const { run, bestAttempt, previous } = await repo.mutate(ctx.orgId, id, ctx.actorId, async (run, lookup) => {
      if (
        run.pendingOperation ||
        run.status === 'completed' ||
        run.status === 'failed' ||
        run.stopReason === 'aborted' ||
        !run.bestAttemptNo
      )
        throw conflict();
      recheck(run, limits);
      const bestAttempt = await lookup(run.bestAttemptNo);
      if (!bestAttempt?.frozenChecksumOk || bestAttempt.status !== 'kept' || bestAttempt.metricValue !== run.bestMetric)
        throw conflict();
      const previous = run.status;
      run.pendingOperation = { kind: 'review', gateId, requestedBy: ctx.actorId };
      transition(run, 'waiting_human_merge');
      return { result: { run, bestAttempt, previous } };
    });
    let result;
    try {
      if (run.workflowRunId) {
        if (!requireInactive) throw conflict();
        await requireInactive(run.workflowRunId);
      }
      result = await promoter.promoteBestAttemptToReview({
        orgId: ctx.orgId,
        teamId: run.teamId,
        workId: run.workId,
        experimentRunId: id,
        bestAttempt,
        actorMemberId: ctx.actorId,
        actorKind: ctx.actorKind,
        gateId,
        ...(safeNote ? { note: safeNote } : {}),
      });
    } catch (error) {
      await repo.mutate(ctx.orgId, id, ctx.actorId, (current) => {
        if (current.pendingOperation?.kind === 'review' && current.pendingOperation.gateId === gateId) {
          current.pendingOperation = null;
          transition(current, previous);
        }
        return Promise.resolve({ result: undefined });
      });
      throw error;
    }
    await audit(ctx, run, 'review_requested', {
      reviewId: result.reviewId,
      gateId,
      attemptNo: run.bestAttemptNo,
      note: safeNote,
    });
    return result;
  }
  async function resolveHumanReview(
    ctx: ExperimentActor,
    id: string,
    gateId: string,
    decision: 'approve' | 'reject' | 'add_context_rerun',
    reason?: string,
  ) {
    human(ctx);
    const rework = decision === 'add_context_rerun';
    const limits = rework ? await ceiling(ctx.orgId, (await repo.get(ctx.orgId, id)).teamId) : undefined;
    const message = clean(rework ? GuidanceSchema.parse({ guidance: reason }).guidance : (reason ?? null));
    const run = await repo.mutate(ctx.orgId, id, ctx.actorId, (run) => {
      const pending = run.pendingOperation;
      if (run.status !== 'waiting_human_merge' || pending?.kind !== 'review' || pending.gateId !== gateId)
        throw conflict();
      if (pending.requestedBy === ctx.actorId) throw forbidden();
      run.pendingOperation = null;
      if (limits) {
        recheck(run, limits);
        for (const branch of run.activeBranches) branch.guidance = message;
        transition(run, 'running');
        run.stopReason = null;
        return Promise.resolve({ result: run });
      }
      transition(run, decision === 'approve' ? 'completed' : 'paused');
      run.stopReason =
        decision === 'approve' ? 'review_approved' : 'review_rejected' + (message ? ' · ' + message : '');
      return Promise.resolve({ result: run });
    });
    await audit(ctx, run, 'review_resolved', { decision, gateId, reason: message, attemptNo: run.bestAttemptNo });
    return run;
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
    prepareExperiment,
    startExperiment,
    resolveHumanReview,
    recordAttempt,
    injectBranchGuidance,
    sendExperimentCommand,
    promoteToHumanReview,
    summarizeByWorkIds,
  };
}
export type ExperimentService = ReturnType<typeof createExperimentService>;
