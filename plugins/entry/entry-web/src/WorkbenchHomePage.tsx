import homeCss from './Home.module.css';
import {
  PageHeader,
  FormError,
  Progress,
  ExecutionSpinner,
  overflowTooltip,
  useFasrunLocale,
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
  RefreshCw,
  Drawer,
  WorkStatusBadge,
  formatDurationChinese,
} from '@fasrun/ui';
import { messages } from './messages.js';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { WorkbenchActions, WorkbenchStateSnapshot } from './types.js';
import { HomeInbox } from './HomeInbox.js';
import { useLocalGreeting } from './useLocalGreeting.js';

function isRunningWork(work: WorkbenchHomePageProps['state']['works'][number]) {
  return work.status === 'executing' || work.status === 'merge_queued';
}
export interface OptionalWorkbenchCardConfig {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly content?: React.ReactNode;
  readonly defaultWide?: boolean;
  readonly minWide?: boolean;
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
  { id: 'connected_repos', title: '关联代码仓与规格健康', description: '托管仓库和活跃工作' },
  { id: 'pending_limit', title: '团队待决定水位', description: '当前未处理待办与上限' },
  { id: 'metrics', title: '更多指标', description: '活跃工作、未读通知、在线节点和现行规格' },
];
type Layout = readonly { id: string; wide: boolean }[];
const mainCards = ['recent_works', 'running', 'completed', 'reviews', 'specs', 'knowledge', 'activity'];
const sideCards = ['pending_limit', 'machines', 'connected_repos', 'metrics', 'cost'];
const overviewLayout: Layout = [...mainCards, ...sideCards].map((id) => ({ id, wide: id === 'recent_works' }));
const preset = (ids: string[]): Layout => ids.map((id) => ({ id, wide: id === 'recent_works' }));
const devMain = ['running', 'recent_works', 'completed'];
const devSide = ['machines', 'cost', 'connected_repos'];
const presets = [
  { title: '研发精简', main: devMain.length, layout: preset([...devMain, ...devSide]) },
  {
    title: '团队负责人',
    main: devMain.length + 1,
    layout: preset([...devMain, 'activity', 'pending_limit', ...devSide]),
  },
  { title: '全景视图', main: mainCards.length, layout: overviewLayout },
] as const;
interface HomeRun {
  executionCode?: string | null | undefined;
  nodeCode?: string | null | undefined;
  executor?: string | null | undefined;
  modelLabel?: string | null | undefined;
  callMode?: string | null | undefined;
  stageProgress?: { completed: number; total: number } | undefined;
  readonly id: string;
  readonly durationMs: number;
  readonly progress: string;
  readonly usage: string;
  readonly open: () => void;
}
interface HomeCards {
  activeWorks?: number | undefined;
  currentSpecs?: number | undefined;
  openDrifts?: number | undefined;
  personalSubscriptionCalls?: number | undefined;
  monthBudget?: number | null | undefined;
  monthSpent?: number | null | undefined;
  monthPercent?: number | null | undefined;
  readonly overview?: {
    failed24h: number;
    completedThisWeek?: number;
    tokens?: number;
    incompatibleNodes?: number;
    backlog?: {
      pending: number;
      limit: number;
      highestTeam?: { teamId: string; teamName: string; pending: number; limit: number };
    };
    knowledge: readonly { id: string; title: string; updatedAt: string }[];
  } | null;
  readonly activity?: readonly { id: string; summary: string; occurredAt: string }[] | undefined;
  readonly online?: { online: number; total: number } | undefined;
  readonly machinesUnavailable?: boolean;
  readonly costsUnavailable?: boolean;
  readonly machines?: ReadonlyMap<
    string,
    {
      teams: string;
      running: number;
      nodeCode?: string | null | undefined;
      max?: number | undefined;
      paused?: boolean | undefined;
      versionState?: string | undefined;
      expiry: string | undefined;
    }
  >;
  readonly completed?: readonly {
    id: string;
    key: string;
    title: string;
    pr: number | undefined;
    mergedAt: string | undefined;
    mergeMethod?: string | undefined;
  }[];
  readonly costs: readonly { repo: string; usd: number }[] | null;
}
export interface WorkbenchHomePageProps {
  executionControls?: React.ReactNode;
  executionOverview?: React.ReactNode;
  readonly refreshedAt?: number | undefined;
  onRefresh?: (() => void) | undefined;
  openAssistant?: (() => void) | undefined;
  onOpenQuickCreate?: (() => void) | undefined;
  readonly onQuickJump?: (() => void) | undefined;
  readonly busy?: boolean | undefined;
  readonly decisionError?: string;
  readonly cards?: HomeCards | undefined;
  readonly getRun?: ((workId: string) => HomeRun | undefined) | undefined;
  readonly state: Pick<WorkbenchStateSnapshot, 'orgId' | 'orgName' | 'teamName' | 'todos' | 'notifications'> & {
    readonly unreadCount?: number;
    readonly works: readonly Omit<WorkbenchStateSnapshot['works'][number], 'orgId' | 'teamId' | 'autonomyLevel'>[];
    readonly nodes: readonly Pick<
      WorkbenchStateSnapshot['nodes'][number],
      'id' | 'hostname' | 'ownerName' | 'status' | 'version'
    >[];
    readonly repos: readonly (Omit<WorkbenchStateSnapshot['repos'][number], 'orgId' | 'healthStatus'> & {
      healthStatus?: string;
      currentSpecsCount?: number | undefined;
      openDriftsCount?: number | undefined;
    })[];
  };
  readonly actions: Partial<Pick<WorkbenchActions, 'resolveTodo'>>;
  readonly onOpenWork?: ((id: string, tab?: 'executions') => void) | undefined;
  readonly canNavigate?: ((path: string) => boolean) | undefined;
  readonly onNavigate: (path: string) => void;
  readonly memberName?: string;
  readonly memberId?: string;
  readonly onDirtyChange?: ((dirty: boolean) => void) | undefined;
  readonly teamId?: string | null;
  readonly teamLayout?: Layout | null;
  readonly saveTeamLayout?: ((layout: Layout) => Promise<void>) | undefined;
  readonly extensionCards?: readonly OptionalWorkbenchCardConfig[];
  readonly initialLayout?: Layout | undefined;
  readonly saveLayout?: (layout: Layout) => void;
}

function Metrics({ state, onNavigate, cards }: WorkbenchHomePageProps) {
  const locale = useFasrunLocale();
  const msg = messages(locale);
  const [info, setInfo] = useState('');
  useEffect(() => {
    if (!info) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setInfo('');
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [info]);
  const live = cards?.overview !== undefined;
  const overdue = state.todos.filter(
    (t) => t.status === 'pending' && t.deadlineAt && Date.parse(t.deadlineAt) <= Date.now(),
  ).length;
  const week = new Date();
  week.setHours(0, 0, 0, 0);
  week.setDate(week.getDate() - ((week.getDay() + 6) % 7));
  const merged = cards?.completed?.filter((w) => w.pr && w.mergedAt && Date.parse(w.mergedAt) >= week.getTime()).length;
  const items = [
    {
      id: 'pending-todos',
      hint:
        state.todos.filter((t) => t.status === 'pending' && t.kind === 'waiting_input').length +
        msg(' 等回复') +
        (overdue ? ' · ' + overdue + msg(' 已超时') : ''),
      title: msg('待我处理'),
      count: state.todos.filter((t) => t.status === 'pending').length,
      description: msg('等待你回复、评审或确认的事项。'),
      tone: 'warning',
    },
    {
      id: 'running',
      hint: msg('正在执行'),
      title: msg('执行中'),
      count: state.works.filter(isRunningWork).length,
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
      hint: live ? (merged ? merged + msg(' 个 PR 已合并') : msg('本周完成')) : msg('累计完成'),
      title: live ? msg('本周已完成') : msg('已完成'),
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
            <Button
              variant="rimless"
              embedded
              type="button"
              className="hb-metric"
              onClick={() =>
                onNavigate(id === 'pending-todos' ? '/todos' : '/works?status=' + (id === 'running' ? 'executing' : id))
              }
            >
              <span className="hb-row">
                <span className="hb-dot" data-tone={tone} />
                {title}
              </span>
            </Button>
            <Button
              variant="rimless"
              embedded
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
            </Button>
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
  running: { path: '/works?status=executing', label: '查看更多执行中的工作' },
  machines: { path: '/machines', label: '查看执行机器' },
  completed: { path: '/works?status=completed', label: '查看最近完成的工作' },
  cost: { path: '/insights/costs', label: '查看成本与用量' },
  reviews: { path: '/works?status=pending_review', label: '查看评审工作' },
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
  const open = (workId: string) =>
    onOpenWork ? onOpenWork(workId) : onNavigate('/works/detail?work=' + encodeURIComponent(workId));
  const activityPath = canNavigate && !canNavigate('/insights/activity') ? '/works' : '/insights/activity';
  const link = (path: string, label: string) => (
    <Button variant="rimless" embedded type="button" className="hb-link" onClick={() => onNavigate(path)}>
      {label} →
    </Button>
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
      const running = state.works.filter(isRunningWork);
      if (!running.length) return empty;
      return running.map((work) => {
        if (work.status === 'merge_queued')
          return (
            <Button
              variant="rimless"
              embedded
              type="button"
              className="hb-run"
              key={work.id}
              onClick={() =>
                onOpenWork
                  ? onOpenWork(work.id)
                  : onNavigate('/works/detail?work=' + encodeURIComponent(work.id) + '&tab=review')
              }
            >
              <span className="hb-run-name">
                <span>{work.key}</span>
                <b>{work.title}</b>
              </span>
              <WorkStatusBadge status={work.status} />
            </Button>
          );
        const run = getRun?.(work.id);
        return (
          <Button
            variant="rimless"
            embedded
            type="button"
            className="hb-run"
            key={work.id}
            onClick={
              run?.open ??
              (() =>
                onOpenWork
                  ? onOpenWork(work.id, 'executions')
                  : onNavigate('/works/detail?work=' + encodeURIComponent(work.id) + '&tab=executions'))
            }
          >
            <span className="hb-run-name">
              <span>
                {work.key}
                {run?.executionCode && ' · ' + run.executionCode}
              </span>
              <b title={work.title}>{work.title}</b>
              {run && (
                <small className="hb-runtime">
                  {[
                    run.executor,
                    run.modelLabel,
                    run.callMode === 'team_api'
                      ? msg('团队 API')
                      : run.callMode === 'personal_subscription'
                        ? msg('个人订阅')
                        : null,
                    run.nodeCode,
                  ].map((value, index) => value && <span key={index}>{value}</span>)}
                </small>
              )}
            </span>
            <span className="hb-run-stats">
              <span>
                {work.status === 'executing' && <ExecutionSpinner inline />}
                {run?.stageProgress
                  ? run.stageProgress.completed + '/' + run.stageProgress.total
                  : (run?.progress ?? msg('执行中'))}
              </span>
              {run ? (
                <RunTimer key={run.id + ':' + run.durationMs} durationMs={run.durationMs} />
              ) : (
                work.activeDurationMs !== undefined && formatTime(work.activeDurationMs, locale)
              )}
              {cards?.costs && run?.callMode !== 'personal_subscription' && run?.usage && (
                <span className="hb-usage">{run.usage}</span>
              )}
            </span>
          </Button>
        );
      });
    }
    case 'cost': {
      const rows = cards?.costs;
      const total = rows?.reduce((sum, row) => sum + row.usd, 0) ?? 0;
      const budget = cards?.monthBudget;
      const spent = cards?.monthSpent;
      const percent = budget && budget > 0 && spent != null ? (spent * 100) / budget : cards?.monthPercent;
      return (
        <div className="hb-cost">
          {!rows ? (
            <small>
              {cards?.costsUnavailable ? msg('成本加载失败，请刷新重试') : msg('当前权限不显示团队 API 成本')}
            </small>
          ) : (
            <>
              <div>
                <strong>${total.toFixed(2)}</strong>
                <small>
                  {rows.length ? msg('本周团队 API · 按仓库') : msg('本周暂无团队 API 成本记录')}
                  {cards?.overview?.tokens !== undefined &&
                    ' · ' + cards.overview.tokens.toLocaleString(locale) + ' Tokens'}
                </small>
              </div>
              {budget != null && budget > 0 && percent != null && (
                <>
                  <small>
                    {msg('月度预算')} {spent != null ? '$' + spent.toFixed(2) + ' / ' : ''}${budget} ·{' '}
                    {Math.round(percent)}%
                  </small>
                  <Progress aria-label={msg('月度预算')} max={100} value={percent} />
                </>
              )}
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
            </>
          )}
          <small className="hb-personal">
            {msg('个人订阅（本机）')}
            {'：'}
            {cards?.personalSubscriptionCalls ?? '—'}
            {msg(' 次调用 · 不计金额')}
          </small>
        </div>
      );
    }
    case 'completed': {
      const mergeLabels = new Map([
        ['auto', msg('规则放行')],
        ['merge', msg('人工合并')],
        ['squash', msg('Squash 合并')],
        ['rebase', msg('Rebase 合并')],
      ]);
      const rows =
        cards?.completed ??
        state.works
          .filter((work) => work.status === 'completed')
          .map((work) => ({ ...work, pr: undefined, mergedAt: undefined, mergeMethod: undefined }));
      if (!rows.length) return empty;
      return rows.map((row) => (
        <Button
          variant="rimless"
          embedded
          type="button"
          onClick={() => open(row.id)}
          key={row.id}
          className="hb-completed"
        >
          <span className="hb-run-name">
            <span>{row.key}</span>
            <b title={row.title}>{row.title}</b>
          </span>
          <span className="hb-result">
            <span>{row.pr ? `PR #${row.pr} ${msg('已合并')}` : msg('已完成')}</span>
            {row.mergeMethod && <small>{mergeLabels.get(row.mergeMethod) ?? row.mergeMethod}</small>}
            {row.mergedAt && (
              <time dateTime={row.mergedAt} title={new Date(row.mergedAt).toLocaleString(locale)}>
                {mergeTime(row.mergedAt, locale)}
              </time>
            )}
          </span>
        </Button>
      ));
    }
    case 'activity':
      return (
        <>
          {cards?.activity?.map((item) => (
            <Button
              variant="rimless"
              embedded
              type="button"
              onClick={() => onNavigate(activityPath)}
              key={item.id}
              className="hb-line"
            >
              {item.summary}
              <small>{new Date(item.occurredAt).toLocaleDateString(locale)}</small>
            </Button>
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
            <Button
              variant="rimless"
              embedded
              type="button"
              onClick={() => onNavigate('/knowledge')}
              key={item.id}
              className="hb-line"
            >
              {item.title}
              <small>{new Date(item.updatedAt).toLocaleDateString(locale)}</small>
            </Button>
          ))}
          {link('/knowledge', msg('查看知识与工作流'))}
        </>
      );
    case 'pending_limit': {
      if (!cards?.overview?.backlog) return empty;
      const { pending, limit, highestTeam } = cards.overview.backlog;
      if (!limit) return <small>{msg('暂无可见团队')}</small>;
      return (
        <>
          <div className="hb-row">
            <strong>
              {pending} / {limit}
            </strong>
            <small className="hb-end">{Math.round((pending * 100) / limit)}%</small>
          </div>
          <Progress
            aria-label={msg('团队待决定水位')}
            data-tone={pending >= limit ? 'danger' : pending >= limit * 0.8 ? 'warning' : undefined}
            value={pending}
            max={limit}
          />
          {highestTeam && (
            <small>
              {msg('最高水位')} · {highestTeam.teamName} {highestTeam.pending}/{highestTeam.limit}
            </small>
          )}
          <small>{msg('达到上限时仅暂停主动或定时工作，人工发起不受限。')}</small>
        </>
      );
    }
    case 'metrics': {
      const currentSpecs =
        cards?.currentSpecs ??
        state.repos.reduce<number | undefined>(
          (total, repo) => (repo.currentSpecsCount == null ? total : (total ?? 0) + repo.currentSpecsCount),
          undefined,
        );
      return (
        <>
          <Button
            variant="rimless"
            embedded
            type="button"
            className="hb-line"
            onClick={() => onNavigate('/works')}
            data-testid="kpi-active-works"
          >
            {msg('活跃工作')}{' '}
            <b>
              {cards?.activeWorks ?? state.works.filter((w) => !['completed', 'cancelled'].includes(w.status)).length}
            </b>
          </Button>
          <Button
            variant="rimless"
            embedded
            type="button"
            className="hb-line"
            onClick={() => onNavigate('/notifications')}
            data-testid="kpi-unread-notifications"
          >
            {msg('未读通知')}{' '}
            <b>{state.unreadCount ?? state.notifications.filter((n) => !n.readAt && !n.archivedAt).length}</b>
          </Button>
          <Button
            variant="rimless"
            embedded
            type="button"
            className="hb-line"
            onClick={() => onNavigate('/machines')}
            data-testid="kpi-online-nodes"
          >
            {msg('执行节点在线')}{' '}
            <b data-online={Boolean(cards?.online?.online ?? state.nodes.some((n) => n.status !== 'offline'))}>
              {cards?.machinesUnavailable && !cards.online
                ? '—'
                : (cards?.online?.online ?? state.nodes.filter((n) => n.status !== 'offline').length) +
                  '/' +
                  (cards?.online?.total ?? state.nodes.length)}
            </b>
          </Button>
          <Button
            variant="rimless"
            embedded
            type="button"
            className="hb-line"
            onClick={() => onNavigate('/specs')}
            data-testid="kpi-current-specs"
          >
            {msg('现行规格')} <b>{currentSpecs ?? '—'}</b>
          </Button>
        </>
      );
    }
    case 'machines':
      if (cards?.machinesUnavailable) return <small>{msg('执行机器加载失败，请刷新重试')}</small>;
      if (!state.nodes.length) return link('/machines', msg('+ 接入第一台机器'));
      return state.nodes.map((node) => {
        const d = cards?.machines?.get(node.id);
        const status =
          d?.versionState === 'incompatible'
            ? 'incompatible'
            : node.status === 'offline'
              ? 'offline'
              : d?.paused
                ? d.running
                  ? 'draining'
                  : 'paused'
                : node.status;
        const label = msg(
          {
            incompatible: '版本不兼容',
            offline: '离线',
            draining: '排空中',
            paused: '已暂停',
            online: '在线',
            busy: '忙碌',
          }[status],
        );
        const expiry = d?.expiry;
        const warning = expiry && (!d.max || Date.parse(expiry) <= Date.now() + 30 * 86400000);
        return (
          <Button
            variant="rimless"
            embedded
            type="button"
            key={node.id}
            className="hb-machine"
            onClick={() => onNavigate(d?.nodeCode ? '/machines?node=' + encodeURIComponent(d.nodeCode) : '/machines')}
          >
            <span className="hb-machine-dot" data-status={status} title={label} />
            <span className="hb-machine-name">
              <strong title={node.hostname}>
                {d?.nodeCode} {node.hostname}
              </strong>
              <small>
                {node.ownerName}
                {d?.teams ? ' · ' + msg('服务 ') + d.teams : ''}
                {d?.running ? msg(' · 执行中 ') + d.running : ''}
              </small>
              {warning && (
                <small className="hb-machine-expiry">
                  <AlertTriangle size={12} />
                  {expiry.slice(5, 10)} {msg('到期')}
                </small>
              )}
            </span>
            <span className="hb-slots">
              <small>
                {label} · {node.version}
              </small>
              {!!d?.max && (
                <small>
                  <Progress aria-label={msg('并发槽位')} max={d.max} value={d.running} />
                  {d.running}/{d.max}
                </small>
              )}
            </span>
          </Button>
        );
      });
    case 'connected_repos':
      if (!state.repos.length) return link('/repos', msg('查看仓库'));
      return (
        <>
          {state.repos.map((r) => (
            <div className="hb-repo" key={r.id}>
              <Button
                variant="rimless"
                embedded
                type="button"
                className="hb-line"
                onClick={() => onNavigate('/repos?repo=' + encodeURIComponent(r.name))}
              >
                <strong>{r.name}</strong>
                <small>
                  {r.integrationName} {msg('· 活跃')} {r.activeWorksCount}
                  {r.currentSpecsCount != null && msg(' · 现行规格 ') + r.currentSpecsCount}
                </small>
                <span className="hb-end" data-health={r.healthStatus}>
                  {r.healthStatus === 'healthy'
                    ? msg('健康')
                    : r.healthStatus === 'degraded'
                      ? msg('异常')
                      : msg('未检查')}
                </span>
              </Button>
              {!!r.openDriftsCount && (
                <Button
                  variant="rimless"
                  embedded
                  type="button"
                  className="hb-drift"
                  onClick={() => onNavigate('/specs?repo=' + encodeURIComponent(r.name) + '&tab=drifts')}
                >
                  {r.openDriftsCount} {msg('漂移')}
                </Button>
              )}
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
                <Button
                  variant="rimless"
                  embedded
                  type="button"
                  className="hb-line hb-work-line"
                  key={w.id}
                  data-failed={w.lastExecutionFailed}
                  onClick={() => open(w.id)}
                >
                  <b>{w.key}</b>
                  <span ref={overflowTooltip}>{w.title}</span>
                  <small ref={overflowTooltip}>
                    {w.teamName} · {w.repository} · {w.triggerMemberName}{' '}
                    {w.activeDurationMs ? formatTime(w.activeDurationMs, locale) : ''}{' '}
                    {w.lastExecutionFailed ? msg('最近一次执行失败') : ''}
                  </small>
                  <span className="hb-end">
                    <WorkStatusBadge status={w.status} />
                  </span>
                </Button>
              ))
            : empty}
        </>
      );
    }
  }
}

function readLayout(key: string, memberId: string, orgId: string): Layout | undefined {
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
    if (!raw) return undefined;
    const entries: unknown = JSON.parse(raw);
    if (!Array.isArray(entries) || entries.length > 100) return undefined;
    const seen = new Set<string>();
    const result = [];
    for (const item of entries as unknown[]) {
      if (!item || typeof item !== 'object' || !('id' in item) || typeof item.id !== 'string' || !('wide' in item))
        return undefined;
      if (
        typeof item.wide !== 'boolean' ||
        seen.has(item.id) ||
        (!OPTIONAL_WORKBENCH_CARDS.some((card) => card.id === item.id) && !/^plugin:[\w.:-]{1,173}$/.test(item.id))
      )
        return undefined;
      seen.add(item.id);
      result.push({ id: item.id, wide: item.wide });
    }
    // Recognize the old “show all” preset without overwriting custom arrangements in storage.
    if (
      result.length === OPTIONAL_WORKBENCH_CARDS.length &&
      result.every((item, i) => !item.wide && item.id === OPTIONAL_WORKBENCH_CARDS[i]?.id)
    )
      return overviewLayout;
    return result;
  } catch {
    return undefined;
  }
}

export function WorkbenchHomePage(props: WorkbenchHomePageProps) {
  const storageKey = props.memberId ? 'fasrun.workbench.layout.v2:' + props.memberId : '';
  return <HomeLayout key={JSON.stringify([storageKey, props.teamId])} {...props} storageKey={storageKey} />;
}

function HomeLayout(props: WorkbenchHomePageProps & { storageKey: string }) {
  const locale = useFasrunLocale();
  const msg = messages(locale);
  const { state, memberName, onDirtyChange, initialLayout, saveLayout, onNavigate } = props;
  const defaults = presets[0].layout;
  const [teamDefault, setTeamDefault] = useState(props.teamLayout);
  const [teamStatus, setTeamStatus] = useState<'saving' | 'saved' | 'error'>();
  const routes: Record<string, string> = {
    // Cost stays visible for personal subscription counts. Monetary amounts require a separate grant.
    machines: '/machines',
    activity: '/insights/activity',
    knowledge: '/knowledge',
    specs: '/specs',
    connected_repos: '/repos',
  };
  const available = [
    ...OPTIONAL_WORKBENCH_CARDS.filter((c) => !routes[c.id] || props.canNavigate?.(routes[c.id]!) !== false),
    ...(props.extensionCards ?? []),
  ];
  const findCard = (id: string) => available.find((c) => c.id === id);
  // Never promote a team template or a partially loaded plugin list to a personal preference.
  const [personal, setSaved] = useState(
    () => initialLayout ?? (props.memberId ? readLayout(props.storageKey, props.memberId, state.orgId) : undefined),
  );
  const extensionLayout = (props.extensionCards ?? []).map((c) => ({ id: c.id, wide: !!(c.defaultWide || c.minWide) }));
  const saved = personal ?? teamDefault ?? [...defaults, ...extensionLayout];
  useEffect(() => {
    setTeamDefault(props.teamLayout);
  }, [props.teamLayout]);
  const { storageKey } = props;
  useEffect(() => {
    if (!storageKey || initialLayout || saveLayout || !personal) return;
    try {
      // Promote a validated legacy layout once, without overwriting later edits.
      if (window.localStorage.getItem(storageKey) === null)
        window.localStorage.setItem(storageKey, JSON.stringify(personal));
    } catch {
      // Keep the loaded layout usable. Explicit saves report storage failures below.
    }
  }, [storageKey, personal, initialLayout, saveLayout]);
  const [saveError, setSaveError] = useState(false);
  const [draft, setDraft] = useState<Layout | null>(null);
  const [catalog, setCatalog] = useState(false);
  const [drag, setDrag] = useState<{ source: string; target: string } | null>(null);
  const layout = (draft ?? saved)
    .filter((c) => findCard(c.id))
    .map((c) => (findCard(c.id)?.minWide ? { ...c, wide: true } : c));
  const publishTeam = async () => {
    if (!props.saveTeamLayout || teamStatus === 'saving') return;
    setTeamStatus('saving');
    try {
      await props.saveTeamLayout(layout);
      setTeamDefault(layout);
      setTeamStatus('saved');
    } catch {
      setTeamStatus('error');
    }
  };
  const editing = draft !== null;
  const update = (next: Layout) => {
    setTeamStatus((previous) => (previous === 'saving' ? previous : undefined));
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
    update(
      layout.some((c) => c.id === id)
        ? layout.filter((c) => c.id !== id)
        : [...layout, { id, wide: !!findCard(id)?.defaultWide }],
    );
  const move = (from: number, to: number) => {
    const card = layout[from];
    if (!card || !layout[to] || from === to) return;
    const next = [...layout];
    next.splice(from, 1);
    next.splice(to, 0, card);
    update(next);
  };
  const now = new Date();
  const current = presets.find(
    (p) =>
      p.layout.length === layout.length &&
      layout.every((item, i) => item.id === p.layout[i]?.id && item.wide === p.layout[i]?.wide),
  );
  const split = !editing && current?.main;
  const columns = split ? [layout.slice(0, split), layout.slice(split)] : [layout];
  const online = props.cards?.online ?? {
    online: state.nodes.filter((n) => n.status !== 'offline').length,
    total: state.nodes.length,
  };
  const toggleEditing = () => {
    if (editing) finish(true);
    else {
      setDraft(saved);
      setCatalog(true);
    }
  };
  const keyHandler = useRef<((event: KeyboardEvent) => void) | null>(null);
  useLayoutEffect(() => {
    keyHandler.current = (event) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.repeat ||
        (event.target instanceof Element &&
          event.target.closest('input,textarea,select,[contenteditable=true],[role=textbox]'))
      )
        return;
      const key = event.key.toLowerCase();
      if (key === 'escape' && catalog) {
        setCatalog(false);
        return;
      }
      if (document.querySelector('[role=dialog]') && !(catalog && key === 'e')) return;
      if (key === 'e') toggleEditing();
      else if (key === 'r' && props.onRefresh) props.onRefresh();
      else return;
      event.preventDefault();
    };
  });
  useEffect(() => {
    const handle = (event: KeyboardEvent) => keyHandler.current?.(event);
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, []);
  const greeting = useLocalGreeting(memberName);
  return (
    <div className={['hb-home', homeCss['page']].join(' ')} data-testid="page-workbench-home">
      <PageHeader
        className="hb-heading hb-greeting"
        level={1}
        title={<span className="hb-title">{memberName === undefined ? msg('工作台') : greeting}</span>}
        badge={
          <>
            <Button
              variant="rimless"
              embedded
              type="button"
              className="hb-online"
              data-tone={!online.total ? 'neutral' : online.online ? 'success' : 'danger'}
              onClick={() => onNavigate('/machines')}
            >
              {online.online}/{online.total}
              {msg(' 节点在线')}
            </Button>
          </>
        }
        meta={
          <>
            <div className="hb-row" data-testid="workbench-count-definition">
              {now.toLocaleDateString(locale, { month: 'long', day: 'numeric', weekday: 'short' })}
              {state.teamName && ' · ' + state.teamName}
              {props.refreshedAt && (
                <span className="hb-refresh">
                  {msg('最近刷新')}{' '}
                  <time dateTime={new Date(props.refreshedAt).toISOString()}>
                    {new Date(props.refreshedAt).toLocaleString(locale, { hour12: false })}
                  </time>{' '}
                  {!props.executionControls && ' · ' + msg('每 60 秒自动刷新')}
                </span>
              )}
              {props.onRefresh && (
                <Button
                  variant="rimless"
                  embedded
                  className="hb-link"
                  type="button"
                  onClick={props.onRefresh}
                  aria-keyshortcuts="R"
                >
                  <RefreshCw size={13} />
                  {msg('刷新')}
                </Button>
              )}
            </div>
          </>
        }
        actions={
          <>
            <div className="hb-end hb-row" data-fasrun-page-actions="">
              {props.executionControls}
              {editing && (
                <>
                  <Button
                    size="lg"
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
                    size="lg"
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
                    size="lg"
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
                size="lg"
                variant={editing ? 'primary' : 'secondary'}
                data-testid="workbench-edit-toggle"
                aria-keyshortcuts="E"
                onClick={toggleEditing}
              >
                <LayoutDashboard size={14} />
                {editing ? msg('完成编辑') : msg('编辑卡片')}
              </Button>
              {!editing && (
                <>
                  <Button
                    variant="secondary"
                    data-testid="home-open-agent"
                    onClick={props.openAssistant ?? (() => onNavigate('/agent'))}
                  >
                    <svg aria-hidden="true" width="15" height="15" viewBox="0 0 20 20" fill="currentColor">
                      <path
                        fillRule="evenodd"
                        d="M10 1a9 9 0 1 1-4.9 16.55L1 19l1.3-4.35A9 9 0 0 1 10 1ZM5.5 9a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 1 0 0-2.2ZM10 9a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 1 0 0-2.2ZM14.5 9a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 1 0 0-2.2Z"
                      />
                    </svg>
                    {props.openAssistant ? msg('问助手') : msg('进入对话')}
                  </Button>
                  {props.onOpenQuickCreate && (
                    <Button variant="primary" data-testid="home-quick-create" onClick={props.onOpenQuickCreate}>
                      <Plus size={14} />
                      {msg('发起工作')}
                      <kbd>C</kbd>
                    </Button>
                  )}
                </>
              )}
            </div>
          </>
        }
      />
      {editing && (
        <div data-fasrun-form="" data-testid="workbench-edit-panel">
          <small className="hint-muted">{msg('拖动卡片或用左右方向键排序。可调整宽度或移除卡片。')}</small>
        </div>
      )}
      {saveError && <FormError as="div">{msg('无法保存卡片布局，请检查浏览器存储权限后重试。')}</FormError>}

      {props.executionOverview ?? <Metrics {...props} />}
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
                      ? state.works.filter((w) => (id === 'running' ? isRunningWork(w) : w.status === 'completed'))
                          .length
                      : undefined;
              const title = msg(findCard(id)?.title ?? '');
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
                      <Button
                        variant="rimless"
                        embedded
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
                      </Button>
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
                        <Button
                          variant="rimless"
                          embedded
                          type="button"
                          disabled={!!findCard(id)?.minWide}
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
                        </Button>
                        <Button
                          variant="rimless"
                          embedded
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
                        </Button>
                      </div>
                    ) : (
                      more &&
                      (!props.canNavigate || props.canNavigate(more.path)) && (
                        <Button
                          variant="rimless"
                          embedded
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
                        </Button>
                      )
                    )}
                  </div>
                  <div className="hb-card-body" tabIndex={id === 'machines' ? 0 : undefined}>
                    {findCard(id)?.content ?? (
                      <Content
                        id={id}
                        state={state}
                        onNavigate={onNavigate}
                        getRun={props.getRun}
                        cards={props.cards}
                        onOpenWork={props.onOpenWork}
                        canNavigate={props.canNavigate}
                      />
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        ))}
      </div>
      {catalog && (
        <Drawer
          mask
          footer={null}
          size="md"
          title={msg('编辑卡片')}
          onClose={() => setCatalog(false)}
          testId="home-card-editor"
        >
          <div className="hb-editor fr-drawer-form" data-fasrun-form="">
            <div className="hb-editor-fields fr-form-body">
              <section className="fr-form-card">
                <div className="hb-row hb-presets" role="group" aria-label={msg('布局预设')}>
                  {presets.map((p) => (
                    <Button
                      variant="rimless"
                      embedded
                      key={p.title}
                      type="button"
                      aria-pressed={current === p}
                      onClick={() => update(p.layout)}
                    >
                      <span>{msg(p.title)}</span>
                      <span>
                        {p.layout.length} {msg('卡')}
                      </span>
                    </Button>
                  ))}
                </div>
                <p className="hint-muted">{msg('选择卡片和宽度，保存后可在工作台拖动排序。')}</p>
              </section>
              <section className="fr-form-card fr-settings-list">
                <div className="fr-setting-row">
                  <strong className="field-label">{msg('「需要你处理」与计数卡')}</strong>
                  <small className="hint-muted hb-end">{msg('固定显示')}</small>
                </div>
                {available.map((c) => {
                  const item = layout.find((item) => item.id === c.id);
                  return (
                    <div className="fr-setting-row" key={c.id}>
                      <div className="field-group">
                        <strong className="field-label">{msg(c.title)}</strong>
                        <small className="hint-muted">{msg(c.description)}</small>
                        {item && (
                          <div className="hb-row" role="group" aria-label={msg(c.title) + msg('卡片宽度')}>
                            {[false, true].map((wide) => (
                              <Button
                                variant="rimless"
                                embedded
                                type="button"
                                className="btn"
                                data-size="xs"
                                key={String(wide)}
                                disabled={!wide && c.minWide}
                                aria-pressed={item.wide === wide}
                                aria-label={msg(c.title) + (wide ? msg('全宽') : msg('单列'))}
                                onClick={() => update(layout.map((row) => (row.id === c.id ? { ...row, wide } : row)))}
                              >
                                {wide ? msg('全宽') : msg('单列')}
                              </Button>
                            ))}
                          </div>
                        )}
                      </div>
                      <Button
                        variant="rimless"
                        embedded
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
              </section>
            </div>
            <div className="hb-row hb-submit-bar fr-form-footer">
              <Button variant="secondary" onClick={() => update([...overviewLayout, ...extensionLayout])}>
                {msg('显示全部')}
              </Button>
              <Button variant="secondary" onClick={() => update(defaults)}>
                {msg('恢复默认布局')}
              </Button>
              {teamDefault && (
                <Button variant="secondary" onClick={() => update(teamDefault)}>
                  恢复为团队默认布局
                </Button>
              )}
              {props.saveTeamLayout && (
                <Button variant="secondary" disabled={teamStatus === 'saving'} onClick={() => void publishTeam()}>
                  保存为团队默认布局
                </Button>
              )}
              {teamStatus === 'saved' && <span role="status">团队默认布局已更新</span>}
              {teamStatus === 'error' && <FormError as="span">团队默认布局保存失败，请重试。</FormError>}
              <Button variant="secondary" onClick={() => setCatalog(false)}>
                {msg('返回排序')}
              </Button>
              <Button variant="primary" onClick={() => finish(true)}>
                {msg('保存布局')}
              </Button>
            </div>
            {saveError && <FormError as="p">{msg('无法保存卡片布局，请检查浏览器存储权限后重试。')}</FormError>}
          </div>
        </Drawer>
      )}
    </div>
  );
}
