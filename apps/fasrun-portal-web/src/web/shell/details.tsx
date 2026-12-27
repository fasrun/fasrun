import type { NotificationCounts, NotificationCategory } from '@fasrun/plugin-entry-common';
import type { Runtime } from '../api/admin.js';
import type { WorkbenchSummary } from '../api/portal-api.js';
import { Fragment, useEffect, useState } from 'react';
import { messages } from '../messages.js';
import { useFasrunLocale, FASRUN_EDITION, ExternalLink, ChevronRight, ShellIcon, SlideOverDrawer } from '@fasrun/ui';
import { notificationDestination, useNotificationTabs, type WorkbenchStateSnapshot } from '@fasrun/plugin-entry-web';
import type { OrchestrationStateSnapshot } from '@fasrun/plugin-orchestration-web';
import type { EnvironmentNodesStateSnapshot } from '@fasrun/plugin-environment-web';
import type { BudgetPolicyView } from '@fasrun/plugin-governance-web';
import type { useShell } from './use-shell.js';

type Controller = ReturnType<typeof useShell>;
export function StatusBar({
  shell,
  state,
  orchestration,
  environment,
  budget,
  permissions,
  source,
  scope,
}: {
  shell: Controller;
  state: WorkbenchStateSnapshot;
  orchestration: OrchestrationStateSnapshot;
  environment: EnvironmentNodesStateSnapshot;
  budget: BudgetPolicyView | undefined;
  permissions: ReadonlySet<string>;
  source?: {
    runtime: Runtime | undefined;
    summary: WorkbenchSummary | undefined;
    percent: number | undefined;
    refresh: () => Promise<boolean>;
  };
  scope: () => void;
}) {
  const [updated, setUpdated] = useState(Date.now);
  const [seconds, setSeconds] = useState(0);
  const { progress, toast } = shell;
  const refresh = source?.refresh;
  useEffect(() => {
    const interval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - updated) / 1000);
      if (elapsed >= 30) {
        if (refresh) void refresh();
        setUpdated(Date.now());
        setSeconds(0);
      } else setSeconds(elapsed);
    }, 1000);
    return () => clearInterval(interval);
  }, [updated, refresh]);
  const sync = () => {
    if (refresh) {
      void refresh().then((ok) => {
        if (ok) {
          setUpdated(Date.now());
          setSeconds(0);
        }
        toast({
          id: 'refresh',
          tone: ok ? 'success' : 'error',
          message: ok ? '已刷新当前范围的运行状态' : '无法获取运行状态',
        });
      });
      return;
    }
    progress('refresh', 450, () => {
      setUpdated(Date.now());
      setSeconds(0);
      toast({ id: 'refresh', tone: 'success', message: '已刷新当前范围的运行状态' });
    });
  };
  const day = 86400000;
  const running = orchestration.executions.filter((e) => e.status === 'running');
  const failed = orchestration.executions.filter(
    (e) =>
      e.status === 'failed' &&
      Date.parse(e.startedAt) + e.durationMs >= updated - day &&
      Date.parse(e.startedAt) <= updated,
  );
  const pending = state.todos.filter((t) => t.status === 'pending');
  const online = environment.nodes.filter((n) => ['busy', 'online'].includes(n.status));
  const expiring = environment.nodes.filter((n) => {
    const left = Date.parse(n.mtlsCertExpiresAt) - updated;
    return left >= 0 && left <= day * 30;
  });
  const observe = permissions.has('observe.view'),
    nodes = permissions.has('node.view');
  const metrics = [
    {
      title: '排队',
      icon: 'clock' as const,
      show: permissions.has('dispatch.view'),
      value: source && !source.runtime ? '—' : orchestration.dispatchQueue.length,
      detail: orchestration.dispatchQueue.map((q) => q.workKey + ' · ' + q.queueReason),
    },
    {
      title: '执行中',
      icon: 'play' as const,
      show: observe,
      value: source ? (source.runtime?.running ?? '—') : running.length,
      detail: running.map((e) => e.code),
      id: 'status-bar-active-works',
    },
    {
      title: '等待人',
      icon: 'chat' as const,
      show: permissions.has('work.view'),
      value: source ? (source.runtime?.waiting ?? source.summary?.pendingTodos ?? '—') : pending.length,
      detail: pending.map((t) => t.title),
      id: 'status-bar-pending-count',
    },
    {
      title: '执行失败 24h',
      icon: 'xCircle' as const,
      show: observe,
      value: source ? (source.runtime?.failed ?? '—') : failed.length,
      detail: failed.map((e) => e.code),
      color: failed.length ? 'var(--fasrun-color-danger)' : undefined,
    },
    {
      title: '机器在线',
      icon: 'server' as const,
      show: nodes,
      value: source
        ? source.summary
          ? source.summary.onlineNodes + '/' + source.summary.totalNodes
          : '—'
        : online.length + '/' + environment.nodes.length,
      detail: environment.nodes.map((n) => n.hostname + ' · ' + n.status),
    },
    {
      title: '本月额度',
      icon: 'coin' as const,
      show: permissions.has('cost.view'),
      value: source
        ? source.percent === undefined
          ? '—'
          : source.percent + '%'
        : budget && budget.monthlyLimitUsd > 0
          ? Math.round((100 * budget.teamApiSpendUsd) / budget.monthlyLimitUsd) + '%'
          : '—',
      detail: source
        ? []
        : budget
          ? [budget.scopeLabel, '团队 API 调用 ' + budget.teamApiCallCount + ' 次']
          : ['当前范围未配置额度'],
    },
    {
      title: '节点即将到期',
      icon: 'alertTriangle' as const,
      show: nodes && expiring.length > 0,
      value: expiring.length,
      detail: expiring.map((n) => n.hostname + ' · ' + n.mtlsCertExpiresAt),
      color: expiring.length ? 'var(--fasrun-color-warning)' : undefined,
    },
  ].filter((m) => m.show);
  const refreshLabel = seconds + ' 秒前更新 · 30 秒自动刷新';
  const selected = metrics.find((m) => shell.popup === m.title);
  return (
    <footer className="statusbar" data-testid="global-status-bar" data-popup={selected?.title}>
      <div className="status-left">
        <button type="button" onClick={scope}>
          <strong>{state.teamId === null ? '全组织' : state.teamName}</strong>
        </button>
        <span className="status-sep" />
        {metrics.map(({ title, icon, value, color, id }) => (
          <Fragment key={title}>
            {(icon === 'server' || icon === 'alertTriangle') && <span className="status-sep" />}
            <button
              type="button"
              className={icon === 'alertTriangle' ? 'warning' : ''}
              aria-expanded={selected?.title === title}
              onClick={() => shell.toggle(title)}
            >
              <ShellIcon name={icon} size={icon === 'server' || icon === 'coin' ? 16 : 14} />
              {title}
              <strong style={icon === 'xCircle' ? { color } : undefined} data-testid={id}>
                {value}
              </strong>
            </button>
          </Fragment>
        ))}
      </div>
      {selected && (
        <div className="shell-pop" data-testid="status-detail">
          <strong>
            {selected.title} · {selected.value}
          </strong>
          {selected.detail.length ? selected.detail.map((line, n) => <div key={n}>{line}</div>) : <div>暂无记录</div>}
        </div>
      )}
      <button
        className="refresh-btn"
        data-shell-tip="立即手动刷新"
        type="button"
        aria-label={'刷新运行状态 · ' + refreshLabel}
        onClick={sync}
      >
        <i />
        {refreshLabel}
        <ShellIcon name="refresh" size={14} />
      </button>
    </footer>
  );
}

function notificationTime(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function NotificationDrawer({
  loading,
  more,
  error,
  counts,
  change,
  readAll,
  filterList,
  admin,
  busy,
  retry,
  canVisit,
  state,
  close,
  read,
  visit,
  navigate,
}: {
  admin: boolean;
  loading?: boolean;
  error?: string;
  more?: (() => void) | undefined;
  counts?: NotificationCounts | undefined;
  readAll?: (category: NotificationCategory) => void;
  change?: (id: string, action: 'archive' | 'unread') => void;
  filterList?: (value: string) => void;
  state: Pick<WorkbenchStateSnapshot, 'notifications'> & Partial<Pick<WorkbenchStateSnapshot, 'works'>>;
  busy?: boolean;
  retry?: (() => void) | undefined;
  canVisit?: boolean | undefined;
  close: () => void;
  read: (ids: string[]) => void;
  visit: (id: string) => void;
  navigate: (path: string) => void;
}) {
  const msg = messages(useFasrunLocale());
  const [filter, setFilter] = useState<'all' | 'unread' | 'critical'>('all');
  const unreadOnly = filter === 'unread';
  const criticalOnly = admin && filter === 'critical';
  const items = state.notifications.filter((n) => !n.archivedAt && (!criticalOnly || n.severity === 'error'));
  const { tabs, selected, category, panelProps } = useNotificationTabs(items, true, counts);
  const unread = selected.filter((n) => !n.readAt);
  const visible = unreadOnly ? unread : selected;
  function openNotification(n: (typeof visible)[number]) {
    if (!n.readAt) read([n.id]);
    const destination = notificationDestination(n);
    if (n.actionUrl && destination) navigate(destination);
    else if (n.workId && (canVisit ?? state.works?.some((w) => w.id === n.workId))) visit(n.workId);
    else navigate('/notifications');
  }
  useEffect(() => {
    const params = new URLSearchParams();
    if (category !== 'all') params.set('category', category);
    if (unreadOnly) params.set('unreadOnly', 'true');
    if (criticalOnly) params.set('severeOnly', 'true');
    filterList?.(params.toString());
  }, [filterList, category, unreadOnly, criticalOnly]);
  return (
    <SlideOverDrawer
      title={msg('通知中心')}
      size="notifications"
      layout="panel"
      testId="notifications-drawer"
      onClose={close}
      actions={
        <div className="fr-notice-filters" role="group" aria-label={msg('通知筛选')}>
          <button type="button" aria-pressed={unreadOnly} onClick={() => setFilter(unreadOnly ? 'all' : 'unread')}>
            {msg('仅看未读')}
          </button>
          {admin && (
            <button
              type="button"
              aria-pressed={criticalOnly}
              onClick={() => setFilter(criticalOnly ? 'all' : 'critical')}
            >
              {msg('严重告警')}
            </button>
          )}
        </div>
      }
    >
      <div className="fr-list fr-notifications" aria-busy={!!loading}>
        {tabs}
        <section {...panelProps} key={category + criticalOnly}>
          {loading && !visible.length && (
            <div className="fr-notice-skeleton" aria-label={msg('加载中')}>
              {[1, 2, 3].map((i) => (
                <div key={i} />
              ))}
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          {retry && (
            <button type="button" onClick={retry}>
              {msg('重新加载通知')}
            </button>
          )}
          {!retry && !loading && !visible.length && !more && (
            <p>
              {msg(
                unreadOnly
                  ? '未读已清空'
                  : category === 'all'
                    ? '暂无通知，新的工作动态会显示在这里。'
                    : '当前分类暂无通知',
              )}
            </p>
          )}
          {visible.map((n) => (
            <article
              key={n.id}
              data-unread={!n.readAt}
              onClick={(e) => {
                if (!(e.target as Element).closest('button')) openNotification(n);
              }}
            >
              <header>
                <span>{n.title}</span>
                <time dateTime={n.createdAt}>{notificationTime(n.createdAt)}</time>
                <div className="fr-notice-actions">
                  {!n.readAt ? (
                    <button type="button" disabled={busy} onClick={() => read([n.id])}>
                      {msg('标为已读')}
                    </button>
                  ) : (
                    change && (
                      <button type="button" disabled={busy} onClick={() => change(n.id, 'unread')}>
                        {msg('标为未读')}
                      </button>
                    )
                  )}
                  {change && (
                    <button type="button" disabled={busy} onClick={() => change(n.id, 'archive')}>
                      {msg('归档')}
                    </button>
                  )}
                </div>
              </header>
              <button
                className="fr-notice-link"
                type="button"
                title={msg('前往关联页面')}
                onClick={() => openNotification(n)}
              >
                <span>
                  <span className="fr-sr">{msg('前往关联页面')} </span>
                  {n.summary || n.title}
                </span>
                <ExternalLink size={16} strokeWidth={2.5} aria-hidden="true" />
              </button>
            </article>
          ))}
          {more && (
            <button type="button" disabled={busy} onClick={more}>
              {msg('加载更多')}
            </button>
          )}
        </section>
        <footer>
          <button
            className="fr-read-all"
            type="button"
            disabled={busy || !(counts?.[category] ?? unread.length)}
            onClick={() => (readAll ? readAll(category) : read(unread.map((n) => n.id)))}
          >
            {msg('全部标为已读')}
          </button>
          <button
            type="button"
            className="fr-all-notices"
            data-testid="view-all-notifications"
            onClick={() => navigate('/notifications')}
          >
            {msg('查看全部通知')} <ChevronRight size={15} aria-hidden="true" />
          </button>
        </footer>
      </div>
    </SlideOverDrawer>
  );
}

export function QuotaDrawer({
  admin,
  online,
  total,
  scope,
  percent,
  budget,
  close,
}: {
  admin: boolean;
  online: number;
  total: number;
  scope?: string;
  percent?: number | undefined;
  budget:
    | Pick<BudgetPolicyView, 'teamApiCallCount' | 'personalSubscriptionCallCount' | 'personalSubscriptionTokens'>
    | undefined;
  close: () => void;
}) {
  const msg = messages(useFasrunLocale());
  return (
    <SlideOverDrawer
      title={scope ? msg('团队与个人配额') : admin ? `${FASRUN_EDITION} 版订阅` : '团队算力配额'}
      testId="quota-drawer"
      onClose={close}
    >
      <div className="fr-list">
        {scope ? (
          <article>
            {scope} · {msg('API 月度预算')}
            {percent !== undefined && (
              <p>
                {msg('已用')} {percent}% <progress aria-label={msg('API 月度预算')} max={100} value={percent} />
              </p>
            )}
          </article>
        ) : (
          <article>
            执行节点 · {online} / {total} 在线
            <p>
              <progress aria-label="在线节点占比" max={total || 1} value={online} />
            </p>
          </article>
        )}
        <article>
          {msg('模型调用统计')}
          <p>
            {budget
              ? msg('团队 API') + ' · ' + budget.teamApiCallCount + msg(' 次')
              : msg('当前范围暂无可见的模型调用统计')}
          </p>
          {budget && (
            <p>
              {msg('个人订阅')} · {budget.personalSubscriptionCallCount}
              {msg(' 次')} · {budget.personalSubscriptionTokens.toLocaleString()} Tokens
            </p>
          )}
          {msg('个人订阅仅记录调用与用量，不折算金额。')}
        </article>
      </div>
    </SlideOverDrawer>
  );
}
