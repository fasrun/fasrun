import { useId, useState, type ReactNode } from 'react';
import { ChevronDown, MessageSquare, Search } from '@fasrun/ui';
import type { InspectorContext } from './WorkInspector.js';
import { CopyValue } from './WorkQuickPreview.js';
import { displayRunBranch } from './RunInspector.js';
import { runStatus } from './RunStatus.js';
import { layerNames } from './WorkReview.js';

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
      <button
        type="button"
        popoverTarget={id}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const panel = document.getElementById(id);
          if (panel) {
            panel.style.top = rect.bottom + 5 + 'px';
            panel.style.right = Math.max(8, window.innerWidth - rect.right) + 'px';
          }
        }}
      >
        更多操作 <ChevronDown size={13} />
      </button>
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
  const conversations = context.conversations ?? [];
  const refs = Array.from(
    new Set(
      context.controlFlow?.steps.flatMap((s) => s.inputRefs?.filter((ref) => ref.startsWith('ref://')) ?? []) ?? [],
    ),
  );
  function jump(target: string) {
    const section = document.getElementById(prefix + target);
    section?.focus({ preventScroll: true });
    section?.scrollIntoView?.({ block: 'start' });
  }
  return (
    <>
      {(layers.length > 0 || conversations.length > 0) && (
        <nav className="wd-links" aria-label="规格目录">
          {layers.map((l) => (
            <button key={l.id} onClick={() => jump(l.layer)}>
              # {layerNames[l.layer]} v{l.version}
            </button>
          ))}
          {!!conversations.length && <button onClick={() => jump('qa')}># 澄清问答 ({conversations.length})</button>}
        </nav>
      )}
      {layers.map((l) => (
        <section key={l.id} id={prefix + l.layer} tabIndex={-1} className="wi-card wi-layer" data-state={l.status}>
          <div className="wi-line wd-card-head">
            <span className="wi-kind" data-kind={l.layer}>
              {layerNames[l.layer]}
            </span>
            <b>{l.layer}.md</b>
            <small>v{l.version}</small>
            <span className="wi-status wi-right" data-state={l.status}>
              {layerStatus(l.status)}
            </span>
            {l.reviewers?.map((r, i) => (
              <small key={i} title={layerNames[l.layer] + '评审人 · ' + (r.approved ? '已确认' : '待确认')}>
                <span className="wi-avatar" data-tone={l.layer}>
                  {r.name[0]}
                </span>{' '}
                {r.name} {r.approved && l.approvedAt && ' · ' + time(l.approvedAt)}
              </small>
            ))}
          </div>
          {l.layer === 'requirements' && context.goal && <div className="wi-goal">{context.goal}</div>}
          {l.layer === 'tasks' && !!context.planTasks?.length && (
            <ol>
              {context.planTasks.map((task, i) => (
                <li key={i}>{task}</li>
              ))}
            </ol>
          )}
          {l.prUrl?.startsWith('https://') && (
            <div className="wi-line wd-ref">
              <a target="_blank" rel="noreferrer" href={l.prUrl}>
                {l.prNumber ? '规格 PR #' + l.prNumber + ' · ' : ''}
                {l.status === 'in_review' ? '在 PR 中评审' : '查看规格 PR'} ↗
              </a>
            </div>
          )}
        </section>
      ))}
      {children}
      {!!conversations.length && (
        <section tabIndex={-1} id={prefix + 'qa'} className="wi-card wd-qa">
          <h3>
            <MessageSquare size={14} /> 澄清问答记录 <small>{conversations.length}</small>
          </h3>
          {conversations.map((c) => (
            <div key={c.id}>
              <b>{c.question}</b>
              <p>{c.answer || '待回答'}</p>
            </div>
          ))}
        </section>
      )}
      {!!refs.length && (
        <section className="wi-card">
          <h3>上下文引用（只读）</h3>
          {refs.map((ref) => (
            <div className="wd-ref" key={ref}>
              <CopyValue text={ref} label="引用" />
            </div>
          ))}
        </section>
      )}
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
  const events: {
    category: string;
    key: string;
    title: string;
    at: string;
    status: string;
    detail?: string | undefined;
    layer?: InspectorContext['layers'][number];
    run?: InspectorContext['runs'][number];
  }[] = [
    ...(context.conversations ?? []).map((c) => ({
      category: '人机问答',
      key: c.id,
      title: c.question,
      detail: c.answer,
      status: c.resolvedAt ? '已回答' : '待回答',
      at: c.resolvedAt ?? c.createdAt,
    })),
    ...context.layers.map((l) => ({
      category: '审批与门禁',
      key: l.id,
      title: (layerNames[l.layer] ?? l.layer) + ' v' + l.version,
      status: layerStatus(l.status),
      at: l.approvedAt ?? l.createdAt ?? '',
      layer: l,
    })),
    ...context.steps.map((s) => ({
      category: s.stepKind === 'human_gate' ? '审批与门禁' : '步骤',
      key: s.stepId,
      title: s.title ?? s.catalogKey,
      status: runStatus(s.status)?.label ?? s.status,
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
      status: runStatus(r.status)?.label ?? r.status,
      at: r.updatedAt,
      run: r,
    })),
    ...(context.auditEvents ?? []).map((e) => ({
      category: /^(?:github|jira|connect|webhook)\./.test(e.action) ? '外部同步' : '审计',
      key: e.id,
      title: e.action,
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
      [e.title, e.status, e.category, e.detail, e.at].join(' ').toLowerCase().includes(search),
  );
  return (
    <>
      <div className="wd-filter wi-line">
        {['全部', '审批与门禁', '执行与续修', '外部同步', '人机问答', '步骤', '审计'].map((c) => (
          <button key={c} aria-pressed={category === c} onClick={() => setCategory(c)}>
            {c}
          </button>
        ))}
        <label className="wi-right">
          <Search size={14} />
          <input
            type="search"
            aria-label="检索事件"
            placeholder="检索事件…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <button aria-label="切换时间排序" onClick={() => setDescending(!descending)}>
          {descending ? '倒序' : '正序'}
        </button>
        {trace && (
          <div className="wd-trace wi-line">
            全链路追踪 <CopyValue text={trace} label="追踪链路 ID" />
            <a
              className="wi-right"
              href={'/admin/traces?' + new URLSearchParams({ work: context.workKey ?? context.id, trace }).toString()}
            >
              在管理控制台查看链路 ↗
            </a>
          </div>
        )}
      </div>
      <div className="wd-events">
        {filtered.map((e) => (
          <article key={e.category + e.key} className={'wi-card' + (e.layer ? ' wi-layer' : '')}>
            <div className="wi-line">
              <span className="wi-kind">{e.category}</span>
              {e.run ? (
                <button className="wd-link" onClick={() => openRun(e.key)}>
                  {e.title}
                </button>
              ) : (
                <b>{e.title}</b>
              )}
              {e.status && <small>{e.status}</small>}
              {e.at && (
                <time dateTime={e.at} className="wi-right">
                  {new Date(e.at).toLocaleString('zh-CN')}
                </time>
              )}
            </div>
            {e.detail && <p>{e.detail}</p>}
            {e.layer && (
              <p>
                {e.layer.reviewers?.map((r) => r.name + ' · ' + (r.approved ? '已确认' : '待确认')).join('、')}{' '}
                {e.layer.prUrl?.startsWith('https://') && (
                  <a href={e.layer.prUrl} target="_blank" rel="noreferrer">
                    查看规格 PR ↗
                  </a>
                )}
              </p>
            )}
          </article>
        ))}
        {!filtered.length && (
          <div role="status" className="wi-empty">
            {events.length ? '没有匹配的事件' : '暂无活动记录'}
          </div>
        )}
      </div>
    </>
  );
}
