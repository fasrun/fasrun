import livingSpecsCss from './LivingSpecs.module.css';
import {
  Button,
  Radio,
  Textarea,
  DataTable,
  Input,
  Dialog,
  Drawer,
  ExecutionSpinner,
  ListPageHeader,
  PageCreateAction,
  WorkDetailLink,
  WorkNavigation,
  AlertTriangle,
  ChevronDown,
  CircleAlert,
  GitBranch,
  ShieldAlert,
  BookOpen,
  FileText,
  Search,
  Plus,
  Select,
} from '@fasrun/ui';
import { FindingCard } from './FailureCard.js';
import { traceGaps } from './trace-gaps.js';
import { SpecPager, useSpecPagination } from './SpecPager.js';
import { Archive, Changes, Editor, changeStatus } from './Lifecycle.js';
// B8 Current Specifications, Traceability & 3-Source Drift Findings Page (SF-8 T010, D-9, R-spec-009, TC-UI-005).
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { SpecChangeView, DriftSourceKind, SpecRepoSummary, SpecSearchHit } from '@fasrun/plugin-spec-common';
import type { SpecDriftFindingView, SpecRequirementItem, SpecWebActions, SpecWebStateSnapshot } from './types.js';

import { RepositoryExplorer } from './RepositoryExplorer.js';
import type { RepositorySpecsProps, SpecNavigation } from './types.js';
import { SpecInspector, type InspectorTab } from './SpecInspector.js';

export interface CurrentSpecsPageProps extends SpecNavigation {
  readonly target?: SpecSearchHit | undefined;
  switcher?: React.ReactNode;
  repositories?: readonly SpecRepoSummary[];
  pickRepo?: (repo: string) => void;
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
function DriftPrompt({
  d,
  actions,
  close,
  dismiss = false,
}: {
  d: SpecDriftFindingView;
  actions: SpecWebActions;
  close: () => void;
  dismiss?: boolean;
}) {
  const [title, setTitle] = useState(('[规格漂移修正] ' + d.title).slice(0, 300));
  const [category, setCategory] = useState('误报');
  const [notes, setNotes] = useState('');
  const [direction, setDirection] = useState<'code' | 'spec' | 'audit'>(
    d.sourceKind === 'untracked_spec_change' ? 'audit' : 'code',
  );
  const submitting = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const label = dismiss ? '标记忽略' : '确认发起修正工作';
  async function save() {
    if (submitting.current || actions.busy) return;
    submitting.current = true;
    setSaving(true);
    try {
      if (dismiss) await actions.dismissDrift!(d.id, { category, reason: notes.trim() });
      else
        await actions.createDriftFixWork(d, {
          title: title.trim(),
          direction,
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        });
      close();
    } catch {
      submitting.current = false;
      setSaving(false);
      setError(true);
    }
  }
  return (
    <Dialog
      className="spec-modal"
      title={label}
      closeDisabled={saving}
      onClose={() => {
        if (!saving) close();
      }}
      footer={
        <>
          <Button variant="rimless" embedded className="btn btn-outline btn-sm" disabled={saving} onClick={close}>
            取消
          </Button>

          <Button
            variant="primary"
            embedded
            className="btn btn-primary btn-sm"
            data-testid={'drift-confirm-submit-' + d.id}
            disabled={saving || actions.busy || (dismiss ? notes.trim().length < 10 : !title.trim())}
            onClick={() => void save()}
          >
            {dismiss ? '确认忽略' : '确认发起'}
          </Button>
        </>
      }
    >
      <div className="confirm-box" data-testid={'drift-confirm-box-' + d.id}>
        <span className="mono">
          {d.repo} · {d.driftCode}
        </span>
        {dismiss ? (
          <Select aria-label="忽略类别" value={category} onValueChange={setCategory}>
            {['误报', '已由其他测试覆盖', '可接受风险', '其他'].map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </Select>
        ) : (
          <>
            <fieldset>
              <legend>修正方向</legend>
              {(
                [
                  ['code', '修代码补测试'],
                  ['spec', '改规格'],
                  ['audit', '补建受控变更审计'],
                ] as const
              ).map(([key, text]) => (
                <label key={key}>
                  <Radio labelled name="direction" checked={direction === key} onChange={() => setDirection(key)} />
                  {text}
                </label>
              ))}
            </fieldset>
            <label>
              工作标题
              <Input maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
          </>
        )}
        <label>
          {dismiss ? '忽略理由（至少 10 字）' : '补充说明（可选）'}
          <Textarea
            embedded
            className="textarea field-input"
            maxLength={dismiss ? 2000 : 1000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>
        <small>
          {dismiss
            ? '忽略将记录审计，后续可重新激活。'
            : '漂移仅作证据。确认后创建受控工作，Agent 不会自动改写规格或业务代码，变更须经 PR 审批。'}
        </small>
        {error && <span role="alert">操作未完成，请核对权限与漂移状态。</span>}
      </div>
    </Dialog>
  );
}
function DriftDetails({
  showEvidence,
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
  showEvidence: (d: SpecDriftFindingView) => void;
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
  const [dismiss, setDismiss] = useState('');
  const matches = (kind: string, d: SpecDriftFindingView) =>
    kind === 'dismissed' ? d.status === 'dismissed' : !kind || kind === d.sourceKind;
  const visible = drifts.filter((d) => matches(source, d));
  return (
    <div className="drift-strip-body">
      <div className="dp-head-right">
        {Object.entries({ '': '全部', ...DRIFT_SOURCE_LABELS, dismissed: '已忽略' }).map(([kind, label]) => (
          <Button
            variant="rimless"
            embedded
            key={kind}
            className={'df-pill' + (source === kind ? ' active' : '')}
            aria-pressed={source === kind}
            onClick={() => {
              setConfirm('');
              setSource(kind);
            }}
          >
            {label} <span className="tabular">{drifts.filter((d) => matches(kind, d)).length}</span>
          </Button>
        ))}
        {actions.scan && canCreateFixWork && drifts.some((d) => d.status === 'open') && (
          <Button
            variant="primary"
            embedded
            className="btn btn-primary btn-xs"
            disabled={actions.busy}
            onClick={actions.scan}
          >
            执行漂移核对
          </Button>
        )}
      </div>
      {!visible.length && (
        <div className="drift-item-meta">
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
            className="drift-item-row"
            data-testid={'drift-card-' + d.sourceKind}
          >
            <div className="drift-item-left">
              <span className="pill pill-muted">{DRIFT_SOURCE_LABELS[d.sourceKind]}</span>
              <span className="drift-item-msg">
                <code title={d.id}>{d.driftCode}</code> {d.title}
              </span>
              {target ? (
                <Button variant="rimless" embedded className="locate-link" onClick={() => locate(specKey(target))}>
                  定位至 {target.id} ↓
                </Button>
              ) : (
                <span className="drift-item-meta">{d.repo}</span>
              )}
            </div>
            <div className="drift-item-actions">
              <Button variant="rimless" embedded className="btn btn-xs btn-secondary" onClick={() => showEvidence(d)}>
                {d.sourceKind === 'untracked_spec_change' && d.evidence?.commitSha ? '查看提交' : '查看差异'}
              </Button>
              <div className="dr-right">
                {open ? (
                  canCreateFixWork && (
                    <Button
                      variant="primary"
                      embedded
                      className="btn btn-primary btn-xs"
                      data-testid={'drift-start-fix-' + d.id}
                      aria-expanded={confirm === d.id}
                      onClick={() => setConfirm(d.id)}
                    >
                      <Plus size={14} /> 发起工作修正
                    </Button>
                  )
                ) : d.status === 'work_created' && d.fixWorkKey ? (
                  <WorkDetailLink
                    data-testid={'drift-fixed-badge-' + d.id}
                    className="pill pill-blue"
                    workId={d.fixWorkKey}
                  >
                    修正中 · {d.fixWorkKey} ↗
                  </WorkDetailLink>
                ) : (
                  <span data-testid={'drift-fixed-badge-' + d.id} className="pill pill-info">
                    {driftLabels[d.status]} {d.fixWorkKey}
                  </span>
                )}
                {open && canCreateFixWork && actions.dismissDrift && (
                  <Button
                    variant="rimless"
                    embedded
                    className="btn btn-outline btn-xs"
                    disabled={actions.busy}
                    onClick={() => setDismiss(d.id)}
                  >
                    标记忽略
                  </Button>
                )}
                {d.status === 'dismissed' && canCreateFixWork && actions.reopenDrift && (
                  <Button
                    variant="rimless"
                    embedded
                    className="btn btn-outline btn-xs"
                    disabled={actions.busy}
                    onClick={() => void actions.reopenDrift!(d.id).catch(() => undefined)}
                  >
                    重新激活
                  </Button>
                )}
              </div>
            </div>
            {open && canCreateFixWork && confirm === d.id && (
              <DriftPrompt d={d} actions={actions} close={() => setConfirm('')} />
            )}
            {open && canCreateFixWork && dismiss === d.id && (
              <DriftPrompt dismiss d={d} actions={actions} close={() => setDismiss('')} />
            )}
          </div>
        );
      })}
    </div>
  );
}

function specKey(spec: SpecRequirementItem) {
  return JSON.stringify([spec.repo, spec.specPath, spec.id]);
}
function summarize(spec: SpecRequirementItem, related: SpecWebStateSnapshot['drifts']) {
  const open = related.filter((d) => d.status === 'open');
  const pending = open.length;
  const fixing = related.some((d) => d.status === 'work_created');
  const verified = !pending && !fixing && spec.status === 'verified';
  const { missing, gaps } = traceGaps(spec, open);
  const issueScenario = open.find((d) => d.scenarioId)?.scenarioId ?? gaps[0]?.id;
  const traceFailure = missing.some((sc) => sc.traceStatus === 'failing');
  const warningOnly = !traceFailure && open.every((d) => d.sourceKind === 'missing_test_trace');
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
  return {
    spec,
    related,
    issueCount: pending + gaps.length,
    issueScenario,
    warningOnly,
    implementationDrift: open.some((d) => d.sourceKind === 'periodic_agent_audit'),
    traceFailure,
    fixing,
    verified,
    missing: missing.length,
    text,
  };
}

function SpecCaption() {
  return (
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
  );
}
export function CurrentSpecsPage(props: CurrentSpecsPageProps | RepositorySpecsProps) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function focusSearch(e: KeyboardEvent) {
      const input = root.current?.querySelector<HTMLInputElement>('.fr-list-options input[aria-keyshortcuts="/"]');
      if (
        !input ||
        e.defaultPrevented ||
        e.isComposing ||
        e.altKey ||
        e.shiftKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.key !== '/' ||
        (e.target instanceof Element &&
          e.target.closest('input,textarea,select,[contenteditable=true],[role=textbox]')) ||
        document.querySelector('[role="dialog"],[aria-modal="true"]')
      )
        return;
      e.preventDefault();
      input.focus();
      input.select();
    }
    document.addEventListener('keydown', focusSearch);
    return () => document.removeEventListener('keydown', focusSearch);
  }, []);
  return (
    <WorkNavigation.Provider value={props.onOpenWork}>
      <div
        ref={root}
        className={['living-specs fr-list-page', livingSpecsCss['page']].join(' ')}
        data-testid="page-current-specs"
      >
        {'source' in props ? (
          <RepositoryExplorer
            key={props.orgId}
            {...props}
            heading={<SpecCaption />}
            renderDetail={(detail) => <SpecsContent key={detail.state.repo} {...detail} />}
          />
        ) : (
          <SpecsContent key={props.state.orgId} {...props} />
        )}
      </div>
    </WorkNavigation.Provider>
  );
}
const labels = ['现行规格', '进行中的变更', '已归档与设计决策'];
const operations = { create: 'ADDED', edit: 'MODIFIED', delete: 'REMOVED', bind: 'BOUND', unbind: 'UNBOUND' };
const filters = ['全部', '失败 / 异常', '变更中', '全部通过'];

function SpecsContent({
  state,
  actions,
  canCreateFixWork = true,
  target,
  localQuery,
  clearQuery,
  controls,
  switcher,
  repositories,
  pickRepo,
  onOpenRepo,
}: CurrentSpecsPageProps) {
  const { requirements, drifts, lifecycle } = state;
  const checked = state.traceVerified !== false;
  const check = state.mainline;
  const ci = check && { success: 'CI 通过', failure: 'CI 失败', running: 'CI 运行中' }[check.status];
  const ciTone = check?.status === 'success' ? 'ok' : check?.status === 'failure' ? 'fail' : 'unknown';
  const ciTitle =
    check &&
    '仓库级工作流 #' +
      check.runId +
      ' · ' +
      check.revision.slice(0, 8) +
      ' · ' +
      new Date(check.runAt).toLocaleString('zh-CN') +
      '，未上报逐场景结果';
  const submit = canCreateFixWork ? actions.submit : undefined;
  const [confirm, setConfirm] = useState('');
  const [view, setView] = useState(0);
  const [treeOpen, setTreeOpen] = useState(true);
  const [domain, setDomain] = useState('');
  const pagination = useSpecPagination();
  const { page, setPage, size } = pagination;
  const [filter, setFilter] = useState(0);
  const [sort, setSort] = useState('issue');
  const [query, setQuery] = useState('');
  const [source, setSource] = useState('');
  const [expanded, setExpanded] = useState(
    () => !state.repo || new URLSearchParams(window.location.search).get('tab') === 'drifts',
  );
  const [showHistory, setShowHistory] = useState(false);
  const [evidence, setEvidence] = useState<SpecDriftFindingView>();
  const [inspector, setInspector] = useState<{ id: string; tab: InspectorTab }>();
  const [editor, setEditor] = useState<{ spec?: SpecRequirementItem }>();
  const tabs = useId();
  const search = (localQuery ?? query).trim().toLowerCase();
  const pending = drifts.filter((d) => d.status === 'open');
  const hasPending = pending.length > 0;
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
        r.results.map((sc) => [JSON.stringify([r.repo, r.capability, sc.scenarioId]), sc.passed] as const),
      ),
    );
    const requests = new Map<string, SpecChangeView>();
    const history = new Map<string, SpecChangeView>();
    for (const c of lifecycle?.changes ?? []) {
      if (!c.request || c.status === 'rejected') continue;
      const key = JSON.stringify([c.request.repo, c.request.capability, c.request.requirementId]);
      const index = c.status === 'archived' ? history : requests;
      if ((index.get(key)?.updatedAt ?? '') <= c.updatedAt) index.set(key, c);
    }
    return requirements.map((spec) => {
      const key = JSON.stringify([spec.repo, spec.capability, spec.id]);
      const item = summarize(spec, byId.get(key) ?? []);
      const runs = spec.scenarios.map((sc) => results.get(JSON.stringify([spec.repo, spec.capability, sc.id])));
      const failed = runs.filter((v) => v === false).length;
      const passed = runs.length > 0 && runs.every((v) => v === true);
      const change = requests.get(key);
      const source = history.get(key);
      const linked = source ?? change;
      const repair = item.related.find((d) => d.status === 'work_created' && d.fixWorkId);
      const origin = linked
        ? (linked.workKey ?? '—') + ' · ' + changeStatus[linked.status]
        : repair
          ? (repair.fixWorkKey ?? '') + ' · 已发起修正'
          : '暂无关联工作';
      const issueCount = failed + item.issueCount;
      const issue = issueCount > 0;
      const scenario = spec.scenarios[runs.indexOf(false)]?.id ?? item.issueScenario;
      const status =
        item.implementationDrift || failed || item.traceFailure
          ? 'fail'
          : item.missing
            ? 'warn'
            : passed
              ? 'ok'
              : 'unknown';
      const icon = issue ? (failed || !item.warningOnly ? 'fail' : 'warn') : 'ok';
      const traced = spec.scenarios.filter((sc) =>
        sc.traceStatus ? sc.traceStatus === 'covered' : sc.tracedTestIds.length,
      ).length;
      return {
        ...item,
        origin,
        workTitle: linked?.title,
        text: [item.text, origin, linked?.title, change?.workId, change?.workKey, change?.title]
          .join(' ')
          .toLowerCase(),
        archive: source,
        status,
        icon,
        change,
        issue,
        issueCount,
        scenario,
        traced,
        match: [true, issue, !!change, status === 'ok'],
      };
    });
  }, [requirements, drifts, lifecycle]);
  const groups = new Map<string, typeof items>();
  for (const item of items) {
    const key = item.spec.capability;
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  const scopeRepo = state.repo ?? (domain ? groups.get(domain)?.[0]?.spec.repo : undefined);
  const shortRepo = scopeRepo?.split('/').at(-1);
  const scope =
    domain && shortRepo
      ? {
          kind: '能力',
          name: (domains.get(domain) || domain) + ' · ' + shortRepo,
          count: groups.get(domain)?.length ?? 0,
        }
      : shortRepo
        ? { kind: '仓库', name: shortRepo, count: items.length }
        : undefined;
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
    setTreeOpen(true);
    setShowHistory(false);
    setExpanded(false);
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
    if (match) {
      locate(specKey(match));
      setInspector({ id: specKey(match), tab: 'source' });
    }
  }, [target, requirements]);
  const initialDrift = useRef(new URLSearchParams(window.location.search).get('drift'));
  useEffect(() => {
    const item = drifts.find((d) => d.id === initialDrift.current);
    if (item) {
      initialDrift.current = null;
      drift(item);
    }
  }, [drifts]);
  function drift(d?: SpecDriftFindingView) {
    setView(0);
    setExpanded(true);
    setConfirm('');
    setSource('');
    setEvidence(undefined);
    setInspector(undefined);
    if (d && !hasPending) setShowHistory(true);
    if (d) highlight('drift-' + d.id);
  }
  const panel = (
    <DriftDetails
      showEvidence={setEvidence}
      {...{ confirm, setConfirm, drifts, requirements, canCreateFixWork, actions, locate, source, setSource, checked }}
    />
  );
  const scenes = items.reduce((n, i) => n + i.spec.scenarios.length, 0);
  const covered = items.reduce((n, i) => n + i.traced, 0);
  const repoCount = repositories?.length ?? new Set(requirements.map((r) => r.repo)).size;
  const capabilityCount = repositories?.reduce((n, r) => n + r.capabilityCount, 0) ?? domains.size;
  function toggleDrifts() {
    if (view !== 0 || !expanded) drift();
    else setExpanded(false);
  }
  const driftDomains = new Set(pending.map((d) => d.capability));
  const counts = [items.length, active.length + (lifecycle?.repoChanges?.length ?? 0), archived.length];
  const addSpec = () => {
    setView(0);
    setEditor({});
  };
  const quick = (f: number) => reset('', f);
  return (
    <>
      <ListPageHeader
        caption={<SpecCaption />}
        tabs={
          <div className="page-tabs-nav spec-tabs" role="tablist" aria-label="规格视图">
            {labels.map((l, i) => (
              <Button
                variant="rimless"
                embedded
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
                  const last = labels.length - 1;
                  const to =
                    e.key === 'Home'
                      ? 0
                      : e.key === 'End'
                        ? last
                        : (i + (e.key === 'ArrowLeft' ? last : 1)) % labels.length;
                  setView(to);
                  document.getElementById(tabs + to)?.focus();
                }}
                onClick={() => setView(i)}
              >
                {l}
                <span>{counts[i]}</span>
              </Button>
            ))}
          </div>
        }
        actions={
          <>
            {switcher}
            {!hasPending && drifts.some((d) => d.status === 'dismissed') && (
              <Button
                variant="rimless"
                embedded
                className="df-pill"
                onClick={() => {
                  setView(0);
                  setShowHistory(true);
                  setSource('dismissed');
                }}
              >
                已忽略 {drifts.filter((d) => d.status === 'dismissed').length}
              </Button>
            )}
            {hasPending && (
              <Button
                variant="rimless"
                embedded
                type="button"
                className="header-status-pill has-warn"
                aria-expanded={view === 0 && expanded}
                title={view === 0 && expanded ? '收起漂移提示' : '展开漂移提示'}
                onClick={toggleDrifts}
              >
                <span className="pill-ico">
                  <ShieldAlert size={15} aria-hidden="true" />
                </span>
                <span>漂移提示 {pending.length} 条</span>
              </Button>
            )}
          </>
        }
        create={
          submit && (
            <>
              <PageCreateAction label="新增规格" onClick={addSpec} />
              <Button variant="primary" embedded className="btn btn-primary" onClick={addSpec}>
                <Plus size={14} strokeWidth={2.3} aria-hidden="true" />
                <span>新增规格</span>
              </Button>
            </>
          )
        }
        total={<>共 {view === 0 ? ordered.length : counts[view]} 项</>}
      >
        {view === 0 && (
          <>
            <span className="fr-list-sort">
              排序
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
            </span>
            {controls ?? (
              <label className="search-wrap field-search">
                <Search size={14} />
                <Input
                  variant="decorated"
                  className="field-input"
                  type="search"
                  aria-keyshortcuts="/"
                  aria-label="搜索规格"
                  value={query}
                  placeholder="搜索编号、标题、TC-* 或单测…"
                  onChange={(e) => setQuery(e.target.value)}
                />
                {!query && (
                  <kbd aria-hidden="true" className="kbd-cap">
                    /
                  </kbd>
                )}
              </label>
            )}
          </>
        )}
      </ListPageHeader>
      <div role="tabpanel" id={tabs + 'panel'} aria-labelledby={tabs + view} className="spec-stack">
        {view !== 0 ? (
          view === 1 ? (
            <Changes
              items={active}
              repoChanges={lifecycle?.repoChanges ?? []}
              actions={canCreateFixWork ? actions : {}}
            />
          ) : (
            <Archive
              repo={state.repo ?? requirements[0]?.repo ?? ''}
              items={archived}
              domains={requirements.map((r) => r.capability)}
              load={actions.archivedDesigns}
            />
          )
        ) : (
          <>
            {hasPending && (
              <section className="drift-strip" aria-label="漂移提示">
                <div className="drift-strip-head">
                  <div className="drift-strip-title">
                    <AlertTriangle size={14} />
                    <Button
                      variant="rimless"
                      embedded
                      data-testid="specs-open-drift-count"
                      aria-expanded={expanded}
                      onClick={toggleDrifts}
                    >
                      漂移提示 {pending.length} 条
                    </Button>
                    {!checked && <span className="pill pill-amber">未核对（—）</span>}
                    <span className="drift-strip-note">
                      来源：追溯、绕过规格的修改、定期核对 · 提示经人确认后才成为工作，agent 不自动修改规格或代码
                    </span>
                  </div>
                  <Button
                    variant="rimless"
                    embedded
                    className="btn btn-xs btn-ghost"
                    aria-expanded={expanded}
                    onClick={toggleDrifts}
                  >
                    <span>{expanded ? '收起' : '展开'}</span>
                    <ChevronDown size={13} aria-hidden="true" />
                  </Button>
                </div>
                {expanded && panel}
              </section>
            )}
            {showHistory && !evidence && !hasPending && (
              <Drawer
                mask
                footer={null}
                size="md"
                layout="panel"
                className="drawer"
                title="漂移记录"
                onClose={() => setShowHistory(false)}
              >
                <div className="drawer-body">{panel}</div>
              </Drawer>
            )}
            {evidence && (
              <Drawer
                mask
                footer={null}
                size="md"
                layout="panel"
                className="drawer"
                title={evidence.title}
                onClose={() => setEvidence(undefined)}
                heading={<h2 className="drawer-title">{evidence.title}</h2>}
              >
                <div className="drawer-body">
                  <FindingCard finding={evidence} branch={state.branch ?? '默认分支'} />
                </div>
                <div className="drawer-footer">
                  <Button variant="rimless" embedded className="btn btn-outline" onClick={() => setEvidence(undefined)}>
                    关闭
                  </Button>
                  {submit &&
                    evidence.sourceKind === 'missing_test_trace' &&
                    requirements.some(
                      (r) => r.capability === evidence.capability && r.id === evidence.requirementId,
                    ) && (
                      <Button
                        variant="rimless"
                        embedded
                        className="btn btn-outline"
                        onClick={() => {
                          const match = requirements.find(
                            (r) => r.capability === evidence.capability && r.id === evidence.requirementId,
                          )!;
                          setEvidence(undefined);
                          locate(specKey(match));
                          setInspector({ id: specKey(match), tab: 'tests' });
                        }}
                      >
                        前往绑定 TC-*
                      </Button>
                    )}
                  {canCreateFixWork && evidence.status === 'open' && (
                    <Button
                      variant="primary"
                      embedded
                      className="btn btn-primary"
                      onClick={() => {
                        drift(evidence);
                        setConfirm(evidence.id);
                      }}
                    >
                      发起工作修正
                    </Button>
                  )}
                </div>
              </Drawer>
            )}
            <div className="main-card">
              <aside className="tree-pane">
                <div className="tree-pane-head">
                  仓库能力树
                  <span className="tree-summary tabular">
                    {repoCount} 仓 · {capabilityCount} 能力
                  </span>
                </div>
                <div className="tree-pane-body">
                  <div className="repo-group">
                    <Button
                      variant="rimless"
                      embedded
                      className="repo-header-row"
                      aria-expanded={treeOpen}
                      onClick={() => setTreeOpen(!treeOpen)}
                    >
                      <span className="repo-header-left">
                        <ChevronDown className="repo-toggle" size={13} aria-hidden="true" />
                        <GitBranch size={14} aria-hidden="true" />
                        <span className="tree-label" title={state.repo}>
                          {state.repo ?? '全部仓库'}
                        </span>
                      </span>
                      <span className="repo-total tabular">{items.length}</span>
                    </Button>
                    {treeOpen &&
                      [...domains].map(([id, name]) => {
                        const list = groups.get(id) ?? [];
                        return (
                          <Button
                            variant="rimless"
                            embedded
                            data-testid={'cap-filter-' + id}
                            key={id}
                            aria-pressed={domain === id}
                            className={'cap-nav-btn ' + (domain === id ? 'active' : '')}
                            onClick={() => reset(domain === id ? '' : id)}
                          >
                            <span className="cap-nav-left">
                              <FileText size={14} />
                              <span className="tree-label" title={name}>
                                {name}
                              </span>
                            </span>
                            <span className="cap-nav-right">
                              {list.some((i) => i.change) && <span className="tag-changing">变更中</span>}
                              {driftDomains.has(id) && (
                                <span
                                  className="dot-warn"
                                  role="img"
                                  aria-label="存在待处理漂移"
                                  title="存在待处理漂移"
                                />
                              )}
                              <span className="tabular">{list.length}</span>
                            </span>
                          </Button>
                        );
                      })}
                  </div>
                  {pickRepo &&
                    repositories
                      ?.filter((r) => r.repo !== state.repo)
                      .map((r) => (
                        <Button
                          variant="rimless"
                          embedded
                          key={r.repo}
                          className="repo-header-row repo-collapsed"
                          aria-expanded={false}
                          onClick={() => pickRepo(r.repo)}
                        >
                          <span className="repo-header-left">
                            <ChevronDown className="repo-toggle" size={13} aria-hidden="true" />
                            <GitBranch size={14} aria-hidden="true" />
                            <span className="tree-label" title={r.repo}>
                              {r.repo}
                            </span>
                          </span>
                          <span className="repo-total tabular">{r.requirementCount}</span>
                        </Button>
                      ))}
                </div>
                <div className="tree-pane-foot">
                  <div>
                    「变更中」= 有进行中的工作在修改该能力的规格。点击表格行在右侧抽屉查看来源预览、用例追溯与失败项。
                  </div>
                  <div className="tree-trace">
                    <span className="tabular">
                      {!checked
                        ? '追溯未核对（—）'
                        : scenes
                          ? '追溯覆盖率 ' + Math.round((100 * covered) / scenes) + '%'
                          : '暂无场景'}
                    </span>
                    {hasPending ? (
                      <Button variant="rimless" embedded className="locate-link" onClick={() => drift()}>
                        查看漂移提示
                      </Button>
                    ) : (
                      <>
                        {drifts.length > 0 && (
                          <Button
                            variant="rimless"
                            embedded
                            className="locate-link"
                            onClick={() => {
                              setSource('');
                              setShowHistory(true);
                            }}
                          >
                            查看记录
                          </Button>
                        )}
                        {actions.scan && canCreateFixWork && (
                          <Button
                            variant="rimless"
                            embedded
                            className="locate-link"
                            disabled={actions.busy}
                            onClick={() => {
                              setSource('');
                              setExpanded(true);
                              actions.scan?.();
                            }}
                          >
                            执行漂移核对
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                  {!checked && state.repo && onOpenRepo && (
                    <Button variant="rimless" embedded className="locate-link" onClick={() => onOpenRepo(state.repo!)}>
                      前往仓库同步 ↗
                    </Button>
                  )}
                </div>
              </aside>
              <section className="table-pane">
                <div className="table-toolbar fr-list-filter-row">
                  <div className="fr-list-filter-tabs" role="group" aria-label="规格状态筛选">
                    {filters.map((label, i) => (
                      <Button
                        variant="rimless"
                        embedded
                        key={label}
                        type="button"
                        aria-pressed={filter === i}
                        onClick={() => {
                          setFilter(i);
                          setPage(0);
                        }}
                      >
                        {label}
                        <span>{visible.filter((v) => v.match[i]).length}</span>
                      </Button>
                    ))}
                  </div>
                  <div className="page-tabs-meta kpi-grid">
                    <span className="tabular">
                      以能力划分 · 共 {repoCount} 个仓库、{capabilityCount} 个能力
                    </span>
                    <span className="meta-divider" aria-hidden="true" />
                    {ci && !lifecycle?.reports.length ? (
                      <span className={'status-inline ' + ciTone} title={ciTitle}>
                        {check?.status === 'running' ? <ExecutionSpinner /> : <span className={'st-dot ' + ciTone} />}
                        主干 {ci}
                      </span>
                    ) : (
                      <Button
                        variant="rimless"
                        embedded
                        className="inline-stat-btn ok tabular"
                        title="筛选当前仓库主干全部通过的规格"
                        onClick={() => quick(3)}
                      >
                        <span className="st-dot ok" />
                        主干通过 {lifecycle?.reports.length ? items.filter((i) => i.status === 'ok').length : '—'}
                      </Button>
                    )}
                    <Button
                      variant="rimless"
                      embedded
                      className="inline-stat-btn err tabular"
                      title="筛选当前仓库失败或异常的规格"
                      onClick={() => quick(1)}
                    >
                      <span className="st-dot fail" />
                      失败/异常 {items.filter((i) => i.issue).length}
                    </Button>
                  </div>
                </div>
                <div
                  className="table-scroll"
                  key={JSON.stringify([domain, index, size, filter, sort, search])}
                  tabIndex={0}
                  role="region"
                  aria-label="规格需求列表"
                >
                  <DataTable className="spec-table">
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
                        const { spec: r, issue, change, status, traced } = item;
                        const key = specKey(r);
                        const open = (tab: InspectorTab = 'source') => setInspector({ id: key, tab });
                        const file = r.scenarios.flatMap((sc) => sc.testFiles ?? sc.tracedTestIds)[0];
                        const workflow = status === 'unknown' && ci;
                        const tone = workflow ? ciTone : status;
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
                                <div className={'req-icon-circle ' + item.icon}>
                                  {item.icon === 'fail' ? <CircleAlert size={15} /> : <FileText size={15} />}
                                </div>
                                <div className="req-main-text">
                                  <Button variant="rimless" embedded className="sc-title-btn req-line-1">
                                    <span className="req-code mono">{r.id}</span>
                                    <span className="req-name" title={r.title}>
                                      {r.title}
                                    </span>
                                  </Button>
                                  {change?.request && (
                                    <Button
                                      variant="rimless"
                                      embedded
                                      className="tag-changing"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        open('changes');
                                      }}
                                    >
                                      {change.workKey ?? '—'} {operations[change.request.operation]}
                                    </Button>
                                  )}
                                  <span
                                    className="req-line-2"
                                    title={item.workTitle ? item.origin + ' · ' + item.workTitle : item.origin}
                                  >
                                    {item.origin}
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td>
                              <span className="cap-badge-cell">{r.capabilityLabel}</span>
                            </td>
                            <td>
                              <Button
                                variant="rimless"
                                embedded
                                className="scene-cell"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  open('tests');
                                }}
                              >
                                <span className="scene-main">
                                  {checked ? '追溯 ' + traced + '/' + r.scenarios.length + ' 场景' : '未核对（—）'}
                                </span>
                                {(file || (checked && item.missing > 0)) && (
                                  <span className="scene-sub-pill mono" title={file}>
                                    {file?.split('/').pop() ?? '未绑定单测'}
                                  </span>
                                )}
                              </Button>
                            </td>
                            <td>
                              <span className={'status-inline ' + tone} title={workflow ? ciTitle : undefined}>
                                {workflow && !item.implementationDrift && check?.status === 'running' ? (
                                  <ExecutionSpinner />
                                ) : (
                                  <span className={'st-dot ' + tone} />
                                )}
                                {item.implementationDrift
                                  ? '实现漂移'
                                  : workflow ||
                                    { fail: '测试失败', warn: '缺少用例', ok: '全部通过', unknown: '未采集' }[status]}
                              </span>
                            </td>
                            <td>
                              <div className="delta-cell">
                                {issue ? (
                                  <>
                                    <Button
                                      variant="rimless"
                                      embedded
                                      className="delta-fail-note"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        open('drifts');
                                      }}
                                    >
                                      <AlertTriangle size={14} /> {item.issueCount} 项失败/异常
                                    </Button>
                                    {item.scenario && (
                                      <span className="delta-scenario" title={item.scenario}>
                                        {item.scenario}
                                      </span>
                                    )}
                                  </>
                                ) : change ? (
                                  <Button
                                    variant="rimless"
                                    embedded
                                    className="pill pill-blue mono"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      open('changes');
                                    }}
                                  >
                                    {change.workKey ?? '—'}
                                  </Button>
                                ) : (
                                  !item.fixing && '—'
                                )}
                                {item.fixing && '修正工作进行中'}
                              </div>
                            </td>
                            <td>
                              <div className="row-actions-cell">
                                {submit && (
                                  <Button
                                    variant="rimless"
                                    embedded
                                    className="text-action-btn"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditor({ spec: r });
                                    }}
                                  >
                                    编辑
                                  </Button>
                                )}
                                <Button
                                  variant="rimless"
                                  embedded
                                  className="btn btn-outline btn-xs"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    open(issue ? 'drifts' : 'source');
                                  }}
                                >
                                  {issue ? '查看异常' : '详情'}
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </DataTable>
                  {!ordered.length && (
                    <div className="empty">{items.length ? '未找到匹配的规格需求' : '暂无现行规格'}</div>
                  )}
                </div>
                <SpecPager {...pagination} page={index} total={ordered.length} scope={scope} />
              </section>
            </div>
            {editor && submit && (
              <Editor
                preConfirmCapabilities={state.preConfirmCapabilities}
                spec={editor.spec}
                requirements={requirements}
                changes={changes}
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
                loadDesigns={actions.archivedDesigns}
                spec={selected.spec}
                branch={state.branch}
                archive={selected.archive}
                modifying={
                  selected.change?.request
                    ? (selected.change.workKey ?? '—') +
                      ' 正在修改 (' +
                      operations[selected.change.request.operation] +
                      ')'
                    : undefined
                }
                workflow={ci}
                passed={selected.status === 'ok'}
                drifts={selected.related}
                initial={inspector.tab}
                close={() => setInspector(undefined)}
                lifecycle={lifecycle}
                submit={submit}
                edit={() => setEditor({ spec: selected.spec })}
                fix={drift}
                confirmFix={
                  canCreateFixWork
                    ? (d) => {
                        drift(d);
                        setConfirm(d.id);
                      }
                    : undefined
                }
              />
            )}
          </>
        )}
      </div>
    </>
  );
}
