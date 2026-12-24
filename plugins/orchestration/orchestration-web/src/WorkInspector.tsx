import { isLiveRun, runStatus } from './RunStatus.js';
import { People, MergeConditions, ReviewList, layerNames } from './WorkReview.js';
import { cumulativeCost, WorkRuns } from './WorkRuns.js';
import { TicketBadge } from '@fasrun/ui';
import { useInterventions, type Intervention } from './RunDetails.js';
import { RunClock, RunHeading, RunBody, displayRunBranch, runElapsed } from './RunInspector.js';
import { useEffect, useId, useRef, useState } from 'react';
import {
  PenLine,
  AlertTriangle,
  Bell,
  MessageSquare,
  Check,
  FileText,
  SlideOverDrawer,
  Terminal,
  X,
  formatDurationChinese,
} from '@fasrun/ui';
import type { DetailedWorkModel } from './types.js';
import type { WorkDetailTabKey } from './WorkDetailPage.js';
import { useWorkAnswer, type WorkDecision } from './WorkListPanels.js';
import { Badge, rowData, type Row } from './work-list-row.js';
import { relativeTime, repoLabel, specLabel, stepStage } from './work-stages.js';
import { workListStyles } from './work-list-styles.js';
import { inspectorStyles } from './work-inspector-styles.js';

export interface MachineInfo {
  nodeCode?: string | null;
  machine?: string | undefined;
  machineOwner?: string | undefined;
  ownMachine?: boolean;
}
export interface InspectorContext {
  workKey?: string;
  goal?: string | undefined;
  pullRequestsUrl?: string | undefined;
  approvers?: { memberId: string; name: string; role: string }[];
  latestExecutionCode?: string | null;
  queueReason?: string | null;
  availableActions?: Intervention[];
  paused?: boolean;
  canObserve?: boolean;
  intervene?: (action: Intervention) => Promise<void>;
  loadLogs?: (id: string, signal: AbortSignal) => Promise<{ seq: number; stream: string; text: string }[]>;
  planned?: MachineInfo & { branch?: string; auto: boolean; executor: 'auto' };
  intakeMs?: number;
  intakeConfirmationMs?: number;
  frontSteps?: { catalogKey: string; createdAt: string; updatedAt: string }[];
  auditEvents?: { runId?: string; id: string; action: string; createdAt: string }[];
  id: string;
  steps: { createdAt?: string; stepId: string; catalogKey: string; status: string; updatedAt: string }[];
  runs: (MachineInfo & {
    traceId?: string | null;
    queueReason?: string | null;
    executorKey?: 'claude-code' | 'codex' | 'agy';
    tokens?: number;
    promptTokens?: number;
    completionTokens?: number;
    costCents?: number;
    callMode?: 'team_api' | 'personal_subscription';
    activeElapsedMs?: number;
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

function QuickAnswer({ decision: d, heading, waited }: { decision: WorkDecision; heading: string; waited: string }) {
  const { answer, setAnswer, selected, input, editor, open, submit, confirmation } = useWorkAnswer(d);
  const waiting = d.kind !== 'needs_human';
  return (
    <section className={'wi-card wi-question' + (waiting ? '' : ' wi-error')} aria-busy={d.busy}>
      <div className="wi-line">
        {waiting ? <MessageSquare size={13} /> : <AlertTriangle size={14} />}
        <strong>{heading}</strong>
        {waiting && waited && <span>{waited}</span>}
      </div>
      <p>{d.prompt}</p>
      <div className="wi-line">
        {d.options.map((o) => (
          <button key={o.id} disabled={d.busy} onClick={() => (o.requireNote ? open(o.id) : submit(o))}>
            {o.label}
          </button>
        ))}
        {d.custom && (
          <button className="wi-brand" disabled={d.busy} aria-expanded={editor === ''} onClick={() => open('')}>
            <MessageSquare size={13} />
            去回答
          </button>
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
          <input
            ref={input}
            aria-label="自定义回答"
            placeholder={selected ? selected.label + ' · 请补充说明' : '输入具体说明…'}
            value={answer}
            disabled={d.busy}
            onChange={(e) => setAnswer(e.target.value)}
          />
          <button className="wi-brand" disabled={d.busy || !answer.trim()}>
            提交
          </button>
        </form>
      )}
      {confirmation}
    </section>
  );
}

function Timeline({
  row,
  context,
  waited,
  run,
}: {
  row: Row;
  context: InspectorContext | undefined;
  waited: string;
  run: InspectorContext['runs'][number] | undefined;
}) {
  const durations = new Map<number, number>();
  const steps = [...(context?.frontSteps ?? []), ...(context?.steps.filter((s) => s.status === 'completed') ?? [])];
  for (const step of steps) {
    if (!step.createdAt) continue;
    const ms = Date.parse(step.updatedAt) - Date.parse(step.createdAt);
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
  const currentRun = run ?? context?.runs[0];
  const latest = context?.runs[0] ?? row.work.latestRun;
  const attempt = (run ?? latest)?.attemptNumber;
  function stageStatus(index: number, workflowStatus: string) {
    // A cancelled attempt may leave the workflow step marked as failed.
    if (!run) {
      return index === 3 && workflowStatus === 'failed' && latest?.status === 'cancelled'
        ? 'cancelled'
        : workflowStatus;
    }
    if (index < 3) return 'completed';
    if (index === 3) return run.status;
    // Only the latest successful attempt can share the workflow's checks and approvals.
    return run === latest && run.status === 'completed' ? workflowStatus : 'pending';
  }
  const elapsed = runElapsed(currentRun, Date.now());
  if (elapsed != null) durations.set(3, elapsed);
  return (
    <section className="wi-card wi-progress">
      <h3>阶段进度</h3>
      <ol>
        {row.stages.map(({ name, status: workStatus }, i) => {
          const status = stageStatus(i, workStatus);
          const meta = runStatus(status);
          const label = meta?.label ?? labels[status] ?? status;
          const ms = durations.get(i);
          const text =
            (status === 'failed' || status === 'cancelled') && i === 3 && attempt
              ? '第 ' + attempt + ' 次执行' + label
              : status === 'failed' && i === 4 && row.work.progress?.failedChecks
                ? row.check.replace('× ', '')
                : status === 'completed' && ms != null
                  ? formatDurationChinese(ms)
                  : status === 'pending' || (status === 'completed' && !(i === 3 && run))
                    ? '—'
                    : status === 'waiting'
                      ? waited || '等待处理'
                      : label;
          return (
            <li key={name} data-state={status}>
              <i aria-hidden="true">
                {status === 'completed' ? (
                  <Check size={14} />
                ) : status === 'failed' ? (
                  <X size={14} />
                ) : meta && status !== 'running' && status !== 'preparing' ? (
                  <meta.Icon size={status === 'cancelled' || status === 'queued' ? 22 : 13} />
                ) : status === 'waiting' && row.work.status === 'waiting_input' ? (
                  <MessageSquare size={12} />
                ) : null}
              </i>
              <div>
                <b>{name}</b>
                <small>
                  {i === 3 && status === 'running' && run?.status === 'running' ? <RunClock run={run} stage /> : text}
                </small>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
function Layers({ layers, goal }: { layers: InspectorContext['layers']; goal?: string | undefined }) {
  return (
    <>
      {layers.map((l) => (
        <section className="wi-card wi-layer" data-state={l.status} key={l.id}>
          <div className="wi-line">
            <FileText size={15} />
            <b>{layerNames[l.layer] ?? l.layer}</b>
            <small>v{l.version}</small>
            <span className="wi-status" data-state={l.status}>
              {l.status === 'approved' ? <Check size={13} /> : null}
              {l.status === 'in_review' ? '待确认' : (labels[l.status] ?? runStatus(l.status)?.label ?? l.status)}
            </span>
          </div>
          {goal && l.layer === 'requirements' && <div className="wi-goal">工作目标 · {goal}</div>}
          {((l.reviewers?.length ?? 0) > 0 || l.prUrl) && (
            <div className="wi-line wi-review">
              {l.reviewers?.map((r, i) => (
                <p key={i}>
                  <span className="wi-avatar" data-tone={l.layer}>
                    {r.name[0]}
                  </span>{' '}
                  {layerNames[l.layer]}评审人 {r.name}{' '}
                  <span title={r.approved && l.approvedAt ? new Date(l.approvedAt).toLocaleString('zh-CN') : undefined}>
                    {r.approved ? '已确认' : '待确认'}
                  </span>
                </p>
              ))}
              {l.prUrl?.startsWith('https://') && (
                <a href={l.prUrl} target="_blank" rel="noreferrer">
                  {l.status === 'in_review' ? '在 PR 中评审' : '· 来自规格 PR 评审'} ↗
                </a>
              )}
            </div>
          )}
        </section>
      ))}
    </>
  );
}
const planTitles = new Map([
  ['execution.run', '执行工作任务'],
  ['gate.spec_review', '评审并确认规格'],
  ['orchestration.triage_confidence', '澄清需求并确定规格层级'],
  ['spec.draft', '起草规格'],
  ['spec.validate', '校验规格'],
]);
function WorkPlan({ work, context }: { work: DetailedWorkModel; context: InspectorContext }) {
  const steps = context.steps.length
    ? context.steps.map((step) => ({
        ...step,
        name:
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
      <h3>实施计划与拆解</h3>
      <p>{context.goal?.trim() || work.title}</p>
      {steps.length ? (
        <ol>
          {steps.map(({ stepId, name, status }, index) => (
            <li key={stepId}>
              <span>
                {index + 1}. {name}
              </span>
              <span className="wi-run-status" data-state={status}>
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

function ActivityRecords({ context }: { context: InspectorContext }) {
  const events = [
    ...context.steps.map((s) => ({
      key: s.stepId,
      title: s.catalogKey,
      status: s.status,
      at: s.updatedAt,
    })),
    ...context.runs.map((r) => ({
      key: r.id,
      title:
        (r.executionCode ?? '执行 #' + r.attemptNumber) +
        ' · ' +
        displayRunBranch(r.branchName, context.id, context.workKey),
      status: r.status,
      at: r.updatedAt,
    })),
    ...(context.auditEvents ?? []).map((e) => ({
      key: e.id,
      title: e.action,
      status: '',
      at: e.createdAt,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  if (!events.length && !context.layers.length) return <section className="wi-card wi-empty">暂无活动记录</section>;
  return (
    <>
      <Layers layers={context.layers} />
      {events.map((e) => (
        <section key={e.key} className="wi-card">
          <b>{e.title}</b>
          <p>
            {runStatus(e.status)?.label ?? labels[e.status] ?? e.status} {new Date(e.at).toLocaleString('zh-CN')}
          </p>
        </section>
      ))}
    </>
  );
}

export function WorkInspector({
  work: inputWork,
  loadContext,
  initialTab = 'spec',
  initialRunId,
  startFull = true,
  onInspectDetail,
  onEditWork,
  close,
  decision,
  todos,
  canViewCost = false,
}: {
  work: DetailedWorkModel;
  loadContext: LoadInspector;
  initialTab?: WorkDetailTabKey;
  initialRunId?: string | undefined;
  startFull?: boolean;
  onEditWork?: ((id: string) => void) | undefined;
  onInspectDetail?: ((id: string) => () => void) | undefined;
  close: () => void;
  decision: WorkDecision | undefined;
  todos: (() => void) | undefined;
  canViewCost?: boolean;
}) {
  const [loaded, setContext] = useState<InspectorContext>();
  const context = loaded?.id === inputWork.id ? loaded : undefined;
  const work = context?.workKey ? { ...inputWork, key: context.workKey } : inputWork;
  const [full, setFull] = useState(startFull || !!initialRunId);
  const [actionsId, setActionsId] = useState<string>();
  const showActions = actionsId === work.id;
  const [runId, setRunId] = useState(initialRunId ?? (initialTab === 'executions' ? 'latest' : ''));
  const openRun = (id: string) => {
    setFull(true);
    setRunId(id);
  };
  const returnTo = (key: WorkDetailTabKey) => {
    setTab(key);
    setRunId('');
  };
  useEffect(() => {
    if (full) return onInspectDetail?.(work.id);
  }, [full, work.id, onInspectDetail]);
  const [tab, setTab] = useState(initialTab);

  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
  }, [full, tab, work.id, runId]);
  // When changing views the initiating control may be hidden or unmounted.
  useEffect(() => {
    const panel = scroll.current?.closest<HTMLElement>('[role=dialog]');
    if (panel && (!panel.contains(document.activeElement) || document.activeElement?.closest('[hidden]'))) {
      panel.focus({ preventScroll: true });
    }
  }, [full, runId, tab]);
  const [failed, setFailed] = useState(false);
  const [revision, retry] = useState(0);
  const prefix = useId();
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    void loadContext(work.id, controller.signal)
      .then((r) => {
        if (r?.id !== work.id || !Array.isArray(r.steps) || !Array.isArray(r.layers) || !Array.isArray(r.runs))
          throw Error();
        if (!controller.signal.aborted) setContext(r);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [work.id, work.updatedAt, loadContext, revision]);
  useEffect(() => {
    if (['completed', 'cancelled'].includes(work.status)) return;
    const timer = setInterval(() => {
      if (!document.hidden) retry((n) => n + 1);
    }, 5000);
    return () => clearInterval(timer);
  }, [work.status]);

  const row = rowData(work, undefined, canViewCost);
  const runList = full && tab === 'executions';
  const showSide = !full || tab === 'spec' || tab === 'review';
  const cost = cumulativeCost(work, context?.runs ?? [], row.cost, canViewCost);
  const repo = repoLabel(work.repository);
  const layers = ['requirements', 'design', 'tasks'].flatMap((kind) =>
    (context?.layers ?? [])
      .filter((l) => l.layer === kind)
      .sort((a, b) => b.version - a.version)
      .slice(0, 1),
  );
  const pendingLayer = layers.find((l) => l.status === 'in_review' || l.status === 'changes_requested');
  const reviewers = layers.flatMap((l) => (l.reviewers ?? []).map((r) => ({ ...r, layer: l.layer })));
  const names = (layer: string) =>
    [...new Set(reviewers.filter((r) => r.layer === layer).map((r) => r.name))].join('、') || '—';
  const latest = context?.runs[0];
  const run = runId === 'latest' ? latest : context?.runs.find((r) => r.id === runId);
  const runProps = { run, work, canViewCost, planned: context?.planned, loading: !context && !failed, failed };
  const inRun = !!runId;
  const answeringRun = run && run === latest && work.phase === 'execution' && run.status === 'waiting_input';
  const awaitingIntake = !latest && work.phase === 'front' && work.status === 'waiting_input';
  const runDecision =
    context && (answeringRun || awaitingIntake) && decision?.kind === 'waiting_input' ? decision : undefined;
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
  const prs = layers.filter((l) => l.prUrl);
  const ref = work.launch?.reference;
  const source = ref
    ? ({ ticket: '工单', schedule: '定时', chat: '对话', webhook: 'Webhook' }[ref.kind] ?? '来源') + ' ' + ref.id
    : work.externalTicketKey
      ? '工单 ' + work.externalTicketKey
      : work.sourceChannel;
  const counts = {
    spec: layers.length,
    plan: undefined,
    executions: context?.runs.length,
    review: prs.length + work.reviewPrs.length,
    activity:
      (context?.auditEvents?.length ?? 0) + (context?.steps.length ?? 0) + (context?.runs.length ?? 0) + layers.length,
  };
  const meta = [
    ['负责人', work.triggerMemberName + (full ? ' · 触发人' : '')],
    ...(full
      ? [
          ['需求评审人', names('requirements')],
          ['设计评审人', names('design')],
        ]
      : []),
    ['仓库', repo],
    ...(full
      ? [
          ['来源', source],
          ['规格层级', specLabel(work)],
        ]
      : []),
    ['当前阶段', row.stage],
    ['累计成本', cost.text],
  ];
  const toggle = () => {
    setActionsId(undefined);
    if (!full) returnTo('spec');
    setFull(!full);
  };
  const title = (
    <div className="wi-line wi-title">
      {full && (
        <>
          <code title={work.id}>{work.key}</code>
          <TicketBadge ticket={work} />
        </>
      )}
      <h2 title={work.title}>{work.title}</h2>
      <Badge work={work} showIcon />
    </div>
  );
  const canIntervene = !!context?.intervene && !!context.availableActions?.length;
  const { edit, buttons } = useInterventions({ context, refresh: () => retry((n) => n + 1) });
  const waited = useWaitLabel(decision?.createdAt);
  const timeline = <Timeline run={run} row={row} context={context} waited={waited} />;
  const lastAttempt = latest ?? work.latestRun;
  const attempt = lastAttempt?.attemptNumber;
  const subject = work.phase === 'execution' && attempt ? '执行 #' + attempt : row.stage.split(' · ')[0];
  const failure = work.progress?.failedChecks
    ? '检查阶段 ' + row.check.replace('× ', '')
    : lastAttempt?.status === 'cancelled'
      ? '最近一次执行已取消'
      : work.lastExecutionFailed
        ? '最近一次执行失败'
        : '';
  const action =
    full && decision?.kind === 'needs_human' && failure ? null : decision ? (
      <QuickAnswer
        key={decision.id}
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
    ) : todos ? (
      <button onClick={todos}>前往待我处理</button>
    ) : null;
  return (
    <SlideOverDrawer
      title={inRun ? '执行详情' : full ? '工作详情' : '工作快览'}
      size={full ? 'lg' : 'sm'}
      onClose={close}
      heading={
        inRun ? (
          <RunHeading
            controls={run === latest ? edit : null}
            context={context}
            {...runProps}
            back={() => returnTo('spec')}
            list={() => returnTo('executions')}
          />
        ) : (
          <div className="wi wi-heading" data-full={full}>
            <div className="wi-line wi-top">
              {full ? (
                title
              ) : (
                <>
                  <code title={work.id}>{work.key}</code>
                  <TicketBadge ticket={work} />
                </>
              )}
              <div className="wi-line wi-actions">
                {full ? (
                  <>
                    <button disabled title="当前工作暂不支持关注">
                      <Bell size={13} />
                      关注
                    </button>
                    {decision?.kind === 'waiting_input' && (
                      <button className="wi-brand" onClick={reply}>
                        <MessageSquare size={13} />
                        回答提问
                      </button>
                    )}
                    {canIntervene && (
                      <button
                        type="button"
                        aria-expanded={showActions}
                        aria-controls={prefix + 'actions'}
                        onClick={() => setActionsId(showActions ? undefined : work.id)}
                      >
                        工作操作
                      </button>
                    )}
                    {onEditWork && (
                      <button
                        type="button"
                        className="wi-brand"
                        data-testid="edit-work-btn"
                        aria-haspopup="dialog"
                        onClick={() => onEditWork(work.id)}
                      >
                        <PenLine size={13} />
                        编辑工作
                      </button>
                    )}
                    <button className="wi-shrink" onClick={toggle} aria-label="快捷预览">
                      <ExpandIcon small />
                    </button>
                  </>
                ) : (
                  <button className="wi-expand" data-testid="open-full-work-detail-btn" onClick={toggle}>
                    <ExpandIcon />
                    完整详情
                  </button>
                )}
              </div>
            </div>
            {full && canIntervene && (
              <div
                id={prefix + 'actions'}
                className="wi-interventions"
                role="group"
                aria-label="工作操作"
                hidden={!showActions}
              >
                {showActions && edit}
              </div>
            )}
            {!full && title}
            <dl>
              {meta.map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd title={name === '仓库' ? work.repository : name === '累计成本' ? cost.title : value}>{value}</dd>
                </div>
              ))}
            </dl>
            {full && (
              <div className="wd-tabs" role="tablist" aria-label="工作详情">
                {keys.map((key, i) => (
                  <button
                    key={key}
                    role="tab"
                    id={prefix + key}
                    aria-selected={tab === key}
                    aria-controls={tab === key ? prefix + 'panel' : undefined}
                    tabIndex={tab === key ? 0 : -1}
                    onClick={() => setTab(key)}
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
                        setTab(keys[next]!);
                        document.getElementById(prefix + keys[next])?.focus();
                      }
                    }}
                  >
                    {tabs[key]}
                    {counts[key] !== undefined && context && <span>{counts[key]}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      }
    >
      <style>
        {workListStyles}
        {inspectorStyles}
      </style>
      {inRun && (
        <RunBody
          key={JSON.stringify([work.id, run?.id, runDecision?.id])}
          {...runProps}
          context={context}
          controls={run && run === latest && isLiveRun(run.status) ? buttons : null}
          timeline={timeline}
          decision={runDecision}
          waited={waited}
          fallback={answeringRun && !runDecision ? action : null}
          error={
            failed ? (
              <div role="alert">
                执行记录加载失败 <button onClick={() => retry((n) => n + 1)}>重试</button>
              </div>
            ) : null
          }
        />
      )}
      <div
        hidden={inRun}
        className="wi wi-content fr-drawer-panel"
        data-runs={runList}
        data-side={showSide}
        data-full={full}
        data-testid={full ? 'page-work-detail' : undefined}
      >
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
                工作记录加载失败 <button onClick={() => retry((n) => n + 1)}>重试</button>
              </div>
            ) : (
              !context && <small role="status">正在读取工作记录…</small>
            )}
            {full && !runList && (tab === 'spec' || tab === 'activity') && (
              <div className="wi-line wi-section">
                <h3>{tabs[tab]}</h3>
                {tab === 'spec' && layers.length > 0 && (
                  <>
                    <small>
                      v{Math.max(...layers.map((l) => l.version))} · {layers.length} 层 ·{' '}
                      {layers.every((l) => l.status === 'approved')
                        ? '已确认'
                        : '已确认 ' + layers.filter((l) => l.status === 'approved').length + ' / ' + layers.length}
                    </small>
                    <button className="wi-right" onClick={() => setTab(prs.length ? 'review' : 'activity')}>
                      <FileText size={13} />
                      查看变更
                    </button>
                    <button disabled title="规格需通过评审流程变更">
                      <PenLine size={13} />
                      编辑规格
                    </button>
                  </>
                )}
              </div>
            )}
            {full && !inRun && context && (tab !== 'spec' || layers.length > 0 || !action) && (
              <>
                {tab === 'spec' && pendingLayer && (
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
                    work={work}
                    cost={cost}
                    stage={row.shortStage}
                    canViewCost={canViewCost}
                    openRun={openRun}
                  />
                ) : tab === 'plan' ? (
                  <WorkPlan work={work} context={context} />
                ) : tab === 'review' ? (
                  <ReviewList context={context} work={work} layers={layers} />
                ) : tab === 'activity' ? (
                  <ActivityRecords context={context} />
                ) : layers.length ? (
                  <Layers layers={layers} goal={context.goal || work.title} />
                ) : (
                  <section className="wi-card wi-empty">暂无规格记录</section>
                )}
              </>
            )}
            {(action || (!full && failure)) && (
              <div className="wi-notices" hidden={full && tab !== 'spec'}>
                {!full && failure && decision?.kind !== 'needs_human' && (
                  <section className="wi-card wi-error">
                    <b>
                      <AlertTriangle size={14} /> {failure}
                    </b>
                    {latest?.branchName && (
                      <p title={latest.branchName}>{displayRunBranch(latest.branchName, work.id, work.key)}</p>
                    )}
                  </section>
                )}
                {action}
              </div>
            )}
          </div>
          {showSide && (
            <div className="wi-side">
              {full && tab === 'review' ? <MergeConditions work={work} layers={layers} /> : timeline}
              {full && tab !== 'review' && (
                <>
                  <section className="wi-card">
                    <h3>关联</h3>
                    <p className="wi-related">
                      <span>{ref?.kind === 'ticket' || work.externalUrl ? '工单' : '来源'}</span>
                      {work.externalUrl?.startsWith('https://') ? (
                        <a href={work.externalUrl} target="_blank" rel="noreferrer">
                          {ref?.kind === 'ticket' ? ref.id : source}
                        </a>
                      ) : ref?.kind === 'ticket' ? (
                        ref.id
                      ) : (
                        source
                      )}
                    </p>
                    <p className="wi-related">
                      <span>分支</span>{' '}
                      <code title={latest?.branchName}>
                        {latest?.branchName
                          ? displayRunBranch(latest.branchName, work.id, work.key)
                          : context?.planned?.branch || work.launch?.branch || '—'}
                      </code>
                    </p>
                    <p className="wi-related">
                      <span>PR</span>{' '}
                      {prs.length ? (
                        <button className="wi-prs" onClick={() => setTab('review')}>
                          {prs
                            .map(
                              (l) =>
                                (l.prNumber ? '#' + l.prNumber : layerNames[l.layer]) +
                                ' ' +
                                (labels[l.status] ?? runStatus(l.status)?.label ?? l.status),
                            )
                            .join(' · ')}
                        </button>
                      ) : (
                        '—'
                      )}
                    </p>
                    {work.authorizationRecordId && (
                      <details className="wi-auth">
                        <summary>授权记录</summary>
                        <code>{work.authorizationRecordId}</code>
                      </details>
                    )}
                  </section>
                </>
              )}
              {full && <People work={work} context={context} layers={layers} review={tab === 'review'} />}
            </div>
          )}
        </div>
        <div className="wi-foot wi-line">
          {full ? (
            <small>
              仓库 {repo} · 更新于 {relativeTime(work.updatedAt)}
            </small>
          ) : (
            <>
              {canIntervene && (
                <button
                  type="button"
                  aria-expanded={showActions}
                  aria-controls={prefix + 'actions'}
                  onClick={() => setActionsId(showActions ? undefined : work.id)}
                >
                  工作操作
                </button>
              )}
              {onEditWork && (
                <button type="button" aria-haspopup="dialog" onClick={() => onEditWork(work.id)}>
                  <PenLine size={13} />
                  编辑
                </button>
              )}
              {attempt != null && (
                <button type="button" onClick={() => openRun('latest')}>
                  <Terminal size={13} className="wi-terminal" />
                  终端 #{attempt}
                </button>
              )}
            </>
          )}
          <button className={'wi-right ' + (full ? '' : 'wi-brand')} onClick={toggle}>
            <ExpandIcon small={full} />
            {full ? '快捷预览' : '查看完整详情'}
          </button>
          {full && <button onClick={close}>关闭</button>}
          {!full && canIntervene && (
            <div
              id={prefix + 'actions'}
              className="wi-interventions"
              role="group"
              aria-label="工作操作"
              hidden={!showActions}
            >
              {showActions && edit}
            </div>
          )}
        </div>
      </div>
    </SlideOverDrawer>
  );
}
