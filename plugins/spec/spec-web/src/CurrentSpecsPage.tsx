import { Changes, Editor, Overlay, Close } from './Lifecycle.js';
// B8 Current Specifications, Traceability & 3-Source Drift Findings Page (SF-8 T010, D-9, R-spec-009, TC-UI-005).
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { DriftSourceKind, SpecSearchHit } from '@fasrun/plugin-spec-common';
import { AlertTriangle, BookOpen, CheckCircle2, FileText, Search, Plus, Select } from '@fasrun/ui';
import type { SpecDriftFindingView, SpecRequirementItem, SpecWebActions, SpecWebStateSnapshot } from './types.js';

import { RepositoryExplorer } from './RepositoryExplorer.js';
import type { RepositorySpecsProps } from './types.js';
import { livingSpecsStyles } from './living-specs-styles.js';
import { SpecInspector, type InspectorTab } from './SpecInspector.js';

export interface CurrentSpecsPageProps {
  readonly target?: SpecSearchHit | undefined;
  switcher?: React.ReactNode;
  controls?: React.ReactNode;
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
  confirm,
  setConfirm,
  drifts,
  requirements,
  canCreateFixWork,
  actions,
  locate,
  source,
  setSource,
  checked,
}: {
  confirm: string;
  setConfirm: (id: string) => void;
  drifts: SpecWebStateSnapshot['drifts'];
  requirements: SpecWebStateSnapshot['requirements'];
  canCreateFixWork: boolean;
  actions: SpecWebActions;
  locate: (id: string) => void;
  source: string;
  setSource: (kind: string) => void;
  checked: boolean;
}) {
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
                <Overlay small label="确认发起修正工作" close={() => setConfirm('')}>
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
                </Overlay>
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
  const missing = spec.scenarios.filter((sc) =>
    sc.traceStatus ? ['missing', 'failing'].includes(sc.traceStatus) : !sc.tracedTestIds.length,
  ).length;
  const text = [
    spec.id,
    spec.title,
    spec.body,
    spec.repo,
    spec.capabilityLabel,
    spec.specPath,
    ...spec.scenarios.flatMap((sc) => [
      sc.id,
      sc.title,
      sc.body,
      sc.given,
      sc.when,
      sc.then,
      ...sc.tracedTestIds,
      ...(sc.testFiles ?? []),
    ]),
  ]
    .join(' ')
    .toLowerCase();
  return { spec, related, pending, fixing, verified, missing, text, all: true };
}

function Heading({ children }: { children?: React.ReactNode }) {
  return (
    <header className="page-header">
      <div className="page-header-left">
        <div className="page-icon-badge">
          <BookOpen size={20} />
        </div>
        <div>
          <h1 className="page-title">规格</h1>
          <p className="page-subtitle">
            规格目录 <span className="mono">fasrun/specs/</span> · 按仓库与能力管理需求基线、测试追溯与失败项核对
          </p>
        </div>
      </div>
      <div className="page-header-right">{children}</div>
    </header>
  );
}
export function CurrentSpecsPage(props: CurrentSpecsPageProps | RepositorySpecsProps) {
  return (
    <div className="living-specs" data-testid="page-current-specs">
      <style>{livingSpecsStyles}</style>
      {'source' in props ? (
        <RepositoryExplorer
          key={props.orgId}
          {...props}
          heading={<Heading />}
          renderDetail={(detail) => <SpecsContent key={detail.state.repo} {...detail} />}
        />
      ) : (
        <SpecsContent key={props.state.orgId} {...props} />
      )}
    </div>
  );
}
const labels = ['现行规格', '进行中的变更', '已归档', '漂移核对'];
const filters = ['全部', '失败 / 异常', '变更中', '全部通过'];
const size = 6;
function SpecsContent({
  state,
  actions,
  canCreateFixWork = true,
  target,
  localQuery,
  clearQuery,
  controls,
  switcher,
}: CurrentSpecsPageProps) {
  const { requirements, drifts, lifecycle } = state;
  const checked = state.traceVerified !== false;
  const submit = canCreateFixWork ? actions.submit : undefined;
  const [confirm, setConfirm] = useState('');
  const [view, setView] = useState(0);
  const [domain, setDomain] = useState('');
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState(0);
  const [sort, setSort] = useState('issue');
  const [query, setQuery] = useState('');
  const [source, setSource] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [evidence, setEvidence] = useState<SpecDriftFindingView>();
  const [inspector, setInspector] = useState<{ id: string; tab: InspectorTab }>();
  const [editor, setEditor] = useState<{ spec?: SpecRequirementItem }>();
  const tabs = useId();
  const search = (localQuery ?? query).trim().toLowerCase();
  const pending = drifts.filter((d) => d.status === 'open');
  const changes = lifecycle?.changes ?? [];
  const active = changes.filter((c) => !['archived', 'rejected'].includes(c.status));
  const archived = changes.filter((c) => c.status === 'archived');
  const domains = new Map(requirements.map((r) => [r.capability, r.capabilityLabel]));
  const items = useMemo(() => {
    const byId = new Map<string, SpecDriftFindingView[]>();
    for (const d of drifts) {
      const key = JSON.stringify([d.repo, d.capability, d.requirementId]);
      const group = byId.get(key) ?? [];
      group.push(d);
      byId.set(key, group);
    }
    const results = new Map(
      lifecycle?.reports.flatMap((r) =>
        r.results.map((sc) => [r.capability + '#' + sc.scenarioId, sc.passed] as const),
      ),
    );
    const requests = new Map(
      lifecycle?.changes
        .filter((c) => c.status !== 'archived' && c.status !== 'rejected')
        .map((c) => [c.request?.capability + '#' + c.request?.requirementId, c]),
    );
    return requirements.map((spec) => {
      const item = summarize(spec, byId.get(JSON.stringify([spec.repo, spec.capability, spec.id])) ?? []);
      const runs = spec.scenarios.map((sc) => results.get(spec.capability + '#' + sc.id));
      const failed = runs.filter((v) => v === false).length;
      const passed = runs.length > 0 && runs.every((v) => v === true);
      const change = requests.get(spec.capability + '#' + spec.id);
      const issue = !!(item.pending || failed || item.missing);
      const traced = spec.scenarios.filter((sc) =>
        sc.traceStatus ? sc.traceStatus === 'covered' : sc.tracedTestIds.length,
      ).length;
      return { ...item, failed, passed, change, issue, traced, match: [true, issue, !!change, passed && !issue] };
    });
  }, [requirements, drifts, lifecycle]);
  const groups = new Map<string, typeof items>();
  for (const item of items) {
    const key = item.spec.capability;
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  const selected = items.find((i) => specKey(i.spec) === inspector?.id);
  const visible = items.filter((i) => (!domain || domain === i.spec.capability) && i.text.includes(search));
  const ordered = visible
    .filter((i) => i.match[filter])
    .sort(
      (a, b) =>
        (sort === 'issue'
          ? Number(b.issue) - Number(a.issue)
          : sort === 'changing'
            ? Number(!!b.change) - Number(!!a.change)
            : 0) || a.spec.id.localeCompare(b.spec.id),
    );
  const index = Math.min(page, Math.max(0, Math.ceil(ordered.length / size) - 1));
  const start = index * size;
  function reset(cap = '', mode = 0) {
    setDomain(cap);
    setFilter(mode);
    setPage(0);
    setView(0);
    setQuery('');
    clearQuery?.();
  }
  function locate(key: string) {
    const match = items.find((i) => specKey(i.spec) === key);
    if (!match) return;
    const cap = match.spec.capability;
    reset(cap);
    const sorted = items.filter((i) => i.spec.capability === cap).sort((a, b) => a.spec.id.localeCompare(b.spec.id));
    setSort('id');
    setPage(Math.floor(sorted.indexOf(match) / size));
    highlight('spec-' + key);
  }
  const located = useRef<SpecSearchHit | undefined>(undefined);
  useEffect(() => {
    if (search) {
      setPage(0);
      setView(0);
      setDomain('');
      setFilter(0);
    }
  }, [search]);
  useEffect(() => {
    if (!target || located.current === target) return;
    located.current = target;
    const match = requirements.find(
      (r) => r.repo === target.repo && r.specPath === target.specPath && r.id === target.requirementId,
    );
    if (match) locate(specKey(match));
  }, [target, requirements]);
  function drift(d?: SpecDriftFindingView) {
    setView(3);
    setSource('');
    setEvidence(undefined);
    setInspector(undefined);
    if (d) highlight('drift-' + d.id);
  }
  const panel = (
    <DriftPanel
      {...{ confirm, setConfirm, drifts, requirements, canCreateFixWork, actions, locate, source, setSource, checked }}
    />
  );
  const scenes = items.reduce((n, i) => n + i.spec.scenarios.length, 0);
  const covered = items.reduce((n, i) => n + i.traced, 0);
  const groupNames = new Set(requirements.map((r) => r.repo));
  const counts = [items.length, active.length, archived.length, pending.length];
  const quick = (f: number) => reset('', f);
  return (
    <>
      <Heading>
        {switcher}
        <button className={'header-status-pill ' + (pending.length ? 'has-warn' : '')} onClick={() => drift()}>
          <AlertTriangle size={15} />
          {!checked && !pending.length ? '漂移未核对' : '漂移提示 ' + pending.length + ' 条'}
        </button>
        {submit && (
          <button
            className="btn btn-primary"
            onClick={() => {
              setView(0);
              setEditor({});
            }}
          >
            <Plus size={14} />
            新增规格
          </button>
        )}
      </Heading>
      <div className="page-tabs-bar">
        <div className="page-tabs-nav spec-tabs" role="tablist" aria-label="规格视图">
          {labels.map((l, i) => (
            <button
              key={l}
              className={'page-tab-btn ' + (view === i ? 'active' : '')}
              id={tabs + i}
              role="tab"
              aria-selected={view === i}
              aria-controls={tabs + 'panel'}
              tabIndex={view === i ? 0 : -1}
              onKeyDown={(e) => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
                e.preventDefault();
                const to = e.key === 'Home' ? 0 : e.key === 'End' ? 3 : (view + (e.key === 'ArrowLeft' ? 3 : 1)) % 4;
                setView(to);
                document.getElementById(tabs + to)?.focus();
              }}
              onClick={() => setView(i)}
            >
              {l}
              <span className="page-tab-count tabular">{counts[i]}</span>
            </button>
          ))}
        </div>
        <div className="page-tabs-meta kpi-grid">
          <span>
            {groupNames.size || 1} 个仓库、{domains.size} 个能力 ·{' '}
            {checked && scenes
              ? '追溯 ' + Math.round((100 * covered) / scenes) + '%'
              : !checked
                ? '未核对（—）'
                : '暂无场景'}
          </span>
          <button className="inline-stat-btn ok" onClick={() => quick(3)}>
            <span className="st-dot ok" />
            主干通过 {lifecycle?.reports.length ? items.filter((i) => i.match[3]).length : '—'}
          </button>
          <button className="inline-stat-btn err" onClick={() => quick(1)}>
            <span className="st-dot fail" />
            失败/异常 {items.filter((i) => i.issue).length}
          </button>
        </div>
      </div>
      <div role="tabpanel" id={tabs + 'panel'} aria-labelledby={tabs + view} className="spec-stack">
        {view === 3 ? (
          panel
        ) : view !== 0 ? (
          <Changes items={view === 1 ? active : archived} />
        ) : (
          <>
            {pending.length > 0 && (
              <section className="drift-strip">
                <div className="drift-strip-head">
                  <div className="drift-strip-title">
                    <AlertTriangle size={14} />
                    <button onClick={() => drift()}>漂移提示 {pending.length} 条</button>
                    <span className="drift-strip-note">
                      来源：追溯、绕过规格的修改、定期核对 · 经成员确认后才发起修正工作
                    </span>
                  </div>
                  <button
                    className="btn btn-sm btn-ghost"
                    aria-expanded={expanded}
                    onClick={() => setExpanded(!expanded)}
                  >
                    {expanded ? '收起 ⌃' : '展开 ⌄'}
                  </button>
                </div>
                {expanded && (
                  <div className="drift-strip-body">
                    {pending.map((d) => (
                      <div className="drift-item-row" key={d.id}>
                        <span className="drift-item-left">
                          <span className="pill pill-muted">{DRIFT_SOURCE_LABELS[d.sourceKind]}</span>
                          <span className="drift-item-msg">{d.title}</span>
                          <span className="drift-item-meta">{d.repo}</span>
                        </span>
                        <span className="drift-item-actions">
                          <button className="btn btn-xs btn-outline" onClick={() => setEvidence(d)}>
                            查看证据
                          </button>
                          {canCreateFixWork && (
                            <button
                              className="btn btn-xs btn-primary"
                              onClick={() => {
                                drift(d);
                                setConfirm(d.id);
                              }}
                            >
                              发起工作修正
                            </button>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
            {evidence && (
              <Overlay label="漂移详情" close={() => setEvidence(undefined)}>
                <div className="drawer-header drawer-header-top">
                  <h2 className="drawer-title">{evidence.title}</h2>
                  <Close onClick={() => setEvidence(undefined)} />
                </div>
                <div className="drawer-body">
                  <div className="d-card">
                    <p>{evidence.summary}</p>
                    <code>{evidence.affectedPath}</code>
                  </div>
                  <pre className="code-view">{JSON.stringify(evidence.evidence, null, 2)}</pre>
                </div>
                <div className="drawer-footer">
                  <button className="btn btn-outline" onClick={() => drift(evidence)}>
                    前往漂移核对
                  </button>
                </div>
              </Overlay>
            )}
            <div className="main-card">
              <aside className="tree-pane">
                <div className="tree-pane-head">
                  仓库能力树<span>{domains.size} 能力</span>
                </div>
                <div className="tree-pane-body">
                  <div className="repo-group">
                    <button className="repo-header-row" onClick={() => reset()}>
                      <span className="repo-header-left">{state.repo ?? '全部仓库'}</span>
                      <span className="repo-total">{items.length}</span>
                    </button>
                    {[...domains].map(([id, name]) => {
                      const list = groups.get(id) ?? [];
                      return (
                        <button
                          data-testid={'cap-filter-' + id}
                          key={id}
                          aria-pressed={domain === id}
                          className={'cap-nav-btn ' + (domain === id ? 'active' : '')}
                          onClick={() => reset(id)}
                        >
                          <span className="cap-nav-left">
                            <FileText size={14} />
                            {name}
                          </span>
                          <span className="cap-nav-right">
                            {list.some((i) => i.change) && <span className="tag-changing">变更中</span>}
                            {list.some((i) => i.pending) && <span className="dot-warn" />}
                            {list.length}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="tree-pane-foot">
                  点击需求查看来源预览、用例追溯与失败项。
                  {!checked && (
                    <button className="locate-link" onClick={() => drift()}>
                      前往漂移核对
                    </button>
                  )}
                </div>
              </aside>
              <section className="table-pane">
                <div className="table-toolbar">
                  <div className="filter-pill-bar">
                    {filters.map((label, i) => (
                      <button
                        key={label}
                        className={'filter-pill-btn ' + (filter === i ? 'active' : '')}
                        aria-pressed={filter === i}
                        onClick={() => {
                          setFilter(i);
                          setPage(0);
                        }}
                      >
                        {label}
                        <span className="pill-cnt">{visible.filter((v) => v.match[i]).length}</span>
                      </button>
                    ))}
                  </div>
                  <div className="toolbar-right">
                    {controls ?? (
                      <label className="search-wrap">
                        <Search size={14} />
                        <input
                          className="input"
                          aria-label="搜索规格"
                          value={query}
                          placeholder="搜索编号、标题、TC-* 或单测…"
                          onChange={(e) => setQuery(e.target.value)}
                        />
                      </label>
                    )}
                    <Select
                      aria-label="规格排序"
                      value={sort}
                      onValueChange={(v) => {
                        setSort(v);
                        setPage(0);
                      }}
                    >
                      <option value="issue">按异常失败优先</option>
                      <option value="changing">按进行中优先</option>
                      <option value="id">按编号升序</option>
                    </Select>
                  </div>
                </div>
                <div
                  className="table-scroll"
                  key={JSON.stringify([domain, index, filter, sort, search])}
                  tabIndex={0}
                  role="region"
                  aria-label="规格需求列表"
                >
                  <table className="spec-table">
                    <thead>
                      <tr>
                        {['需求与规格', '所属能力', '场景与用例追溯', '主干状态', '进行中变更 / 失败项', '操作'].map(
                          (col, i) => (
                            <th key={col} style={{ width: [32, 12, 17, 12, 14, 13][i] + '%' }}>
                              {col}
                            </th>
                          ),
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {ordered.slice(start, start + size).map((item) => {
                        const { spec: r, issue, change, passed, failed, pending: count, traced } = item;
                        const key = specKey(r);
                        const open = (tab: InspectorTab = 'source') => setInspector({ id: key, tab });
                        const file = r.scenarios.flatMap((sc) => sc.testFiles ?? sc.tracedTestIds)[0];
                        return (
                          <tr
                            tabIndex={-1}
                            key={key}
                            id={'spec-' + key}
                            data-testid={'spec-req-' + r.id}
                            className={
                              (selected === item ? 'selected ' : issue ? 'has-issue ' : '') +
                              (item.verified ? 'bar-ok' : '')
                            }
                            onClick={() => open()}
                          >
                            <td>
                              <div className="req-cell">
                                <div className={'req-icon-circle ' + (issue ? 'fail' : 'ok')}>
                                  {issue ? <AlertTriangle size={15} /> : <FileText size={15} />}
                                </div>
                                <div className="req-main-text">
                                  <button className="sc-title-btn req-line-1">
                                    <span className="req-code mono">{r.id}</span>
                                    <span className="req-name" title={r.title}>
                                      {r.title}
                                    </span>
                                  </button>
                                  <span className="req-line-2">{r.specPath}</span>
                                </div>
                              </div>
                            </td>
                            <td>
                              <span className="cap-badge-cell">{r.capabilityLabel}</span>
                            </td>
                            <td>
                              <button
                                className="scene-cell"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  open('tests');
                                }}
                              >
                                <span className="scene-main">
                                  {checked ? '追溯 ' + traced + '/' + r.scenarios.length + ' 场景' : '未核对（—）'}
                                </span>
                                {file && (
                                  <span className="scene-sub-pill mono" title={file}>
                                    {file.split('/').pop()}
                                  </span>
                                )}
                              </button>
                            </td>
                            <td>
                              <span className="status-inline">
                                <span
                                  className={'st-dot ' + (failed ? 'fail' : passed ? 'ok' : item.missing ? 'warn' : '')}
                                />
                                {failed ? '测试失败' : passed ? '全部通过' : item.missing ? '缺少用例' : '未采集'}
                              </span>
                            </td>
                            <td>
                              <div className="delta-cell">
                                {change && (
                                  <button
                                    className="tag-changing"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      open('changes');
                                    }}
                                  >
                                    变更中
                                  </button>
                                )}
                                {item.fixing && '修正工作进行中'}
                                {issue ? (
                                  <button
                                    className="delta-fail-note"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      open('drifts');
                                    }}
                                  >
                                    {failed +
                                      count +
                                      (item.related.some(
                                        (d) => d.status === 'open' && d.sourceKind === 'missing_test_trace',
                                      )
                                        ? 0
                                        : item.missing)}{' '}
                                    项失败/异常
                                  </button>
                                ) : !change && !item.fixing ? (
                                  '—'
                                ) : (
                                  ''
                                )}
                              </div>
                            </td>
                            <td>
                              <div className="row-actions-cell">
                                {submit && (
                                  <button
                                    className="text-action-btn"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditor({ spec: r });
                                    }}
                                  >
                                    编辑
                                  </button>
                                )}
                                <button
                                  className="btn btn-outline btn-xs"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    open(issue ? 'drifts' : 'source');
                                  }}
                                >
                                  {issue ? '查看异常' : '详情'}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {!ordered.length && (
                    <div className="empty">{items.length ? '未找到匹配的规格需求' : '暂无现行规格'}</div>
                  )}
                </div>
                <footer className="table-footer">
                  显示 {ordered.length ? start + 1 : 0}–{Math.min(start + size, ordered.length)} / 共 {ordered.length}{' '}
                  条需求
                  <div className="pager-group">
                    {lifecycle?.reports.length
                      ? '最近运行 ' +
                        new Date(Math.max(...lifecycle.reports.map((r) => Date.parse(r.runAt)))).toLocaleString('zh-CN')
                      : '暂无主干测试报告'}
                    <div className="pager-btns">
                      <button
                        aria-label="上一页"
                        className="pager-btn"
                        disabled={!index}
                        onClick={() => setPage(index - 1)}
                      >
                        ‹
                      </button>
                      {index + 1} / {Math.ceil(ordered.length / size) || 1}
                      <button
                        aria-label="下一页"
                        className="pager-btn"
                        disabled={start + size >= ordered.length}
                        onClick={() => setPage(index + 1)}
                      >
                        ›
                      </button>
                    </div>
                  </div>
                </footer>
              </section>
            </div>
            {editor && submit && (
              <Editor
                spec={editor.spec}
                repo={state.repo!}
                capability={domain}
                revision={lifecycle!.revision}
                submit={submit}
                close={() => setEditor(undefined)}
                back={!!selected}
                done={() => {
                  setEditor(undefined);
                  setInspector(undefined);
                  setView(1);
                }}
              />
            )}
            {selected && inspector && !editor && (
              <SpecInspector
                spec={selected.spec}
                drifts={selected.related}
                initial={inspector.tab}
                close={() => setInspector(undefined)}
                lifecycle={lifecycle}
                submit={submit}
                edit={() => setEditor({ spec: selected.spec })}
                fix={drift}
              />
            )}
          </>
        )}
      </div>
      {!state.repo && view === 0 && panel}
    </>
  );
}
