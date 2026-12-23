// B8 Current Specifications, Traceability & 3-Source Drift Findings Page (SF-8 T010, D-9, R-spec-009, TC-UI-005).
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { DriftSourceKind, SpecSearchHit } from '@fasrun/plugin-spec-common';
import { AlertTriangle, BookOpen, CheckCircle2, FileText, Search, X } from '@fasrun/ui';
import type { SpecDriftFindingView, SpecRequirementItem, SpecWebActions, SpecWebStateSnapshot } from './types.js';

import { RepositoryExplorer } from './RepositoryExplorer.js';
import type { RepositorySpecsProps } from './types.js';
import { livingSpecsStyles } from './living-specs-styles.js';
import { SpecInspector, CopyButton, type InspectorTab } from './SpecInspector.js';

export interface CurrentSpecsPageProps {
  readonly target?: SpecSearchHit | undefined;
  readonly localQuery?: string | undefined;
  readonly clearQuery?: (() => void) | undefined;
  readonly state: SpecWebStateSnapshot;
  readonly actions: SpecWebActions;
  readonly canCreateFixWork?: boolean;
}

const DRIFT_SOURCE_LABELS: Readonly<Record<DriftSourceKind, string>> = {
  missing_test_trace: '缺失用例追溯',
  untracked_spec_change: '绕过变更目录',
  periodic_agent_audit: '每周漂移核对',
};

const statuses = {
  all: '全部状态',
  pending: '存在待修正漂移',
  missing: '缺失用例追溯',
  verified: '已同步验证',
  fixing: '已发起修正工作',
};
type Filter = keyof typeof statuses;
const driftLabels = { work_created: '已发起修正', dismissed: '已忽略', resolved: '已解决', open: '待处理' };
function highlight(id: string) {
  requestAnimationFrame(() => {
    const el = document.getElementById(id);
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView?.({ block: 'center' });
    el.classList.remove('pulse-hl');
    requestAnimationFrame(() => el.classList.add('pulse-hl'));
  });
}
function DriftPanel({
  drifts,
  requirements,
  canCreateFixWork,
  actions,
  locate,
  source,
  setSource,
  checked,
}: {
  drifts: SpecWebStateSnapshot['drifts'];
  requirements: SpecWebStateSnapshot['requirements'];
  canCreateFixWork: boolean;
  actions: SpecWebActions;
  locate: (id: string) => void;
  source: string;
  setSource: (kind: string) => void;
  checked: boolean;
}) {
  const [confirm, setConfirm] = useState('');
  const submitted = useRef(new Set<string>());
  const pending = drifts.filter((d) => d.status === 'open').length;
  const visible = drifts.filter((d) => !source || source === d.sourceKind);
  async function submit(d: SpecDriftFindingView) {
    if (!canCreateFixWork || d.status !== 'open' || confirm !== d.id || submitted.current.has(d.id)) return;
    submitted.current.add(d.id);
    try {
      await actions.createDriftFixWork(d);
      setConfirm('');
    } catch {
      submitted.current.delete(d.id);
    }
  }
  return (
    <section className="drift-panel">
      <div className={'dp-head' + (pending ? '' : ' all-clear')}>
        <div className="dp-head-left">
          <h2 className="dp-title">
            {pending ? <AlertTriangle size={16} color="var(--warn-tx)" /> : <CheckCircle2 size={16} />}
            漂移核对
          </h2>
          <span data-testid="specs-open-drift-count" className={pending ? 'pill pill-warn' : 'pill pill-ok'}>
            {!pending && !checked ? '未核对（—）' : pending + ' 待处理'}
          </span>
          <span className="dp-hint">修正工作必须经成员显式确认后发起</span>
        </div>
        <div className="dp-head-right">
          {Object.entries({ '': '全部', ...DRIFT_SOURCE_LABELS }).map(([kind, label]) => (
            <button
              key={kind}
              className={'df-pill' + (source === kind ? ' active' : '')}
              aria-pressed={source === kind}
              onClick={() => {
                setConfirm('');
                setSource(kind);
              }}
            >
              {label} <span className="tabular">{drifts.filter((d) => !kind || d.sourceKind === kind).length}</span>
            </button>
          ))}
          {actions.scan && canCreateFixWork && (
            <button className="btn btn-primary" disabled={actions.busy} onClick={actions.scan}>
              执行漂移核对
            </button>
          )}
        </div>
      </div>

      <div className="dp-body">
        {!visible.length && (
          <div className="empty">
            {checked ? '暂无漂移记录' : canCreateFixWork ? '尚未采集测试追溯，请执行漂移核对。' : '尚未采集测试追溯。'}
          </div>
        )}
        {visible.map((d) => {
          const open = d.status === 'open';
          const target = requirements.find(
            (r) => r.repo === d.repo && r.capability === d.capability && r.id === d.requirementId,
          );
          return (
            <div
              key={d.id}
              tabIndex={-1}
              id={'drift-' + d.id}
              className={'drift-row' + (open ? '' : ' confirmed')}
              data-testid={'drift-card-' + d.sourceKind}
            >
              <div className="dr-main">
                <div className="dr-left">
                  <div className="dr-title-line">
                    <span className={open ? 'pill pill-warn' : 'pill pill-muted'}>
                      {open && <AlertTriangle size={12} />}
                      {DRIFT_SOURCE_LABELS[d.sourceKind]}
                    </span>
                    <span className="dr-title">{d.title}</span>
                  </div>
                  <div className="dr-desc">{d.summary}</div>
                  {d.evidence && (
                    <details>
                      <summary>查看证据与关联路径</summary>
                      <pre className="code-view">{JSON.stringify(d.evidence, null, 2)}</pre>
                    </details>
                  )}
                  <div className="dr-meta">
                    <span className="meta-chip">{d.repo}</span>
                    <span className="meta-chip">{d.affectedPath}</span>
                    {target && (
                      <button className="locate-link" onClick={() => locate(specKey(target))}>
                        定位至 {target.id} ↓
                      </button>
                    )}
                  </div>
                </div>
                <div className="dr-right">
                  {open ? (
                    canCreateFixWork && (
                      <button
                        className="btn btn-outline btn-sm"
                        data-testid={'drift-start-fix-' + d.id}
                        aria-expanded={confirm === d.id}
                        onClick={() => setConfirm(d.id)}
                      >
                        发起工作修正
                      </button>
                    )
                  ) : (
                    <span data-testid={'drift-fixed-badge-' + d.id} className="pill pill-info">
                      {driftLabels[d.status]} {d.fixWorkId}
                    </span>
                  )}
                </div>
              </div>
              {open && canCreateFixWork && confirm === d.id && (
                <div className="confirm-box" data-testid={'drift-confirm-box-' + d.id}>
                  <div className="cb-text">确认以您的身份在 {d.repo} 创建规格漂移修正工作？</div>
                  <div className="cb-bottom">
                    <button
                      className="btn btn-primary btn-sm"
                      data-testid={'drift-confirm-submit-' + d.id}
                      disabled={actions.busy}
                      onClick={() => void submit(d)}
                    >
                      确认发起
                    </button>
                    <button className="btn btn-outline btn-sm" onClick={() => setConfirm('')}>
                      取消
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function specKey(spec: SpecRequirementItem) {
  return JSON.stringify([spec.repo, spec.specPath, spec.id]);
}
function summarize(spec: SpecRequirementItem, related: SpecWebStateSnapshot['drifts']) {
  const pending = related.filter((d) => d.status === 'open').length;
  const fixing = related.some((d) => d.status === 'work_created');
  const verified = !pending && !fixing && spec.status === 'verified';
  const missing = spec.scenarios.some((sc) =>
    sc.traceStatus ? ['missing', 'failing'].includes(sc.traceStatus) : !sc.tracedTestIds.length,
  );
  const text = [
    spec.id,
    spec.title,
    spec.body,
    spec.repo,
    spec.capabilityLabel,
    spec.specPath,
    ...spec.scenarios.flatMap((sc) => [sc.id, sc.title, sc.body, sc.given, sc.when, sc.then, ...sc.tracedTestIds]),
  ]
    .join(' ')
    .toLowerCase();
  return { spec, related, pending, fixing, verified, missing, text, all: true };
}

function SpecCard({
  item,
  compact,
  inspect,
  jump,
}: {
  item: ReturnType<typeof summarize>;
  compact: boolean;
  inspect: (tab: InspectorTab) => void;
  jump: (id: string) => void;
}) {
  const { spec, related, pending, verified, fixing } = item;
  const tone = pending ? 'warn' : verified ? 'ok' : fixing ? 'info' : 'muted';
  const missingDrifts = related.filter((d) => d.sourceKind === 'missing_test_trace' && d.status === 'open');
  return (
    <article
      tabIndex={-1}
      id={'spec-' + specKey(spec)}
      data-testid={'spec-req-' + spec.id}
      className={'spec-card bar-' + tone}
    >
      <div className="sc-inner">
        <div className="sc-head-top">
          <div>
            <button className="sc-title-btn" onClick={() => inspect('source')}>
              <span className="mono" style={{ color: 'var(--brand)' }}>
                {spec.id}
              </span>{' '}
              · {spec.title}
            </button>
            <div className="sc-head-meta">
              {spec.capabilityLabel} · <span className="mono">{spec.repo}</span> ·{' '}
              <span className="mono">{spec.specPath}</span>
              <CopyButton text={spec.specPath} />
              {pending > 0 && <strong style={{ color: 'var(--warn-tx)' }}>· {pending} 项待修正漂移</strong>}
            </div>
          </div>
          <div className="sc-actions">
            <button className="btn btn-outline btn-xs" onClick={() => inspect('source')}>
              查看预览
            </button>
            <span className={'pill pill-' + tone}>
              {pending ? '存在待修正漂移' : verified ? '✓ 已同步验证' : fixing ? '修正工作进行中' : '待验证'}
            </span>
          </div>
        </div>
        {!compact && (
          <div className="scenario-list">
            {spec.scenarios.map((sc) => (
              <div key={sc.id} className="scenario-box">
                <div className="scenario-head">
                  <div className="scenario-title">
                    <FileText size={14} />
                    <span>
                      <span className="mono">{sc.id}</span>：{sc.title}
                    </span>
                  </div>
                  <div className="tests">
                    {sc.traceStatus === 'unchecked' ? (
                      <span className="pill pill-muted">未核对（—）</span>
                    ) : sc.traceStatus === 'failing' ? (
                      <button className="pill pill-warn" onClick={() => inspect('tests')}>
                        测试未通过
                      </button>
                    ) : sc.tracedTestIds.length ? (
                      sc.tracedTestIds.map((test) => (
                        <button key={test} className="pill pill-ok pill-btn mono" onClick={() => inspect('tests')}>
                          ✓ 已追溯: {test}
                        </button>
                      ))
                    ) : (
                      <button
                        className="pill pill-warn pill-btn"
                        onClick={() =>
                          missingDrifts.length === 1 && missingDrifts[0] ? jump(missingDrifts[0].id) : inspect('tests')
                        }
                      >
                        缺失用例追溯 →
                      </button>
                    )}
                  </div>
                </div>
                {sc.body ? (
                  <div className="gherkin-grid">
                    {sc.body.split('\n').map((line, index) => {
                      const match = /^\s*(?:[-*]\s+)?(?:\*\*)?(GIVEN|WHEN|THEN|AND|BUT)(?:\*\*)?\s+(.*)$/i.exec(line);
                      return match ? (
                        <div key={index} style={{ display: 'contents' }}>
                          <span className={'g-kw ' + match[1]!.toLowerCase()}>{match[1]!.toUpperCase()}</span>
                          <span className="g-txt">{match[2]}</span>
                        </div>
                      ) : (
                        <div key={index} style={{ gridColumn: '1/-1' }}>
                          {line}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="gherkin-grid">
                    {(['given', 'when', 'then'] as const).map((k) => (
                      <div key={k} style={{ display: 'contents' }}>
                        <span className={'g-kw ' + k}>{k.toUpperCase()}</span>
                        <span className="g-txt">{sc[k]}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
export function CurrentSpecsPage(props: CurrentSpecsPageProps | RepositorySpecsProps) {
  return (
    <div className="living-specs" data-testid="page-current-specs">
      <style>{livingSpecsStyles}</style>
      <header className="page-header">
        <div>
          <h1 className="ph-title">
            <BookOpen size={22} color="var(--brand)" />
            现行规格
          </h1>
          <div className="ph-sub">按仓库浏览需求与场景，核对测试追溯与规格漂移</div>
        </div>
      </header>
      {'source' in props ? (
        <RepositoryExplorer key={props.orgId} {...props} renderDetail={(detail) => <SpecsContent {...detail} />} />
      ) : (
        <SpecsContent key={props.state.orgId} {...props} />
      )}
    </div>
  );
}

function SpecsContent({
  state,
  actions,
  canCreateFixWork = true,
  target,
  localQuery,
  clearQuery,
}: CurrentSpecsPageProps) {
  const { requirements, drifts } = state;
  const checked = state.traceVerified !== false;
  const [driftTab, setDriftTab] = useState(false);
  const [domain, setDomain] = useState('');

  const [status, setStatus] = useState<Filter>('all');
  const [term, setQuery] = useState('');
  const query = localQuery ?? term;
  const [compact, setCompact] = useState(false);
  const tabs = useId();
  const [source, setSource] = useState('');
  const [inspector, setInspector] = useState<{ id: string; tab: InspectorTab } | null>(null);
  const items = useMemo(() => {
    const byId = new Map<string, SpecDriftFindingView[]>();
    for (const d of drifts) {
      const key = JSON.stringify([d.repo, d.capability, d.requirementId]);
      const group = byId.get(key) ?? [];
      group.push(d);
      byId.set(key, group);
    }
    return requirements.map((r) => summarize(r, byId.get(JSON.stringify([r.repo, r.capability, r.id])) ?? []));
  }, [requirements, drifts]);
  useEffect(() => {
    if (localQuery?.trim()) setDriftTab(false);
  }, [localQuery]);
  const located = useRef<SpecSearchHit | undefined>(undefined);
  useEffect(() => {
    if (!target || located.current === target) return;
    located.current = target;
    setDomain(target.capability);
    setStatus('all');
    setCompact(false);
    setDriftTab(false);
    const match = requirements.find(
      (r) => r.repo === target.repo && r.id === target.requirementId && r.specPath === target.specPath,
    );
    if (match) highlight('spec-' + specKey(match));
  }, [target, requirements]);
  const selected = items.find((i) => specKey(i.spec) === inspector?.id);
  const domains = new Map(requirements.map((r) => [r.capability, r.capabilityLabel]));

  const scenes = requirements.flatMap((r) => r.scenarios);
  const traced = scenes.filter((sc) =>
    sc.traceStatus ? sc.traceStatus === 'covered' : sc.tracedTestIds.length,
  ).length;
  const percent = scenes.length ? Math.round((100 * traced) / scenes.length) : 0;
  const pending = drifts.filter((d) => d.status === 'open').length;
  const created = drifts.filter((d) => d.status === 'work_created').length;
  const filtered = items.filter(
    (i) => (!domain || domain === i.spec.capability) && i[status] && i.text.includes(query.trim().toLowerCase()),
  );
  function reset(filter: Filter = 'all') {
    setDomain('');
    clearQuery?.();
    setQuery('');
    setStatus(filter);
  }
  function locate(id: string) {
    setDriftTab(false);
    reset();
    setCompact(false);
    highlight('spec-' + id);
  }
  function jump(id: string) {
    setDriftTab(true);
    setSource('');

    highlight('drift-' + id);
  }
  const metrics = [
    {
      label: '现行规格',
      filter: 'all',
      badge: <span className="pill pill-muted">Living Specs</span>,
      value: items.length,
      desc: '覆盖 ' + domains.size + ' 个能力域 · ' + scenes.length + ' 个业务场景',
    },
    {
      label: '场景追溯覆盖率',
      filter: 'missing',
      badge: <strong style={{ color: 'var(--ok-tx)' }}>{checked && scenes.length ? percent + '%' : '—'}</strong>,
      value: checked ? traced + '/' + scenes.length : '未核对（—）',
      desc: checked
        ? scenes.length - traced + ' 个场景缺失或未通过追溯'
        : canCreateFixWork
          ? '请执行漂移核对'
          : '尚未采集测试追溯',
    },
    {
      label: '待处理漂移',
      filter: 'pending',
      badge: (
        <span className={pending ? 'pill pill-warn' : 'pill pill-muted'}>
          {pending ? '需确认' : !checked ? '未核对' : '已记录'}
        </span>
      ),
      value: !checked && !pending ? '—' : pending,
      color: pending ? 'var(--warn-tx)' : 'var(--ok-tx)',
      desc:
        !pending && checked && traced < scenes.length
          ? '存在追溯缺口，请执行漂移核对'
          : '缺失追溯 · 绕过变更 · 每周核对',
    },
    { label: '已发起修正工作', filter: 'fixing', value: created, color: 'var(--brand)', desc: '经成员显式确认创建' },
  ] satisfies {
    label: string;
    filter: Filter;
    badge?: React.ReactNode;
    value: string | number;
    color?: string;
    desc: string;
  }[];
  return (
    <>
      <section className="kpi-grid">
        {metrics.map((m) => (
          <button
            key={m.filter}
            className="kpi-card"
            onClick={() => {
              const show = m.filter === 'pending' || m.filter === 'fixing' || (m.filter === 'missing' && !checked);
              setDriftTab(show);
              if (show) {
                setSource('');
              } else {
                reset(m.filter);
                highlight('spec-results');
              }
            }}
          >
            <span className="kpi-top">
              {m.label}
              {m.badge}
            </span>
            <span className="kpi-val-row">
              <span className="kpi-val tabular" style={{ color: m.color }}>
                {m.value}
              </span>
            </span>
            {m.filter === 'missing' && checked && (
              <span className="kpi-bar">
                <span className="kpi-bar-fill" style={{ display: 'block', width: percent + '%' }} />
              </span>
            )}
            <span className="kpi-sub">{m.desc}</span>
          </button>
        ))}
      </section>
      <div
        className="spec-tabs"
        role="tablist"
        aria-label="规格视图"
        onKeyDown={(e) => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
          e.preventDefault();
          const next = e.key === 'Home' ? false : e.key === 'End' ? true : !driftTab;
          setDriftTab(next);
          document.getElementById(tabs + (next ? '-drift' : '-spec'))?.focus();
        }}
      >
        <button
          role="tab"
          id={tabs + '-spec'}
          tabIndex={driftTab ? -1 : 0}
          aria-selected={!driftTab}
          aria-controls={tabs + '-catalog'}
          onClick={() => setDriftTab(false)}
        >
          规格目录
        </button>
        <button
          role="tab"
          id={tabs + '-drift'}
          tabIndex={driftTab ? 0 : -1}
          aria-selected={driftTab}
          aria-controls={tabs + '-findings'}
          onClick={() => setDriftTab(true)}
        >
          漂移核对{pending > 0 ? ' · ' + pending : ''}
        </button>
      </div>
      <div role="tabpanel" id={tabs + '-findings'} aria-labelledby={tabs + '-drift'} hidden={!driftTab}>
        {(driftTab || state.traceVerified === undefined) && (
          <DriftPanel {...{ drifts, requirements, canCreateFixWork, actions, locate, source, setSource, checked }} />
        )}
      </div>
      <div role="tabpanel" id={tabs + '-catalog'} aria-labelledby={tabs + '-spec'} hidden={driftTab}>
        {!driftTab && (
          <div className="spec-stack">
            {pending > 0 && (
              <button className="spec-notice" onClick={() => setDriftTab(true)}>
                {pending} 项漂移待处理，查看核对结果 →
              </button>
            )}
            <div className="workspace-grid">
              <aside className="dir-card">
                <h2 className="dir-sec-title">能力域目录</h2>
                <div className="dir-list">
                  {[['', '全部能力域'] as const, ...domains].map(([id, name]) => {
                    const rows = items.filter((i) => !id || i.spec.capability === id);
                    const count = rows.reduce((n, r) => n + r.pending, 0);
                    const synced = rows.every((r) => r.verified);
                    return (
                      <button
                        key={id}
                        data-testid={'cap-filter-' + (id || 'all')}
                        className={'dir-btn' + (domain === id ? ' active' : '')}
                        aria-pressed={domain === id}
                        onClick={() => setDomain(id)}
                      >
                        <span className="dir-left">
                          {id && <span className={'dir-dot ' + (synced ? 'ok' : 'warn')} />}
                          {name}
                        </span>
                        <span className="dir-right tabular">
                          {id && count > 0 && <span className="dir-drift-tag">{count} 漂移</span>}
                          {id && synced && <span style={{ color: 'var(--ok-tx)' }}>已同步</span>}
                          {rows.length}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="dir-div" />
                <h2 className="dir-sec-title">状态筛选</h2>
                <div className="dir-list">
                  {(Object.keys(statuses) as Filter[])
                    .filter((k) => k !== 'fixing' || created)
                    .map((k) => (
                      <button
                        key={k}
                        className={'dir-btn' + (status === k ? ' active' : '')}
                        aria-pressed={status === k}
                        onClick={() => setStatus(k)}
                      >
                        {statuses[k]}
                        <span className="tabular">{items.filter((i) => i[k]).length}</span>
                      </button>
                    ))}
                </div>
              </aside>
              <section className="spec-col" id="spec-results" tabIndex={-1} aria-label="规格列表">
                <div className="spec-toolbar">
                  {localQuery === undefined && (
                    <div className="spec-search">
                      <Search size={15} />
                      <input
                        aria-label="搜索规格"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="搜索规格编号、标题、GIVEN/WHEN/THEN 或 TC-* 用例..."
                      />
                      {query && (
                        <button className="icon-btn" aria-label="清空搜索" onClick={() => setQuery('')}>
                          <X size={13} />
                        </button>
                      )}
                    </div>
                  )}
                  <div className="seg-density">
                    {['展开场景', '紧凑目录'].map((label, i) => (
                      <button
                        key={label}
                        className={'seg-d-btn' + (compact === Boolean(i) ? ' active' : '')}
                        aria-pressed={compact === Boolean(i)}
                        onClick={() => setCompact(Boolean(i))}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                {(domain || query || status !== 'all') && (
                  <div className="active-chips">
                    {domain && (
                      <button className="af-chip" onClick={() => setDomain('')}>
                        {domains.get(domain)} ×
                      </button>
                    )}
                    {status !== 'all' && (
                      <button className="af-chip" onClick={() => setStatus('all')}>
                        {statuses[status]} ×
                      </button>
                    )}
                    <button className="btn btn-ghost btn-xs" onClick={() => reset()}>
                      重置筛选
                    </button>
                  </div>
                )}
                {filtered.map((item) => (
                  <SpecCard
                    key={specKey(item.spec)}
                    item={item}
                    compact={compact}
                    jump={jump}
                    inspect={(tab) => setInspector({ id: specKey(item.spec), tab })}
                  />
                ))}
                {!filtered.length && (
                  <div className="spec-card empty" role="status">
                    {items.length ? (
                      <>
                        <p>当前筛选条件下暂无现行规格</p>
                        <button className="btn btn-outline" onClick={() => reset()}>
                          重置全部筛选
                        </button>
                      </>
                    ) : (
                      '暂无现行规格'
                    )}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}
      </div>
      {inspector && selected && (
        <SpecInspector
          spec={selected.spec}
          drifts={selected.related}
          labels={driftLabels}
          initial={inspector.tab}
          close={() => setInspector(null)}
        />
      )}
    </>
  );
}
