import { useEffect, useState, type ReactNode } from 'react';
import {
  CheckCircle2,
  CircleHelp,
  Server,
  ShellIcon,
  AlertTriangle,
  Layers,
  LayoutDashboard,
  MessageCircleQuestion,
  Play,
  XCircle,
  SlideOverDrawer,
  WorkStatusBadge,
  formatDurationChinese,
} from '@fasrun/ui';
import type { WorkbenchActions, WorkbenchStateSnapshot } from './types.js';
import { HomeInbox } from './HomeInbox.js';
import { homeStyles } from './home-styles.js';

export interface OptionalWorkbenchCardConfig {
  readonly id: string;
  readonly title: string;
  readonly description: string;
}
export const OPTIONAL_WORKBENCH_CARDS: readonly OptionalWorkbenchCardConfig[] = [
  { id: 'running', title: '执行中', description: '正在执行的工作与耗时' },
  { id: 'machines', title: '我的执行机器', description: '当前范围内的执行节点和版本' },
  { id: 'completed', title: '最近完成', description: '当前范围的已完成工作' },
  { id: 'cost', title: '本周成本', description: '前往成本页查看授权范围内的用量' },
  { id: 'reviews', title: '评审队列', description: '待评审工作' },
  { id: 'specs', title: '规格待确认', description: '等待评审的规格' },
  { id: 'knowledge', title: '知识库更新', description: '查看知识与流程' },
  { id: 'activity', title: '团队动态', description: '查看近期活动' },
  { id: 'recent_works', title: '近期工作进展', description: '工作状态和耗时' },
  { id: 'connected_repos', title: '关联代码仓健康度', description: '托管仓库和活跃工作' },
  { id: 'pending_limit', title: '团队待决定水位', description: '当前未处理待办与上限' },
  { id: 'metrics', title: '更多指标', description: '活跃工作、未读通知和在线节点' },
];
type Layout = readonly { id: string; wide: boolean }[];
const defaults: Layout = ['running', 'machines', 'completed', 'cost'].map((id) => ({ id, wide: false }));
interface HomeRun {
  readonly id: string;
  readonly durationMs: number;
  readonly progress: string;
  readonly usage: string;
  readonly open: () => void;
}
interface HomeCards {
  readonly machinesUnavailable?: boolean;
  readonly costsUnavailable?: boolean;
  readonly machines?: ReadonlyMap<string, { teams: string; running: number; expiry: string | undefined }>;
  readonly completed?: readonly {
    id: string;
    key: string;
    title: string;
    pr: number | undefined;
    mergedAt: string | undefined;
  }[];
  readonly costs: readonly { repo: string; usd: number }[] | null;
}
export interface WorkbenchHomePageProps {
  readonly cards?: HomeCards | undefined;
  readonly getRun?: ((workId: string) => HomeRun | undefined) | undefined;
  readonly state: Pick<WorkbenchStateSnapshot, 'orgId' | 'orgName' | 'teamName' | 'todos' | 'notifications'> & {
    readonly works: readonly Omit<WorkbenchStateSnapshot['works'][number], 'orgId' | 'teamId' | 'autonomyLevel'>[];
    readonly nodes: readonly Pick<
      WorkbenchStateSnapshot['nodes'][number],
      'id' | 'hostname' | 'ownerName' | 'status' | 'version'
    >[];
    readonly repos: readonly (Omit<WorkbenchStateSnapshot['repos'][number], 'orgId' | 'healthStatus'> & {
      healthStatus?: string;
    })[];
  };
  readonly actions: Partial<Pick<WorkbenchActions, 'resolveTodo'>>;
  readonly inboxEmptyAction?: ReactNode;
  readonly onRefresh?: () => void;
  readonly onOpenWork?: ((id: string) => void) | undefined;
  readonly canNavigate?: ((path: string) => boolean) | undefined;
  readonly onNavigate: (path: string) => void;
  readonly memberName?: string;
  readonly memberId?: string;
  readonly onDirtyChange?: ((dirty: boolean) => void) | undefined;
  readonly initialLayout?: Layout | undefined;
  readonly saveLayout?: (layout: Layout) => void;
}

function Metrics({ state, onNavigate }: WorkbenchHomePageProps) {
  const [info, setInfo] = useState('');
  const items = [
    {
      id: 'pending-todos',
      title: '待我处理',
      icon: MessageCircleQuestion,
      count: state.todos.filter((t) => t.status === 'pending').length,
      description: '当前范围内未处理的待办，与侧栏计数一致。',
      tone: 'warning',
    },
    {
      id: 'running',
      title: '执行中',
      icon: Play,
      count: state.works.filter((w) => w.status === 'executing').length,
      description: '工作状态为执行中。',
      tone: 'accent',
    },
    {
      id: 'failed',
      title: '最近执行失败',
      icon: XCircle,
      count: state.works.filter((w) => w.lastExecutionFailed).length,
      description: '最近一次执行失败的工作，包含后续已转人工的工作。',
      tone: 'danger',
    },
    {
      id: 'completed',
      title: '已完成',
      icon: CheckCircle2,
      count: state.works.filter((w) => w.status === 'completed').length,
      description: '当前范围内已完成的工作，不限完成时间。',
      tone: 'success',
    },
  ];
  return (
    <div className="hb-kpis">
      {items.map(({ id, title, icon: Icon, count, description, tone }) => (
        <div
          className="hb-kpi"
          key={id}
          data-testid={'kpi-' + id}
          style={{
            borderColor:
              tone === 'accent' ? undefined : `color-mix(in srgb,var(--fasrun-color-${tone}) 42%,var(--hb-surface))`,
          }}
        >
          <div className="hb-row">
            <button
              type="button"
              className="hb-metric"
              onClick={() => onNavigate(id === 'pending-todos' ? '/todos' : '/works')}
            >
              <span className="hb-row">
                <Icon size={14} style={{ color: `var(--fasrun-color-${tone})` }} />
                {title}
              </span>
            </button>
            <button
              type="button"
              className="hb-info"
              aria-label={title + '统计口径'}
              aria-expanded={info === id}
              onBlur={() => setInfo('')}
              onClick={() => setInfo(info === id ? '' : id)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setInfo('');
              }}
            >
              <CircleHelp size={14} />
            </button>
          </div>{' '}
          <strong data-testid={'kpi-' + id + '-value'}>{count}</strong>
          <small>{state.teamName} · 当前范围</small>
          {info === id && <span className="hb-tip">{description}</span>}
        </div>
      ))}
    </div>
  );
}

function RunTimer({ durationMs }: { durationMs: number }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const interval = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(interval);
  }, []);
  const seconds = Math.floor(durationMs / 1000) + elapsed;
  return (
    <span className="hb-timer">
      {Math.floor(seconds / 60)} 分 {String(seconds % 60).padStart(2, '0')} 秒
    </span>
  );
}

function mergeTime(value: string) {
  const date = new Date(value);
  const today = new Date();
  const time = date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  if (date.toDateString() === today.toDateString()) return '今天 ' + time;
  today.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return '昨天 ' + time;
  return String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
}
const moreLinks: Record<string, { path: string; label: string }> = {
  running: { path: '/works', label: '查看更多执行中的工作' },
  machines: { path: '/machines', label: '查看执行机器' },
  completed: { path: '/works', label: '查看最近完成的工作' },
  cost: { path: '/insights/costs', label: '查看成本与用量' },
  reviews: { path: '/works', label: '查看评审工作' },
  specs: { path: '/works', label: '查看规格待确认工作' },
  recent_works: { path: '/works', label: '查看工作列表' },
  connected_repos: { path: '/repos', label: '查看仓库' },
  knowledge: { path: '/knowledge', label: '查看更多知识库更新' },
  activity: { path: '/insights/activity', label: '查看更多团队动态' },
  pending_limit: { path: '/todos', label: '查看待办' },
  metrics: { path: '/insights/analytics', label: '查看分析' },
};
function Content({
  id,
  state,
  onNavigate,
  getRun,
  onOpenWork,
  canNavigate,
  cards,
}: { id: string } & Pick<
  WorkbenchHomePageProps,
  'state' | 'onNavigate' | 'getRun' | 'cards' | 'onOpenWork' | 'canNavigate'
>) {
  const link = (path: string, label: string) => (
    <button type="button" className="hb-link" onClick={() => onNavigate(path)}>
      {label} →
    </button>
  );
  const empty = <small>当前范围暂无数据</small>;
  switch (id) {
    case 'running': {
      const running = state.works.filter((w) => w.status === 'executing');
      if (!running.length) return empty;
      return running.map((work) => {
        const run = getRun?.(work.id);
        return (
          <button
            type="button"
            className="hb-run"
            key={work.id}
            onClick={run?.open ?? (() => (onOpenWork ? onOpenWork(work.id) : onNavigate('/works')))}
          >
            <span className="hb-run-name">
              <span>{work.key}</span>
              <b title={work.title}>{work.title}</b>
            </span>
            <span className="hb-run-stats">
              <span>{run?.progress ?? '执行中'}</span>
              {run ? (
                <RunTimer key={run.id + ':' + run.durationMs} durationMs={run.durationMs} />
              ) : (
                work.activeDurationMs !== undefined && formatDurationChinese(work.activeDurationMs)
              )}
              {run?.usage && <span className="hb-usage">{run.usage}</span>}
            </span>
          </button>
        );
      });
    }
    case 'cost': {
      if (cards?.costsUnavailable) return <small>成本加载失败，请刷新重试</small>;
      const rows = cards?.costs;
      if (!rows) return <small>当前权限不显示团队 API 成本</small>;
      if (!rows.length) return <small>本周暂无团队 API 成本记录</small>;
      const total = rows.reduce((sum, row) => sum + row.usd, 0);
      return (
        <div className="hb-cost">
          <div>
            <strong>${total.toFixed(2)}</strong>
            <small>本周团队 API · 按仓库</small>
          </div>
          <div className="hb-cost-bar" aria-hidden="true">
            {total > 0 && rows.map((row) => row.usd > 0 && <span key={row.repo} style={{ flex: row.usd }} />)}
          </div>
          <div>
            {rows.map((row) => (
              <div key={row.repo} className="hb-cost-row">
                <span title={row.repo}>{row.repo}</span>
                <b>${row.usd.toFixed(2)}</b>
              </div>
            ))}
          </div>
        </div>
      );
    }
    case 'completed': {
      const rows =
        cards?.completed ??
        state.works
          .filter((work) => work.status === 'completed')
          .map((work) => ({ ...work, pr: undefined, mergedAt: undefined }));
      if (!rows.length) return empty;
      return rows.map((row) => (
        <div key={row.id} className="hb-completed">
          <span className="hb-run-name">
            <span>{row.key}</span>
            <b title={row.title}>{row.title}</b>
          </span>
          <span className="hb-result">
            <span>{row.pr ? `PR #${row.pr} 已合并` : '已完成'}</span>
            {row.mergedAt && (
              <time dateTime={row.mergedAt} title={new Date(row.mergedAt).toLocaleString('zh-CN')}>
                {mergeTime(row.mergedAt)}
              </time>
            )}
          </span>
        </div>
      ));
    }
    case 'activity':
      return canNavigate && !canNavigate('/insights/activity')
        ? link('/works', '查看团队工作')
        : link('/insights/activity', '查看团队动态');
    case 'knowledge':
      return link('/knowledge', '查看知识与流程');
    case 'pending_limit': {
      const pending = state.todos.filter((t) => t.status === 'pending').length;
      return (
        <>
          {pending} / 20
          <progress aria-label="团队待决定水位" value={pending} max={20} />
          <small>达到上限时仅暂停主动或定时工作，人工发起不受限。</small>
        </>
      );
    }
    case 'metrics':
      return (
        <>
          <div data-testid="kpi-active-works">
            活跃工作 {state.works.filter((w) => !['completed', 'cancelled'].includes(w.status)).length}
          </div>
          <div data-testid="kpi-unread-notifications">
            未读通知 {state.notifications.filter((n) => !n.readAt).length}
          </div>
          <div data-testid="kpi-online-nodes">
            执行节点在线 {state.nodes.filter((n) => n.status !== 'offline').length}/{state.nodes.length}
          </div>
        </>
      );
    case 'machines':
      if (cards?.machinesUnavailable) return <small>执行机器加载失败，请刷新重试</small>;
      if (!state.nodes.length) return empty;
      return state.nodes.map((node) => {
        const details = cards?.machines?.get(node.id);
        const status = { online: '在线', busy: '忙碌', offline: '离线' }[node.status];
        return (
          <div key={node.id} className="hb-machine">
            <span className="hb-machine-dot" data-status={node.status} role="img" aria-label={status} title={status} />
            <div className="hb-machine-name">
              <div title={node.hostname}>{node.hostname}</div>
              <small title={details?.teams}>
                {details?.teams ? '服务 ' + details.teams : node.ownerName}
                {details?.running ? ' · 执行中 ' + details.running : ''}
              </small>
            </div>
            {details?.expiry ? (
              <button
                type="button"
                className="hb-machine-expiry"
                data-shell-tip="查看节点证书"
                onClick={() => onNavigate('/admin/nodes')}
              >
                <AlertTriangle size={13} aria-hidden="true" />
                节点 {node.version} · {details.expiry.slice(5)} 到期
              </button>
            ) : (
              <span className="hb-version">节点 {node.version}</span>
            )}
          </div>
        );
      });
    case 'connected_repos':
      if (!state.repos.length) return link('/repos', '查看仓库');
      return (
        <>
          {state.repos.map((r) => (
            <div className="hb-line" key={r.id}>
              {r.name}
              <small>
                {r.integrationName} · 活跃 {r.activeWorksCount}
              </small>
              <span className="hb-end">
                {r.healthStatus === 'healthy' ? '健康' : r.healthStatus === 'degraded' ? '异常' : '未检查'}
              </span>
            </div>
          ))}
        </>
      );
    default: {
      const status: Record<string, string> = {
        reviews: 'pending_review',
        specs: 'spec_review',
      };
      const works = state.works.filter((w) => id === 'recent_works' || w.status === status[id]);
      return (
        <>
          {works.length
            ? works.map((w) => (
                <div className="hb-line" key={w.id}>
                  <b>{w.key}</b>
                  {onOpenWork ? (
                    <button type="button" className="hb-link" onClick={() => onOpenWork(w.id)}>
                      {w.title}
                    </button>
                  ) : (
                    w.title
                  )}
                  <small>
                    {w.teamName} · {w.repository} · {w.triggerMemberName}{' '}
                    {w.activeDurationMs ? formatDurationChinese(w.activeDurationMs) : ''}{' '}
                    {w.lastExecutionFailed ? '最近一次执行失败' : ''}
                  </small>
                  <span className="hb-end">
                    <WorkStatusBadge status={w.status} />
                  </span>
                </div>
              ))
            : empty}
        </>
      );
    }
  }
}

function readLayout(key: string, memberId: string, orgId: string): Layout {
  try {
    const storage = window.localStorage;
    let raw = storage.getItem(key);
    if (raw === null) {
      // Older versions saved one layout per organization. Prefer the active organization.
      const legacy = 'fasrun.workbench.layout.v1:';
      raw = storage.getItem(legacy + JSON.stringify([memberId, orgId]));
      if (raw === null) {
        const prefix = legacy + '[' + JSON.stringify(memberId) + ',';
        const previous = Object.keys(storage).find((k) => k.startsWith(prefix));
        if (previous) raw = storage.getItem(previous);
      }
    }
    if (!raw) return defaults;
    const entries: unknown = JSON.parse(raw);
    if (!Array.isArray(entries) || entries.length > OPTIONAL_WORKBENCH_CARDS.length) return defaults;
    const seen = new Set<string>();
    const result = [];
    for (const item of entries as unknown[]) {
      if (!item || typeof item !== 'object' || !('id' in item) || typeof item.id !== 'string' || !('wide' in item))
        return defaults;
      if (
        typeof item.wide !== 'boolean' ||
        seen.has(item.id) ||
        !OPTIONAL_WORKBENCH_CARDS.some((card) => card.id === item.id)
      )
        return defaults;
      seen.add(item.id);
      result.push({ id: item.id, wide: item.wide });
    }
    return result;
  } catch {
    return defaults;
  }
}

export function WorkbenchHomePage(props: WorkbenchHomePageProps) {
  const storageKey = props.memberId ? 'fasrun.workbench.layout.v2:' + props.memberId : '';
  return <HomeLayout key={storageKey} {...props} storageKey={storageKey} />;
}

function HomeLayout(props: WorkbenchHomePageProps & { storageKey: string }) {
  const { state, memberName, onDirtyChange, initialLayout, saveLayout, onNavigate } = props;
  const [saved, setSaved] = useState(
    () => initialLayout ?? (props.memberId ? readLayout(props.storageKey, props.memberId, state.orgId) : defaults),
  );
  const { storageKey } = props;
  useEffect(() => {
    if (!storageKey || initialLayout || saveLayout || saved === defaults) return;
    try {
      // Promote a validated legacy layout once, without overwriting later edits.
      if (window.localStorage.getItem(storageKey) === null)
        window.localStorage.setItem(storageKey, JSON.stringify(saved));
    } catch {
      // Keep the loaded layout usable. Explicit saves report storage failures below.
    }
  }, [storageKey, saved, initialLayout, saveLayout]);
  const [saveError, setSaveError] = useState(false);
  const [draft, setDraft] = useState<Layout | null>(null);
  const [catalog, setCatalog] = useState(false);
  const [drag, setDrag] = useState<{ source: string; target: string } | null>(null);
  const layout = draft ?? saved;
  const editing = draft !== null;
  const update = (next: Layout) => {
    setDraft(next);
    onDirtyChange?.(JSON.stringify(next) !== JSON.stringify(saved));
  };
  const finish = (save: boolean) => {
    if (save) {
      try {
        if (saveLayout) saveLayout(layout);
        else if (props.storageKey) window.localStorage.setItem(props.storageKey, JSON.stringify(layout));
      } catch {
        setSaveError(true);
        return;
      }
      setSaved(layout);
    }
    setSaveError(false);
    setDrag(null);
    setDraft(null);
    setCatalog(false);
    onDirtyChange?.(false);
  };
  const toggle = (id: string) =>
    update(layout.some((c) => c.id === id) ? layout.filter((c) => c.id !== id) : [...layout, { id, wide: false }]);
  const move = (from: number, to: number) => {
    const card = layout[from];
    if (!card || !layout[to] || from === to) return;
    const next = [...layout];
    next.splice(from, 1);
    next.splice(to, 0, card);
    update(next);
  };
  const now = new Date();
  const greeting = now.getHours() < 12 ? '上午好' : now.getHours() < 18 ? '下午好' : '晚上好';
  return (
    <div className="hb-home" data-testid="page-workbench-home">
      <style>{homeStyles}</style>
      <header className="hb-row hb-heading">
        <div>
          <h1 className="hb-title">{memberName ? greeting + '，' + memberName : '工作台'}</h1>
          <div data-testid="workbench-count-definition">
            {state.teamName} · {now.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' })} ·
            口径：{state.orgName} · 当前范围
          </div>
        </div>
        <div className="hb-end hb-row">
          {!editing && props.onRefresh && (
            <button type="button" onClick={props.onRefresh}>
              刷新
            </button>
          )}
          {editing && (
            <>
              <button type="button" onClick={() => finish(false)}>
                取消
              </button>
              <button type="button" onClick={() => update(defaults)}>
                恢复默认
              </button>
              <button type="button" onClick={() => setCatalog(true)}>
                添加卡片
              </button>
            </>
          )}
          <button
            type="button"
            className={editing ? 'hb-primary' : ''}
            data-testid="workbench-edit-toggle"
            onClick={() => (editing ? finish(true) : setDraft(saved))}
          >
            <LayoutDashboard size={14} />
            {editing ? '完成编辑' : '编辑卡片'}
          </button>
        </div>
      </header>
      {editing && (
        <div className="hb-tipline" data-testid="workbench-edit-panel">
          拖动手柄或使用左右方向键调整顺序，可调整宽度或移除卡片。「需要你处理」与计数卡固定显示。
        </div>
      )}
      {saveError && <div role="alert">无法保存卡片布局，请检查浏览器存储权限后重试。</div>}
      <Metrics {...props} />
      <HomeInbox {...props} editing={editing} />
      <div className="hb-grid">
        {layout.map(({ id, wide }, index) => {
          const more = moreLinks[id];
          const Icon = ({ machines: Server, completed: CheckCircle2 } as Record<string, typeof Play>)[id] ?? Layers;
          const count =
            id === 'machines'
              ? props.cards?.machinesUnavailable
                ? undefined
                : state.nodes.length
              : id === 'running' || id === 'completed'
                ? state.works.filter((w) => w.status === (id === 'running' ? 'executing' : 'completed')).length
                : undefined;
          const title = OPTIONAL_WORKBENCH_CARDS.find((c) => c.id === id)?.title;
          return (
            <section
              key={id}
              className="hb-card"
              data-testid={'workbench-card-' + id}
              data-wide={wide}
              data-editing={editing}
              data-card={id}
              draggable={editing}
              data-dragging={drag?.source === id}
              data-drag-over={drag?.target === id}
              onDragStart={(event) => {
                if (!editing) {
                  event.preventDefault();
                  return;
                }
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', id);
                setDrag({ source: id, target: '' });
              }}
              onDragOver={(event) => {
                if (!drag || drag.source === id) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                if (drag.target !== id) setDrag({ ...drag, target: id });
              }}
              onDragLeave={(event) => {
                if (drag?.target !== id) return;
                if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
                setDrag({ ...drag, target: '' });
              }}
              onDrop={(event) => {
                if (!drag) return;
                event.preventDefault();
                move(
                  layout.findIndex((c) => c.id === drag.source),
                  index,
                );
                setDrag(null);
              }}
              onDragEnd={() => setDrag(null)}
            >
              <div className="hb-row hb-card-head">
                {editing && (
                  <button
                    type="button"
                    className="hb-grip"
                    data-shell-tip="拖动调整顺序"
                    aria-label={'移动' + title}
                    aria-keyshortcuts="ArrowLeft ArrowRight"
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                        e.preventDefault();
                        move(index, index + (e.key === 'ArrowLeft' ? -1 : 1));
                      }
                    }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
                      {[5, 12, 19].map((y) => (
                        <g key={y}>
                          <circle cx="9" cy={y} r="2" />
                          <circle cx="15" cy={y} r="2" />
                        </g>
                      ))}
                    </svg>
                  </button>
                )}
                {id === 'cost' ? (
                  <ShellIcon name="coin" />
                ) : id === 'running' ? (
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="9.5" />
                    <path d="M10 8l6 4-6 4z" />
                  </svg>
                ) : (
                  <Icon size={16} />
                )}
                <strong>{title}</strong>
                {count !== undefined && <small>{count}</small>}
                {editing ? (
                  <div className="hb-end hb-row hb-controls">
                    <button
                      type="button"
                      aria-label={wide ? '半宽' : '全宽'}
                      data-shell-tip={wide ? '切换为半宽（1 列）' : '切换为全宽（2 列）'}
                      onClick={() => update(layout.map((c) => (c.id === id ? { id, wide: !wide } : c)))}
                    >
                      <svg
                        width="13"
                        height="13"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path
                          d={wide ? 'M4 14h6v6m10-10h-6V4m0 6 7-7M3 21l7-7' : 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7'}
                        />
                      </svg>
                    </button>
                    <button type="button" aria-label="移除" data-shell-tip="移除卡片" onClick={() => toggle(id)}>
                      <svg
                        width="13"
                        height="13"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M3 6h18M5 6v14q0 2 2 2h10q2 0 2-2V6M8 6V4q0-2 2-2h4q2 0 2 2v2" />
                      </svg>
                    </button>
                  </div>
                ) : (
                  more &&
                  (!props.canNavigate || props.canNavigate(more.path)) && (
                    <button
                      type="button"
                      className="hb-end hb-more"
                      aria-label={more.label}
                      data-shell-tip="查看更多"
                      onClick={() => onNavigate(more.path)}
                    >
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                        <circle cx="3.5" cy="8" r="1.2" />
                        <circle cx="8" cy="8" r="1.2" />
                        <circle cx="12.5" cy="8" r="1.2" />
                      </svg>
                    </button>
                  )
                )}
              </div>
              <div className="hb-card-body">
                <Content
                  id={id}
                  state={state}
                  onNavigate={onNavigate}
                  getRun={props.getRun}
                  cards={props.cards}
                  onOpenWork={props.onOpenWork}
                  canNavigate={props.canNavigate}
                />
              </div>
            </section>
          );
        })}
      </div>
      {catalog && (
        <SlideOverDrawer title="添加卡片" onClose={() => setCatalog(false)}>
          <div className="hb-list">
            {OPTIONAL_WORKBENCH_CARDS.map((c) => {
              const enabled = layout.some((item) => item.id === c.id);
              return (
                <button
                  type="button"
                  key={c.id}
                  className="hb-catalog"
                  data-testid={'toggle-card-' + c.id}
                  aria-pressed={enabled}
                  onClick={() => toggle(c.id)}
                >
                  {enabled ? '✓' : '＋'} {c.title}
                  <small>{c.description}</small>
                </button>
              );
            })}
          </div>
        </SlideOverDrawer>
      )}
    </div>
  );
}
