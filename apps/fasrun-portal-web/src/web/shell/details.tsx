import type { Runtime } from '../api/admin.js';
import type { WorkbenchSummary } from '../api/portal-api.js';
import { repositoryMessages } from '../repository-messages.js';
import { LanguageSwitch } from './PortalLanguage.js';
import { Moon, Sun } from '@fasrun/ui';
import { Fragment, useEffect, useState } from 'react';
import { messages } from '../messages.js';
import { useFasrunLocale, FASRUN_EDITION, ShellIcon, SlideOverDrawer } from '@fasrun/ui';
import type { WorkbenchStateSnapshot } from '@fasrun/plugin-entry-web';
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

function Tabs({ titles, index, change }: { titles: string[]; index: number; change: (i: number) => void }) {
  return (
    <nav aria-label="切换分类">
      {titles.map((name, i) => (
        <button type="button" key={name} aria-pressed={index === i} onClick={() => change(i)}>
          {name}
        </button>
      ))}
    </nav>
  );
}
function relativeTime(value: string, msg: (v: string) => string) {
  const minutes = Math.floor((Date.now() - Date.parse(value)) / 60000);
  if (!Number.isFinite(minutes)) return value;
  if (minutes < 1) return msg('刚刚');
  if (minutes < 60) return minutes + msg(' 分钟前');
  if (minutes < 1440) return Math.floor(minutes / 60) + msg(' 小时前');
  return Math.floor(minutes / 1440) + msg(' 天前');
}
export function NotificationDrawer({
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
  const [index, change] = useState(0);
  const list = state.notifications.filter((n) => index === 0 || (index === 1 ? !n.readAt : n.severity === 'error'));
  const unread = state.notifications.filter((n) => !n.readAt);
  return (
    <SlideOverDrawer
      title={msg('通知中心')}
      size="notifications"
      testId="notifications-drawer"
      onClose={close}
      actions={
        <button
          className="fr-read-all"
          type="button"
          disabled={busy || !unread.length}
          onClick={() => read(unread.map((n) => n.id))}
        >
          {msg('全部标为已读')}
        </button>
      }
    >
      <div className="fr-list fr-notifications">
        <Tabs
          titles={[
            msg('全部 (') + state.notifications.length + ')',
            msg('未读 (') + unread.length + ')',
            ...(admin ? [msg('严重告警')] : []),
          ]}
          index={index}
          change={change}
        />
        <section>
          {retry && (
            <button type="button" onClick={retry}>
              {msg('重新加载通知')}
            </button>
          )}
          {!retry && !list.length && <p>{index === 1 ? msg('暂无未读通知') : msg('暂无通知')}</p>}
          {list.map((n) => (
            <article key={n.id} data-unread={!n.readAt}>
              <header>
                <strong>{n.title}</strong>
                <time dateTime={n.createdAt}>{relativeTime(n.createdAt, msg)}</time>
              </header>
              <p>{n.summary}</p>
              {!n.readAt && (
                <button type="button" disabled={busy} onClick={() => read([n.id])}>
                  {msg('标为已读')}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (!n.readAt && !busy) read([n.id]);
                  if (n.workId && (canVisit ?? state.works?.some((w) => w.id === n.workId))) visit(n.workId);
                  else navigate('/notifications');
                }}
              >
                {msg('前往查看 →')}
              </button>
            </article>
          ))}
        </section>
      </div>
    </SlideOverDrawer>
  );
}

export function ProfileDrawer({
  name,
  email,
  summary,
  theme,
  toggle,
  close,
  settings,
  logout,
}: {
  name: string;
  email: string;
  summary: string;
  theme: string;
  toggle: () => void;
  close: () => void;
  settings: (tab: string) => void;
  logout: () => void;
}) {
  const [index, change] = useState(0);

  const locale = useFasrunLocale();
  const msg = repositoryMessages(locale);
  const titles = [msg('个人资料与偏好'), msg('API 密钥 / PAT'), msg('账号安全与设备'), msg('消息与告警订阅')];
  return (
    <SlideOverDrawer title={msg('个人信息中心')} testId="profile-drawer" onClose={close}>
      <div className="fr-list">
        <Tabs titles={titles} index={index} change={change} />
        <article>
          <strong>
            {name} · {summary}
          </strong>
          <p>{email}</p>
          {index === 0 ? (
            <div className="fr-profile-preferences">
              <div>
                <strong>{msg('界面语言')}</strong>
                <LanguageSwitch />
              </div>
              <div>
                <strong>{msg('外观')}</strong>
                <button
                  data-testid="profile-theme-toggle"
                  type="button"
                  role="switch"
                  aria-checked={theme === 'dark'}
                  onClick={toggle}
                >
                  {theme === 'dark' ? <Moon size={16} /> : <Sun size={16} />} {msg('深色模式')}
                </button>
              </div>
            </div>
          ) : index === 1 ? (
            <>
              <p>{msg('个人访问令牌仅在创建时展示一次。')}</p>
              <button type="button" onClick={() => settings('connections')}>
                {msg('管理令牌和授权客户端')}
              </button>
            </>
          ) : index === 2 ? (
            <>
              <p>{msg('当前浏览器会话 · OIDC')}</p>
              <button type="button" onClick={() => settings('connections')}>
                {msg('查看已授权设备')}
              </button>
              <button type="button" onClick={logout}>
                {msg('退出登录')}
              </button>
            </>
          ) : (
            <>
              <p>{msg('在个人设置中管理通知渠道和提醒偏好。')}</p>
              <button type="button" onClick={() => settings('preferences')}>
                {msg('管理消息订阅')}
              </button>
            </>
          )}
        </article>
        <button
          type="button"
          onClick={() => settings(['profile', 'connections', 'connections', 'preferences'][index] ?? 'profile')}
        >
          {msg('展开全屏设置页 →')}
        </button>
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
