import { Fragment, useEffect, useState } from 'react';
import { FASRUN_EDITION, ShellIcon, SlideOverDrawer } from '@fasrun/ui';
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
  scope,
}: {
  shell: Controller;
  state: WorkbenchStateSnapshot;
  orchestration: OrchestrationStateSnapshot;
  environment: EnvironmentNodesStateSnapshot;
  budget: BudgetPolicyView | undefined;
  permissions: ReadonlySet<string>;
  scope: () => void;
}) {
  const [updated, setUpdated] = useState(Date.now);
  const [seconds, setSeconds] = useState(0);
  const { progress, toast } = shell;
  useEffect(() => {
    const interval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - updated) / 1000);
      if (elapsed >= 30) {
        setUpdated(Date.now());
        setSeconds(0);
      } else setSeconds(elapsed);
    }, 1000);
    return () => clearInterval(interval);
  }, [updated]);
  const sync = () =>
    progress('refresh', 450, () => {
      setUpdated(Date.now());
      setSeconds(0);
      toast({ id: 'refresh', tone: 'success', message: '已刷新当前范围的运行状态' });
    });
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
      value: orchestration.dispatchQueue.length,
      detail: orchestration.dispatchQueue.map((q) => q.workKey + ' · ' + q.queueReason),
    },
    {
      title: '执行中',
      icon: 'play' as const,
      show: observe,
      value: running.length,
      detail: running.map((e) => e.code),
      id: 'status-bar-active-works',
    },
    {
      title: '等待人',
      icon: 'chat' as const,
      show: permissions.has('work.view'),
      value: pending.length,
      detail: pending.map((t) => t.title),
      id: 'status-bar-pending-count',
    },
    {
      title: '执行失败 24h',
      icon: 'xCircle' as const,
      show: observe,
      value: failed.length,
      detail: failed.map((e) => e.code),
      color: failed.length ? 'var(--fasrun-color-danger)' : undefined,
    },
    {
      title: '机器在线',
      icon: 'server' as const,
      show: nodes,
      value: online.length + '/' + environment.nodes.length,
      detail: environment.nodes.map((n) => n.hostname + ' · ' + n.status),
    },
    {
      title: '本月额度',
      icon: 'coin' as const,
      show: permissions.has('cost.view'),
      value:
        budget && budget.monthlyLimitUsd > 0
          ? Math.round((100 * budget.teamApiSpendUsd) / budget.monthlyLimitUsd) + '%'
          : '—',
      detail: budget ? [budget.scopeLabel, '团队 API 调用 ' + budget.teamApiCallCount + ' 次'] : ['当前范围未配置额度'],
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
function relativeTime(value: string) {
  const minutes = Math.floor((Date.now() - Date.parse(value)) / 60000);
  if (!Number.isFinite(minutes)) return value;
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return minutes + ' 分钟前';
  if (minutes < 1440) return Math.floor(minutes / 60) + ' 小时前';
  return Math.floor(minutes / 1440) + ' 天前';
}
export function NotificationDrawer({
  admin,
  state,
  close,
  read,
  visit,
  navigate,
}: {
  admin: boolean;
  state: WorkbenchStateSnapshot;
  close: () => void;
  read: (ids: string[]) => void;
  visit: (id: string) => void;
  navigate: (path: string) => void;
}) {
  const [index, change] = useState(0);
  const list = state.notifications.filter((n) => index === 0 || (index === 1 ? !n.readAt : n.severity === 'error'));
  const unread = state.notifications.filter((n) => !n.readAt);
  return (
    <SlideOverDrawer
      title="通知中心"
      testId="notifications-drawer"
      onClose={close}
      actions={
        <button
          className="fr-read-all"
          type="button"
          disabled={!unread.length}
          onClick={() => read(unread.map((n) => n.id))}
        >
          全部标为已读
        </button>
      }
    >
      <div className="fr-list fr-notifications">
        <Tabs
          titles={[
            '全部 (' + state.notifications.length + ')',
            '未读 (' + unread.length + ')',
            ...(admin ? ['严重告警'] : []),
          ]}
          index={index}
          change={change}
        />
        <section>
          {!list.length && <p>{index === 1 ? '暂无未读通知' : '暂无通知'}</p>}
          {list.map((n) => (
            <article key={n.id} data-unread={!n.readAt}>
              <header>
                <strong>{n.title}</strong>
                <time dateTime={n.createdAt}>{relativeTime(n.createdAt)}</time>
              </header>
              <p>{n.summary}</p>
              {!n.readAt && (
                <button type="button" onClick={() => read([n.id])}>
                  标为已读
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (!n.readAt) read([n.id]);
                  if (n.workId && state.works.some((w) => w.id === n.workId)) visit(n.workId);
                  else navigate('/notifications');
                }}
              >
                前往查看 →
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
  const titles = ['个人资料与偏好', 'API 密钥 / PAT', '账号安全与设备', '消息与告警订阅'];
  return (
    <SlideOverDrawer title="个人信息中心" testId="profile-drawer" onClose={close}>
      <div className="fr-list">
        <Tabs titles={titles} index={index} change={change} />
        <article>
          <strong>
            {name} · {summary}
          </strong>
          <p>{email}</p>
          {index === 0 ? (
            <button type="button" onClick={toggle}>
              切换主题 · 当前为{theme === 'dark' ? '深' : '浅'}色
            </button>
          ) : index === 1 ? (
            <>
              <p>个人访问令牌仅在创建时展示一次。</p>
              <button type="button" onClick={() => settings('connections')}>
                管理令牌和授权客户端
              </button>
            </>
          ) : index === 2 ? (
            <>
              <p>当前浏览器会话 · OIDC</p>
              <button type="button" onClick={() => settings('connections')}>
                查看已授权设备
              </button>
              <button type="button" onClick={logout}>
                退出登录
              </button>
            </>
          ) : (
            <>
              <p>在个人设置中管理通知渠道和提醒偏好。</p>
              <button type="button" onClick={() => settings('preferences')}>
                管理消息订阅
              </button>
            </>
          )}
        </article>
        <button
          type="button"
          onClick={() => settings(['profile', 'connections', 'connections', 'preferences'][index] ?? 'profile')}
        >
          展开全屏设置页 →
        </button>
      </div>
    </SlideOverDrawer>
  );
}

export function QuotaDrawer({
  admin,
  online,
  total,
  budget,
  close,
}: {
  admin: boolean;
  online: number;
  total: number;
  budget: BudgetPolicyView | undefined;
  close: () => void;
}) {
  return (
    <SlideOverDrawer title={admin ? `${FASRUN_EDITION} 版订阅` : '团队算力配额'} testId="quota-drawer" onClose={close}>
      <div className="fr-list">
        <article>
          执行节点 · {online} / {total} 在线
          <p>
            <progress aria-label="在线节点占比" max={total || 1} value={online} />
          </p>
        </article>
        <article>
          模型调用统计
          <p>{budget ? '团队 API · ' + budget.teamApiCallCount + ' 次' : '当前范围暂无可见的模型调用统计'}</p>
          {budget && (
            <p>
              个人订阅 · {budget.personalSubscriptionCallCount} 次 ·{' '}
              {budget.personalSubscriptionTokens.toLocaleString()} Tokens
            </p>
          )}
          个人订阅仅记录调用与用量，不折算金额。
        </article>
      </div>
    </SlideOverDrawer>
  );
}
