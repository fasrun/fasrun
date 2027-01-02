import {
  PageHeader,
  TabBar,
  Checkbox,
  DataTable,
  Button,
  ConfirmDialog,
  TicketBadge,
  Copy,
  Terminal,
  PenLine,
  Select,
  Drawer,
  Plus,
  AlertTriangle,
  X,
  RefreshCw,
  Eye,
} from '@fasrun/ui';
import workList from './WorkList.module.css';
import { ProactiveDiscovery, type ProactiveDiscoveryProps } from './ProactiveDiscovery.js';
import type { WorkDetailTabKey } from './WorkDetailPage.js';
import { archivedWorkMessage, isArchivedWork, WorkInspector, ExpandIcon, type LoadInspector } from './WorkInspector.js';
import { repoLabel, specLabel, relativeTime } from './work-stages.js';
import { ResearchBadge, StatusGlyph, repoColor, Badge, Initiator, rowData } from './work-list-row.js';
import {
  DownloadIcon,
  Preview,
  ExportDialog,
  WorkListEmpty,
  WorkListOptions,
  useWorkListPopup,
  WorkGroupHeader,
  type WorkDecision,
} from './WorkListPanels.js';
import { Fragment, useEffect, useRef, useState } from 'react';
import type { DetailedWorkModel, OrchestrationActions, OrchestrationStateSnapshot } from './types.js';
import type { CopyNotice } from './WorkQuickPreview.js';

const actionLabels = { pause: '暂停', resume: '恢复', retry: '重试' };
type ListAction = keyof typeof actionLabels;
type PauseRequest = { targets: readonly DetailedWorkModel[]; batch: boolean; total: number };
function listAction(work: DetailedWorkModel): ListAction | undefined {
  if (isArchivedWork(work.status)) return;
  if (work.status === 'paused') return 'resume';
  if (work.status === 'needs_human' || work.lastExecutionFailed)
    return work.progress?.retryable === false ? undefined : 'retry';
  if (
    work.status === 'executing' &&
    (!work.latestRun || ['preparing', 'queued', 'running', 'waiting_input'].includes(work.latestRun.status))
  )
    return 'pause';
  return;
}

export interface WorkListPageProps {
  readonly intervene?: ((id: string, action: ListAction) => Promise<void>) | undefined;
  readonly onSearch?: (query: string) => void;
  readonly proactive?: ProactiveDiscoveryProps | undefined;
  readonly viewFilter?: React.ReactNode;
  readonly scanning?: boolean;
  readonly teamFilter?: React.ReactNode;
  readonly renderWorkTabs?:
    | ((
        active: boolean,
        select: (discovery: boolean) => void,
        extra?: { active: string; count: number | undefined; canTrace: boolean; open: (tab: string) => void },
      ) => React.ReactNode)
    | undefined;
  readonly destinationRevision?: number | undefined;
  readonly destinationQuery?: string | undefined;
  readonly syncListUrl?: boolean | undefined;
  readonly onRefresh?: (() => void) | undefined;
  readonly refreshing?: boolean | undefined;
  readonly activeWorks?: number | undefined;
  readonly loadMore?: (() => Promise<void>) | undefined;
  readonly notify?: CopyNotice | undefined;
  readonly state: OrchestrationStateSnapshot;
  readonly actions: Pick<OrchestrationActions, 'onOpenWorkDetail'> &
    Partial<Pick<OrchestrationActions, 'onOpenExecutionDetail'>>;
  readonly traceActionForTeam?: (teamId: string) => ((workId: string) => void) | undefined;
  readonly governanceForTeam?: (teamId: string) => {
    onOpenTraces?: (id: string) => void;
    onOpenMergeRules?: () => void;
    onOpenProactiveRules?: () => void;
  };
  readonly onOpenMergeRules?: (() => void) | undefined;
  readonly onInspectDetail?: ((id: string, tab: WorkDetailTabKey, runId?: string) => () => void) | undefined;
  readonly editRevision?: number | undefined;
  readonly loadContext?: LoadInspector;
  readonly renderContext?: (id: string, tab: string) => React.ReactNode;
  readonly headerAction?: React.ReactNode;
  readonly onCopyWork?: ((id: string) => void) | undefined;
  readonly onEditWork?: ((id: string) => void) | undefined;
  readonly shellShortcuts?: boolean;
  readonly onCreateWork?: (title: string) => void;
  readonly memberId?: string;
  readonly memberName?: string;
  readonly canViewLogs?: boolean;
  readonly getDecision?: (id: string) => WorkDecision | undefined;
  readonly pendingIds?: readonly string[];
  readonly canViewCost?: boolean;
  readonly openTodos?: () => void;
}

const tabs = {
  all: '全部',
  action_needed: '待我处理',
  executing: '执行中',
  review: '待评审',
  completed: '已完成',
  failed: '最近执行失败',
};
type Tab = keyof typeof tabs;
function WorkEmpty({
  total,
  personalEmpty,
  reasons,
  clear,
  showAll,
  create,
  fallback,
}: {
  total: number;
  personalEmpty: boolean;
  reasons: string[];
  clear: () => void;
  showAll: () => void;
  create: (() => void) | undefined;
  fallback: React.ReactNode;
}) {
  const empty = !total;
  const title = empty ? '还没有任何工作项' : personalEmpty ? '分配给你的工作已全部清零' : '没有匹配的工作项';
  const description = empty
    ? '从工作台新建工作，或通过 GitHub / Jira / 飞书连接器自动同步工单，Fasrun 将按「规格 → 执行 → 检查 → 评审」全链路编排交付。'
    : personalEmpty
      ? `当前没有你发起或待你处理的工作项。团队内还有 ${total} 项其他成员的工作。`
      : `当前筛选条件（${reasons.join(' · ')}）下共有 0 条结果。可清除筛选条件${create ? '，或直接新建工作' : ''}。`;
  return (
    <WorkListEmpty
      variant={empty ? 'initial' : personalEmpty ? 'cleared' : 'filtered'}
      title={title}
      description={description}
    >
      <div className="wl-empty-actions">
        {!empty &&
          (personalEmpty ? (
            <Button variant="rimless" embedded className="wl-btn" onClick={showAll}>
              <Eye size={14} />
              查看团队全部工作 ({total})
            </Button>
          ) : (
            <Button variant="rimless" embedded className="wl-btn" onClick={clear}>
              <X size={14} />
              清除所有筛选
            </Button>
          ))}
        {create ? (
          <Button variant="primary" embedded className="wl-btn wl-new" onClick={create}>
            <Plus size={14} />
            {empty ? '新建第一项工作' : '新建工作'}
          </Button>
        ) : (
          fallback
        )}
      </div>
      {empty && create && (
        <div className="wl-hints">
          <span>
            按 <kbd>C</kbd> 快速新建工作
          </span>
          <span>·</span>
          <span>支持个人订阅与团队 API 双模式执行</span>
        </div>
      )}
    </WorkListEmpty>
  );
}

function Highlight({ text, query }: { text: string; query: string }) {
  const index = query ? text.toLowerCase().indexOf(query) : -1;
  return index < 0 ? (
    <>{text}</>
  ) : (
    <>
      {text.slice(0, index)}
      <mark>{text.slice(index, index + query.length)}</mark>
      {text.slice(index + query.length)}
    </>
  );
}
const groups = ['待我处理', '待评审与验收', '执行与检查中', '已完成', '其他工作'];

function Failure({ work }: { work: DetailedWorkModel }) {
  return work.lastExecutionFailed ? (
    <span className="wl-fail" data-testid={'work-failed-hint-' + work.key}>
      <AlertTriangle size={13} />
      <span>最近一次执行失败</span>
    </span>
  ) : null;
}
export function WorkListPage({
  state,
  actions,
  memberName,
  memberId,
  headerAction,
  shellShortcuts,
  intervene,
  proactive,
  renderWorkTabs,
  teamFilter,
  destinationQuery,
  destinationRevision,
  syncListUrl,
  onSearch,
  onRefresh,
  refreshing,
  activeWorks,
  viewFilter,
  scanning,
  loadMore,
  onCreateWork,
  onEditWork,
  onCopyWork,
  notify,
  loadContext,
  editRevision,
  traceActionForTeam,
  governanceForTeam,
  onOpenMergeRules,
  onInspectDetail,
  renderContext,
  pendingIds = [],
  getDecision,
  canViewLogs = false,
  canViewCost = false,
  openTodos,
}: WorkListPageProps) {
  const [initial] = useState(
    () => new URLSearchParams(syncListUrl && typeof window !== 'undefined' ? window.location.search : destinationQuery),
  );
  const initialScope = initial.get('scope');
  const status = initial.get('status') === 'running' ? 'executing' : initial.get('status');
  const selectedTab =
    initial.get('listTab') ?? initial.get('tab') ?? (status === 'pending_review' ? 'review' : (status ?? 'all'));
  const [research, setResearch] = useState(initial.get('executionMode') === 'autopilot');
  const [query, setQuery] = useState(initial.get('q') ?? '');
  useEffect(() => {
    onSearch?.(query.trim());
  }, [query, onSearch]);
  const [tab, setTab] = useState<Tab>(Object.hasOwn(tabs, selectedTab) ? (selectedTab as Tab) : 'all');
  const [discovery, setDiscovery] = useState<{ target: string | null } | null>(() =>
    selectedTab === 'proactive' ? { target: initial.get('observation') } : null,
  );
  const discovering = !!proactive && !!discovery;
  useEffect(() => {
    if (destinationQuery === undefined) return;
    const next = new URLSearchParams(destinationQuery);
    setResearch(next.get('executionMode') === 'autopilot');
    const requested = next.get('tab') ?? (next.get('status') === 'running' ? 'executing' : next.get('status'));
    if (requested === 'proactive') {
      setDiscovery({ target: next.get('observation') });
    } else {
      setDiscovery(null);
      if (requested && Object.hasOwn(tabs, requested)) setTab(requested as Tab);
    }
  }, [destinationQuery, destinationRevision]);
  const defaultMine = Boolean(memberId || memberName);
  const defaultGrouped = Boolean(memberId);
  const [mine, setMine] = useState((initialScope ?? (status ? 'all' : 'mine')) !== 'all' && defaultMine);
  const [source, setSource] = useState(initial.get('source') ?? '');
  const [author, setAuthor] = useState(mine ? '' : (initial.get('initiator') ?? ''));
  const [hideEnded, setHideEnded] = useState(initial.get('hideEnded') === '1');
  const [pauseRequest, setPauseRequest] = useState<PauseRequest>();
  const [acting, setActing] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [level, setLevel] = useState(initial.get('level') ?? '');
  const [onlyFailed, setOnlyFailed] = useState(initial.get('failed') === '1');
  const [repo, setRepo] = useState(initial.get('repo') ?? '');
  const initialSort = initial.get('sort') ?? 'default';
  const [sort, setSort] = useState(
    ['priority', 'wait', 'recent', ...(canViewCost ? ['cost'] : [])].includes(initialSort) ? initialSort : 'default',
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [grouped, setGrouped] = useState(initial.has('view') ? initial.get('view') === 'grouped' : defaultGrouped);
  const [folded, setFolded] = useState<string[]>([]);
  const [startRun, setStartRun] = useState(false);
  const [startFull, setStartFull] = useState(false);
  const [peek, setPeek] = useState('');
  const [mode, setMode] = useState(initial.get('mode') ?? '');
  useEffect(() => {
    if (!syncListUrl || window.location.pathname !== '/works') return;
    const url = new URL(window.location.href);
    url.searchParams.delete('listTab');
    url.searchParams.delete('status');
    const values = {
      scope: mine === defaultMine ? '' : 'all',
      tab: discovering ? 'proactive' : tab === 'all' ? '' : tab,
      observation: discovering ? (discovery.target ?? '') : '',
      q: query,
      executionMode: research ? 'autopilot' : '',
      repo,
      source,
      level,
      mode,
      sort: sort === 'default' ? '' : sort,
      view: grouped === defaultGrouped ? '' : grouped ? 'grouped' : 'flat',
      initiator: mine ? '' : author,
      hideEnded: hideEnded ? '1' : '',
      failed: onlyFailed ? '1' : '',
    };
    for (const [key, value] of Object.entries(values)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
  }, [
    syncListUrl,
    destinationRevision,
    discovering,
    discovery,
    defaultMine,
    defaultGrouped,
    mine,
    tab,
    query,
    research,
    repo,
    source,
    level,
    mode,
    sort,
    grouped,
    author,
    hideEnded,
    onlyFailed,
  ]);
  const [lastOpened, setLastOpened] = useState('');
  const { popup, setPopup, toggle, panel } = useWorkListPopup(518);
  const [notice, setNotice] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const table = useRef<HTMLDivElement>(null);
  const pending = new Set(pendingIds);
  const personal = state.works.filter(
    (w) => pending.has(w.id) || (memberId ? w.triggerMemberId === memberId : w.triggerMemberName === memberName),
  );
  const scopedWorks = mine ? personal : state.works;
  const scoped = research ? scopedWorks.filter((work) => work.autopilotSummary) : scopedWorks;
  const authors = new Map(state.works.map((w) => [w.triggerMemberId ?? w.triggerMemberName, w.triggerMemberName]));
  const authorName = authors.get(author) ?? author;
  const matches = (w: DetailedWorkModel, t: Tab) =>
    ({
      all: true,
      action_needed:
        !['spec_review', 'pending_review', 'pending_acceptance', 'pending_merge'].includes(w.status) &&
        (pending.has(w.id) ||
          w.status === 'task_pending' ||
          w.status === 'waiting_input' ||
          w.status === 'needs_human' ||
          w.status === 'paused'),
      executing: w.status === 'executing' || w.status === 'checking' || w.status === 'merge_queued',
      review: ['spec_review', 'pending_review', 'pending_acceptance', 'pending_merge'].includes(w.status),
      completed: w.status === 'completed',
      failed: w.lastExecutionFailed,
    })[t];
  const runs = new Map(state.executions.map((r) => [r.id, r]));
  const search = query
    .trim()
    .toLowerCase()
    .replace(/^run-(?=\d)/, 'exe-');
  const group = (w: DetailedWorkModel) =>
    matches(w, 'review')
      ? 1
      : matches(w, 'action_needed')
        ? 0
        : matches(w, 'executing')
          ? 2
          : matches(w, 'completed')
            ? 3
            : 4;
  const filtered = scoped
    .filter(
      (w) =>
        matches(w, tab) &&
        (!source || source === w.sourceChannel) &&
        (mine || !author || author === (w.triggerMemberId ?? w.triggerMemberName)) &&
        (!hideEnded || !isArchivedWork(w.status)) &&
        (!level || w.autonomyLevel === level) &&
        (!onlyFailed || w.lastExecutionFailed) &&
        (!repo || repo === w.repository) &&
        (!mode || (runs.get(w.latestExecutionId)?.callMode ?? w.callMode) === mode) &&
        [
          w.id,
          w.key,
          w.externalTicketKey,
          w.externalTicketLabel,
          w.title,
          w.repository,
          w.triggerMemberName,
          w.latestExecutionId,
          w.latestExecutionCode,
          w.latestRun?.executionCode,
          ...(w.executionCodes ?? []),
          ...(w.executionIds ?? []),
        ].some((v) => v?.toLowerCase().includes(search)),
    )
    .map((w) => {
      const run = runs.get(w.latestExecutionId);
      return rowData(w, run?.workId === w.id ? run : undefined, canViewCost);
    });
  if (sort === 'default' || sort === 'priority')
    filtered.sort(
      (a, b) =>
        (b.work.priority ?? 0) - (a.work.priority ?? 0) ||
        (b.work.updatedAt ?? '').localeCompare(a.work.updatedAt ?? ''),
    );
  if (sort === 'recent' || sort === 'wait')
    filtered.sort(
      (a, b) => (sort === 'recent' ? 1 : -1) * (b.work.updatedAt ?? '').localeCompare(a.work.updatedAt ?? ''),
    );
  if (sort === 'cost' && canViewCost) filtered.sort((a, b) => (b.cents ?? -1) - (a.cents ?? -1));
  const buckets = groups
    .map((label, n) => ({ label, items: filtered.filter((r) => group(r.work) === n) }))
    .filter((b) => b.items.length);
  const rows = grouped ? buckets.flatMap((b) => (folded.includes(b.label) ? [] : b.items)) : filtered;
  const quick = rows.find((r) => r.work.id === peek);
  const quickLinks = quick && governanceForTeam?.(quick.work.teamId);
  const failedRun = quick?.work.lastExecutionFailed
    ? state.executions
        .filter((e) => e.workId === quick.work.id && e.status === 'failed')
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0]
    : undefined;
  const filters = [
    { label: source && '来源：' + source, remove: () => setSource('') },
    { label: !mine && author ? '发起人：' + authorName : '', remove: () => setAuthor('') },
    { label: hideEnded ? '隐藏已结束' : '', remove: () => setHideEnded(false) },
    { label: level && '分级：' + level, remove: () => setLevel('') },
    { label: repo && '仓库：' + repo, remove: () => setRepo('') },
    { label: onlyFailed ? '仅看最近一次执行失败' : '', remove: () => setOnlyFailed(false) },
    { label: mode && (mode === 'team_api' ? '团队 API' : '个人订阅'), remove: () => setMode('') },
  ].filter((f) => f.label);
  const reasons = [
    research && '自动探索',
    source && '来源「' + source + '」',
    !mine && author && '发起人「' + authorName + '」',
    hideEnded && '隐藏已结束',
    query.trim() && '关键词「' + query.trim() + '」',
    tab !== 'all' && '状态「' + tabs[tab] + '」',
    repo && '仓库「' + repo + '」',
    mode && '计费「' + (mode === 'team_api' ? '团队 API' : '个人订阅') + '」',
    level && '分级「' + level + '」',
    onlyFailed && '仅看最近一次执行失败',
  ].filter((reason): reason is string => Boolean(reason));
  function clearFilters() {
    setSource('');
    setAuthor('');
    setHideEnded(false);
    setMode('');
    setResearch(false);
    setLevel('');
    setOnlyFailed(false);
    setRepo('');
    reset();
  }
  function restore() {
    clearFilters();
    setQuery('');
    setTab('all');
  }
  function choose(position: number) {
    const row = rows[position];
    if (!row) return;
    setLastOpened(row.work.id);
    setPeek(row.work.id);
  }

  const selectedIds = new Set(selected);
  const checked = intervene ? rows.filter((r) => selectedIds.has(r.work.id)) : [];
  function report(message: string, failed = false) {
    if (notify) notify(message, failed ? 'error' : 'success');
    else setNotice(message);
  }
  async function copyKey(key: string) {
    setPopup(null);
    try {
      await navigator.clipboard.writeText(key);
      report('工作编号已复制');
    } catch {
      report('复制失败，请手动复制工作编号', true);
    }
  }
  function requestAction(action: ListAction, items: readonly DetailedWorkModel[], batch: boolean) {
    if (action === 'pause') {
      setPauseRequest({ targets: items.filter((item) => listAction(item) === action), batch, total: items.length });
      return;
    }
    void perform(action, items, batch);
  }
  async function perform(
    action: ListAction,
    items: readonly DetailedWorkModel[],
    batch: boolean,
    total = items.length,
  ) {
    if (acting || !intervene) return;
    setActing(true);
    let success = 0,
      skipped = total - items.length,
      failed = 0;
    try {
      const current = new Map(state.works.map((work) => [work.id, work]));
      for (const item of items) {
        const latest = current.get(item.id);
        if (
          !latest ||
          listAction(latest) !== action ||
          (action === 'pause' && latest.latestExecutionId !== item.latestExecutionId)
        ) {
          skipped++;
          continue;
        }
        try {
          await intervene(item.id, action);
          success++;
        } catch {
          failed++;
        }
      }
      const label = actionLabels[action];
      if (!batch) {
        const key = items[0]!.key;
        report(
          success ? '已' + label + ' ' + key : failed ? label + ' ' + key + ' 失败' : key + ' 状态已变化，已跳过',
          !success,
        );
      } else report(label + '成功 ' + success + ' 项，跳过 ' + skipped + ' 项，失败 ' + failed + ' 项', failed > 0);
      setSelected([]);
      if (success || failed) onRefresh?.();
    } finally {
      setActing(false);
    }
  }
  const all = rows.length > 0 && checked.length === rows.length;
  function reset() {
    if (table.current) table.current.scrollTop = 0;
    setPeek('');
    setStartFull(false);
    setSelected([]);
  }
  function openFull(id: string, run = false) {
    setStartRun(run);
    if (!loadContext) {
      actions.onOpenWorkDetail(id, 'spec');
      return;
    }
    setLastOpened(id);
    setStartFull(true);
    setPeek(id);
  }
  function closePreview() {
    setPeek('');
    setStartFull(false);
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLElement>('[data-return="true"]')?.focus({ preventScroll: true }),
    );
  }
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 2600);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.altKey ||
        popup ||
        document.querySelector('[role=dialog],[role=listbox]')
      )
        return;
      const k = e.key.toLowerCase();
      if (shellShortcuts && (k === 'c' || ((e.ctrlKey || e.metaKey) && k === 'k'))) return;
      if (e.ctrlKey || e.metaKey) {
        if (k === 'k') {
          e.preventDefault();
          root.current?.querySelector<HTMLInputElement>('.wl-search input')?.focus();
        }
        return;
      }
      if (document.activeElement?.closest('input,textarea,select,[contenteditable=true]')) return;
      if ((shellShortcuts || discovering) && k === '/') {
        e.preventDefault();
        root.current?.querySelector<HTMLInputElement>('.wl-search input')?.focus();
        return;
      }
      if (discovering) return;
      if (k === 'c' && onCreateWork) {
        onCreateWork('');
        return;
      }
      if (k !== 'j' && k !== 'k' && k !== 'x') return;
      const buttons = Array.from(root.current?.querySelectorAll<HTMLButtonElement>('.wl-title') ?? []);
      const n = buttons.findIndex((b) => b === document.activeElement);
      if (k === 'x') {
        if (n >= 0) buttons[n]?.closest('tr')?.querySelector<HTMLInputElement>('input')?.click();
        return;
      }
      e.preventDefault();
      buttons[Math.max(0, Math.min(buttons.length - 1, n + (k === 'j' ? 1 : -1)))]?.focus();
    }
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  });
  const menuWork = popup?.work && state.works.find((item) => item.id === popup.work?.id);
  const menuAction = menuWork && listAction(menuWork);
  const activeCount = activeWorks ?? state.works.filter((w) => !isArchivedWork(w.status)).length;
  const scopeHelp = `活跃工作 ${activeCount} 项 · 口径：「我的」= ${state.teamId ? '当前团队中' : '可见范围内'}分配给我或待我处理（${personal.length} 项）；「全部」= ${state.teamId ? '团队全部工作' : '全部可见工作'}（${state.works.length} 项）`;
  const scope = (
    <div className="wl-scope" role="group" aria-label="工作范围" title={scopeHelp}>
      {[true, false].map((v) => (
        <Button
          variant="rimless"
          embedded
          key={String(v)}
          disabled={v && !memberName && !memberId}
          aria-pressed={mine === v}
          onClick={() => {
            setMine(v);
            if (v) setAuthor('');
            reset();
          }}
        >
          {v ? '我的' : '全部'} <small>{v ? personal.length : state.works.length}</small>
        </Button>
      ))}
    </div>
  );
  function selectDiscovery(active: boolean) {
    if (active === discovering) return;
    setPopup(null);
    setDiscovery(active ? { target: null } : null);
    reset();
  }
  const workTabs = renderWorkTabs?.(discovering, selectDiscovery);
  const views = (
    <div className="wl-flex wl-views">
      <TabBar
        label={mine ? '我的工作状态' : '全部可见工作状态'}
        className="wl-tabs"
        variant="page"
        selectionMode="toggle"
      >
        {(Object.keys(tabs) as Tab[]).map((t) => (
          <TabBar.Item
            key={t}
            data-testid={'work-filter-' + t}
            selected={!discovering && tab === t}
            onClick={() => {
              setDiscovery(null);
              setTab(t);
              reset();
            }}
          >
            {t === 'all' ? (mine ? '我的工作' : '全部工作') : tabs[t]}
            <span>{scoped.filter((w) => matches(w, t)).length}</span>
          </TabBar.Item>
        ))}
        {proactive && !renderWorkTabs && (
          <TabBar.Item data-testid="work-filter-proactive" selected={discovering} onClick={() => selectDiscovery(true)}>
            主动发现
          </TabBar.Item>
        )}
      </TabBar>
      <div className="wl-flex wl-tools">
        {!discovering && scope}
        {onRefresh && (
          <Button variant="rimless" embedded disabled={refreshing || acting} onClick={onRefresh}>
            <RefreshCw size={15} aria-hidden="true" />
            刷新
          </Button>
        )}
        {!discovering && (
          <Button
            variant="rimless"
            embedded
            className="wl-export-trigger"
            disabled={!filtered.length}
            onClick={() => setShowExport(true)}
          >
            <DownloadIcon />
            导出
          </Button>
        )}
      </div>
    </div>
  );
  if (discovering) {
    const targetTeam = discovery.target && proactive.observations.find((o) => o.id === discovery.target)?.teamId;
    const targetLinks = targetTeam && governanceForTeam?.(targetTeam);
    return (
      <div className={['wl', workList['list']].join(' ')} data-testid="page-work-list" ref={root}>
        {workTabs}
        <div className="pw-discovery-page">
          <PageHeader.Title className="wl-heading wl-sr">主动发现</PageHeader.Title>
          {!renderWorkTabs && (
            <PageHeader layout="toolbar" className="wl-header" title={null}>
              {views}
            </PageHeader>
          )}
          <ProactiveDiscovery
            teamFilter={teamFilter}
            key={JSON.stringify([discovery.target, destinationRevision])}
            {...proactive}
            grouped={grouped}
            onLayoutChange={setGrouped}
            onOpenProactiveRules={targetLinks ? targetLinks.onOpenProactiveRules : proactive.onOpenProactiveRules}
            target={discovery.target}
            onRefresh={renderWorkTabs ? onRefresh : undefined}
            refreshing={!!refreshing || acting}
          />
        </div>
      </div>
    );
  }
  return (
    <div
      className={['wl', workList['list']].join(' ')}
      data-testid="page-work-list"
      ref={root}
      onKeyDown={(e) => {
        if (
          pauseRequest ||
          showExport ||
          e.defaultPrevented ||
          e.nativeEvent.isComposing ||
          !(e.target instanceof Element)
        )
          return;
        if (
          quick &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          ['arrowdown', 'arrowup', 'j', 'k'].includes(e.key.toLowerCase()) &&
          e.target.closest('[role=dialog]')?.querySelector('.wl-preview, [data-testid=work-list-right-preview]') &&
          !e.target.closest('input,textarea,select,[contenteditable=true],[role=combobox],[role=listbox]')
        ) {
          e.preventDefault();
          choose(
            (rows.indexOf(quick) + (['arrowdown', 'j'].includes(e.key.toLowerCase()) ? 1 : -1) + rows.length) %
              rows.length,
          );
          return;
        }
        if (e.key !== 'Escape') return;
        if (popup) {
          e.stopPropagation();
          setPopup(null);
          popup.trigger.focus();
        }
      }}
    >
      {workTabs}
      {pauseRequest && (
        <ConfirmDialog
          danger
          title={
            pauseRequest.batch
              ? '确认暂停 ' + pauseRequest.targets.length + ' 项工作'
              : '确认暂停 ' + pauseRequest.targets[0]!.key
          }
          confirmLabel="确认暂停"
          onClose={() => setPauseRequest(undefined)}
          onConfirm={() => {
            setPauseRequest(undefined);
            void perform('pause', pauseRequest.targets, pauseRequest.batch, pauseRequest.total);
          }}
        >
          暂停将停止当前执行，恢复时会重新派工。
        </ConfirmDialog>
      )}
      {showExport && filtered.length > 0 && <ExportDialog rows={filtered} close={() => setShowExport(false)} />}
      <div className="wl-left" data-testid="work-list-left-pane">
        <PageHeader
          layout="toolbar"
          className="wl-header"
          title={<PageHeader.Title className="wl-heading wl-sr">我的工作</PageHeader.Title>}
        >
          {views}
          <div className="wl-flex wl-controls">
            <span className="wl-create" data-fasrun-page-actions="">
              {onCreateWork ? (
                <Button variant="primary" embedded className="wl-btn wl-new" onClick={() => onCreateWork('')}>
                  <Plus size={14} />
                  新建工作
                </Button>
              ) : (
                headerAction
              )}
            </span>
            <span className="wl-total" title={scopeHelp}>
              共 {filtered.length} 项
            </span>
            {teamFilter}
            <Button
              aria-pressed={research}
              variant={research ? 'primary' : 'ghost'}
              onClick={() => setResearch(!research)}
            >
              自动探索
            </Button>
            <span className="wl-sub wl-sr">{scopeHelp}</span>
            <WorkListOptions
              grouped={grouped}
              onLayoutChange={setGrouped}
              sort={sort}
              onSort={setSort}
              filterCount={filters.length}
              filterOpen={!!popup && !menuWork}
              toggleFilters={toggle}
              query={query}
              onQuery={setQuery}
              reset={reset}
              shortcut={shellShortcuts ? '/' : '⌘K'}
              searchLabel="搜索工作"
              placeholder="搜索工作/执行编号、标题、仓库"
              testId="work-list-search"
            >
              <option value="priority">优先级</option>
              <option value="wait">最久未更新</option>
              <option value="recent">最近更新</option>
              <option value="cost" disabled={!canViewCost}>
                团队 API 成本降序
              </option>
            </WorkListOptions>
          </div>
        </PageHeader>
        {viewFilter}
        {filters.length > 0 && (
          <div className="wl-flex wl-chips">
            {filters.map((f) => (
              <Button
                variant="rimless"
                embedded
                key={f.label}
                onClick={() => {
                  f.remove();
                  reset();
                }}
              >
                {f.label}
                <X size={12} />
              </Button>
            ))}
            <Button variant="rimless" embedded onClick={clearFilters}>
              清除全部筛选
            </Button>
          </div>
        )}
        {checked.length > 0 && (
          <div className="wl-flex wl-batch">
            <label className="wl-flex">
              {' '}
              <Checkbox
                labelled

                aria-label="全选当前列表"
                disabled={!rows.length || acting}
                checked={all}
                indeterminate={checked.length > 0 && !all}
                onChange={() => setSelected(all ? [] : rows.map((r) => r.work.id))}
              />
              全选当前列表
            </label>
            <b>已选 {checked.length} 项</b>
            {(['pause', 'resume', 'retry'] as const).map((action) => (
              <Button
                variant="rimless"
                embedded
                key={action}
                disabled={acting || refreshing || !checked.some((r) => listAction(r.work) === action)}
                onClick={() =>
                  requestAction(
                    action,
                    checked.map((r) => r.work),
                    true,
                  )
                }
              >
                批量{actionLabels[action]}
              </Button>
            ))}
            <Button variant="rimless" embedded onClick={() => setSelected([])}>
              <X size={13} />
              取消选择
            </Button>
            {acting && <small role="status">正在处理所选工作…</small>}
          </div>
        )}
        <div className="wl-box wl-records wl-grid" data-grouped={grouped}>
          <div className="wl-table" ref={table} role="region" aria-label="工作清单" tabIndex={0}>
            {filtered.length > 0 && (
              <DataTable>
                <colgroup>
                  {[
                    ...(intervene ? [40] : []),
                    undefined,
                    'max(90px, 6.5cqi)',
                    'max(144px, 10.5cqi)',
                    'max(90px, 6.5cqi)',
                    'max(60px, 4.5cqi)',
                    'max(34px, 3cqi)',
                    'max(74px, 5.5cqi)',
                    46,
                  ].map((width, i) => (
                    <col key={i} style={{ width }} />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    {intervene && <th>选择</th>}
                    {['工作', '状态', '阶段', '检查', '成本', '发起人', '更新', '操作'].map((label) => (
                      <th key={label}>{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(grouped ? buckets : [{ label: '', items: rows }]).map(({ label, items }) => {
                    const collapsed = folded.includes(label);
                    const shown = collapsed ? [] : items;
                    return (
                      <Fragment key={label}>
                        {grouped && (
                          <WorkGroupHeader
                            columns={intervene ? 9 : 8}
                            label={label}
                            count={items.length}
                            collapsed={collapsed}
                            status={
                              ['needs_human', 'pending_review', 'executing', 'completed', 'received'][
                                groups.indexOf(label)
                              ] ?? 'received'
                            }
                            onToggle={() => {
                              setFolded(collapsed ? folded.filter((x) => x !== label) : [...folded, label]);
                              setSelected([]);
                            }}
                          >
                            {onCreateWork && (
                              <Button
                                variant="rimless"
                                embedded
                                className="wl-end"
                                aria-label="新增工作"
                                onClick={() => onCreateWork('')}
                              >
                                <Plus size={14} />
                              </Button>
                            )}
                          </WorkGroupHeader>
                        )}
                        {shown.map(({ work, stage, shortStage, stages, cost, check, checkTone }) => {
                          const id = work.id;
                          const picked = !!intervene && selectedIds.has(id);
                          return (
                            <tr
                              key={id}
                              data-testid={'work-row-' + work.key}
                              data-done={work.status === 'completed'}
                              data-picked={picked || peek === id}
                              onClick={(e) => {
                                if (e.target instanceof Element && !e.target.closest('button,input')) {
                                  setLastOpened(id);
                                  setPeek(id);
                                }
                              }}
                            >
                              {intervene && (
                                <td className="wl-pick">
                                  <Checkbox
                                    labelled
                                    disabled={acting}

                                    aria-label={'选择 ' + work.key}
                                    checked={picked}
                                    onChange={() =>
                                      setSelected(picked ? selected.filter((v) => v !== id) : [...selected, id])
                                    }
                                  />
                                </td>
                              )}
                              <td>
                                <div className="wl-work">
                                  <StatusGlyph status={work.status} />
                                  <Button
                                    variant="rimless"
                                    embedded
                                    className="wl-key"
                                    title={work.id}
                                    onClick={() => openFull(id)}
                                  >
                                    <code>
                                      <Highlight text={work.key} query={search} />
                                    </code>
                                  </Button>
                                  <div className="wl-title-box">
                                    <TicketBadge ticket={work} />
                                    {work.sourceBadge && <span className="wl-source">{work.sourceBadge}</span>}
                                    <Button
                                      variant="rimless"
                                      embedded
                                      className="wl-title"
                                      title={work.title}
                                      data-return={id === lastOpened}
                                      onClick={() => {
                                        setLastOpened(id);
                                        setPeek(id);
                                      }}
                                    >
                                      <Highlight text={work.title} query={search} />
                                    </Button>
                                    <ResearchBadge
                                      work={work}
                                      open={() => actions.onOpenWorkDetail(id, 'executions')}
                                    />
                                    <Failure work={work} />
                                  </div>
                                  <span className="wl-repository" title={work.repository}>
                                    <i
                                      className={workList['repositoryDot']}
                                      style={
                                        { '--repository-color': repoColor(work.repository) } as React.CSSProperties
                                      }
                                    />
                                    <Highlight text={repoLabel(work.repository)} query={search} />
                                  </span>
                                  <span className="wl-spec" title={specLabel(work)}>
                                    {specLabel(work)}
                                  </span>
                                </div>
                              </td>
                              <td>
                                <Badge work={work} />
                              </td>
                              <td>
                                <div className="wl-stage">
                                  <span>
                                    {stages.map((s) => (
                                      <i key={s.name} data-step={s.status} title={s.name} />
                                    ))}
                                  </span>
                                  <small title={stage}>{shortStage}</small>
                                </div>
                              </td>
                              <td className={checkTone}>
                                {check === '—' ? <span className="wl-no-checks">⋯ —</span> : check}
                              </td>
                              <td>
                                <span className={cost === '订阅' ? 'wl-subscription' : undefined}>{cost}</span>
                              </td>
                              <td>
                                <Initiator name={work.triggerMemberName} memberId={work.triggerMemberId} />
                              </td>
                              <td title={work.updatedAt}>{relativeTime(work.updatedAt)}</td>
                              <td>
                                <div className="wl-row-actions">
                                  <Button
                                    variant="rimless"
                                    embedded
                                    className="wl-dots"
                                    title="更多操作"
                                    aria-label={work.key + ' 更多操作'}
                                    aria-expanded={menuWork?.id === id}
                                    onClick={(e) => toggle(e.currentTarget, work)}
                                  >
                                    <svg
                                      aria-hidden="true"
                                      width="15"
                                      height="15"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="1.75"
                                    >
                                      {[5, 12, 19].map((cx) => (
                                        <circle key={cx} cx={cx} cy="12" r="1" />
                                      ))}
                                    </svg>
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </Fragment>
                    );
                  })}
                </tbody>
              </DataTable>
            )}
            {!filtered.length && scanning ? (
              <p role="status">当前批次暂无匹配的工作项</p>
            ) : (
              !filtered.length && (
                <WorkEmpty
                  total={state.works.length}
                  personalEmpty={mine && !personal.length}
                  reasons={reasons}
                  clear={restore}
                  showAll={() => {
                    setMine(false);
                    restore();
                  }}
                  create={onCreateWork && (() => onCreateWork(mine && personal.length === 0 ? '' : query.trim()))}
                  fallback={headerAction}
                />
              )
            )}
          </div>
          <footer className="wl-flex">
            <span>
              显示 {filtered.length} 项 · 口径「{mine ? '我的' : '全部'}」
              <span className="wl-open-hint"> · 点击任意行打开详情抽屉</span>
            </span>
            {(loadMore || state.works.length >= 200) && (
              <span className="wl-flex">
                已加载 {state.works.length} 项
                {loadMore && (
                  <Button
                    variant="rimless"
                    embedded
                    className="wl-btn"
                    disabled={refreshing || acting}
                    onClick={() => void loadMore()}
                  >
                    {scanning ? '已扫描一批数据，继续加载更多匹配' : '加载更多'}
                  </Button>
                )}
              </span>
            )}
            <div className="wl-shortcuts">
              <span>
                <kbd>J</kbd>
                <kbd>K</kbd>切换
              </span>
              {intervene && (
                <span>
                  <kbd>X</kbd>选中
                </span>
              )}
              <span>
                <kbd>Enter</kbd> 快览
              </span>
              {onCreateWork && (
                <span>
                  <kbd>C</kbd>新建
                </span>
              )}
            </div>
          </footer>
        </div>
      </div>
      {quick &&
        (loadContext ? (
          <WorkInspector
            key={quick.work.id}
            editRevision={editRevision}
            notify={notify}
            work={quick.work}
            onEditWork={onEditWork}
            onCopyWork={
              onCopyWork
                ? (id) => {
                    closePreview();
                    onCopyWork(id);
                  }
                : undefined
            }
            startFull={startFull}
            initialTab={startFull && startRun ? 'executions' : 'spec'}
            onOpenTraces={quickLinks ? quickLinks.onOpenTraces : traceActionForTeam?.(quick.work.teamId)}
            onOpenMergeRules={quickLinks ? quickLinks.onOpenMergeRules : onOpenMergeRules}
            onInspectDetail={onInspectDetail}
            close={closePreview}
            loadContext={loadContext}
            decision={getDecision?.(quick.work.id)}
            todos={pending.has(quick.work.id) ? openTodos : undefined}
            canViewCost={canViewCost}
          />
        ) : (
          <Drawer mask footer={null} title="工作快览" layout="panel" size="preview" onClose={closePreview}>
            <Preview
              key={quick.work.id}
              context={renderContext?.(quick.work.id, '活动')}
              row={quick}
              decision={getDecision?.(quick.work.id)}
              canViewLogs={canViewLogs}
              failedRun={failedRun}
              actions={actions}
              todos={pending.has(quick.work.id) ? openTodos : undefined}
            />
          </Drawer>
        ))}
      {popup && (
        <div
          className="wl-box wl-pop"
          data-row-menu={!!menuWork}
          ref={panel}
          style={{ top: popup.top, left: popup.left, width: menuWork ? 152 : 260 }}
        >
          {menuWork ? (
            <>
              <Button
                variant="rimless"
                embedded
                onClick={() => {
                  setPopup(null);
                  setStartFull(false);
                  setLastOpened(menuWork.id);
                  setPeek(menuWork.id);
                }}
              >
                <Eye size={13} />
                快捷预览抽屉
              </Button>
              <Button
                variant="rimless"
                embedded
                onClick={() => {
                  setPopup(null);
                  openFull(menuWork.id);
                }}
              >
                <ExpandIcon />
                完整工作详情
              </Button>
              <Button
                variant="rimless"
                embedded
                disabled={
                  loadContext ? !menuWork.latestRun : !menuWork.latestExecutionId || !actions.onOpenExecutionDetail
                }
                title="需有可访问的执行记录"
                onClick={() => {
                  setPopup(null);
                  if (loadContext) openFull(menuWork.id, true);
                  else actions.onOpenExecutionDetail?.(menuWork.latestExecutionId);
                }}
              >
                <Terminal size={13} />
                打开 Agent 终端
              </Button>
              <Button variant="rimless" embedded onClick={() => void copyKey(menuWork.key)}>
                <Copy size={13} />
                复制工作编号
              </Button>
              {intervene && menuAction && (
                <Button
                  variant="rimless"
                  embedded
                  disabled={acting || refreshing}
                  onClick={() => {
                    setPopup(null);
                    requestAction(menuAction, [menuWork], false);
                  }}
                >
                  {actionLabels[menuAction]}
                </Button>
              )}
              <hr />
              <Button
                variant="rimless"
                embedded
                disabled={!onEditWork || isArchivedWork(menuWork.status)}
                title={isArchivedWork(menuWork.status) ? archivedWorkMessage : undefined}
                aria-haspopup="dialog"
                onClick={() => {
                  setPopup(null);
                  onEditWork?.(menuWork.id);
                }}
              >
                <PenLine size={13} />
                编辑工作
              </Button>
              {isArchivedWork(menuWork.status) && onCopyWork && (
                <Button
                  variant="rimless"
                  embedded
                  onClick={() => {
                    setPopup(null);
                    onCopyWork(menuWork.id);
                  }}
                >
                  <Copy size={13} />
                  复制并新建工作
                </Button>
              )}
            </>
          ) : (
            <>
              <label>
                分级
                <Select
                  value={level}
                  onValueChange={(selectedValue) => {
                    setLevel(selectedValue);
                    reset();
                  }}
                >
                  <option value="">全部分级</option>
                  {['L1', 'L2', 'L3'].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </Select>
              </label>
              <label>
                仓库筛选
                <Select
                  value={repo}
                  onValueChange={(selectedValue) => {
                    setRepo(selectedValue);
                    reset();
                  }}
                >
                  <option value="">全部仓库</option>
                  {Array.from(new Set(state.works.map((w) => w.repository).filter(Boolean))).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </Select>
              </label>
              <label>
                来源渠道
                <Select
                  value={source}
                  onValueChange={(v) => {
                    setSource(v);
                    reset();
                  }}
                >
                  <option value="">全部来源</option>
                  {[...new Set(state.works.map((w) => w.sourceChannel))].filter(Boolean).map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </Select>
              </label>
              {!mine && (
                <label>
                  发起人
                  <Select
                    value={author}
                    onValueChange={(v) => {
                      setAuthor(v);
                      reset();
                    }}
                  >
                    <option value="">全部发起人</option>
                    {[...authors].map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </Select>
                </label>
              )}
              <label className="wl-only">
                <Checkbox
                  labelled

                  checked={hideEnded}
                  onChange={(e) => {
                    setHideEnded(e.target.checked);
                    reset();
                  }}
                />
                隐藏已结束
              </label>
              <label>
                费用类型
                <Select
                  value={mode}
                  onValueChange={(v) => {
                    setMode(v);
                    reset();
                  }}
                >
                  <option value="">全部类型</option>
                  <option value="team_api">团队 API</option>
                  <option value="personal_subscription">个人订阅</option>
                </Select>
              </label>
              <label className="wl-only">
                <Checkbox
                  labelled

                  checked={onlyFailed}
                  onChange={(e) => {
                    setOnlyFailed(e.target.checked);
                    reset();
                  }}
                />
                仅看最近一次执行失败
              </label>
              <Button variant="rimless" embedded onClick={clearFilters}>
                重置筛选{' '}
              </Button>
            </>
          )}
        </div>
      )}
      {notice && (
        <div className="wl-notice" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
