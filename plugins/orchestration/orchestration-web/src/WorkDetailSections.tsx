import { Progress } from '@fasrun/ui';
import {
  Button,
  Checkbox,
  PullRequestLink,
  Input,
  Avatar,
  ExecutionSpinner,
  ChevronDown,
  MessageSquare,
  Check,
  Terminal,
  Shield,
  GitPullRequest,
} from '@fasrun/ui';
import { WorkTraceLink } from './WorkTraceLink.js';
import { useId, useState, type ReactNode } from 'react';
import { workExecutorNames } from '@fasrun/plugin-orchestration-common';
import { ExternalLinkIcon } from './WorkListPanels.js';
import { relativeTime } from './work-stages.js';
import { stageLabel, runModel } from './run-model.js';
import type { InspectorContext } from './WorkInspector.js';
import { CopyValue } from './WorkQuickPreview.js';
import { displayRunBranch } from './RunInspector.js';
import { runStatus } from './RunStatus.js';
import { layerNames } from './WorkReview.js';
import { WorkSection } from './WorkSection.js';
import { markdownPreview } from './WorkComposerMarkdownPreview.js';

export function DetailActions({ controls, trace }: { controls: ReactNode; trace: string | undefined }) {
  const id = useId();
  return (
    <div
      className="wd-more"
      onKeyDown={(event) => {
        const menu = document.getElementById(id);
        if (event.key === 'Escape' && menu?.matches(':popover-open')) {
          event.stopPropagation();
          event.preventDefault();
          menu.hidePopover();
          event.currentTarget.querySelector('button')?.focus();
        }
      }}
    >
      <Button
        variant="rimless"
        embedded
        type="button"
        className="fr-drawer-action"
        popoverTarget={id}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const panel = document.getElementById(id);
          if (panel) {
            panel.style.top = rect.bottom + 6 + 'px';
            panel.style.right = Math.max(8, window.innerWidth - rect.right) + 'px';
          }
        }}
      >
        更多操作 <ChevronDown size={13} />
      </Button>
      <div
        id={id}
        className="wd-actions"
        popover="auto"
        onClick={(event) => {
          if ((event.target as HTMLElement).closest('button:not(.wi-copy)')) event.currentTarget.hidePopover?.();
        }}
      >
        {controls}
        {trace && <CopyValue text={trace} display="复制追踪链路 ID" label="追踪链路 ID" />}
      </div>
    </div>
  );
}

function SpecGoal({ goal }: { goal: string }) {
  const chunks = goal.split(/\n\s*\n/);
  return (
    <div className="wi-goal">
      {chunks.map((chunk, i) => {
        const lines = chunk.split('\n');
        const scenario = lines.some((line) => /^\s*(?:[-*]\s+)?GIVEN\b/i.test(line));
        if (!scenario) return <div key={i}>{chunk}</div>;
        return (
          <div className="wd-scenario" key={i}>
            {lines.map((line, j) => {
              const match = line.match(/^\s*(?:[-*]\s+)?(GIVEN|WHEN|THEN)\s+(.+)$/i);
              return match ? (
                <div key={j}>
                  <code data-key={match[1]!.toUpperCase()}>{match[1]}</code> {match[2]}
                </div>
              ) : (
                <strong key={j}>{line}</strong>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

export function SpecContent({
  context,
  layers,
  children,
}: {
  context: InspectorContext;
  layers: InspectorContext['layers'];
  children: ReactNode;
}) {
  const prefix = useId();
  const [current, setCurrent] = useState<string>();
  const archivePr = context.prChain?.find((p) => p.kind === 'archive');
  const taskContent = layers.find((l) => l.layer === 'tasks')?.content;
  const taskActions = (text: string, checked: boolean) => {
    const match = /^(T\d+)\b\s*(.*)$/.exec(text.trim());
    if (!match) return null;
    const id = match[1]!;
    if (checked) {
      const pr = context.prChain?.find((pr) => pr.kind === 'code' && pr.status === 'merged' && pr.taskId === id);
      return pr?.prUrl.startsWith('https://') ? (
        <PullRequestLink className="wi-pill" href={pr.prUrl}>
          PR #{pr.prNumber}
        </PullRequestLink>
      ) : null;
    }
    if (
      !context.specDirectory ||
      context.workStatus === 'completed' ||
      context.workStatus === 'cancelled' ||
      context.prChain?.some((p) => p.kind === 'spec' && p.status !== 'merged')
    )
      return null;
    return (
      <span className="wd-task-actions">
        {context.taskContinuation && context.continueTask && (
          <Button variant="rimless" embedded type="button" onClick={() => context.continueTask?.(id)}>
            继续执行
          </Button>
        )}
        {context.splitTask && (
          <Button variant="rimless" embedded type="button" onClick={() => context.splitTask?.(id, match[2] ?? '')}>
            拆为子工作
          </Button>
        )}
      </span>
    );
  };
  const taskPreview = taskContent ? markdownPreview(taskContent, undefined, taskActions) : undefined;
  const taskLines = taskPreview?.total ? [] : (context.planTasks ?? []);
  const tasks = taskLines.map((text) => {
    const match = text.match(/^\s*(?:[-*+]\s+)?(?:\[([ xX])\]\s+)?(T\d+\b)?\s*(.*)$/s);
    return {
      code: match?.[2],
      label: match?.[3] ?? text,
      done: match?.[1] === undefined ? undefined : match[1] !== ' ',
    };
  });
  const total = taskPreview?.total || tasks.length;
  const known = !!taskPreview?.total || (tasks.length > 0 && tasks.every((t) => t.done !== undefined));
  const done = taskPreview?.total ? taskPreview.done : tasks.filter((t) => t.done).length;
  const conversations = context.conversations ?? [];
  const refs = Array.from(
    new Set(
      context.controlFlow?.steps.flatMap((s) => [
        ...s.inputRefs.filter((ref) => ref.startsWith('ref://')),
        ...s.outputRefs.filter((ref) => ref.startsWith('ref://spec/')),
      ]) ?? [],
    ),
  );
  const remaining = refs.filter((ref) => !layers.some((l) => ref.startsWith('ref://spec/' + l.layer + '/')));
  const knowledge = remaining.filter((ref) => /^ref:\/\/(knowledge|workflow|guideline)\//.test(ref));
  const specs = remaining.filter((ref) => ref.startsWith('ref://spec/'));
  const constraints = remaining.filter((ref) => ref.startsWith('ref://fasfile/'));
  const other = remaining.filter(
    (ref) => !knowledge.includes(ref) && !specs.includes(ref) && !constraints.includes(ref),
  );
  const structured = context.referencedContext;
  const groups = [
    {
      key: 'knowledge',
      name: '知识与工作流',
      values: structured?.referencedGuidelines?.length ? structured.referencedGuidelines : knowledge,
    },
    {
      key: 'fasfile',
      name: 'Fasfile 约束',
      values: structured?.fasfileConstraints?.length
        ? structured.fasfileConstraints
        : [...new Set([...constraints, ...(context.aiReview?.matchedRules ?? [])])],
    },
    {
      key: 'spec',
      name: '现行规格能力域',
      values: structured?.referencedSpecs?.length ? structured.referencedSpecs : specs,
    },
  ];
  function jump(target: string) {
    setCurrent(target);
    const section = document.getElementById(prefix + target);
    if (!(section instanceof HTMLDetailsElement)) return;
    section.open = true;
    section.querySelector('summary')?.focus({ preventScroll: true });
    section.scrollIntoView?.({ block: 'start' });
  }
  return (
    <>
      <nav className="wd-links" aria-label="规格目录">
        {Object.entries(layerNames).map(([kind, name]) => {
          const layer = layers.find((l) => l.layer === kind);
          return (
            <Button
              variant="rimless"
              embedded
              key={kind}
              disabled={!layer}
              title={layer ? undefined : '暂无' + name + '规格'}
              aria-current={current === kind ? 'location' : undefined}
              onClick={() => jump(kind)}
            >
              # {name}
              {layer && ' v' + layer.version}
              {layer && kind === 'tasks' && total > 0 && ' (' + (known ? done + '/' : '') + total + ')'}
            </Button>
          );
        })}
        <Button
          variant="rimless"
          embedded
          disabled={!conversations.length}
          aria-current={current === 'qa' ? 'location' : undefined}
          onClick={() => jump('qa')}
        >
          # 澄清问答 ({conversations.length})
        </Button>
      </nav>
      {layers.map((l) => (
        <WorkSection
          className="wi-card wi-layer"
          key={l.id}
          id={prefix + l.layer}
          status={l.status}
          heading={
            <span className="wi-line">
              <span className="wi-kind" data-kind={l.layer}>
                {layerNames[l.layer]}
              </span>
              <b>{l.layer}.md</b>
              <small>v{l.version}</small>
              <span className="wi-status wi-right" data-state={l.status}>
                {l.status === 'approved' && <Check size={13} />}
                {layerStatus(l.status)}
              </span>
              {l.layer === 'tasks' && known && (
                <small>
                  已完成 {done} / {total} 项
                </small>
              )}
              {l.reviewers?.map((r, i) => (
                <small key={i} title={layerNames[l.layer] + '评审人 · ' + (r.approved ? '已确认' : '待确认')}>
                  <Avatar.Member decorative size="sidebar" name={r.name} memberId={r.memberId} /> {r.name}{' '}
                  {r.approved && l.approvedAt && ' · ' + time(l.approvedAt)}
                </small>
              ))}
            </span>
          }
        >
          {l.layer === 'tasks' && (known || context.archiveSummary || context.taskContinuation) && (
            <div className="wd-tasks">
              {context.taskContinuation && <p>{context.taskContinuation.summary}</p>}
              {context.archiveSummary && (
                <p>
                  {context.archiveSummary}{' '}
                  {archivePr?.prUrl.startsWith('https://') && (
                    <a href={archivePr.prUrl} target="_blank" rel="noreferrer">
                      查看归档 PR
                    </a>
                  )}
                </p>
              )}
              {known && <Progress value={done} max={total} aria-label="任务完成进度" />}
            </div>
          )}
          {l.content && (
            <div className="wi-goal md-preview">
              {l.layer === 'tasks' ? taskPreview?.content : markdownPreview(l.content).content}
            </div>
          )}
          {!l.content && l.layer === 'requirements' && context.goal && <SpecGoal goal={context.goal} />}
          {l.layer === 'tasks' && !!tasks.length && (
            <div className="wd-tasks">
              {tasks.map((task, i) => (
                <div key={i} className="wd-task" data-done={task.done}>
                  {task.done !== undefined && (
                    <Checkbox labelled aria-label={'任务 ' + (i + 1)} checked={task.done} disabled />
                  )}
                  {task.code && <code>{task.code}</code>} <span>{task.label}</span>
                  {task.code && task.done !== undefined && taskActions(task.code + ' ' + task.label, task.done)}
                </div>
              ))}
            </div>
          )}
          {!l.content &&
            (l.layer === 'design' ||
              (l.layer === 'tasks' && !tasks.length) ||
              (l.layer === 'requirements' && !context.goal)) && (
              <p>
                {layerNames[l.layer]}正文暂未同步{l.prUrl?.startsWith('https://') ? '，请在规格 PR 中查看。' : '。'}
              </p>
            )}
          {refs
            .filter((ref) => ref.startsWith('ref://spec/' + l.layer + '/'))
            .map((ref) => {
              const display = ref.replace(/(@(?:sha256:)?[a-f0-9]{8})[a-f0-9]+$/i, '$1');
              return (
                <div className="wd-ref wd-spec-ref" key={ref}>
                  <code title={ref}>{display}</code>
                  <small>
                    <Shield size={13} /> 权限审计锁定
                  </small>
                  <CopyValue text={ref} display={display} iconOnly label="引用" />
                </div>
              );
            })}
          {l.prUrl?.startsWith('https://') &&
            (l.layer === 'design' || l.status === 'in_review' || l.prUrl !== layers[0]?.prUrl || !l.prNumber) && (
              <div className="wi-line wd-ref">
                <a target="_blank" rel="noreferrer" href={l.prUrl}>
                  {l.prNumber ? '规格 PR #' + l.prNumber + ' · ' : ''}
                  {l.status === 'in_review' ? '在 PR 中评审' : '查看规格 PR'} <ExternalLinkIcon />
                </a>
              </div>
            )}
        </WorkSection>
      ))}
      {children}
      {!!conversations.length && (
        <WorkSection
          className="wi-card wd-qa"
          id={prefix + 'qa'}
          heading={
            <span className="wi-line">
              <MessageSquare size={14} /> <b>澄清问答记录</b> <small>{conversations.length}</small>
            </span>
          }
        >
          {conversations.map((c) => (
            <div key={c.id}>
              <b>{c.question}</b>
              <p>{c.answer || '待回答'}</p>
            </div>
          ))}
        </WorkSection>
      )}
      <section className="wi-card wd-context">
        <h3>上下文引用（只读）</h3>
        {groups.map((group) => (
          <div key={group.key} className="wd-group" data-kind={group.key}>
            <span>{group.name}</span>
            <div>
              {group.values.length
                ? group.values.map((value) =>
                    value.startsWith('ref://') ? (
                      <CopyValue
                        key={value}
                        text={value}
                        display={value.split('/').pop()?.split('@')[0] || value}
                        label="引用"
                      />
                    ) : (
                      <span className="wd-pill" key={value}>
                        {value}
                      </span>
                    ),
                  )
                : '暂无记录'}
            </div>
          </div>
        ))}
        {other.map((ref) => (
          <div className="wd-ref" key={ref}>
            <CopyValue text={ref} label="引用" />
          </div>
        ))}
      </section>
    </>
  );
}

function time(at: string) {
  return new Date(at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
}
function layerStatus(status: string) {
  return (
    ({ approved: '已确认', in_review: '待确认', changes_requested: '待修改', draft: '草案' } as Record<string, string>)[
      status
    ] ??
    runStatus(status)?.label ??
    status
  );
}

const stepStatuses: Record<string, string> = {
  waiting_gate: '等待确认',
  pending: '待开始',
  blocked: '已阻塞',
  skipped: '已跳过',
  completed: '已完成',
  failed: '失败',
  running: '进行中',
  cancelled: '已取消',
};
const auditLabels: Record<string, string> = {
  'orchestration.pr.approved': '已在工作台以个人 GitHub 身份批准 PR',
  'orchestration.pr.merged_by_github_approval': 'GitHub 独立评审批准并发起合并',
  'orchestration.pr.review_requested': '触发独立评审',
  'entry.digest_failed': '待办摘要投递失败',
  'connect.model_gateway.revoke_failed': '回收模型网关凭据失败',
  'orchestration.replan.limit_reached': '达到重规划上限',
  'orchestration.replan.consumed': '使用重规划额度',
  'orchestration.review.returned': '评审打回重做',
  'orchestration.pr.merge_queued': '已加入合并队列',
  'orchestration.pr.merged': '已合并 PR',
  'orchestration.task.started': '开始执行规格任务',
  'orchestration.task.synchronized': '同步规格任务进度',
  'orchestration.task.sync_failed': '规格任务同步失败',
  'spec.change_archived': '已生成规格归档',
  'orchestration.pr.repair': '原分支续修',
  'orchestration.ai_review': '完成 AI 代码评审',
  'connect.issue_comment_failed': '源工单回写失败',
  'entry.todo_created': '创建待办',
  'entry.todo_resolved': '处理待办',
  'entry.todo_invalidated': '待办失效',
  'entry.todo_reassigned': '改派待办',
  'entry.todo_escalated': '升级待办',
  'entry.todo_reminded': '提醒处理待办',
  'orchestration.work_created_from_workbench': '从工作台发起工作',
  'orchestration.work_details_updated': '更新工作信息',
  'orchestration.work.transitioned': '更新工作状态',
  'orchestration.execution.dispatched': '派发执行',
  'orchestration.execution.queued': '执行进入队列',
  'orchestration.execution.steered': '已发送补充指令',
  'orchestration.execution.steer_delivered': '补充指令已送达节点',
  'orchestration.execution.steer_acknowledged': '执行器已接收补充指令',
  'orchestration.execution.steer_applied': '执行器已响应补充指令',
  'orchestration.execution.steer_deferred': '补充指令将于下一轮生效',
  'orchestration.execution.blocked': '执行受阻',
  'orchestration.execution.question_asked': '执行器提出问题',
  'orchestration.execution.question_answered': '回复执行器提问',
  'orchestration.execution_plan_created': '生成执行计划',
  'orchestration.control_flow_replanned': '重新规划控制流',
  'orchestration.merge.risk_assessed': '完成合并风险评估',
  'orchestration.merge.auto_approved': '按规则自动批准合并',
  'orchestration.code_pr.independent_review_approved': '独立代码评审通过',
  'orchestration.code_pr.merge_approved': '批准合并代码 PR',
  'orchestration.proactive.work_created': '主动规则发起工作',
  'orchestration.schedule.triggered': '定时规则触发',
  'work.created': '创建工作',
  'work.paused': '暂停工作',
  'work.resumed': '恢复工作',
  'work.cancelled': '取消工作',
};
export function ActivityRecords({
  context,
  openRun,
  trace,
}: {
  context: InspectorContext;
  trace: string | undefined;
  openRun: (id: string) => void;
}) {
  const [descending, setDescending] = useState(true);
  const [category, setCategory] = useState('全部');
  const [query, setQuery] = useState('');
  const queuedPr = context.prChain?.find((pr) => pr.status === 'merge_queued');
  const queuedGate =
    context.progress?.mergeQueued || queuedPr || context.reviewPrs?.some((pr) => pr.status === 'merge_queued')
      ? context.progress?.gateKind === 'spec_review' || queuedPr?.kind === 'spec'
        ? 'gate.spec_review'
        : 'gate.merge_approval'
      : undefined;
  const events: {
    category: string;
    key: string;
    title: string;
    at: string;
    status: string;
    running?: boolean;
    actor?: string | undefined;
    member?: boolean;
    detail?: string | undefined;
    layer?: InspectorContext['layers'][number];
    run?: InspectorContext['runs'][number];
  }[] = [
    ...(context.conversations ?? []).map((c) => ({
      category: '人机问答',
      key: c.id,
      title: c.question,
      detail: c.answer,
      actor: c.actorName,
      member: !!c.actorName,
      status: c.resolvedAt || c.answer ? '已回答' : '待回答',
      at: c.resolvedAt ?? c.createdAt,
    })),
    ...context.layers.map((l) => ({
      category: '审批与门禁',
      key: l.id,
      title: (layerNames[l.layer] ?? l.layer) + ' v' + l.version,
      status: layerStatus(l.status),
      at: l.approvedAt ?? l.createdAt ?? '',
      layer: l,
      actor:
        l.status === 'approved'
          ? l.reviewers
              ?.filter((r) => r.approved)
              .map((r) => r.name)
              .join('、')
          : undefined,
    })),
    ...context.steps.map((s) => ({
      category: s.stepKind === 'human_gate' ? '审批与门禁' : '执行与续修',
      key: 'step:' + s.stepId,
      running: s.status === 'running',
      title: s.title ?? s.catalogKey,
      status:
        s.status === 'waiting_gate' && (s.mergeQueued ?? s.catalogKey === queuedGate)
          ? '合并队列中'
          : (stepStatuses[s.status] ?? runStatus(s.status)?.label ?? '未知状态'),
      at: s.updatedAt,
      detail: s.summary,
    })),
    ...context.runs.map((r) => ({
      category: '执行与续修',
      key: r.id,
      title:
        (r.executionCode ?? '执行 #' + r.attemptNumber) +
        ' · ' +
        displayRunBranch(r.branchName, context.id, context.workKey),
      running: r.status === 'running' && !r.finishedAt,
      status: runStatus(r.status)?.label ?? r.status,
      at: r.updatedAt,
      run: r,
      actor:
        r.executorKey && Object.hasOwn(workExecutorNames, r.executorKey)
          ? workExecutorNames[r.executorKey]
          : r.executorKey,
      detail: [stageLabel(r.stageRole), runModel(r).description].filter(Boolean).join(' · '),
    })),
    ...(context.auditEvents ?? []).map((e) => ({
      category: /^(?:github|jira|connect|webhook)\./.test(e.action) ? '外部同步' : '审计',
      key: e.id,
      member: !!e.actorName,
      title: Object.hasOwn(auditLabels, e.action) ? auditLabels[e.action]! : e.action,
      actor:
        e.actorName ?? (e.action.startsWith('github.') ? 'GitHub' : e.action.startsWith('jira.') ? 'Jira' : undefined),
      status: '',
      at: e.createdAt,
    })),
  ].sort((a, b) => {
    if (!a.at || !b.at) return Number(!!b.at) - Number(!!a.at);
    return (descending ? -1 : 1) * (Date.parse(a.at) - Date.parse(b.at));
  });
  const search = query.trim().toLowerCase();
  const filtered = events.filter(
    (e) =>
      (category === '全部' || category === e.category) &&
      [e.title, e.actor || '系统', e.status, e.category, e.detail, e.at, e.layer?.prNumber]
        .join(' ')
        .toLowerCase()
        .includes(search),
  );
  return (
    <>
      <div className="wd-filter wi-line">
        {[
          '全部',
          '审批与门禁',
          '执行与续修',
          '外部同步',
          '人机问答',
          ...(events.some((e) => e.category === '审计') ? ['审计'] : []),
        ].map((c) => (
          <Button variant="rimless" embedded key={c} aria-pressed={category === c} onClick={() => setCategory(c)}>
            {c}
          </Button>
        ))}
        <label className="wi-right">
          <Input
            variant="embedded"
            type="search"
            aria-label="检索事件"
            placeholder="检索事件…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <Button variant="rimless" embedded aria-label="切换时间排序" onClick={() => setDescending(!descending)}>
          {descending ? '倒序' : '正序'}
        </Button>
        {trace && (
          <div className="wd-trace wi-line">
            全链路追踪： <CopyValue text={trace} label="追踪链路 ID" />
            <WorkTraceLink context={context} trace={trace}>
              查看执行链路瀑布图 <ExternalLinkIcon />
            </WorkTraceLink>
          </div>
        )}
      </div>
      <div className="wd-events">
        {filtered.map((e) => {
          const actor = e.actor || (e.run ? '执行器' : '系统');
          const role = e.member ? '成员' : e.run ? 'Agent' : e.layer && e.actor ? '评审人' : '系统';
          return (
            <article key={e.category + e.key} className={'wi-card' + (e.layer ? ' wi-layer' : '')}>
              <span aria-hidden="true" className="wd-initial" data-role={role}>
                {role === '成员' || role === '评审人' ? (
                  <Avatar.Member decorative size="sidebar" name={actor} />
                ) : (
                  actor[0]
                )}
              </span>
              <div className="wi-line">
                <b>{actor}</b>
                <small className="wi-kind">{role}</small>
                <span>
                  {e.title}
                  {e.status && (
                    <>
                      {' '}
                      · {e.running && <ExecutionSpinner inline />}
                      {e.status}
                    </>
                  )}
                </span>
                {e.at && (
                  <time dateTime={e.at} className="wi-right" title={new Date(e.at).toLocaleString()}>
                    {relativeTime(e.at)} · {new Date(e.at).toLocaleTimeString('zh-CN', { hour12: false })}
                  </time>
                )}
              </div>
              {e.detail && <p>{e.detail}</p>}
              {!!e.layer?.reviewers?.length && (
                <p>{e.layer.reviewers.map((r) => r.name + ' · ' + (r.approved ? '已确认' : '待确认')).join('、')}</p>
              )}
              {e.run && (
                <div className="wi-line wd-tags">
                  <Button variant="rimless" embedded className="wd-link" onClick={() => openRun(e.key)}>
                    <Terminal size={12} />
                    {e.run.executionCode ?? '执行 #' + e.run.attemptNumber}
                  </Button>
                  {context.canObserve && e.run.traceId && (
                    <CopyValue
                      text={e.run.traceId}
                      display={'trace:' + e.run.traceId.slice(0, 10) + '…'}
                      label="执行追踪 ID"
                    />
                  )}
                </div>
              )}
              {e.layer?.prUrl?.startsWith('https://') && (
                <div className="wd-tags">
                  <a className="wd-pill" href={e.layer.prUrl} target="_blank" rel="noreferrer">
                    <GitPullRequest size={12} />
                    {e.layer.prNumber ? 'PR #' + e.layer.prNumber : '查看规格 PR'}
                  </a>
                </div>
              )}
            </article>
          );
        })}
        {!filtered.length && (
          <div role="status" className="wi-empty">
            {events.length ? '没有匹配的事件' : '暂无活动记录'}
          </div>
        )}
      </div>
    </>
  );
}
