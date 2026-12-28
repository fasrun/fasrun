import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { FileStorageService } from '@fasrun/backend-plugin-api';
import type { GithubPrSnapshot } from '@fasrun/plugin-connect-backend';
import { redactNodeText } from '@fasrun/plugin-environment-backend';
import {
  computeDeterministicRiskFloor,
  evaluateAiReviewRiskAdjustment,
  validatePlan,
  createAiReviewStepEntry,
} from '@fasrun/plugin-orchestration-backend';
import type { AiReviewFinding, PlanDocument, StepRunRecord } from '@fasrun/plugin-orchestration-common';
import {
  matchesFasfilePathPattern,
  parseAndValidateFasfile,
  specTaskRows,
  specDraftDirectory,
  sfChangeDir,
} from '@fasrun/plugin-spec-common';

// Older Connect versions return no queue membership. Preserve approval until a
// failing check, closed PR or changed head provides evidence of invalidation.
export function queueOutcome(
  approvedSha: string,
  snapshot: Pick<GithubPrSnapshot, 'commitSha' | 'state' | 'merged' | 'mergeQueued' | 'checks'>,
) {
  if (snapshot.commitSha !== approvedSha) return 'changed';
  if (snapshot.merged) return 'merged';
  if (snapshot.state !== 'open' || !(snapshot.mergeQueued ?? !snapshot.checks.some((c) => c.status === 'failed')))
    return 'dropped';
  return 'waiting';
}

export function mayContinueTask(
  work: { triggerMemberId: string; callMode?: string | null; teamId?: string | null; orgId: string },
  actorId: string,
  roles: readonly { roleCode: string; scopeType: string; scopeRefId: string | null }[],
) {
  if (work.triggerMemberId === actorId) return true;
  if (work.callMode !== 'team_api') return false;
  return roles.some(
    (r) =>
      (r.scopeType === 'organization' &&
        r.scopeRefId === work.orgId &&
        (r.roleCode === 'org_admin' || r.roleCode === 'team_lead')) ||
      (r.roleCode === 'team_lead' && r.scopeType === 'team' && !!work.teamId && r.scopeRefId === work.teamId),
  );
}

export function approvalAssignees(
  triggerMemberId: string,
  policy: { approvers: string[]; soloAdmin: string | undefined },
  taskTriggerMemberId?: unknown,
) {
  const independent = policy.approvers.filter((id) => id !== triggerMemberId && id !== taskTriggerMemberId);
  return independent.length ? independent : policy.soloAdmin ? [policy.soloAdmin] : [];
}

export function requiresPrApproval(
  todo: { kind: string; gateId: string },
  steps: readonly Pick<StepRunRecord, 'status' | 'metadata'>[],
) {
  return (
    todo.kind === 'merge_approval' ||
    (todo.kind === 'spec_review' &&
      steps.some(
        (step) =>
          step.status === 'waiting_gate' &&
          step.metadata['gateKind'] === 'awaiting_spec_pr_merge' &&
          step.metadata['gateId'] === todo.gateId,
      ))
  );
}

export function parseSpecTaskChecklist(tasksMd: string) {
  const rows = specTaskRows(tasksMd);
  const seen = new Set<string>();
  for (const { taskId } of rows) {
    if (seen.has(taskId)) throw new FasrunError(ErrorCodes.CONFLICT, '重复任务编号 ' + taskId);
    seen.add(taskId);
  }
  const remaining = rows.filter((row) => !row.done).map(({ taskId, text }) => ({ taskId, text }));
  return { total: rows.length, completed: rows.length - remaining.length, remaining };
}

export function planTasks(tasks: string, requirements: string, goal: string) {
  const matches = (value: string, re: RegExp) =>
    [...value.matchAll(re)].map((m) => redactNodeText(m[1], 500)).filter(Boolean);
  const list = matches(tasks, /^\s*[-*]\s+\[ \]\s+(T\d+\b[^\n]*)/gm);
  const req = matches(requirements, /^\s*(?:#+\s+|[-*]\s+)?(R-[\w-]+\s+[^\n]+)/gm);
  return [
    ...new Set(list.length ? list : req.length ? req : matches(goal, /^\s*(?:[-*]\s+|\d+[.、]\s*)?(.+)$/gm)),
  ].slice(0, 100);
}
export function executionPlan(workflowVersion: string, tasks: string[], connected: boolean, raw: string): PlanDocument {
  const parsed = parseAndValidateFasfile(raw);
  const policy = parsed.ok ? parsed.document : undefined;
  const defs = [
    ['execute_work', 'agent', 'execution.run', '编码实现并提交至隔离分支'],
    ['check_execution_scope', 'system', 'spec.check_execution_scope', '核对变更范围与仓库检查'],
    ['ai_review', 'agent', 'review.ai_review', 'AI 代码评审'],
    ['open_code_pr', 'system', 'connect.open_code_pr', '推送分支并创建或更新代码 PR'],
    [
      'merge_review_gate',
      'human_gate',
      connected ? 'gate.merge_approval' : 'gate.acceptance',
      connected ? '等待 CI 与人工评审确认' : '人工验收',
    ],
    ['archive_spec', 'system', 'spec.archive', '归档规格与交付记录'],
  ] as const;
  const required = policy?.quality_gates?.['required_checks'];
  return {
    schemaVersion: 1,
    phase: 'execution',
    workflowVersion,
    initialInputs: {},
    metadata: {
      planTasks: tasks,
      titles: Object.fromEntries(defs.map(([id, , , title]) => [id, title])),
      connected,
      requiredChecks: Array.isArray(required) ? required.filter((x) => typeof x === 'string') : [],
      reviewRuleCount: policy?.review_rules.length ?? 0,
    },
    steps: defs.map(([id, kind, catalogKey], index) => ({
      id,
      kind,
      catalogKey,
      catalogVersion: '1.0.0',
      inputs: {},
      outputs: {},
      dependsOn: index ? [defs[index - 1]![0]] : [],
      requiredPermissions: [id === 'execute_work' || id === 'open_code_pr' ? 'work.create' : 'work.view'],
      ...(kind === 'agent' && tasks.length ? { taskRefs: taskKeys(tasks) } : {}),
      ...(kind === 'human_gate'
        ? { gate: { requiredRoles: [connected ? 'independent_reviewer' : 'member'], timeoutSeconds: 86400 } }
        : {}),
    })),
  };
}
function taskKeys(tasks: string[]) {
  return tasks.map((t, i) => /^(T\d+|R-[\w-]+)/.exec(t)?.[0] ?? 'goal-' + (i + 1));
}
const catalog = new Map<string, 'agent' | 'system' | 'human_gate'>([
  ['execution.run', 'agent'],
  ['review.ai_review', 'agent'],
  ['spec.check_execution_scope', 'system'],
  ['connect.open_code_pr', 'system'],
  ['spec.archive', 'system'],
  ['gate.acceptance', 'human_gate'],
  ['gate.merge_approval', 'human_gate'],
]);
export function validateControlFlowPlan(
  plan: PlanDocument,
  tasks: string[],
  permissions: readonly string[],
  remaining: number | undefined,
  connected: boolean,
) {
  const result = validatePlan(plan, {
    grantedPermissions: permissions,
    stepCatalog: {
      getStep(key, version) {
        const kind = catalog.get(key);
        return kind && version === '1.0.0'
          ? {
              kind,
              requiredPermissions: [
                key === 'execution.run' || key === 'connect.open_code_pr' ? 'work.create' : 'work.view',
              ],
            }
          : undefined;
      },
    },
    specTasks: taskKeys(tasks),
    requiredGateRoles: [connected ? 'independent_reviewer' : 'member'],
    budget: {
      remainingCents: remaining ?? Number.MAX_SAFE_INTEGER,
      hardCapCents: remaining ?? Number.MAX_SAFE_INTEGER,
    },
  });
  const issues = [...result.issues];
  if (remaining !== undefined && remaining <= 0)
    issues.push({ category: 'budget', code: 'budget.exhausted', message: '团队 API 硬性预算已耗尽' });
  const details = {
    structure: ['结构', plan.steps.length + ' 步，已核对目录、依赖及无环性'],
    permission: ['权限', '已核对工作授权与 Agent 审批限制'],
    budget: [
      '预算',
      remaining === undefined
        ? '无适用硬限额，按执行时策略复核'
        : '剩余硬限额 ' + (remaining / 100).toFixed(2) + ' USD，派工时复核',
    ],
    spec_coverage: ['规格覆盖', tasks.length + ' 项已确认任务'],
    gate: ['关卡', connected ? '独立评审关卡及超时配置' : '人工验收关卡及超时配置'],
  };
  plan.metadata!['validationChecks'] = Object.entries(details).map(([key, [label, description]]) => {
    const errors = issues.filter((i) => i.category === key);
    return {
      key,
      label,
      passed: errors.length === 0,
      detail: errors.length ? errors.map((i) => i.message).join(' · ') : description,
    };
  });
  return { validationOk: !issues.length, validationIssues: issues.map((i) => ({ ...i })) };
}
export function policyFor(raw: string) {
  const parsed = parseAndValidateFasfile(raw);
  const doc = parsed.ok ? parsed.document : undefined;
  const required = doc?.quality_gates?.['required_checks'];
  const checks = new Set(Array.isArray(required) ? required : []);
  const excluded = [...(doc?.forbidden_paths ?? []), ...(doc?.security_overrides?.excluded_paths ?? [])];
  const risk = [...(doc?.high_risk_paths ?? []), ...(doc?.protected_paths ?? [])];
  return {
    requiredChecks: Array.isArray(required) ? required.filter((x): x is string => typeof x === 'string') : [],
    specFirst:
      doc?.spec_first ??
      (typeof doc?.agent?.['spec_first'] === 'boolean' ? doc.agent['spec_first'] : checks.has('spec-first')),
    commitPolicy: {
      requireDco: checks.has('dco'),
      requireConventionalCommit: checks.has('commitlint'),
      requireChangesetForPackages: checks.has('changesets'),
      ...doc?.commitPolicy,
    },
    specValidate: doc?.spec_validate,
    autoRepair: doc?.autoRepairOnCiFailure === true,
    maxRepairs: doc?.maxCiRepairAttempts ?? 2,
    risk,
    rules: doc?.review_rules ?? [],
    invalid: !!raw && !parsed.ok,
    forbidden: (path: string) => excluded.some((p) => matchesFasfilePathPattern(path, p)),
    highRisk: (path: string) => risk.some((p) => matchesFasfilePathPattern(path, p)),
  };
}
const sha = (value: unknown) => (typeof value === 'string' && /^[a-f0-9]{40}$/.test(value) ? value : '');
export async function collectDelivery(
  payload: Record<string, unknown>,
  storage: FileStorageService,
  branchName: string,
) {
  const baseCommitSha = sha(payload['baseCommitSha']),
    commitSha = sha(payload['commitSha']);
  const files = payload['changedFiles'];
  const valid =
    Array.isArray(files) &&
    files.length <= 2000 &&
    files.every(
      (s): s is string =>
        typeof s === 'string' &&
        s.length <= 1024 &&
        !/[\\\r\n]/.test(s) &&
        s.split('/').every((p) => p && p !== '.' && p !== '..' && p !== '.git'),
    );
  const changedFiles = valid ? files : [];
  const bundle = payload['bundleBase64'];
  let bundleRef: string | undefined;
  if (typeof bundle === 'string' && bundle.length <= 11184812 && baseCommitSha && commitSha) {
    const bytes = Buffer.from(bundle, 'base64');
    const header = bytes.subarray(0, bytes.indexOf('\n\n')).toString().split('\n');
    if (
      bytes.length <= 8388608 &&
      bytes.toString('base64') === bundle &&
      header.length === 3 &&
      header[0] === '# v2 git bundle' &&
      header[1]?.split(' ')[0] === '-' + baseCommitSha &&
      header[2] === commitSha + ' HEAD'
    ) {
      bundleRef = (await storage.putImmutable!(bytes)).key;
    }
  }
  const checks = Array.isArray(payload['checks'])
    ? payload['checks'].slice(0, 100).map((item: { name?: unknown; status?: unknown } | null) => ({
        name: redactNodeText(item?.name, 128),
        status: item?.status === 'passed' ? 'passed' : 'failed',
      }))
    : [];
  const tasks = (payload['specDocuments'] as { tasks?: unknown } | undefined)?.tasks;
  const lines = payload['linesChanged'];
  const linesChanged = typeof lines === 'number' && Number.isSafeInteger(lines) && lines >= 0 ? lines : undefined;
  return {
    checks,
    linesChanged,
    ...(typeof tasks === 'string' && tasks.length <= 65536 ? { tasks: redactNodeText(tasks, 65536) } : {}),
    baseCommitSha,
    commitSha,
    branchName,
    changedFiles,
    diffStat: redactNodeText(payload['diffStat'], 16384),
    commitSubject: redactNodeText(payload['commitSubject'], 512),
    bundleRef,
    bundleTruncated: payload['bundleTruncated'] === true,
    checksPassed: payload['checksPassed'] === true,
    commitCount: Number.isSafeInteger(payload['newCommitCount']) ? Number(payload['newCommitCount']) : 0,
  };
}
export type Delivery = Awaited<ReturnType<typeof collectDelivery>>;
export function checkScope(data: Delivery, raw: string) {
  const policy = policyFor(raw);
  const outside = data.changedFiles.filter(policy.forbidden);
  const passed =
    !policy.invalid &&
    !!data.baseCommitSha &&
    !!data.commitSha &&
    data.baseCommitSha !== data.commitSha &&
    data.commitCount > 0 &&
    data.changedFiles.length > 0 &&
    !outside.length &&
    data.checksPassed &&
    data.checks.every((c) => c.status === 'passed') &&
    !!(data.bundleRef || data.bundleTruncated);
  return {
    passed,
    changedFilesCount: data.changedFiles.length,
    outOfScopeFilesCount: outside.length,
    summary: passed ? '提交、变更范围与仓库检查通过' : '提交证据缺失、变更超出范围或仓库检查未通过',
  };
}
export function cleanFindings(input: unknown) {
  return (
    parseFindings(input) ?? [
      {
        file: '仓库',
        severity: 'blocking',
        message: '未收到有效的 AI 评审报告，请检查执行器版本和输出后重试。',
        line: 0,
        suggestion: '',
        ruleId: '',
      },
    ]
  );
}
export function parseFindings(input: unknown) {
  if (!Array.isArray(input) || input.length > 100) return undefined;
  const result: Array<{
    file: string;
    severity: string;
    message: string;
    line: number;
    suggestion: string;
    ruleId: string;
  }> = [];
  for (const item of input as unknown[]) {
    if (!item || typeof item !== 'object') return undefined;
    const x = item as Record<string, unknown>;
    const severity = x['severity'],
      file = x['file'],
      message = x['message'],
      line = x['line'];
    if (
      typeof file !== 'string' ||
      typeof message !== 'string' ||
      !message.trim() ||
      typeof severity !== 'string' ||
      !['blocking', 'critical', 'info', 'warning'].includes(severity)
    )
      return undefined;
    result.push({
      file: redactNodeText(file, 1024),
      line: typeof line === 'number' && Number.isSafeInteger(line) && line > 0 ? line : 0,
      suggestion: redactNodeText(x['suggestion'], 512),
      severity,
      ruleId: redactNodeText(x['ruleId'], 100),
      message: redactNodeText(message, 256),
    });
  }
  return result;
}
export async function reviewDelivery(
  data: Delivery,
  raw: string,
  report: unknown,
  ctx: { orgId: string; actorId: string; workId: string; requestId: string; repo: string },
) {
  const policy = policyFor(raw);
  const reviewer = createAiReviewStepEntry({
    getReviewer: () => ({
      review({ matchedReviewRules }) {
        const findings: AiReviewFinding[] = [];
        for (const item of cleanFindings(report)) {
          const rule = matchedReviewRules.find((r) => r.id === item.ruleId);
          findings.push({
            ...(Number.isSafeInteger(item.line) && item.line > 0 ? { line: item.line } : {}),
            ...(item.suggestion ? { suggestion: item.suggestion } : {}),
            file: data.changedFiles.includes(item.file) ? item.file : '仓库',
            ...(rule ? { ruleId: rule.id, domain: rule.domain } : {}),
            severity:
              rule?.severity === 'blocking' || ['blocking', 'critical'].includes(item.severity)
                ? 'blocking'
                : item.severity === 'info'
                  ? 'info'
                  : 'warning',
            message: redactNodeText(item.message, 256),
          });
        }
        return Promise.resolve({ findings });
      },
    }),
  });
  const { outputs, metadata } = await reviewer.execute({
    ...ctx,
    stepId: 'ai_review',
    inputs: { repo: ctx.repo, changedFiles: data.changedFiles, reviewRules: policy.rules, diff: data.diffStat },
    inputLabels: {},
  });
  const count = Number(outputs['blockingCount']);
  const findings = outputs['findings'] as AiReviewFinding[];
  const signals = computeDeterministicRiskFloor({ ...riskInputs(data), highRiskPatterns: policy.risk });
  const adjustment = evaluateAiReviewRiskAdjustment(signals.deterministicFloor, { findings });
  const score = adjustment.finalScore;
  return {
    ...metadata,
    reviewKind: 'ai_review',
    countsAsHumanApproval: false,
    event: 'COMMENT',
    findings,
    counts: { blocking: count, warning: adjustment.warningCount, info: adjustment.infoCount },
    comment: String(outputs['markdownBody']),
    aiBlockingIssuesCount: count,
    fasfileReviewRulesApplied: outputs['matchedRuleIds'] as string[],
    aiReviewSummary:
      'AI 评审' +
      (count ? '未通过' : '通过') +
      '（' +
      count +
      ' 阻塞 · ' +
      adjustment.warningCount +
      ' 警告 · ' +
      adjustment.infoCount +
      ' 提示）',
    riskScore: score,
    riskLevel: score >= 60 ? 'high' : score >= 20 ? 'medium' : 'low',
    riskSignals: riskSignals(signals, adjustment.aiDelta),
  };
}
export function riskInputs(data: Delivery) {
  return {
    changedFiles: data.changedFiles,
    linesChanged: data.linesChanged ?? 0,
    coverageDeltaPercent: 0,
    testsAddedOrModified: data.changedFiles.some((f) => /(?:^|[._/])(?:tests?|spec|__tests__)(?:[._/]|$)/i.test(f)),
  };
}
export function riskSignals(s: ReturnType<typeof computeDeterministicRiskFloor>, delta: number) {
  return [
    { name: '变更文件', value: String(s.fileCount), delta: s.fileScore },
    { name: '增删行数', value: String(s.linesChanged), delta: s.lineScore },
    { name: '高风险路径', value: s.matchedHighRiskPaths.join('、') || '未命中', delta: s.highRiskPathScore },
    { name: '测试变更', value: s.missingTestScore ? '未发现' : '已发现', delta: s.missingTestScore },
    { name: 'AI 补充分', value: String(delta), delta },
  ].map((v) => ({ ...v, level: v.delta >= 20 ? 'risk' : v.delta ? 'warn' : 'ok' }));
}
export type Review = Awaited<ReturnType<typeof reviewDelivery>>;
export function pullChecks(pr: GithubPrSnapshot, requiredChecks: string[], triggerAccounts: string[]) {
  const independentReviewers = pr.reviewers
    .filter(
      (r) =>
        r.state === 'APPROVED' &&
        !triggerAccounts.includes(r.login.toLowerCase()) &&
        !triggerAccounts.includes(r.externalId ?? ''),
    )
    .map((r) => r.login);
  const changes =
    pr.reviewDecision === 'CHANGES_REQUESTED' || pr.reviewers.some((r) => r.state === 'CHANGES_REQUESTED');
  const checks = [
    ...pr.checks,
    ...requiredChecks.filter((n) => !pr.checks.some((c) => c.name === n)).map((name) => ({ name, status: 'running' })),
  ];
  return { independentReviewers, changes, checks };
}
export function mergeBlocker(
  pr: Pick<GithubPrSnapshot, 'state' | 'merged' | 'reviewDecision'>,
  { checks, changes, independentReviewers }: ReturnType<typeof pullChecks>,
  soloAdmin: boolean,
) {
  if (!pr.merged && pr.state !== 'open') return 'PR 已关闭或状态异常，请同步 PR 后确认';
  const names = (status: string) =>
    checks
      .filter((c) => c.status === status)
      .map((c) => c.name || '未命名检查')
      .join('、');
  const failed = names('failed');
  if (failed) return '存在失败的 CI 检查：' + failed;
  if (!checks.length || checks.some((c) => c.status !== 'passed'))
    return '需等待所有 CI 检查通过（进行中：' + (names('running') || '暂无检查结果') + '）';
  if (changes) return 'PR 存在未解决的修改请求（CHANGES_REQUESTED），请修复并重新确认';
  if (pr.reviewDecision === 'REVIEW_REQUIRED' && !soloAdmin && !independentReviewers.length)
    return '该仓库开启了 GitHub 分支保护，需先由独立评审人在 GitHub 批准（或在工作台完成 GitHub 授权后一键批准）';
  return null;
}

export function prView(
  pr: GithubPrSnapshot,
  repo: string,
  delivery: Delivery,
  review: Review,
  scope: ReturnType<typeof checkScope>,
  requiredChecks: string[],
  triggerAccounts: string[],
  soloSelfHosting = false,
) {
  const { independentReviewers, changes, checks } = pullChecks(pr, requiredChecks, triggerAccounts);
  const gateBlocker = mergeBlocker(pr, { checks, changes, independentReviewers }, soloSelfHosting);
  const { comment, ...assessment } = review;
  void comment;
  return {
    ...pr,
    ...assessment,
    id: 'pr-' + pr.prNumber,
    kind: 'code',
    order: 1,
    ciSummary: {
      passed: checks.filter((c) => c.status === 'passed').length,
      total: checks.length,
      failed: checks.filter((c) => c.status === 'failed').length,
    },
    repository: repo,
    triggerMemberName: pr.author,
    mergeApprover: '',
    changedFiles: delivery.changedFiles,
    independentReviewers,
    soloSelfHosting,
    gateBlocker,
    externalChecks: checks,
    executionScopeCheck: scope,
    status: pr.merged
      ? 'merged'
      : pr.mergeQueued
        ? 'merge_queued'
        : pr.state !== 'open'
          ? 'closed'
          : changes
            ? 'changes_requested'
            : independentReviewers.length
              ? 'approved'
              : 'pending_review',
    ready: !gateBlocker && scope.passed && review.aiBlockingIssuesCount === 0,
  };
}
export type ReviewPr = ReturnType<typeof prView>;
export function deliveryContext(steps: readonly StepRunRecord[]) {
  const by = (id: string) => steps.find((s) => s.stepId === id);
  const data = by('execute_work')?.metadata['delivery'] as Delivery | undefined;
  const review = by('ai_review')?.metadata['review'] as Review | undefined;
  const pr = by('open_code_pr')?.metadata['pr'] as ReviewPr | undefined;
  return {
    reviewPrs: pr ? [pr] : [],
    deliverySummary: data
      ? {
          branchName: data.branchName,
          commitSha: data.commitSha,
          commitSubject: data.commitSubject,
          diffStat: data.diffStat,
          changedFiles: data.changedFiles,
          prSkippedReason: by('open_code_pr')?.metadata['prSkippedReason'],
          aiReviewSummary: review?.aiReviewSummary,
          aiBlockingIssuesCount: review?.aiBlockingIssuesCount,
          scopePassed: by('check_execution_scope')?.status === 'completed',
          accepted: by('merge_review_gate')?.status === 'completed',
        }
      : undefined,
  };
}

export type RepairTarget = {
  prNumber: number;
  targetBranch: string;
  headSha: string;
  attempt: number;
  taint: 'untrusted';
  diagnostics: string[];
};
export function nextRepair(previous: RepairTarget, maxRepairs: number, reason?: string): RepairTarget | undefined {
  if (previous.attempt >= maxRepairs) return;
  return {
    ...previous,
    attempt: previous.attempt + 1,
    diagnostics: reason ? [redactNodeText(reason, 1200), ...previous.diagnostics].slice(0, 12) : previous.diagnostics,
  };
}

export function repairTarget(
  pr: Pick<GithubPrSnapshot, 'prNumber' | 'headBranch' | 'commitSha' | 'checks' | 'reviewers' | 'reviewComments'>,
  attempt: number,
): RepairTarget {
  const diagnostics = [
    ...pr.checks
      .filter((c) => c.status === 'failed')
      .map((c) => [c.name, 'title' in c ? c.title : '', 'summary' in c ? c.summary : ''].join(' ')),
    ...('reviewComments' in pr ? (pr.reviewComments ?? []) : []).map((c) => c.summary),
    ...pr.reviewers.filter((r) => r.state === 'CHANGES_REQUESTED').map(() => '评审要求修改'),
  ]
    .slice(0, 12)
    .map((v) => redactNodeText(v, 600));
  return {
    prNumber: pr.prNumber,
    targetBranch: pr.headBranch,
    headSha: pr.commitSha,
    attempt,
    taint: 'untrusted',
    diagnostics,
  };
}

export function specDraftMetadata(files: string[], workKey: string, docs?: Record<string, unknown>) {
  const changeDir = specDraftDirectory(files, workKey);
  if (!changeDir || typeof docs?.['requirements'] !== 'string' || !docs['requirements'].trim()) return;
  const specChangeId = sfChangeDir.exec(changeDir)?.[1];
  const tasks = docs['tasks'];
  if (tasks !== undefined && typeof tasks !== 'string') return;
  const specTaskId = tasks?.match(/^- \[ \] (T\d{3})\b/m)?.[1];
  const prefix = 'fasrun/changes/' + changeDir + '/';
  if (specChangeId) {
    if (tasks !== undefined && !specTaskId) return;
    if (files.includes(prefix + 'tasks.md') && !tasks) return;
  } else if (!tasks?.trim() || typeof docs['design'] !== 'string' || !docs['design'].trim()) return;
  return { specChangeDir: changeDir, specChangeId, specTaskId };
}

export function codePrTitle(workKey: string, title: string, draft?: Record<string, unknown>) {
  const change = draft?.['specChangeId'];
  const task = draft?.['specTaskId'];
  const text = redactNodeText(title, 230);
  if (typeof change !== 'string' || !/^SF-\d+$/.test(change)) return workKey + ' ' + text;
  const validTask = typeof task === 'string' && /^T\d{3}$/.test(task) ? task : undefined;
  const prefix = validTask ? change + ' ' + validTask : change;
  let body = text.replace(/^SF-\d+(?:\s+T\d{3})?(?:\s+|$)/, '');
  if (validTask) body = body.replace(new RegExp('^' + validTask + '(?:\\s+|$)'), '');
  return [prefix, body].filter(Boolean).join(' ') + '（' + workKey + '）';
}
