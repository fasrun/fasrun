// C1 Admin Dispatch Console: Queue, Queueing Reasons, L1/L2 Escalations & Team Pending Backlog (SF-7 T009, D-8, 1.6 Figma 总控调度, TC-UI-004).
import { AlertTriangle, Button, Card, Clock, formatDurationChinese, TabularNumber } from '@fasrun/ui';
import type { OrchestrationActions, OrchestrationStateSnapshot } from './types.js';

export interface AdminDispatchPageProps {
  readonly canReleaseBudget?: boolean;
  readonly state: OrchestrationStateSnapshot;
  readonly actions: OrchestrationActions;
}

const PRIORITY_META = {
  P1: { label: 'P1', bg: 'var(--fasrun-color-danger-bg)', color: 'var(--fasrun-color-danger)' },
  P2: { label: 'P2', bg: 'var(--fasrun-color-info-bg)', color: 'var(--fasrun-color-info)' },
  P3: { label: 'P3', bg: 'var(--fasrun-color-neutral-bg)', color: 'var(--fasrun-color-neutral)' },
  urgent: { label: '紧急', bg: 'var(--fasrun-color-danger-bg)', color: 'var(--fasrun-color-danger)' },
  normal: { label: '常规', bg: 'var(--fasrun-color-info-bg)', color: 'var(--fasrun-color-info)' },
  scheduled: { label: '主动/定时', bg: 'var(--fasrun-color-neutral-bg)', color: 'var(--fasrun-color-neutral)' },
} as const;

export function AdminDispatchPage({ state, actions, canReleaseBudget = false }: AdminDispatchPageProps) {
  function workLink(key: string, id?: string) {
    const target = id ?? state.works.find((w) => w.key === key)?.id;
    return target ? (
      <Button size="sm" variant="ghost" onClick={() => actions.onOpenWorkDetail(target)}>
        <TabularNumber value={key} />
      </Button>
    ) : (
      <TabularNumber value={key} />
    );
  }
  const pausedTeamsCount = state.teamBacklogs.filter((t) => t.proactivePaused).length;

  return (
    <div
      data-testid="page-admin-dispatch"
      style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 'var(--fasrun-space-4)', minWidth: 0 }}
    >
      <header style={{ display: 'grid', gap: '4px' }}>
        <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 700, color: 'var(--fasrun-color-text-primary)' }}>
          总控调度
        </h1>
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
          统计口径：当前管理范围（{state.orgName} · {state.teamName}，默认全组织）内排队执行、L1/L2
          超时升级与各团队待决定积压水位
        </p>
      </header>

      {/* KPI Summary Strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))',
          gap: 'var(--fasrun-space-3)',
        }}
      >
        <Card title="当前排队任务" testId="dispatch-kpi-queue">
          <div style={{ fontSize: '26px', fontWeight: 700 }}>
            <TabularNumber value={state.dispatchQueue.length} />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>支持人工优先放行</div>
        </Card>
        <Card title="L1 / L2 超时升级" testId="dispatch-kpi-escalations">
          <div style={{ fontSize: '26px', fontWeight: 700, color: 'var(--fasrun-color-danger)' }}>
            <TabularNumber value={state.escalations.length} />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>升级项永不并入 5 分钟汇总</div>
        </Card>
        <Card title="触及待决定上限团队" testId="dispatch-kpi-paused-teams">
          <div
            style={{
              fontSize: '26px',
              fontWeight: 700,
              color: pausedTeamsCount > 0 ? 'var(--fasrun-color-warning)' : 'var(--fasrun-color-success)',
            }}
          >
            <TabularNumber value={pausedTeamsCount} />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
            仅暂停主动/定时工作，人工发起不受限
          </div>
        </Card>
      </div>

      {/* Dispatch Queue */}
      <Card
        title={`调度排队列表（${state.dispatchQueue.length}）`}
        subtitle="展示排队原因、模型调用方式与已等待时长，支持运维/团队负责人一键优先放行"
        testId="dispatch-queue-card"
      >
        {state.dispatchQueue.length === 0 ? (
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
            当前范围无排队执行任务。
          </p>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '10px' }}>
            {state.dispatchQueue.map((item, idx) => {
              const prio = PRIORITY_META[item.priority];
              return (
                <li
                  key={item.id}
                  data-testid={`dispatch-queue-item-${item.workKey}`}
                  style={{
                    padding: '12px',
                    borderRadius: 'var(--fasrun-radius, 3px)',
                    border: '1px solid var(--fasrun-color-border)',
                    backgroundColor: 'var(--fasrun-color-surface-elevated)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                  }}
                >
                  <div style={{ display: 'grid', gap: '4px', minWidth: 0 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                      <span
                        data-testid={`dispatch-queue-pos-${item.workKey}`}
                        style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)', fontWeight: 600 }}
                      >
                        #<TabularNumber value={idx + 1} />
                      </span>
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 600,
                          padding: '2px 7px',
                          borderRadius: 'var(--fasrun-radius-full)',
                          backgroundColor: prio.bg,
                          color: prio.color,
                        }}
                      >
                        {prio.label}
                      </span>
                      {workLink(item.workKey, item.workId)} <code>{item.executionCode}</code>
                      <strong style={{ fontSize: '14px' }}>{item.workTitle}</strong>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}>
                      排队原因：{item.queueReason}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '10px',
                        fontSize: '12px',
                        color: 'var(--fasrun-color-text-muted)',
                      }}
                    >
                      <span>团队：{item.teamName}</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <Clock size={12} aria-hidden="true" />
                        <span>已等待 {formatDurationChinese(item.queuedDurationMs)}</span>
                      </span>
                      <span>
                        {item.callMode === 'personal_subscription' ? '个人订阅（不计金额）' : '团队 API 预算'}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '6px', maxWidth: '100%', flexWrap: 'wrap' }}>
                    {actions.onReorderQueueItem ? (
                      <>
                        <Button
                          variant="ghost"
                          disabled={idx === 0}
                          aria-label={`将 ${item.workKey} 排位上移`}
                          data-testid={`queue-move-up-${item.workKey}`}
                          onClick={() => actions.onReorderQueueItem?.(item.id, 'up')}
                        >
                          上移
                        </Button>
                        <Button
                          variant="ghost"
                          disabled={idx === state.dispatchQueue.length - 1}
                          aria-label={`将 ${item.workKey} 排位下移`}
                          data-testid={`queue-move-down-${item.workKey}`}
                          onClick={() => actions.onReorderQueueItem?.(item.id, 'down')}
                        >
                          下移
                        </Button>
                      </>
                    ) : null}
                    <Button
                      variant="ghost"
                      onClick={() => actions.onOpenTraceForWork(item.workId, item.traceId ?? undefined, item.teamId)}
                    >
                      下钻链路
                    </Button>
                    <Button
                      variant={item.released ? 'secondary' : 'primary'}
                      disabled={
                        Boolean(item.released) || item.canDispatch === false || item.queueReason === 'budget_hold'
                      }
                      data-testid={`release-queue-${item.workKey}`}
                      onClick={() => actions.onReleaseQueueItem(item.id)}
                    >
                      {item.released ? '已置顶' : '优先置顶'}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* M4 Budget-Exceeded Hard-Limit Release Approvals */}
      {state.budgetReleases && state.budgetReleases.length > 0 ? (
        <Card
          title={`超预算强制上限放行审批（${state.budgetReleases.filter((r) => r.status === 'pending').length} 待审批）`}
          subtitle="团队 API 达到硬上限且未配置降级模型时暂停派发，由团队负责人或预算管理员批准放行"
          testId="dispatch-budget-releases-card"
        >
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '10px' }}>
            {state.budgetReleases.map((rel) => (
              <li
                key={rel.id}
                data-testid={`budget-release-item-${rel.id}`}
                style={{
                  padding: '12px',
                  borderRadius: 'var(--fasrun-radius, 3px)',
                  border: '1px solid var(--fasrun-color-border)',
                  backgroundColor: 'var(--fasrun-color-surface-elevated)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px',
                }}
              >
                <div style={{ display: 'grid', gap: '4px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <TabularNumber value={rel.workKey} />
                    <strong style={{ fontSize: '14px' }}>{rel.workTitle}</strong>
                    <span style={{ fontSize: '11px', color: 'var(--fasrun-color-warning)', fontWeight: 600 }}>
                      {rel.policyScopeLabel}
                    </span>
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}>
                    {rel.requestedByName && <span>申请人 {rel.requestedByName} · </span>}
                    {rel.reason}
                    {rel.projectedSpendUsd != null && (
                      <>
                        {' '}
                        · 预计消耗 $<TabularNumber value={rel.projectedSpendUsd.toFixed(2)} />
                      </>
                    )}
                    {rel.monthlyLimitUsd != null && (
                      <>
                        {' '}
                        · 月上限 $<TabularNumber value={rel.monthlyLimitUsd.toFixed(2)} />
                      </>
                    )}
                  </div>
                </div>
                {rel.status === 'pending' &&
                canReleaseBudget &&
                rel.canDecide !== false &&
                actions.onDecideBudgetRelease ? (
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <Button
                      variant="primary"
                      data-testid={`approve-budget-release-${rel.id}`}
                      onClick={() => actions.onDecideBudgetRelease?.(rel.id, 'approved')}
                    >
                      批准超预算放行
                    </Button>
                    <Button
                      variant="secondary"
                      data-testid={`reject-budget-release-${rel.id}`}
                      onClick={() => actions.onDecideBudgetRelease?.(rel.id, 'rejected')}
                    >
                      拒绝
                    </Button>
                  </div>
                ) : (
                  <span
                    data-testid={`budget-release-status-${rel.id}`}
                    style={{
                      fontSize: '12px',
                      fontWeight: 600,
                      color:
                        rel.status === 'pending'
                          ? 'var(--fasrun-color-warning)'
                          : rel.status === 'approved'
                            ? 'var(--fasrun-color-success)'
                            : 'var(--fasrun-color-danger)',
                    }}
                  >
                    {rel.status === 'pending'
                      ? '待审批'
                      : rel.status === 'approved'
                        ? '已批准放行（已审计）'
                        : '已拒绝放行'}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {/* Bottom 2-column: L1/L2 Escalations + Team Pending Backlog */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
          gap: 'var(--fasrun-space-4)',
        }}
      >
        <Card title={`L1 / L2 升级告警（${state.escalations.length}）`} testId="dispatch-escalations-card">
          {state.escalations.length === 0 ? (
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
              当前范围暂无超时升级待办。
            </p>
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '10px' }}>
              {state.escalations.map((esc) => (
                <li
                  key={esc.todoId}
                  data-testid={`escalation-item-${esc.workKey}`}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 'var(--fasrun-radius, 3px)',
                    border: '1px solid var(--fasrun-color-border)',
                    backgroundColor: 'var(--fasrun-color-surface-elevated)',
                    display: 'grid',
                    gap: '4px',
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '2px 7px',
                        borderRadius: 'var(--fasrun-radius-full)',
                        backgroundColor: 'var(--fasrun-color-danger-bg)',
                        color: 'var(--fasrun-color-danger)',
                      }}
                    >
                      <AlertTriangle size={11} aria-hidden="true" />
                      <span>L{esc.escalationLevel} 升级</span>
                    </span>
                    {workLink(esc.workKey, esc.workId)}{' '}
                    <code>
                      {esc.todoCode} {esc.executionCode}
                    </code>
                    <strong style={{ fontSize: '13px' }}>{esc.title}</strong>
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                    {esc.teamName} · 已抄送 {esc.escalatedTo} · 超时 {formatDurationChinese(esc.overdueDurationMs)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          title="团队待决定积压水位"
          subtitle="上限默认按「团队成员数 × 5」计算；达上限后自动暂停主动/定时工作"
          testId="dispatch-team-backlog-card"
        >
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '12px' }}>
            {state.teamBacklogs.map((team) => {
              const pct = Math.min(100, Math.round((team.pendingCount / Math.max(1, team.pendingLimit)) * 100));
              return (
                <li
                  key={team.teamId}
                  data-testid={`team-backlog-${team.teamId}`}
                  style={{ display: 'grid', gap: '5px' }}
                >
                  <div
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px' }}
                  >
                    <span style={{ fontWeight: 600 }}>
                      {team.teamName}（<TabularNumber value={team.memberCount} /> 人）
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <TabularNumber value={`${team.pendingCount} / ${team.pendingLimit}`} />
                      {team.proactivePaused ? (
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 600,
                            padding: '1px 7px',
                            borderRadius: 'var(--fasrun-radius-full)',
                            backgroundColor: 'var(--fasrun-color-warning-bg)',
                            color: 'var(--fasrun-color-warning)',
                          }}
                        >
                          主动/定时已暂停
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <div
                    style={{
                      height: '7px',
                      borderRadius: 'var(--fasrun-radius-full)',
                      backgroundColor: 'var(--fasrun-color-surface-elevated)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${pct}%`,
                        height: '100%',
                        backgroundColor: team.proactivePaused
                          ? 'var(--fasrun-color-warning)'
                          : 'var(--fasrun-color-accent)',
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
    </div>
  );
}
