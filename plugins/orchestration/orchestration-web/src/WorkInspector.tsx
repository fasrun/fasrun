import {
  Button,
  Input,
  ExecutionSpinner,
  PenLine,
  Copy,
  AlertTriangle,
  MessageSquare,
  Check,
  Drawer,
  Terminal,
  X,
  overflowTooltip,
  formatDurationChinese,
} from '@fasrun/ui';
import './WorkList.module.css';
import inspector from './Inspector.module.css';
import detail from './InspectorDetail.module.css';
import type { AutopilotRatchetViewProps } from '@fasrun/plugin-workflow-react';
import type { MergeAssessmentDecision } from '@fasrun/plugin-orchestration-common';
import type { WorkCreateOptions, StepExecutor, WorkExecutor } from '@fasrun/plugin-orchestration-common';
import { ExperimentPlan, ControlFlow, PlanSide, workflowTitle, type Flow } from './WorkControlFlow.js';
import { activityLabel, runModel } from './run-model.js';
import type { LogFrame } from './terminal-stream.js';
import { runStatus } from './RunStatus.js';
import {
  ExperimentReview,
  People,
  MergeConditions,
  detailPrStatus,
  ReviewList,
  RepairAction,
  layerNames,
} from './WorkReview.js';
import { cumulativeCost, WorkRuns } from './WorkRuns.js';
import {
  type CopyNotice,
  QuickTicket,
  CopyValue,
  DeliverySummary,
  WorkflowBar,
  LatestExecution,
  previewPrs,
} from './WorkQuickPreview.js';
import { ActivityRecords, DetailActions, SpecContent } from './WorkDetailSections.js';
import { useInterventions, type Intervention } from './RunDetails.js';
import { RunClock, RunHeading, RunBody, displayRunBranch, runElapsed } from './RunInspector.js';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { DetailedWorkModel, GateProgress } from './types.js';
import type { WorkDetailTabKey } from './WorkDetailPage.js';
import { ExternalLinkIcon, useWorkAnswer, type WorkDecision } from './WorkListPanels.js';
import { Badge, rowData, type Row } from './work-list-row.js';
import { gateWorkStatus, relativeTime, specLabel, stepStage } from './work-stages.js';

export interface MachineInfo {
  nodeVersion?: string;
  nodeCode?: string | null;
  machine?: string | undefined;
  machineOwner?: string | undefined;
  ownMachine?: boolean;
}
export function isArchivedWork(status: string | undefined): status is 'completed' | 'cancelled' {
  return status === 'completed' || status === 'cancelled';
}
export const archivedWorkMessage = '已结束的工作已封存，不可编辑';
export interface InspectorContext {
  experiment?: Pick<AutopilotRatchetViewProps, 'run' | 'attempts'> | null;
  experimentReady?: Promise<Pick<InspectorContext, 'experiment' | 'experimentActions' | 'experimentError'>>;
  experimentError?: boolean;
  experimentActions?: Omit<AutopilotRatchetViewProps, 'run' | 'attempts'>;
  openExperimentTodo?: () => void;
  openTrace?: (workId: string, traceId: string) => void;
  teamId?: string | null;
  githubOAuth?: { authorized: boolean; start: () => Promise<void> };
  workStatus?: string;
  progress?: GateProgress;
  triggerMemberName?: string;
  referencedContext?: { referencedSpecs: string[]; referencedGuidelines: string[]; fasfileConstraints: string[] };
  specDirectory?: string;
  taskContinuation?: { taskId: string; summary: string };
  archiveSummary?: string;
  continueTask?: (taskId: string) => void;
  splitTask?: (taskId: string, text: string) => void;
  externalTicketSummary?: string;
  archivedConfiguration?: { workType: string; callMode: string; maxReplans: number };
  conversations?: {
    id: string;
    runId: string;
    actorName?: string;
    question: string;
    answer: string;
    createdAt: string;
    resolvedAt: string | null;
  }[];
  controlFlow?: Flow | null;
  evidenceRunId?: string;
  canReturn?: boolean;
  returnForRepair?: (reason: string) => Promise<void>;
  repairPr?: (override?: StepExecutor, reason?: string) => Promise<void>;
  reviewPr?: () => Promise<void>;
  loadRepairNodes?: (signal: AbortSignal) => Promise<WorkCreateOptions['nodes']>;
  repairing?: boolean;
  repairAttempts?: number;
  prChain?: {
    reviewDecision?: GatePr['reviewDecision'];
    approvalChecks?: { independentReviewers: string[]; checks: { status: string }[] } | null;
    taskId?: string;
    mergeQueuePosition?: number | null;
    checks?: {
      name: string;
      status: string;
      summary?: string;
      title?: string;
      conclusion?: string;
      detailsUrl?: string;
    }[];
    reviewComments?: { summary: string }[];
    stageRole?: string;
    executor?: string;
    modelId?: string;
    modelSource?: string;
    kind: string;
    layerLabel: string;
    order: number;
    prUrl: string;
    prNumber: number;
    title: string;
    headBranch?: string;
    baseBranch?: string;
    dependsOnPrNumber?: number;
    status: string;
    ciSummary?: { passed: number; total: number; failed: number };
    mergedAt?: string;
    generatedByExecutionCode?: string;
    reviewers: { name: string; role: string; status: string }[];
  }[];
  riskAssessment?: {
    decision?: MergeAssessmentDecision;
    reasons?: readonly string[];
    riskScore: number;
    riskLevel: string;
    autoMerged: boolean;
    ruleReleased: boolean;
    threshold: number;
    deterministicFloor: number;
    aiReviewDelta: number;
    autoMergeRule?: { name: string; version: string } | null;
    signals: { name: string; value: string; delta: number; level: string }[];
  } | null;
  aiReview?: {
    reviewModel?: string;
    counts: { blocking: number; warning: number; info: number };
    matchedRules: string[];
    unmatchedRuleHint?: string;
    countsAsHumanApproval: false;
    findings: {
      file: string;
      line?: number;
      message: string;
      ruleId?: string;
      severity: string;
      suggestion?: string;
    }[];
  } | null;
  executionChecks?: {
    executionCode: string;
    total: number;
    passed: number;
    failed: number;
    items: { name: string; status: string; summary: string; kind: string; url?: string; durationMs?: number }[];
  } | null;
  e2eEvidence?: {
    status: string;
    stepCount: number;
    testAccountMask?: string;
    videoRef?: string;
    steps: { title: string; timestamp?: string; index: number; screenshotRef?: string }[];
  } | null;
  mergeConditions?: { text: string; met: boolean; failed?: boolean }[];

  planVersion?: number;
  planTasks?: string[];
  reviewPrs?: DetailedWorkModel['reviewPrs'];
  syncPr?: () => Promise<Pick<InspectorContext, 'reviewPrs'>>;
  deliverySummary?: {
    commitSha: string;
    branchName: string;
    changedFiles: string[];
    diffStat: string;
    prSkippedReason?: string;
    aiReviewSummary?: string;
    aiBlockingIssuesCount?: number;
    scopePassed: boolean;
    accepted: boolean;
  };

  workKey?: string;
  goal?: string | undefined;
  pullRequestsUrl?: string | undefined;
  approvers?: { memberId: string; name: string; role: string }[];
  latestExecutionCode?: string | null;
  queueReason?: string | null;
  availableActions?: Intervention[];
  paused?: boolean;
  canObserve?: boolean;
  steer?: (runId: string, text: string) => Promise<{ messageId: string; sentAt: string; status: 'sent' }>;
  intervene?: (action: Intervention) => Promise<void>;
  loadLogs?: (id: string, signal: AbortSignal) => Promise<LogFrame[]>;
  sourceChat?: { title: string; excerpt: string };
  ticketWriteback?: string;
  externalTicketKey?: string | null;
  externalTicketLabel?: string | null;
  externalTicketProvider?: string | null;
  externalUrl?: string | null;
  planned?: MachineInfo & { branch?: string; auto: boolean; executor: 'auto' | WorkExecutor };
  intakeMs?: number;
  intakeConfirmationMs?: number;
  frontSteps?: { startedAt?: string; finishedAt?: string; catalogKey: string; createdAt: string; updatedAt: string }[];
  auditEvents?: { actorName?: string; runId?: string; id: string; action: string; createdAt: string }[];
  id: string;
  steps: {
    createdAt?: string;
    startedAt?: string;
    finishedAt?: string;
    mergeQueued?: boolean;
    title?: string;
    summary?: string;
    stepKind?: string;
    stepId: string;
    catalogKey: string;
    status: string;
    updatedAt: string;
  }[];
  runs: (MachineInfo & {
    traceId?: string | null;
    queueReason?: string | null;
    model?: string;
    requestedModel?: string | null;
    resolvedModel?: string | null;
    actualModel?: string | null;
    modelTier?: string | null;
    modelRoutingReason?: string | null;
    reasoningEffort?: string | null;
    stageRole?: string;
    modelSource?: string;
    modelId?: string;
    sandboxMode?: string;
    delivery?: { commitSha: string; changedFiles: string[]; diffStat: string };
    executorVersion?: string;
    installedVersion?: string;
    executorKey?: 'claude-code' | 'codex' | 'agy';
    tokens?: number;
    promptTokens?: number;
    completionTokens?: number;
    costCents?: number;
    callMode?: 'team_api' | 'personal_subscription';
    activeElapsedMs?: number;
    canSteer?: boolean;
    instructions?: {
      messageId: string;
      text: string;
      sentAt: string;
      status: 'sent' | 'delivered' | 'acknowledged' | 'applied' | 'deferred';
    }[];
    progress?: {
      planItems: { text: string; status: 'pending' | 'in_progress' | 'completed' }[];
      currentStep: string;
      activeTool: string;
    };
    activity?: {
      state: 'running' | 'running_tool' | 'running_subagent' | 'quiet_warning' | 'stalled' | 'timed_out';
      lastActivity: string;
      quietSeconds: number;
      inFlightTools: string[];
    };
    startedAt?: string | null;
    finishedAt?: string | null;
    id: string;
    status: string;
    branchName: string;
    executionCode?: string;
    attemptNumber: number;
    updatedAt: string;
  })[];
  layers: {
    content?: string;
    prNumber?: number | null;
    approvedAt?: string | null;
    createdAt?: string;
    reviewers?: { memberId?: string; self?: boolean; name: string; approved: boolean }[];
    id: string;
    layer: string;
    version: number;
    status: string;
    prUrl: string | null;
  }[];
}
export type LoadInspector = (id: string, signal: AbortSignal) => Promise<InspectorContext>;
const labels: Record<string, string> = {
  draft: '草案',
  in_review: '评审中',
  changes_requested: '待修改',
  approved: '已确认',
  pending: '待执行',
  waiting_gate: '等待确认',
  skipped: '已跳过',
  blocked: '已阻塞',
};
const tabs = { spec: '规格', plan: '计划', executions: '执行', review: '评审', activity: '活动' };
const keys = Object.keys(tabs) as WorkDetailTabKey[];

export function ExpandIcon({ small = false }: { small?: boolean }) {
  return (
    <svg
      width="13"
      height="13"
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d={small ? 'M3 14h7v7m4-18v7h7m-7 0 7-7M3 21l7-7' : 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7'}
      />
    </svg>
  );
}
function useWaitLabel(createdAt?: string) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!createdAt) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, [createdAt]);
  const minutes = Math.floor((now - Date.parse(createdAt ?? '')) / 60000);
  if (!Number.isFinite(minutes)) return '';
  return (
    '已等待 ' +
    (minutes < 1
      ? '不到 1 分'
      : minutes < 60
        ? minutes + ' 分'
        : Math.floor(minutes / 60) + ' 小时 ' + (minutes % 60) + ' 分')
  );
}

type GatePr = Pick<
  DetailedWorkModel['reviewPrs'][number],
  | 'reviewDecision'
  | 'independentReviewers'
  | 'prUrl'
  | 'soloSelfHosting'
  | 'gateBlocker'
  | 'reviewers'
  | 'approvalHint'
  | 'autoMergeOnExternalApproval'
> & { status: string; externalChecks: readonly { status: string }[] };
function gateState(pr: GatePr, authorized = false) {
  const failed = pr.externalChecks.some((c) => c.status === 'failed');
  const passed = pr.externalChecks.length > 0 && pr.externalChecks.every((c) => c.status === 'passed');
  const changes =
    pr.status === 'changes_requested' ||
    pr.reviewDecision === 'CHANGES_REQUESTED' ||
    pr.reviewers?.some((r) => r.state === 'CHANGES_REQUESTED');
  const required = pr.reviewDecision === 'REVIEW_REQUIRED' && !pr.independentReviewers.length;
  return {
    failed,
    passed,
    changes,
    required,
    blocked:
      (!!pr.gateBlocker && !(required && authorized && pr.gateBlocker.startsWith('该仓库开启了'))) ||
      !passed ||
      changes ||
      pr.status === 'closed' ||
      (required && !authorized && !pr.soloSelfHosting),
  };
}
function MergeChecklist({ pr, oauth }: { pr: GatePr; oauth?: InspectorContext['githubOAuth'] }) {
  const [starting, setStarting] = useState(false);
  const [failedStart, setFailedStart] = useState(false);
  const { failed, passed, changes, required } = gateState(pr);
  const approved = pr.reviewDecision === 'APPROVED' || pr.independentReviewers.length > 0;
  return (
    <div className="wi-gate-checks">
      <div className="wi-line">
        <span data-state={failed ? 'failed' : passed ? 'passed' : 'pending'}>
          CI 检查 · {failed ? '失败' : passed ? '已通过' : pr.externalChecks.length ? '进行中' : '暂无结果'}
        </span>
        <span data-state={changes ? 'failed' : 'passed'}>修改请求 · {changes ? '待解决' : '无'}</span>
        <span data-state={changes ? 'failed' : required ? 'pending' : approved ? 'passed' : 'neutral'}>
          GitHub 评审状态 · {changes ? '要求修改' : required ? '待独立评审' : approved ? '已批准' : '仓库未强制'}
        </span>
      </div>
      {pr.gateBlocker && !pr.gateBlocker.startsWith('该仓库开启了') && <span>{pr.gateBlocker}</span>}
      {pr.approvalHint && <span>{pr.approvalHint}</span>}
      {required && (
        <div className="wi-line">
          {oauth?.authorized ? (
            <span>将以你的 GitHub 身份批准当前提交并发起合并。</span>
          ) : oauth ? (
            <Button
              variant="rimless"
              embedded
              disabled={starting}
              onClick={() => {
                setStarting(true);
                setFailedStart(false);
                void oauth.start().catch(() => {
                  setStarting(false);
                  setFailedStart(true);
                });
              }}
            >
              授权 GitHub 以站内一键批准
            </Button>
          ) : (
            <span>
              需 GitHub 独立评审批准
              {pr.autoMergeOnExternalApproval === false
                ? '（批准后请在工作台确认合并）'
                : '（在 GitHub 批准后将自动合入，无需返回再点）'}
            </span>
          )}
          {failedStart && <span role="alert">无法发起授权，请稍后重试。</span>}
          {/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/.test(pr.prUrl) && (
            <a className="wd-button" href={pr.prUrl + '/files'} target="_blank" rel="noreferrer">
              {oauth ? '去 GitHub 评审 ↗' : '查看 PR 文件变更 ↗'}
            </a>
          )}
        </div>
      )}
      {required && pr.autoMergeOnExternalApproval !== false && (
        <small>仅限已绑定 GitHub 账号的本团队独立审批人，且须通过全部检查。</small>
      )}
    </div>
  );
}
function QuickAnswer({
  decision: d,
  oauth,
  heading,
  waited,
  pr,
}: {
  decision: WorkDecision;
  heading: string;
  waited: string;
  pr?: GatePr | undefined;
  oauth?: InspectorContext['githubOAuth'];
}) {
  const { answer, setAnswer, selected, input, editor, open, submit, confirmation } = useWorkAnswer(d);
  const waiting = d.kind !== 'needs_human';
  return (
    <section className={'wi-card wi-question' + (waiting ? '' : ' wi-error')} aria-busy={d.busy}>
      <div className="wi-line">
        {waiting ? <MessageSquare size={13} /> : <AlertTriangle size={14} />}
        <strong>{heading}</strong>
        {waiting && waited && <span>{waited}</span>}
      </div>
      {pr ? <MergeChecklist pr={pr} oauth={oauth} /> : <p>{d.prompt}</p>}
      <div className="wi-line">
        {d.options.map((o) => (
          <Button
            variant="rimless"
            embedded
            key={o.id}
            disabled={
              d.busy ||
              (!!pr &&
                (o.id === 'approve' || o.id === 'adopt_recommendation') &&
                gateState(pr, oauth?.authorized).blocked)
            }
            onClick={() => (o.requireNote ? open(o.id) : submit(o))}
          >
            {oauth?.authorized &&
            pr &&
            gateState(pr).required &&
            (o.id === 'approve' || o.id === 'adopt_recommendation')
              ? '一键批准并合并'
              : o.label}
          </Button>
        ))}
        {d.custom && (
          <Button
            variant="primary"
            embedded
            className="wi-brand"
            disabled={d.busy}
            aria-expanded={editor === ''}
            onClick={() => open('')}
          >
            <MessageSquare size={13} />
            去回答
          </Button>
        )}
      </div>
      {(editor === '' || selected?.requireNote) && (
        <form
          className="wi-line"
          onSubmit={(e) => {
            e.preventDefault();
            submit(selected);
          }}
        >
          <Input
            ref={input}
            aria-label="自定义回答"
            placeholder={selected ? selected.label + ' · 请补充说明' : '输入具体说明…'}
            value={answer}
            disabled={d.busy}
            onChange={(e) => setAnswer(e.target.value)}
          />
          <Button variant="primary" embedded type="submit" className="wi-brand" disabled={d.busy || !answer.trim()}>
            提交
          </Button>
        </form>
      )}
      {confirmation}
    </section>
  );
}

const stageTabs = ['activity', 'spec', 'spec', 'executions', 'review', 'review', 'review', 'activity'] as const;
function Timeline({
  navigate,
  row,
  context,
  waited,
}: {
  navigate?: ((tab: WorkDetailTabKey) => void) | undefined;
  row: Row;
  context: InspectorContext | undefined;
  waited: string;
}) {
  const durations = new Map<number, number>();
  const steps = [...(context?.frontSteps ?? []), ...(context?.steps.filter((s) => s.status === 'completed') ?? [])];
  let previousEnd = 0;
  for (const step of steps) {
    const end = Date.parse(step.finishedAt ?? step.updatedAt);
    // Legacy steps were pre-created together. Do not count earlier steps again.
    const start = step.startedAt ? Date.parse(step.startedAt) : Math.max(previousEnd, Date.parse(step.createdAt ?? ''));
    const ms = end - start;
    if (Number.isFinite(end)) previousEnd = Math.max(previousEnd, end);
    const stage = stepStage(step.catalogKey);
    if (stage >= 0 && Number.isFinite(ms) && ms >= 0) durations.set(stage, (durations.get(stage) ?? 0) + ms);
  }
  // Some workflows record only an intake confirmation and PR approvals, without step runs.
  if (context?.intakeMs != null) durations.set(0, context.intakeMs);
  if (!durations.has(1) && context?.intakeConfirmationMs != null) durations.set(1, context.intakeConfirmationMs);
  if (!durations.has(2) && context?.layers.length) {
    const starts = context.layers.map((l) => Date.parse(l.createdAt ?? '')).filter(Number.isFinite);
    const ends = context.layers.map((l) => Date.parse(l.approvedAt ?? '')).filter(Number.isFinite);
    const span = Math.max(...ends) - Math.min(...starts);
    if (span >= 0 && Number.isFinite(span)) durations.set(2, span);
  }
  const currentRun = context?.runs[0];
  const latest = currentRun ?? row.work.latestRun;
  const attempt = latest?.attemptNumber;
  const spec =
    context?.prChain?.find((p) => p.kind === 'spec')?.prNumber ??
    context?.layers.find(
      (l) => l.prNumber && !context.prChain?.some((p) => p.kind === 'code' && p.prNumber === l.prNumber),
    )?.prNumber;
  const codePrs = context?.prChain?.filter((p) => p.kind === 'code');
  const reviews = codePrs?.length ? codePrs : row.work.reviewPrs;
  const review = reviews.at(-1)?.prNumber;
  const progress = row.work.progress;
  const auth = row.work.authorizationRecordId;
  const clarification = context?.controlFlow?.steps.filter((s) => stepStage(s.catalogKey) === 1);
  const checks = codePrs?.at(-1)?.ciSummary ?? context?.prChain?.at(-1)?.ciSummary;
  const archivePr = context?.prChain?.find((pr) => pr.kind === 'archive');
  const pills = [
    auth?.startsWith('auth_') ? auth.slice(0, 9) : auth,
    clarification?.length && clarification.every((s) => s.status === 'skipped')
      ? '已跳过'
      : context?.intakeConfirmationMs != null
        ? '已确认'
        : undefined,
    spec && 'PR #' + spec,
    latest?.executionCode,
    progress?.checks
      ? 'CI ' + progress.passedChecks + '/' + progress.checks
      : checks?.total
        ? 'CI ' + checks.passed + '/' + checks.total
        : undefined,
    review && 'PR #' + review,
    reviews.length > 0 && reviews.every((p) => p.status === 'merged') ? '已合入' : undefined,
    archivePr
      ? '归档 PR #' +
        archivePr.prNumber +
        (archivePr.status === 'merged' ? ' 已合入' : archivePr.status === 'closed' ? ' 已关闭' : ' 待合入')
      : row.work.status === 'completed'
        ? '已封存'
        : undefined,
  ];
  const execution = context?.runs.find(
    (r) => !r.stageRole || r.stageRole === 'code_execute' || r.stageRole === 'ci_repair',
  );
  const elapsed = runElapsed(execution, Date.now());
  if (!durations.has(3) && elapsed != null) durations.set(3, elapsed);
  const position =
    context?.progress?.mergeQueuePosition ??
    context?.prChain?.find((p) => p.status === 'merge_queued')?.mergeQueuePosition ??
    row.work.reviewPrs.find((p) => p.status === 'merge_queued')?.mergeQueuePosition ??
    progress?.mergeQueuePosition;
  const waitingLabels: Partial<Record<DetailedWorkModel['status'], string>> = {
    task_pending: '任务待续',
    waiting_input: '待回答',
    spec_review: '待规格审批',
    pending_merge: '待合并审批',
    pending_acceptance: '待验收',
    pending_review: '待评审',
    paused: '已暂停',
  };
  return (
    <section className="wi-card wi-progress">
      <h3>
        阶段进度<span>{row.number}</span>
      </h3>
      <ol>
        {row.stages.map(({ name, status: workStatus }, i) => {
          // A cancelled attempt may leave the workflow step marked as failed.
          const status =
            i === 3 && workStatus === 'failed' && latest?.status === 'cancelled' ? 'cancelled' : workStatus;
          const meta = runStatus(status);
          const label = meta?.label ?? labels[status] ?? status;
          const ms = durations.get(i);
          const queued = status === 'running' && row.work.status === 'merge_queued';
          const text = queued
            ? '合并队列中' +
              (position && Number.isInteger(position) && position > 0 ? ' · 队列第 ' + position + ' 位' : '')
            : (status === 'failed' || status === 'cancelled') && i === 3 && attempt
              ? '第 ' + attempt + ' 次执行' + label
              : status === 'failed' && i === 4 && row.work.progress?.failedChecks
                ? row.check.replace('× ', '')
                : status === 'completed'
                  ? formatDurationChinese(ms ?? 0)
                  : status === 'pending'
                    ? '—'
                    : status === 'waiting'
                      ? [waitingLabels[row.work.status] ?? '需人工处理', waited].filter(Boolean).join(' · ')
                      : label;
          const marker =
            status === 'running' || status === 'preparing' ? (
              <ExecutionSpinner className="wi-stage-spinner" size={20} />
            ) : (
              <i aria-hidden="true">
                {status === 'completed' ? (
                  <Check size={navigate ? 13 : 14} />
                ) : navigate ? (
                  i + 1
                ) : status === 'failed' ? (
                  <X size={14} />
                ) : meta ? (
                  <meta.Icon size={status === 'cancelled' || status === 'queued' ? 22 : 13} />
                ) : status === 'waiting' && row.work.status === 'waiting_input' ? (
                  <MessageSquare size={12} />
                ) : (
                  i + 1
                )}
              </i>
            );
          if (navigate) {
            const pill =
              status === 'waiting' && row.work.status === 'waiting_input' ? '待回答' : status !== 'pending' && pills[i];
            return (
              <li key={name} data-state={status} data-queued={queued || undefined}>
                <Button variant="rimless" embedded type="button" onClick={() => navigate(stageTabs[i] ?? 'spec')}>
                  {marker}
                  <b>{name}</b>
                  {pill && (
                    <span className="wi-pill" title={i === 0 && auth ? auth : String(pill)}>
                      {pill}
                    </span>
                  )}
                  <small>{status === 'running' && !queued ? '进行中' : text}</small>
                </Button>
              </li>
            );
          }
          return (
            <li key={name} data-state={status} data-queued={queued || undefined}>
              {marker}
              <div>
                <b>{name}</b>
                <small>{text} </small>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
const planTitles = new Map([
  ['execution.run', '执行工作任务'],
  ['gate.spec_review', '评审并确认规格'],
  ['orchestration.triage_confidence', '澄清需求并确定规格层级'],
  ['spec.draft', '起草规格'],
  ['spec.validate', '校验规格'],
]);
export function WorkPlan({
  work,
  context,
  openRun,
}: {
  openRun?: (id: string) => void;
  work: DetailedWorkModel;
  context: InspectorContext;
}) {
  if (context.controlFlow) return <ControlFlow openRun={openRun} flow={context.controlFlow} context={context} />;
  const steps = context.steps.length
    ? context.steps.map((step) => ({
        ...step,
        name:
          step.title ??
          work.planSteps.find((item) => item.stepId === step.stepId)?.name ??
          planTitles.get(step.catalogKey) ??
          step.catalogKey,
      }))
    : work.planSteps;
  const stateLabels: Record<string, string> = {
    completed: '已完成',
    running: '进行中',
    pending: '待开始',
    waiting: '等待中',
  };
  return (
    <section className="wi-card wi-plan">
      <h3>{context.planVersion ? '执行计划 v' + context.planVersion : '实施计划与拆解'}</h3>
      {context.planTasks?.length ? (
        <div>
          <strong>规格任务</strong>
          {context.planTasks.map((t) => (
            <p key={t}>{t}</p>
          ))}
        </div>
      ) : null}
      <p>{context.goal?.trim() || work.title}</p>
      {steps.length ? (
        <ol>
          {steps.map(({ stepId, name, status }, index) => (
            <li key={stepId}>
              <span>
                {index + 1}. {name}
                {context.steps[index]?.stepKind && (
                  <small className="wi-status">
                    {{ system: '系统', agent: 'Agent', human_gate: '人工关卡' }[context.steps[index].stepKind]}
                  </small>
                )}
                {context.steps[index]?.startedAt && (
                  <small>
                    {' '}
                    ·{' '}
                    {Math.max(
                      0,
                      Math.round(
                        ((status === 'running' ? Date.now() : Date.parse(context.steps[index].updatedAt)) -
                          Date.parse(context.steps[index].startedAt)) /
                          1000,
                      ),
                    )}{' '}
                    秒
                  </small>
                )}
                {context.steps[index]?.summary && (
                  <div>
                    <small>{context.steps[index].summary}</small>
                  </div>
                )}
              </span>
              <span className="wi-run-status" data-state={status}>
                {status === 'running' && <ExecutionSpinner />}
                {stateLabels[status] ?? labels[status] ?? runStatus(status)?.label ?? status}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <small>暂无计划记录</small>
      )}
    </section>
  );
}

export function WorkInspector({
  work: inputWork,
  notify,
  loadContext,
  initialTab = 'spec',
  initialRunId,
  startFull = true,
  editRevision,
  onOpenTraces,
  onOpenMergeRules,
  onInspectDetail,
  onEditWork,
  onCopyWork,
  close,
  decision,
  todos,
  canViewCost = false,
}: {
  work: DetailedWorkModel;
  notify?: CopyNotice | undefined;
  loadContext: LoadInspector;
  initialTab?: WorkDetailTabKey;
  initialRunId?: string | undefined;
  startFull?: boolean;
  onCopyWork?: ((id: string) => void) | undefined;
  onEditWork?: ((id: string) => void) | undefined;
  onOpenTraces?: ((workId: string, traceId?: string | null) => void) | undefined;
  onOpenMergeRules?: (() => void) | undefined;
  onInspectDetail?: ((id: string, tab: WorkDetailTabKey, runId?: string) => () => void) | undefined;
  editRevision?: number | undefined;
  close: () => void;
  decision: WorkDecision | undefined;
  todos: (() => void) | undefined;
  canViewCost?: boolean;
}) {
  const [loaded, setContext] = useState<InspectorContext>();
  const context = useMemo(
    () => (loaded?.id === inputWork.id ? (onOpenTraces ? { ...loaded, openTrace: onOpenTraces } : loaded) : undefined),
    [inputWork.id, loaded, onOpenTraces],
  );
  const ticket =
    context?.externalTicketKey || context?.externalTicketLabel || context?.externalUrl ? context : inputWork;
  const githubKey =
    ticket.externalTicketProvider === 'github'
      ? ticket.externalTicketKey?.match(/^([\w.-]+\/[\w.-]+)#(\d+)$/)
      : undefined;
  const externalUrl =
    ticket.externalUrl ??
    (ticket.externalTicketKey === inputWork.externalTicketKey ? inputWork.externalUrl : null) ??
    (githubKey ? 'https://github.com/' + githubKey[1] + '/issues/' + githubKey[2] : null);
  const issue = externalUrl?.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)\/?(?:[?#].*)?$/i);
  const reviewPrs = context?.reviewPrs ?? inputWork.reviewPrs;
  const queuedPr = context?.prChain?.find((pr) => pr.status === 'merge_queued');
  const gate = context?.progress ?? inputWork.progress;
  const queued = gate?.mergeQueued || queuedPr || reviewPrs.some((pr) => pr.status === 'merge_queued');
  const triggerName = [context?.triggerMemberName, inputWork.triggerMemberName]
    .map((n) => n?.trim())
    .find((n) => n && n !== '—');
  const work: DetailedWorkModel = {
    ...inputWork,
    ...(queued && (queuedPr?.kind === 'spec' || gate?.gateKind === 'spec_review') ? { phase: 'front' } : {}),
    ...(inputWork.progress && gate ? { progress: { ...inputWork.progress, ...gate } } : {}),
    triggerMemberName: triggerName ?? '触发人',
    externalUrl,
    externalTicketKey: ticket.externalTicketKey || (issue ? issue[1] + '#' + issue[2] : null),
    externalTicketLabel: ticket.externalTicketLabel ?? null,
    externalTicketProvider: ticket.externalTicketProvider ?? null,
    status: isArchivedWork(context?.workStatus)
      ? context.workStatus
      : isArchivedWork(inputWork.status) || inputWork.status === 'paused'
        ? inputWork.status
        : queued
          ? 'merge_queued'
          : gate?.nextTaskId
            ? 'task_pending'
            : (gateWorkStatus(gate?.gateKind) ?? inputWork.status),
    key: context?.workKey ?? inputWork.key,
    reviewPrs,
  };
  const archived = isArchivedWork(work.status);
  const [page, setPage] = useState(false);
  const [full, setFull] = useState(startFull || !!initialRunId);
  const [runId, setRunId] = useState(initialRunId ?? (initialTab === 'executions' ? 'latest' : ''));
  const openRun = (id: string) => {
    setFull(true);
    setTab('executions');
    setRunId(id);
  };
  const returnTo = (key: WorkDetailTabKey) => {
    setTab(key);
    setRunId('');
  };
  const [tab, setTab] = useState<WorkDetailTabKey>(initialRunId ? 'executions' : initialTab);
  const effectiveRunId =
    runId === 'latest' && (context?.experiment || work.autopilotSummary || context?.experimentError) ? '' : runId;
  const selectedRun = effectiveRunId === 'latest' ? context?.runs[0]?.id : effectiveRunId;
  useEffect(() => {
    if (full) return onInspectDetail?.(work.id, tab, selectedRun || undefined);
  }, [full, work.id, tab, selectedRun, onInspectDetail]);

  const prefix = useId();
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
  }, [full, tab, work.id, runId]);
  // When changing views the initiating control may be hidden or unmounted.
  useEffect(() => {
    const panel = (scroll.current ?? document.getElementById(prefix + 'panel'))?.closest<HTMLElement>('[role=dialog]');
    if (panel && (!panel.contains(document.activeElement) || document.activeElement?.closest('[hidden]'))) {
      panel.focus({ preventScroll: true });
    }
  }, [full, runId, tab, prefix]);
  const [failed, setFailed] = useState(false);
  const [revision, retry] = useState(0);
  const loading = useRef(false);
  useEffect(() => {
    loading.current = true;
    const controller = new AbortController();
    setFailed(false);
    void loadContext(work.id, controller.signal)
      .then((r) => {
        if (r?.id !== work.id || !Array.isArray(r.steps) || !Array.isArray(r.layers) || !Array.isArray(r.runs))
          throw Error();
        if (controller.signal.aborted) return;
        setContext((old) =>
          r.experimentReady && old?.id === work.id
            ? {
                ...r,
                ...(old.experiment ? { experiment: old.experiment } : {}),
                ...(old.experimentError ? { experimentError: true } : {}),
                ...(old.experimentActions ? { experimentActions: old.experimentActions } : {}),
              }
            : r,
        );
        return r.experimentReady?.then((extra) => {
          if (!controller.signal.aborted) setContext({ ...r, ...extra });
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) loading.current = false;
      });
    return () => controller.abort();
  }, [work.id, work.updatedAt, loadContext, revision, editRevision]);
  useEffect(() => {
    if (isArchivedWork(work.status)) return;
    const timer = setInterval(() => {
      if (!document.hidden && !loading.current) retry((n) => n + 1);
    }, 5000);
    return () => clearInterval(timer);
  }, [work.status]);

  const row = rowData(work, undefined, canViewCost);
  const runList = full && tab === 'executions';
  const showSide =
    !full || (tab === 'plan' && !!context?.controlFlow) || tab === 'spec' || tab === 'activity' || tab === 'review';
  const cost = cumulativeCost(work, context?.runs ?? [], row.cost, canViewCost, full);

  const layers = ['requirements', 'design', 'tasks'].flatMap((kind) =>
    (context?.layers ?? [])
      .filter((l) => l.layer === kind)
      .sort((a, b) => b.version - a.version)
      .slice(0, 1),
  );
  const pendingLayer =
    queued && (queuedPr?.kind === 'spec' || gate?.gateKind === 'spec_review' || inputWork.phase === 'front')
      ? undefined
      : layers.find((l) => l.status === 'in_review' || l.status === 'changes_requested');
  const latest = context?.runs[0];
  const run = runId === 'latest' ? latest : context?.runs.find((r) => r.id === runId);
  const runProps = { run, work, canViewCost, planned: context?.planned, loading: !context && !failed, failed };
  const inRun = !!effectiveRunId;
  const answeringRun = run && run === latest && run.status === 'waiting_input';
  const waitingRun = latest?.status === 'waiting_input';
  const awaitingIntake = !latest && work.phase === 'front' && work.status === 'waiting_input';
  const runDecision =
    (context && (answeringRun || awaitingIntake) && decision?.kind === 'waiting_input') ||
    (run && run === latest && work.phase === 'execution' && decision?.kind === 'needs_human')
      ? decision
      : undefined;
  const reply = () => {
    returnTo('spec');
    requestAnimationFrame(() => {
      const card = scroll.current?.querySelector<HTMLElement>('.wi-question');
      if (!card) return;
      card.scrollIntoView?.({ block: 'nearest' });
      const custom = card.querySelector<HTMLButtonElement>('button[aria-expanded]');
      if (custom?.getAttribute('aria-expanded') === 'false') custom.click();
      else (card.querySelector('input') ?? card.querySelector('button'))?.focus();
    });
  };
  function answerQuestion() {
    if (!waitingRun) {
      reply();
      return;
    }
    openRun('latest');
    requestAnimationFrame(() => {
      const panel = document.getElementById(prefix + 'panel');
      panel?.querySelector<HTMLButtonElement>('.wr-toolbar .wr-dialog')?.click();
      requestAnimationFrame(() =>
        panel?.querySelector<HTMLElement>('.wr-question button, .wr-compose input:not(:disabled)')?.focus(),
      );
    });
  }
  const specPr =
    layers.find(
      (l) =>
        l.prUrl?.startsWith('https://') &&
        !context?.prChain?.some((p) => p.kind === 'code' && p.prNumber === l.prNumber),
    ) ??
    context?.prChain?.find((pr) => pr.kind === 'spec' && pr.prUrl.startsWith('https://')) ??
    work.specPrs?.find((pr) => pr.prUrl.startsWith('https://'));
  const directories = new Set(
    context?.deliverySummary?.changedFiles.flatMap(
      (file) => file.match(/^fasrun\/changes\/[\w.-]+(?=\/(?:requirements|design|tasks)\.md$)/)?.[0] ?? [],
    ),
  );
  const specDirectory = context?.specDirectory ?? (directories.size === 1 ? [...directories][0] : undefined);
  const diff = specPr?.prUrl
    ?.match(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+\/?$/)?.[0]
    .replace(/\/?$/, '/files');
  const specState = context?.prChain?.find(
    (pr) => pr.prNumber === specPr?.prNumber && pr.prUrl === specPr?.prUrl,
  )?.status;
  const sourcePreview = context?.sourceChat ? (
    <div>
      <strong>来源对话 · {context.sourceChat.title}</strong>
      <p className={inspector['excerpt']}>{context.sourceChat.excerpt}</p>
    </div>
  ) : context?.externalTicketSummary || context?.ticketWriteback ? (
    <div>
      {context.externalTicketSummary && <p>{context.externalTicketSummary}</p>}
      {context.ticketWriteback && <p>{context.ticketWriteback}</p>}
    </div>
  ) : null;
  const ref = work.launch?.reference;
  const source = ref
    ? ({ ticket: '工单', schedule: '定时', chat: '对话', webhook: 'Webhook' }[ref.kind] ?? '来源') + ' ' + ref.id
    : work.externalTicketKey
      ? '工单 ' + work.externalTicketKey
      : work.sourceChannel;
  const deliveries = context ? previewPrs({ work, context, layers }) : [];
  const counts = {
    spec: layers.length,
    plan: context?.controlFlow?.versionNumber
      ? 'v' + context.controlFlow.versionNumber
      : context?.planVersion
        ? 'v' + context.planVersion
        : undefined,
    executions: context?.runs.length,
    review: context ? deliveries.length : work.reviewPrs.length,
    activity:
      (context?.auditEvents?.length ?? 0) +
      (context?.steps.length ?? 0) +
      (context?.runs.length ?? 0) +
      (context?.layers.length ?? 0) +
      (context?.conversations?.length ?? 0),
  };
  const template = context?.controlFlow?.processTemplate;
  const workflowName = workflowTitle(template);
  const snapshot = context?.archivedConfiguration;
  const trace = context?.canObserve ? (inRun ? run?.traceId : (latest?.traceId ?? work.latestTraceId)) : undefined;
  const branch = latest?.branchName || context?.planned?.branch || work.launch?.branch;
  const running = context?.runs.find((r) => r.status === 'running' && !r.finishedAt);
  const timestamp = Date.now();
  const durations = context?.runs.map((r) => runElapsed(r, timestamp)).filter((ms) => ms != null) ?? [];
  const elapsed =
    work.activeDurationMs > 0
      ? work.activeDurationMs
      : durations.length
        ? durations.reduce((sum, ms) => sum + ms, 0)
        : undefined;
  const provider = work.externalTicketProvider;
  const channel = provider
    ? (
        { github: 'GitHub Issue', jira: 'Jira', feishu: '飞书', gitlab: 'GitLab', gitee: 'Gitee' } as Record<
          string,
          string
        >
      )[provider]
    : undefined;
  const flowSource = context?.controlFlow?.source;
  const origin = flowSource
    ? ({ planner: '规划器生成', workflow: '工作流模板', cache: '复用缓存' } as Record<string, string>)[flowSource]
    : undefined;
  const meta = [
    ['负责人', triggerName ? triggerName + ' · 触发人' : '触发人'],
    ['仓库', [work.repository, context?.planned?.branch ?? work.launch?.branch].filter(Boolean).join(' @ ')],
    ...(full
      ? [
          ['工作流', workflowName],
          ['来源', channel || work.sourceChannel || source],
        ]
      : []),
    ['当前阶段', row.stage],
    ...(activityLabel(running ?? latest) ? [['执行动态', activityLabel(running ?? latest)]] : []),
    ...(full ? [['累计耗时', elapsed == null ? '—' : formatDurationChinese(elapsed)]] : []),
    ['累计用量 / 成本', cost.text],
  ];
  const expand = (key: WorkDetailTabKey) => {
    returnTo(key);
    setFull(true);
  };
  const toggle = () => {
    setPage(false);
    setRunId('');
    setFull(!full);
  };
  const workAction = (
    <>
      {onOpenTraces && (
        <Button
          variant="rimless"
          embedded
          type="button"
          onClick={() => onOpenTraces(work.id, ...(trace ? [trace] : []))}
        >
          查看完整执行链路（Trace）↗
        </Button>
      )}
      {archived && onCopyWork && (
        <Button
          variant="rimless"
          embedded
          className={full ? 'wi-brand' : undefined}
          type="button"
          data-testid="copy-work-btn"
          onClick={() => onCopyWork(work.id)}
        >
          {full && <Copy size={13} />}
          复制并新建工作
        </Button>
      )}
      {!archived && onEditWork && (
        <Button
          variant="rimless"
          embedded
          type="button"
          data-testid="edit-work-btn"
          aria-haspopup="dialog"
          onClick={() => onEditWork(work.id)}
        >
          {full && <PenLine size={13} />}
          编辑工作
        </Button>
      )}
    </>
  );
  const title = (
    <div className="wi-line wi-title">
      {full && <CopyValue text={work.key} label="工作编号" notify={notify} />}
      <h2 ref={overflowTooltip}>{work.title}</h2>
      {full && (
        <>
          <Badge work={work} showIcon />
          {work.externalTicketKey || work.externalTicketLabel ? (
            <QuickTicket work={work} />
          ) : (
            context && <span className="wi-ticket">{ref?.kind === 'ticket' ? '已关联工单' : '暂无关联工单'}</span>
          )}
        </>
      )}
    </div>
  );
  const { edit, buttons, feedback } = useInterventions({ context, refresh: () => retry((n) => n + 1) });
  const waited = useWaitLabel(decision?.createdAt);
  const timeline = <Timeline navigate={full ? undefined : expand} row={row} context={context} waited={waited} />;
  const lastAttempt = latest ?? work.latestRun;
  const attempt = lastAttempt?.attemptNumber;
  const subject =
    work.phase === 'execution' && attempt ? (latest?.executionCode ?? '执行 #' + attempt) : row.stage.split(' · ')[0];
  const failedCi = work.progress?.failedChecks || (!archived && context?.prChain?.at(-1)?.ciSummary?.failed);
  const failure = failedCi
    ? (full ? '检查阶段 ' : '最近检查失败 · ') + failedCi + ' 项未通过'
    : lastAttempt?.status === 'cancelled'
      ? '最近一次执行已取消'
      : work.lastExecutionFailed
        ? '最近一次执行失败'
        : '';
  const reviewDecision = decision && ['merge_approval', 'code_review', 'acceptance'].includes(decision.kind);
  const intervention = decision?.kind === 'waiting_input' || decision?.kind === 'needs_human';
  const specGate =
    decision?.kind === 'spec_review' && context?.githubOAuth
      ? context.prChain?.find(
          (p) => p.kind === 'spec' && p.reviewDecision === 'REVIEW_REQUIRED' && p.status === 'pending_review',
        )
      : undefined;
  const gatePr: GatePr | undefined =
    specGate && !queued && !archived
      ? {
          prUrl: specGate.prUrl,
          status: specGate.status,
          reviewDecision: 'REVIEW_REQUIRED',
          independentReviewers:
            specGate.approvalChecks?.independentReviewers ??
            specGate.reviewers.filter((r) => r.status === '已批准').map((r) => r.name),
          externalChecks: specGate.approvalChecks?.checks ?? specGate.checks ?? [],
          autoMergeOnExternalApproval: false,
        }
      : !queued &&
          !archived &&
          (decision?.kind === 'merge_approval' || (!decision && gate?.gateKind === 'merge_approval'))
        ? reviewPrs.find((p) => p.status !== 'merged' && p.status !== 'merge_queued')
        : undefined;
  const action = archived ? null : decision ? (
    <QuickAnswer
      key={decision.id}
      pr={gatePr}
      oauth={context?.githubOAuth}
      decision={decision}
      heading={
        {
          waiting_input: subject + ' 在等你回答',
          needs_human: failure || '需要人工干预',
          spec_review: '规格审批',
          acceptance: '工作验收',
          merge_approval: '合并审批',
          code_review: '代码评审',
        }[decision.kind]
      }
      waited={waited}
    />
  ) : gatePr ? (
    <section className="wi-card wi-question">
      <strong>合并确认</strong>
      <MergeChecklist pr={gatePr} />
    </section>
  ) : todos ? (
    <Button variant="rimless" embedded onClick={todos}>
      前往待我处理
    </Button>
  ) : null;
  return (
    <Drawer
      mask
      footer={null}
      title={inRun ? '执行详情' : full ? '工作详情' : '工作快览'}
      size={full ? 'detail' : 'preview'}
      layout="panel"
      customHeader
      onClose={close}
      heading={
        <div
          className={['wi wi-heading', inspector['inspector'], detail['detail']].join(' ')}
          data-full={full}
          data-page={page}
        >
          {page && (
            <div className="wd-crumb">
              <Button variant="rimless" embedded type="button" onClick={close}>
                我的工作
              </Button>{' '}
              / <code>{work.key}</code>
            </div>
          )}
          <div className="wi-line wi-top">
            {full ? (
              title
            ) : (
              <div className="wi-ident">
                <div className="wi-line">
                  <CopyValue text={work.key} label="工作编号" notify={notify} />
                  <Badge work={work} showIcon />
                </div>
                <QuickTicket work={work} />
              </div>
            )}
            <div className="wi-line wi-actions fr-drawer-actions">
              {full ? (
                <>
                  {(awaitingIntake || waitingRun) && decision?.kind === 'waiting_input' && (
                    <Button variant="primary" embedded className="wi-brand" onClick={answerQuestion}>
                      <MessageSquare size={13} />
                      回答提问
                    </Button>
                  )}
                  {workAction}
                  <DetailActions
                    controls={
                      <>
                        {!archived && !inRun && buttons}
                        <Button
                          variant="rimless"
                          embedded
                          type="button"
                          className="wi-shrink"
                          onClick={() => setPage(!page)}
                        >
                          <ExpandIcon small={page} /> {page ? '收起为右侧抽屉' : '展开为独立详情页'}
                        </Button>
                      </>
                    }
                    trace={trace || undefined}
                  />
                  <Button variant="rimless" embedded type="button" className="wi-preview" onClick={toggle}>
                    快捷预览
                    <ExpandIcon small />
                  </Button>
                </>
              ) : (
                <Button
                  variant="rimless"
                  embedded
                  className="wi-expand"
                  data-testid="open-full-work-detail-btn"
                  onClick={toggle}
                >
                  完整详情 <ExpandIcon />
                </Button>
              )}
            </div>
          </div>
          {!full && title}
          <dl>
            {meta.map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd title={name?.includes('成本') ? cost.title : value}>
                  {name === '累计耗时' && running && !archived ? (
                    <RunClock
                      run={running}
                      compact
                      offset={durations.reduce((a, b) => a + b, 0) - (runElapsed(running, timestamp) ?? 0)}
                    />
                  ) : (
                    value
                  )}
                  {name === '工作流' && template && origin && <small className="wd-origin">{origin}</small>}
                </dd>
              </div>
            ))}
          </dl>
          {!full && <WorkflowBar context={context} />}
          {full &&
            !archived &&
            ((decision?.kind === 'waiting_input' && (awaitingIntake || waitingRun || action)) ||
              decision?.kind === 'needs_human' ||
              reviewDecision ||
              failedCi ||
              pendingLayer) && (
              <div className="wd-banner wi-line" data-danger={!!failedCi && decision?.kind !== 'waiting_input'}>
                {decision?.kind === 'waiting_input' ? (
                  <>
                    <MessageSquare size={14} />
                    <span>
                      <b>Agent 提问待回答</b> · {decision.prompt}
                    </span>
                    <Button variant="rimless" embedded className="wi-right" onClick={answerQuestion}>
                      立即回答提问
                    </Button>
                  </>
                ) : (
                  <>
                    <AlertTriangle size={14} />
                    <span>
                      <b>待决定</b> · {!failedCi && !pendingLayer && (gatePr ? '合并确认' : decision?.prompt)}
                      {failedCi ? 'CI 检查失败（' + failedCi + ' 项）' : ''}
                      {failedCi && pendingLayer ? ' · ' : ''}
                      {pendingLayer &&
                        layerNames[pendingLayer.layer] +
                          '层规格 v' +
                          pendingLayer.version +
                          (pendingLayer.status === 'changes_requested' ? ' 待修改' : ' 等待确认')}
                    </span>
                    <div className="wi-right wi-line">
                      {context && tab !== 'review' && !!failedCi && (
                        <RepairAction context={context} onRefresh={() => retry((n) => n + 1)} />
                      )}
                      {decision?.kind === 'needs_human' ? (
                        <Button variant="rimless" embedded onClick={reply}>
                          处理干预
                        </Button>
                      ) : decision?.kind === 'spec_review' || (pendingLayer && !reviewDecision && !failedCi) ? (
                        <Button variant="rimless" embedded onClick={reply}>
                          查看规格
                        </Button>
                      ) : (
                        <Button variant="rimless" embedded onClick={() => returnTo('review')}>
                          前往评审
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          {full && (
            <div className="wd-tabs" data-fasrun-page-tabs="" role="tablist" aria-label="工作详情">
              {keys.map((key, i) => (
                <Button
                  variant="rimless"
                  embedded
                  key={key}
                  role="tab"
                  id={prefix + key}
                  aria-selected={tab === key}
                  aria-controls={tab === key ? prefix + 'panel' : undefined}
                  tabIndex={tab === key ? 0 : -1}
                  onClick={() => returnTo(key)}
                  onKeyDown={(e) => {
                    const next = (
                      {
                        ArrowRight: (i + 1) % keys.length,
                        ArrowLeft: (i + keys.length - 1) % keys.length,
                        Home: 0,
                        End: keys.length - 1,
                      } as Record<string, number>
                    )[e.key];
                    if (next !== undefined) {
                      e.preventDefault();
                      returnTo(keys[next]!);
                      document.getElementById(prefix + keys[next])?.focus();
                    }
                  }}
                >
                  {tabs[key]}
                  {counts[key] !== undefined && context && <span>{counts[key]}</span>}
                </Button>
              ))}
            </div>
          )}
        </div>
      }
    >
      {full && !archived && !inRun && feedback}
      {inRun && (
        <RunBody
          key={JSON.stringify([work.id, run?.id, runDecision?.id])}
          {...runProps}
          heading={
            <RunHeading
              controls={!archived && run && run === latest && context?.intervene ? edit : null}
              context={context}
              {...runProps}
              list={() => returnTo('executions')}
            />
          }
          panelId={prefix + 'panel'}
          labelledBy={prefix + tab}
          context={context}
          decision={runDecision}
          fallback={answeringRun && !runDecision ? <small>等待有权限的成员回答</small> : null}
          error={
            failed ? (
              <div role="alert">
                执行记录加载失败{' '}
                <Button variant="rimless" embedded onClick={() => retry((n) => n + 1)}>
                  重试
                </Button>
              </div>
            ) : null
          }
        />
      )}
      <div
        className={['wi wi-content', inspector['inspector'], detail['detail']].join(' ')}
        data-in-run={inRun}
        data-page={page}
        data-runs={runList}
        data-side={showSide}
        data-full={full}
        data-testid={full ? 'page-work-detail' : undefined}
      >
        {!inRun && (
          <div className={'wi-scroll' + (full ? '' : ' wl-preview')} ref={scroll}>
            <div
              className="wi-main"
              role={full ? 'tabpanel' : undefined}
              id={prefix + 'panel'}
              aria-labelledby={full ? prefix + tab : undefined}
              data-testid={full ? 'work-tab-' + tab : 'work-list-right-preview'}
            >
              {failed ? (
                <div role="alert">
                  工作记录加载失败{' '}
                  <Button variant="rimless" embedded onClick={() => retry((n) => n + 1)}>
                    重试
                  </Button>
                </div>
              ) : (
                full && !context && <small role="status">正在读取工作记录…</small>
              )}
              {(action || (!full && failure)) && (
                <div
                  className="wi-notices"
                  hidden={full && tab !== 'spec' && !intervention && !(tab === 'review' && (reviewDecision || gatePr))}
                >
                  {!full && failure && decision?.kind !== 'needs_human' && (
                    <section className="wi-card wi-error">
                      <b>
                        <AlertTriangle size={14} /> {failure}
                      </b>
                      {!!failedCi && <small>外部检查结果仅供参考</small>}
                      {latest?.status === 'failed' && (
                        <p>
                          {runModel(latest).description}
                          {latest.modelTier && ['fast', 'balanced'].includes(latest.modelTier) ? ' · 重试自动升档' : ''}
                        </p>
                      )}
                      {latest?.branchName && (
                        <p title={latest.branchName}>{displayRunBranch(latest.branchName, work.id, work.key)}</p>
                      )}
                      <div className="wi-line">
                        {!archived && context && (
                          <RepairAction context={context} onRefresh={() => retry((n) => n + 1)} />
                        )}
                        {latest && (
                          <Button variant="rimless" embedded type="button" onClick={() => openRun(latest.id)}>
                            <Terminal size={13} />
                            查看终端 ↗
                          </Button>
                        )}
                      </div>
                    </section>
                  )}
                  {action}
                </div>
              )}
              {full && tab === 'spec' && !!context && (
                <div className="wi-line wi-section">
                  <h3>规格 {layers.length > 0 && 'v' + Math.max(...layers.map((l) => l.version))}</h3>
                  <small className="wi-kind">
                    {layers.length
                      ? layers.length +
                        ' 层 · 已确认 ' +
                        layers.filter((l) => l.status === 'approved').length +
                        '/' +
                        layers.length
                      : specLabel(work)}
                  </small>
                  {!!layers.length && <code title={specDirectory}>{specDirectory ?? '未记录规格目录'}</code>}
                  {specPr?.prNumber && specPr.prUrl?.startsWith('https://') ? (
                    <a
                      className="wd-spec-pr"
                      data-status={specState}
                      href={specPr.prUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      规格 PR #{specPr.prNumber}
                      {specState && detailPrStatus[specState] ? ' · ' + detailPrStatus[specState] : ''}{' '}
                      <ExternalLinkIcon size={11} />
                    </a>
                  ) : (
                    <span className="wd-pill">暂无规格 PR</span>
                  )}
                  {diff ? (
                    <a className="wi-right wd-button" target="_blank" rel="noreferrer" href={diff}>
                      查看规格变更 Diff
                    </a>
                  ) : (
                    <Button
                      variant="rimless"
                      embedded
                      type="button"
                      className="wi-right"
                      title={specPr ? '暂无直接对比链接，前往规格评审' : '暂无规格 PR，前往活动查看变更记录'}
                      onClick={() => returnTo(specPr ? 'review' : 'activity')}
                    >
                      查看规格变更 Diff
                    </Button>
                  )}
                </div>
              )}
              {full && context && (
                <>
                  {tab === 'spec' && !archived && pendingLayer && (
                    <div className="wi-pending">
                      <AlertTriangle size={14} />
                      <span>
                        {layerNames[pendingLayer.layer]}层 v{pendingLayer.version} ·{' '}
                        {pendingLayer.prNumber ? '规格 PR #' + pendingLayer.prNumber + ' ' : ''}
                        {pendingLayer.status === 'changes_requested'
                          ? '待修改'
                          : '等待 ' +
                            (pendingLayer.reviewers
                              ?.filter((r) => !r.approved)
                              .map((r) => r.name)
                              .join('、') || '评审人') +
                            ' 确认'}
                      </span>
                    </div>
                  )}
                  {runList ? (
                    <WorkRuns
                      context={context}
                      onReview={() => returnTo('review')}
                      onRefresh={() => retry((n) => n + 1)}
                      work={work}
                      cost={cost}
                      stage={row.shortStage}
                      canViewCost={canViewCost}
                      openRun={openRun}
                    />
                  ) : tab === 'plan' ? (
                    <>
                      <ExperimentPlan context={context} />
                      <WorkPlan openRun={openRun} work={work} context={context} />
                    </>
                  ) : tab === 'review' ? (
                    <>
                      <ExperimentReview context={context} />
                      <ReviewList
                        onOpenMergeRules={onOpenMergeRules}
                        openRun={openRun}
                        onRefresh={() => retry((n) => n + 1)}
                        context={context}
                        work={work}
                        layers={layers}
                      />
                    </>
                  ) : tab === 'activity' ? (
                    <ActivityRecords context={context} openRun={openRun} trace={trace || undefined} />
                  ) : (
                    <SpecContent context={context} layers={layers}>
                      {!layers.length && !action && (
                        <section className="wi-card wi-empty">
                          {context.goal ? <div className="wi-goal">{context.goal}</div> : '暂无规格记录'}
                        </section>
                      )}
                    </SpecContent>
                  )}
                </>
              )}
            </div>
            {showSide && (
              <div className="wi-side">
                {!full && !context && !failed && (
                  <div className="wi-card wi-latest wi-skeleton" role="status" aria-label="正在读取工作记录…" />
                )}
                {!full && context && (
                  <LatestExecution
                    context={context}
                    archived={archived}
                    refresh={() => retry((n) => n + 1)}
                    open={() => openRun('latest')}
                  />
                )}
                {full && tab === 'plan' && context?.controlFlow ? (
                  <PlanSide flow={context.controlFlow} />
                ) : full && tab === 'review' ? (
                  <MergeConditions context={context} work={work} layers={layers} />
                ) : (
                  timeline
                )}
                {!full && !context && !failed && <div className="wi-card wi-delivery wi-skeleton" aria-hidden="true" />}
                {!full && context && (
                  <DeliverySummary
                    context={context}
                    layers={layers}
                    work={work}
                    prs={deliveries}
                    archived={archived}
                    open={() => expand('review')}
                  />
                )}
                {full && tab !== 'review' && tab !== 'plan' && (
                  <>
                    <section className="wi-card">
                      <h3>关联资源</h3>
                      {sourcePreview}
                      <p className="wi-related">
                        <span>{ref?.kind === 'ticket' || work.externalUrl ? '来源工单' : '来源'}</span>
                        {work.externalUrl?.startsWith('https://') ? (
                          <a href={work.externalUrl} target="_blank" rel="noreferrer">
                            {work.externalTicketKey || work.externalTicketLabel || ref?.id || source}{' '}
                            <ExternalLinkIcon />
                          </a>
                        ) : ref?.kind === 'ticket' ? (
                          ref.id
                        ) : (
                          source
                        )}
                      </p>
                      <p className="wi-related">
                        <span>工作分支</span>
                        {branch ? (
                          <CopyValue
                            text={branch}
                            display={displayRunBranch(branch, work.id, work.key)}
                            label="工作分支"
                          />
                        ) : (
                          '—'
                        )}
                      </p>
                      <div className="wi-related">
                        <span>关联 PR</span>
                        {deliveries.length ? (
                          <div className="wd-prs">
                            {deliveries.map((pr, index) => (
                              <Button
                                variant="rimless"
                                embedded
                                key={index}
                                className="wi-prs"
                                data-status={pr.status}
                                title={pr.name}
                                onClick={() => returnTo('review')}
                              >
                                {pr.name.split(' ').at(-1)}{' '}
                                {detailPrStatus[pr.status] ?? labels[pr.status] ?? pr.status}
                              </Button>
                            ))}
                          </div>
                        ) : (
                          '—'
                        )}
                      </div>
                      {work.authorizationRecordId && (
                        <div className="wi-related wd-auth">
                          <span>不可变授权</span>
                          <code title={work.authorizationRecordId}>{work.authorizationRecordId}</code>
                        </div>
                      )}
                      {trace && (
                        <div className="wi-related wd-resource-trace">
                          <span>追踪链路</span>
                          <CopyValue text={trace} label="追踪链路 ID" />
                        </div>
                      )}
                    </section>
                  </>
                )}
                {full && tab !== 'plan' && (
                  <People work={work} context={context} layers={layers} review={tab === 'review'} />
                )}
                {full && (tab === 'activity' || tab === 'spec') && archived && (
                  <section className="wi-card wd-snapshot">
                    <h3>
                      历史配置快照 <span className="wi-right wd-pill">已封存</span>
                    </h3>
                    <div className="wi-flow-info">{archivedWorkMessage}</div>
                    <dl className="wd-config">
                      <dt>仓库</dt>
                      <dd className="wd-mono">{work.repository || '—'}</dd>
                      <dt>工作流</dt>
                      <dd>{workflowName}</dd>
                      <dt>工作类型</dt>
                      <dd>
                        {snapshot
                          ? ((
                              {
                                feature: '功能迭代',
                                bug: '缺陷修复',
                                maintenance: '维护',
                                exploration: '探索',
                              } as Record<string, string>
                            )[snapshot.workType] ?? snapshot.workType)
                          : '—'}
                      </dd>
                      <dt>调用方式</dt>
                      <dd>
                        {snapshot?.callMode === 'personal_subscription'
                          ? '本机个人订阅'
                          : snapshot?.callMode === 'team_api'
                            ? '团队 API'
                            : '—'}
                      </dd>
                      <dt>最大重规划</dt>
                      <dd>{snapshot ? snapshot.maxReplans + ' 次' : '—'}</dd>
                    </dl>
                    {context?.goal && (
                      <details className="wi-auth">
                        <summary>目标与验收标准</summary>
                        <p>{context.goal}</p>
                      </details>
                    )}
                  </section>
                )}
              </div>
            )}
          </div>
        )}
        {!page && (
          <div className="wi-foot wi-line">
            {full ? (
              <small>
                仓库 {work.repository} · 更新于 {relativeTime(work.updatedAt)}
              </small>
            ) : (
              <>
                <div className="wi-line wi-shortcuts">
                  {(['spec', 'executions', 'review'] as const).map((key) => (
                    <Button variant="rimless" embedded type="button" key={key} onClick={() => expand(key)}>
                      {tabs[key]} {context ? counts[key] : '—'}
                    </Button>
                  ))}
                </div>
                <div className="wi-line wi-right">
                  {workAction}
                  <Button variant="primary" embedded type="button" className="wi-brand" onClick={toggle}>
                    完整详情
                  </Button>
                </div>
              </>
            )}
            {full && (
              <Button variant="rimless" embedded className="wi-right" onClick={toggle}>
                <ExpandIcon small />
                快捷预览
              </Button>
            )}
            {full && (
              <Button variant="rimless" embedded onClick={close}>
                关闭
              </Button>
            )}
          </div>
        )}
      </div>
    </Drawer>
  );
}
