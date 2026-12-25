import { useFasrunLocale } from '@fasrun/ui';
import { messages } from './messages.js';
import { useEffect, useState } from 'react';
import {
  Button,
  CheckCircle2,
  CircleHelp,
  Server,
  ShellIcon,
  AlertTriangle,
  Layers,
  Book,
  FileText,
  Users,
  ChartNoAxesCombined,
  GitPullRequest,
  FolderGit2,
  LayoutDashboard,
  X,
  Plus,
  History,
  Search,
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
  { id: 'machines', title: '我的执行机器', description: '执行机器和版本' },
  { id: 'completed', title: '最近完成', description: '已完成的工作' },
  { id: 'cost', title: '本周成本', description: '前往成本页查看授权范围内的用量' },
  { id: 'reviews', title: '评审队列', description: '待评审工作' },
  { id: 'specs', title: '规格待确认', description: '等待评审的规格' },
  { id: 'knowledge', title: '知识库更新', description: '查看知识与工作流' },
  { id: 'activity', title: '团队动态', description: '查看近期活动' },
  { id: 'recent_works', title: '近期工作进展', description: '工作状态和耗时' },
  { id: 'connected_repos', title: '关联代码仓健康度', description: '托管仓库和活跃工作' },
  { id: 'pending_limit', title: '团队待决定水位', description: '当前未处理待办与上限' },
  { id: 'metrics', title: '更多指标', description: '活跃工作、未读通知和在线节点' },
];
type Layout = readonly { id: string; wide: boolean }[];
const mainCards = ['recent_works', 'running', 'completed', 'reviews', 'specs', 'knowledge', 'activity'];
const sideCards = ['pending_limit', 'machines', 'connected_repos', 'metrics', 'cost'];
const overviewLayout: Layout = [...mainCards, ...sideCards].map((id) => ({ id, wide: id === 'recent_works' }));
const demoLayout: Layout = ['running', 'machines', 'completed', 'cost'].map((id) => ({ id, wide: false }));
interface HomeRun {
  readonly id: string;
  readonly durationMs: number;
  readonly progress: string;
  readonly usage: string;
  readonly open: () => void;
}
interface HomeCards {
  readonly overview?: {
    failed24h: number;
    completedThisWeek?: number;
    tokens?: number;
    backlog?: { pending: number; limit: number };
    knowledge: readonly { id: string; title: string; updatedAt: string }[];
  } | null;
  readonly activity?: readonly { id: string; summary: string; occurredAt: string }[] | undefined;
  readonly online?: { online: number; total: number } | undefined;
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
  readonly refreshedAt?: number | undefined;
  readonly onQuickJump?: (() => void) | undefined;
  readonly busy?: boolean | undefined;
  readonly decisionError?: string;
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
  readonly onOpenWork?: ((id: string) => void) | undefined;
  readonly canNavigate?: ((path: string) => boolean) | undefined;
  readonly onNavigate: (path: string) => void;
  readonly memberName?: string;
  readonly memberId?: string;
  readonly onDirtyChange?: ((dirty: boolean) => void) | undefined;
  readonly initialLayout?: Layout | undefined;
  readonly saveLayout?: (layout: Layout) => void;
}

function Metrics({ state, onNavigate, cards }: WorkbenchHomePageProps) {
  const locale = useFasrunLocale();
  const msg = messages(locale);
  const [info, setInfo] = useState('');
  const live = cards?.overview !== undefined;
  const items = [
    {
      id: 'pending-todos',
      hint: state.todos.filter((t) => t.status === 'pending' && t.kind === 'waiting_input').length + msg(' 等回复'),
      title: msg('待我处理'),
      count: state.todos.filter((t) => t.status === 'pending').length,
      description: msg('等待你回复、评审或确认的事项。'),
      tone: 'warning',
    },
    {
      id: 'running',
      hint: msg('正在执行'),
      title: msg('执行中'),
      count: state.works.filter((w) => w.status === 'executing').length,
      description: msg('正在执行的工作。'),
      tone: 'accent',
    },
    {
      id: 'failed',
      hint: live ? msg('近24小时') : msg('需要排查'),
      title: msg('最近执行失败'),
      count: live ? (cards?.overview?.failed24h ?? '—') : state.works.filter((w) => w.lastExecutionFailed).length,
      description: live
        ? msg('过去 24 小时内失败的执行次数。')
        : msg('最近一次执行失败的工作，包含后续已转人工的工作。'),
      tone: 'danger',
    },
    {
      id: 'completed',
      hint: live ? msg('本周完成') : msg('累计完成'),
      title: msg('已完成'),
      count: live
        ? (cards?.overview?.completedThisWeek ?? '—')
        : state.works.filter((w) => w.status === 'completed').length,
      description: live ? msg('本周完成的工作。') : msg('已完成的全部工作。'),
      tone: 'success',
    },
  ];
  return (
    <div className="hb-kpis">
      {items.map(({ id, title, count, description, tone, hint }) => (
        <div className="hb-kpi" key={id} data-testid={'kpi-' + id}>
          <div className="hb-row">
            <button
              type="button"
              className="hb-metric"
              onClick={() => onNavigate(id === 'pending-todos' ? '/todos' : '/works')}
            >
              <span className="hb-row">
                <span className="hb-dot" style={{ backgroundColor: `var(--fasrun-color-${tone})` }} />
                {title}
              </span>
            </button>
            <button
              type="button"
              className="hb-info"
              aria-label={title + msg('说明')}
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
          <div className="hb-row">
            <strong data-testid={'kpi-' + id + '-value'}>{count}</strong>
            <small className="hb-end">
              {count === '—'
                ? msg('暂无数据')
                : count
                  ? hint
                  : {
                      'pending-todos': msg('无积压事项'),
                      running: msg('空闲中'),
                      failed: msg('暂无失败'),
                      completed: msg('等待首个交付'),
                    }[id]}
            </small>
          </div>
          {info === id && <span className="hb-tip">{description}</span>}
        </div>
      ))}
    </div>
  );
}

function formatTime(ms: number, locale: ReturnType<typeof useFasrunLocale>) {
  const value = formatDurationChinese(ms);
  if (locale === 'zh-TW') return value.replace('小时', '小時');
  return locale === 'en' ? value.replace('小时', 'hr').replace('分', 'min').replace('秒', 'sec') : value;
}
function RunTimer({ durationMs }: { durationMs: number }) {
  const locale = useFasrunLocale();
  const msg = messages(locale);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const interval = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(interval);
  }, []);
  const seconds = Math.floor(durationMs / 1000) + elapsed;
  return (
    <span className="hb-timer">
      {Math.floor(seconds / 60)} {msg('分')} {String(seconds % 60).padStart(2, '0')} {msg('秒')}
    </span>
  );
}

function mergeTime(value: string, locale: ReturnType<typeof useFasrunLocale>) {
  const msg = messages(locale);
  const date = new Date(value);
  const today = new Date();
  const time = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false });
  if (date.toDateString() === today.toDateString()) return msg('今天 ') + time;
  today.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return msg('昨天 ') + time;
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
  const locale = useFasrunLocale();
  const msg = messages(locale);
  const link = (path: string, label: string) => (
    <button type="button" className="hb-link" onClick={() => onNavigate(path)}>
      {label} →
    </button>
  );
  const empty = (
    <small>
      {(
        {
          running: msg('暂无正在执行的工作'),
          completed: msg('暂无最近完成记录'),
          machines: msg('暂无可用执行机器'),
        } as Record<string, string>
      )[id] ?? msg('暂无数据')}
    </small>
  );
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
              <span>{run?.progress ?? msg('执行中')}</span>
              {run ? (
                <RunTimer key={run.id + ':' + run.durationMs} durationMs={run.durationMs} />
              ) : (
                work.activeDurationMs !== undefined && formatTime(work.activeDurationMs, locale)
              )}
              {run?.usage && <span className="hb-usage">{run.usage}</span>}
            </span>
          </button>
        );
      });
    }
    case 'cost': {
      if (cards?.costsUnavailable) return <small>{msg('成本加载失败，请刷新重试')}</small>;
      const rows = cards?.costs;
      if (!rows) return <small>{msg('当前权限不显示团队 API 成本')}</small>;

      if (!rows.length && cards?.overview !== undefined)
        return (
          <div className="hb-empty-cost">
            <small>{msg('本周暂无团队 API 成本记录')}</small>
            <small>
              $0.00
              {cards.overview?.tokens !== undefined && ' · ' + cards.overview.tokens.toLocaleString(locale) + ' Tokens'}
            </small>
          </div>
        );
      const total = rows.reduce((sum, row) => sum + row.usd, 0);
      return (
        <div className="hb-cost">
          <div>
            <strong>${total.toFixed(2)}</strong>
            <small>
              {rows.length ? msg('本周团队 API · 按仓库') : msg('本周暂无团队 API 成本记录')}
              {cards?.overview?.tokens !== undefined &&
                ' · ' + cards.overview.tokens.toLocaleString(locale) + ' Tokens'}
            </small>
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
            <span>{row.pr ? `PR #${row.pr} ${msg('已合并')}` : msg('已完成')}</span>
            {row.mergedAt && (
              <time dateTime={row.mergedAt} title={new Date(row.mergedAt).toLocaleString(locale)}>
                {mergeTime(row.mergedAt, locale)}
              </time>
            )}
          </span>
        </div>
      ));
    }
    case 'activity':
      return (
        <>
          {cards?.activity?.map((item) => (
            <div key={item.id} className="hb-line">
              {item.summary}
              <small>{new Date(item.occurredAt).toLocaleDateString(locale)}</small>
            </div>
          ))}
          {canNavigate && !canNavigate('/insights/activity')
            ? link('/works', msg('查看团队工作'))
            : link('/insights/activity', msg('查看团队动态'))}
        </>
      );
    case 'knowledge':
      return (
        <>
          {cards?.overview?.knowledge.map((item) => (
            <div key={item.id} className="hb-line">
              {item.title}
              <small>{new Date(item.updatedAt).toLocaleDateString(locale)}</small>
            </div>
          ))}
          {link('/knowledge', msg('查看知识与工作流'))}
        </>
      );
    case 'pending_limit': {
      if (!cards?.overview?.backlog) return empty;
      const { pending, limit } = cards.overview.backlog;
      return (
        <>
          <div className="hb-row">
            <strong>
              {pending} / {limit}
            </strong>
            <small className="hb-end">{Math.round((pending * 100) / limit)}%</small>
          </div>
          <progress aria-label={msg('团队待决定水位')} value={pending} max={limit} />
          <small>{msg('达到上限时仅暂停主动或定时工作，人工发起不受限。')}</small>
        </>
      );
    }
    case 'metrics':
      return (
        <>
          <div data-testid="kpi-active-works">
            {msg('活跃工作')} <b>{state.works.filter((w) => !['completed', 'cancelled'].includes(w.status)).length}</b>
          </div>
          <div data-testid="kpi-unread-notifications">
            {msg('未读通知')} <b>{state.notifications.filter((n) => !n.readAt).length}</b>
          </div>
          <div data-testid="kpi-online-nodes">
            {msg('执行节点在线')}{' '}
            <b data-online={Boolean(cards?.online?.online ?? state.nodes.some((n) => n.status !== 'offline'))}>
              {cards?.machinesUnavailable && !cards.online
                ? '—'
                : (cards?.online?.online ?? state.nodes.filter((n) => n.status !== 'offline').length) +
                  '/' +
                  (cards?.online?.total ?? state.nodes.length)}
            </b>
          </div>
        </>
      );
    case 'machines':
      if (cards?.machinesUnavailable) return <small>{msg('执行机器加载失败，请刷新重试')}</small>;
      if (!state.nodes.length) return empty;
      return state.nodes.map((node) => {
        const details = cards?.machines?.get(node.id);
        const status = { online: msg('在线'), busy: msg('忙碌'), offline: msg('离线') }[node.status];
        return (
          <div key={node.id} className="hb-machine">
            <span className="hb-machine-dot" data-status={node.status} role="img" aria-label={status} title={status} />
            <div className="hb-machine-name">
              <div title={node.hostname}>{node.hostname}</div>
              <small title={details?.teams}>
                {details?.teams ? msg('服务 ') + details.teams : node.ownerName}
                {details?.running ? msg(' · 执行中 ') + details.running : ''}
              </small>
            </div>
            {details?.expiry ? (
              <button
                type="button"
                className="hb-machine-expiry"
                data-shell-tip={msg('查看节点证书')}
                onClick={() => onNavigate('/admin/nodes')}
              >
                <AlertTriangle size={13} aria-hidden="true" />
                {msg('节点')} {node.version} · {details.expiry.slice(5)} {msg('到期')}
              </button>
            ) : (
              <span className="hb-version">
                {msg('节点')} {node.version}
              </span>
            )}
          </div>
        );
      });
    case 'connected_repos':
      if (!state.repos.length) return link('/repos', msg('查看仓库'));
      return (
        <>
          {state.repos.map((r) => (
            <div className="hb-line" key={r.id}>
              <strong>{r.name}</strong>
              <small>
                {r.integrationName} {msg('· 活跃')} {r.activeWorksCount}
              </small>
              <span className="hb-end" data-health={r.healthStatus}>
                {r.healthStatus === 'healthy'
                  ? msg('健康')
                  : r.healthStatus === 'degraded'
                    ? msg('异常')
                    : msg('未检查')}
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
                    {w.activeDurationMs ? formatTime(w.activeDurationMs, locale) : ''}{' '}
                    {w.lastExecutionFailed ? msg('最近一次执行失败') : ''}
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

function readLayout(key: string, memberId: string, orgId: string, defaults: Layout): Layout {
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
    // Recognize the old “show all” preset without overwriting custom arrangements in storage.
    if (
      defaults === overviewLayout &&
      result.length === OPTIONAL_WORKBENCH_CARDS.length &&
      result.every((item, i) => !item.wide && item.id === OPTIONAL_WORKBENCH_CARDS[i]?.id)
    )
      return defaults;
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
  const locale = useFasrunLocale();
  const msg = messages(locale);
  const { state, memberName, onDirtyChange, initialLayout, saveLayout, onNavigate } = props;
  const defaults = props.cards?.overview !== undefined ? overviewLayout : demoLayout;
  const [saved, setSaved] = useState(
    () =>
      initialLayout ??
      (props.memberId ? readLayout(props.storageKey, props.memberId, state.orgId, defaults) : defaults),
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
  }, [storageKey, saved, initialLayout, saveLayout, defaults]);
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
  const split =
    !editing &&
    layout.length === overviewLayout.length &&
    layout.every((item, i) => item.id === overviewLayout[i]?.id && item.wide === overviewLayout[i]?.wide);
  const columns = split ? [layout.slice(0, mainCards.length), layout.slice(mainCards.length)] : [layout];
  const greeting = now.getHours() < 12 ? msg('上午好') : now.getHours() < 18 ? msg('下午好') : msg('晚上好');
  return (
    <div className="hb-home" data-testid="page-workbench-home">
      <style>{homeStyles}</style>
      <header className="hb-row hb-heading">
        <div>
          <div className="hb-row hb-greeting">
            <h1 className="hb-title">
              {memberName === undefined
                ? msg('工作台')
                : memberName
                  ? greeting + (locale === 'en' ? ', ' : '，') + memberName
                  : greeting}
            </h1>
            {props.cards?.online && (
              <span className="hb-online">
                {props.cards.online.online}/{props.cards.online.total}
                {msg(' 节点在线')}
              </span>
            )}
          </div>
          <div className="hb-row" data-testid="workbench-count-definition">
            {now.toLocaleDateString(locale, { month: 'long', day: 'numeric', weekday: 'short' })}
            {props.refreshedAt && (
              <span className="hb-refresh">
                {msg('最近刷新')}{' '}
                <time dateTime={new Date(props.refreshedAt).toISOString()}>
                  {new Date(props.refreshedAt).toLocaleString(locale, { hour12: false })}
                </time>{' '}
                · {msg('每 60 秒自动刷新')}
              </span>
            )}
          </div>
        </div>
        <div className="hb-end hb-row" data-fasrun-page-actions="">
          {!editing && props.onQuickJump && (
            <button type="button" onClick={props.onQuickJump}>
              <Search size={13} aria-hidden="true" />
              {msg('快速跳转')}
              <kbd>⌘K</kbd>
            </button>
          )}
          {editing && (
            <>
              <Button
                iconOnly
                data-icon-only=""
                aria-label={msg('取消')}
                data-shell-tip={msg('取消')}
                onClick={() => finish(false)}
              >
                <X size={16} aria-hidden="true" />
                <span hidden>{msg('取消')}</span>
              </Button>
              <Button
                iconOnly
                data-icon-only=""
                aria-label={msg('恢复默认')}
                data-shell-tip={msg('恢复默认')}
                onClick={() => update(defaults)}
              >
                <History size={16} aria-hidden="true" />
                <span hidden>{msg('恢复默认')}</span>
              </Button>
              <Button
                iconOnly
                data-icon-only=""
                aria-label={msg('添加卡片')}
                data-shell-tip={msg('添加卡片')}
                onClick={() => setCatalog(true)}
              >
                <Plus size={16} aria-hidden="true" />
                <span hidden>{msg('添加卡片')}</span>
              </Button>
            </>
          )}
          <Button
            type="button"
            variant={editing ? 'primary' : 'secondary'}
            style={
              editing
                ? undefined
                : {
                    height: 30,
                    fontSize: 12,
                    padding: '0 10px',
                    gap: 5,
                    borderRadius: 6,
                    color: 'var(--fasrun-color-text-secondary)',
                    borderColor: 'var(--hb-border)',
                    fontWeight: 500,
                  }
            }
            data-testid="workbench-edit-toggle"
            onClick={() => {
              if (editing) finish(true);
              else {
                setDraft(saved);
                setCatalog(true);
              }
            }}
          >
            <LayoutDashboard size={14} />
            {editing ? msg('完成编辑') : msg('编辑卡片')}
          </Button>
          <Button variant="primary" data-testid="home-open-agent" onClick={() => onNavigate('/agent')}>
            <svg aria-hidden="true" width="15" height="15" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M10 1a9 9 0 1 1-4.9 16.55L1 19l1.3-4.35A9 9 0 0 1 10 1ZM5.5 9a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 1 0 0-2.2ZM10 9a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 1 0 0-2.2ZM14.5 9a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 1 0 0-2.2Z"
              />
            </svg>
            {msg('进入对话')}
          </Button>
        </div>
      </header>
      {editing && (
        <div data-fasrun-form="" data-testid="workbench-edit-panel">
          <small className="hint-muted">{msg('拖动卡片或用左右方向键排序。可调整宽度或移除卡片。')}</small>
        </div>
      )}
      {saveError && <div role="alert">{msg('无法保存卡片布局，请检查浏览器存储权限后重试。')}</div>}
      <Metrics {...props} />
      <HomeInbox key={state.orgId} {...props} editing={editing} />
      <div className={split ? 'hb-dashboard' : 'hb-grid'}>
        {columns.map((column, i) => (
          <div key={i} className={split ? (i ? 'hb-side' : 'hb-main') : 'hb-flat'}>
            {column.map((item) => {
              const { id, wide } = item;
              const index = layout.indexOf(item);
              const more = moreLinks[id];
              const Icon =
                (
                  {
                    machines: Server,
                    completed: CheckCircle2,
                    knowledge: Book,
                    specs: FileText,
                    activity: Users,
                    metrics: ChartNoAxesCombined,
                    reviews: GitPullRequest,
                    connected_repos: FolderGit2,
                  } as Record<string, typeof Layers>
                )[id] ?? Layers;
              const count =
                id === 'recent_works'
                  ? state.works.length
                  : id === 'machines'
                    ? props.cards?.machinesUnavailable
                      ? undefined
                      : state.nodes.length
                    : id === 'running' || id === 'completed'
                      ? state.works.filter((w) => w.status === (id === 'running' ? 'executing' : 'completed')).length
                      : undefined;
              const title = msg(OPTIONAL_WORKBENCH_CARDS.find((c) => c.id === id)?.title ?? '');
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
                    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))
                      return;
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
                        data-shell-tip={msg('拖动调整顺序')}
                        aria-label={msg('移动') + title}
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
                    {id === 'pending_limit' ? (
                      <svg
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                      >
                        <path d="M12 2C9 6 4 10 4 14a8 8 0 0 0 16 0c0-4-5-8-8-12Z" />
                      </svg>
                    ) : id === 'cost' ? (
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
                          aria-label={wide ? msg('单列') : msg('全宽')}
                          data-shell-tip={wide ? msg('切换为单列') : msg('切换为全宽')}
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
                              d={
                                wide
                                  ? 'M4 14h6v6m10-10h-6V4m0 6 7-7M3 21l7-7'
                                  : 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7'
                              }
                            />
                          </svg>
                        </button>
                        <button
                          type="button"
                          aria-label={msg('移除')}
                          data-shell-tip={msg('移除卡片')}
                          onClick={() => toggle(id)}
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
                          aria-label={msg(more.label)}
                          data-shell-tip={msg('查看更多')}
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
                  <div className="hb-card-body" tabIndex={id === 'machines' ? 0 : undefined}>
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
        ))}
      </div>
      {catalog && (
        <SlideOverDrawer title={msg('编辑卡片')} onClose={() => setCatalog(false)} testId="home-card-editor">
          <div className="hb-editor" data-fasrun-form="">
            <div className="hb-editor-fields">
              <p className="hint-muted">{msg('选择卡片和宽度，返回工作台后可拖动排序。')}</p>
              <div className="hb-row hb-edit-item">
                <strong className="field-label">{msg('「需要你处理」与计数卡')}</strong>
                <small className="hint-muted hb-end">{msg('固定显示')}</small>
              </div>
              {OPTIONAL_WORKBENCH_CARDS.map((c) => {
                const item = layout.find((item) => item.id === c.id);
                return (
                  <div className="hb-row hb-edit-item" key={c.id}>
                    <div className="field-group">
                      <strong className="field-label">{msg(c.title)}</strong>
                      <small className="hint-muted">{msg(c.description)}</small>
                      {item && (
                        <div className="hb-row" role="group" aria-label={msg(c.title) + msg('卡片宽度')}>
                          {[false, true].map((wide) => (
                            <button
                              type="button"
                              className="btn"
                              data-size="xs"
                              key={String(wide)}
                              aria-pressed={item.wide === wide}
                              aria-label={msg(c.title) + (wide ? msg('全宽') : msg('单列'))}
                              onClick={() => update(layout.map((row) => (row.id === c.id ? { ...row, wide } : row)))}
                            >
                              {wide ? msg('全宽') : msg('单列')}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={!!item}
                      className="hb-end hb-switch"
                      aria-label={msg(c.title)}
                      data-testid={'toggle-card-' + c.id}
                      onClick={() => toggle(c.id)}
                    />
                  </div>
                );
              })}
            </div>
            <div className="hb-row hb-submit-bar">
              <Button variant="secondary" onClick={() => update(overviewLayout)}>
                {msg('显示全部')}
              </Button>
              <Button variant="secondary" onClick={() => update(defaults)}>
                {msg('恢复默认布局')}
              </Button>
              <Button variant="secondary" onClick={() => setCatalog(false)}>
                {msg('返回排序')}
              </Button>
              <Button variant="primary" onClick={() => finish(true)}>
                {msg('保存布局')}
              </Button>
            </div>
            {saveError && <p role="alert">{msg('无法保存卡片布局，请检查浏览器存储权限后重试。')}</p>}
          </div>
        </SlideOverDrawer>
      )}
    </div>
  );
}
