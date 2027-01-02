import { FormError, Progress, Button } from '@fasrun/ui';
import type { ExecutionScope, ExecutionRuntime } from './ExecutionScope.js';
import type { TenantData } from './api/portal-api.js';
export function RuntimeOverview({
  scope,
  exec,
  data,
  navigate,
}: {
  scope: ExecutionScope;
  exec: ExecutionRuntime;
  data: TenantData;
  navigate: (path: string) => void;
}) {
  const { runtime: r, error } = exec;
  if (error)
    return (
      <FormError as="p">
        {error}
        <Button onClick={exec.refresh}>重试</Button>
      </FormError>
    );
  if (!r) return <section aria-busy="true" aria-label="实时运行概况" style={{ minHeight: 160 }} />;
  const { href, teams, token } = scope;
  const show = teams.filter((t) => token === 'all' || token === t.teamId);
  const go = (path: string) => navigate(href(path));
  const alert = (r.capacities ?? r.teamBacklogs).filter((t) => t.proactivePaused);
  const releases = (r.budgetReleases ?? []).filter((b) => b.canDecide);
  const canTrace = data.permissions.has('observe.view');
  const threshold = r.budgetDowngradeThresholdPct ?? 95;
  const quota = data.budget;
  const budgets = r.budgets?.length
    ? r.budgets
    : quota?.policy.scopeType === 'team' && quota.policy.currency === 'USD' && quota.teamApiSpendUsd !== undefined
      ? [{ teamId: quota.policy.scopeRefId, spent: quota.teamApiSpendUsd, limit: quota.policy.monthlyLimit }]
      : [];
  const kpis = [
    ['排队中', r.dispatchQueue.length, '/works?tab=queue'],
    ['执行中', r.running, '/works?status=running'],
    ['等待人处理', r.operational ? r.waiting : data.todos.filter((t) => t.status === 'pending').length, '/todos'],
    ['近 24h 执行失败', r.failed, canTrace ? '/works?tab=traces&status=failed' : '/works?status=failed'],
    ['今日已完成', r.completedToday, '/works?status=completed'],
  ] as const;
  return (
    <section aria-label="实时运行概况" className="ex-overview">
      {alert.map((t) => (
        <FormError key={t.teamId} as="aside">
          {t.teamName} 待决定积压已达上限 {t.pendingCount} / {t.pendingLimit}
          ，已暂停主动与定时发起。人工发起的工作不受影响。
          <Button onClick={() => navigate('/todos?team=' + encodeURIComponent(t.teamId))}>前往收件箱 →</Button>
        </FormError>
      ))}
      {(r.operational || r.completedToday !== undefined) && (
        <div>
          {kpis.map(([label, n, path]) => (
            <Button variant="rimless" embedded className="ex-kpi" key={label} onClick={() => go(path)}>
              {label}
              <strong
                data-testid={
                  label === '执行中'
                    ? 'kpi-running-value'
                    : label === '等待人处理'
                      ? 'kpi-pending-todos-value'
                      : undefined
                }
              >
                {n ?? '—'}
              </strong>
              {label === '等待人处理' && r.escalations.length > 0 && <small>含 {r.escalations.length} 项升级</small>}
            </Button>
          ))}
        </div>
      )}
      <div>
        {!data.machines && data.permissions.has('work.view') && (
          <FormError as="p">机器在线水位加载失败，请刷新重试。</FormError>
        )}
        {data.budgetUnavailable && !budgets.length && <FormError as="p">本月额度加载失败，请刷新重试。</FormError>}
        {data.machines && (
          <article>
            <b>机器在线水位</b>
            {show.map((t) => {
              const nodes = data.machines!.items.filter(
                (n) => n.status !== 'revoked' && (n.orgShared || n.teamIds?.includes(t.teamId)),
              );
              const online = nodes.filter((n) => ['online', 'busy'].includes(n.status)).length;
              return (
                <Button key={t.teamId} onClick={() => navigate('/machines?team=' + encodeURIComponent(t.teamId))}>
                  {t.name} · {online} / {nodes.length} {nodes.some((n) => n.paused) && '维护中'}{' '}
                  {nodes.some(
                    (n) => n.mtlsCertExpiresAt && Date.parse(n.mtlsCertExpiresAt) < Date.now() + 7 * 86400000,
                  ) && '证书即将到期'}
                  <Progress value={online} max={nodes.length || 1} />
                </Button>
              );
            })}
          </article>
        )}
        {!!budgets.length && (
          <article>
            <b>本月额度水位 · 团队 API</b>
            {budgets.map((b) => (
              <Button
                key={b.teamId}
                onClick={() =>
                  navigate(
                    (data.permissions.has('insight.usage_view') ? '/costs' : '/admin/team/budgets') +
                      '?team=' +
                      encodeURIComponent(b.teamId),
                  )
                }
              >
                {teams.find((t) => t.teamId === b.teamId)?.name ?? b.teamId} · ${b.spent.toFixed(2)} / $
                {b.limit.toFixed(2)}{' '}
                {b.limit > 0 && b.spent * 100 >= b.limit * threshold && `已达 ${threshold}% 降级阈值`}
                <Progress max={b.limit || 1} value={b.spent} />
              </Button>
            ))}
          </article>
        )}
        {(r.operational || data.permissions.has('budget.release')) && (
          <article>
            <b>待放行与升级</b>
            {!releases.length && !r.escalations.length && <p>暂无待处理事项</p>}
            {releases.slice(0, 3).map((b) => (
              <Button key={b.id} onClick={() => go('/todos?filter=budget_release&release=' + encodeURIComponent(b.id))}>
                超预算放行 · {b.workTitle} · {b.teamName}
              </Button>
            ))}
            {r.escalations.slice(0, 3).map((t) => (
              <Button key={t.todoId} onClick={() => go('/todos?todo=' + encodeURIComponent(t.todoId))}>
                L{t.escalationLevel} · {t.title} · {t.escalatedTo}
              </Button>
            ))}
            {data.permissions.has('schedule.dispatch') && (
              <Button onClick={() => go('/admin/team/execution-policy')}>执行策略设置 ↗</Button>
            )}
          </article>
        )}
      </div>
    </section>
  );
}
