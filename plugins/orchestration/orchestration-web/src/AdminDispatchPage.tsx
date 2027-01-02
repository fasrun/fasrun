import {
  PageShell,
  StatStrip,
  MetricCard,
  StatusBadge,
  StateView,
  Grid,
  Inline,
  Stack,
  AlertTriangle,
  Button,
  SectionCard,
  Clock,
  formatDurationChinese,
  TabularNumber,
} from '@fasrun/ui';
import sheet from './AdminDispatchPage.module.css';
// C1 Admin Dispatch Console: Queue, Queueing Reasons, L1/L2 Escalations & Team Pending Backlog (SF-7 T009, D-8, 1.6 Figma 总控调度, TC-UI-004).
import type { OrchestrationActions, OrchestrationStateSnapshot } from './types.js';

export interface AdminDispatchPageProps {
  readonly canReleaseBudget?: boolean;
  readonly state: OrchestrationStateSnapshot;
  readonly actions: OrchestrationActions;
}

const PRIORITY_META = {
  P1: { label: 'P1', tone: 'danger' },
  P2: { label: 'P2', tone: 'primary' },
  P3: { label: 'P3', tone: 'neutral' },
  urgent: { label: '紧急', tone: 'danger' },
  normal: { label: '常规', tone: 'primary' },
  scheduled: { label: '主动/定时', tone: 'neutral' },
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
    <div data-testid="page-admin-dispatch">
      <PageShell
        title="总控调度"
        subtitle={
          <>
            统计口径：当前管理范围（{state.orgName} · {state.teamName}，默认全组织）内排队执行、L1/L2
            超时升级与各团队待决定积压水位
          </>
        }
      >
        <StatStrip>
          <MetricCard
            label="当前排队任务"
            testId="dispatch-kpi-queue"
            value={state.dispatchQueue.length}
            hint="支持人工优先放行"
          />
          <MetricCard
            label="L1 / L2 超时升级"
            testId="dispatch-kpi-escalations"
            value={state.escalations.length}
            hint="升级项永不并入 5 分钟汇总"
          />
          <MetricCard
            label="触及待决定上限团队"
            testId="dispatch-kpi-paused-teams"
            value={pausedTeamsCount}
            hint="仅暂停主动/定时工作，人工发起不受限"
          />
        </StatStrip>
        {/* Dispatch Queue */}
        <SectionCard
          title={`调度排队列表（${state.dispatchQueue.length}）`}
          subtitle="展示排队原因、模型调用方式与已等待时长，支持运维/团队负责人一键优先放行"
          testId="dispatch-queue-card"
        >
          {state.dispatchQueue.length === 0 ? (
            <StateView compact variant="empty" title="当前范围无排队执行任务。" />
          ) : (
            <ul className={sheet['list']}>
              {state.dispatchQueue.map((item, idx) => {
                const prio = PRIORITY_META[item.priority];
                return (
                  <li key={item.id} data-testid={`dispatch-queue-item-${item.workKey}`} className={sheet['queueItem']}>
                    <div className={sheet['summary']}>
                      <Inline gap="2" wrap align="center">
                        <span data-testid={`dispatch-queue-pos-${item.workKey}`} className={sheet['position']}>
                          #<TabularNumber value={idx + 1} />
                        </span>
                        <StatusBadge tone={prio.tone}>{prio.label}</StatusBadge>
                        {workLink(item.workKey, item.workId)} <code>{item.executionCode}</code>
                        <strong className={sheet['name']}>{item.workTitle}</strong>
                      </Inline>
                      <div className={sheet['caption']}>排队原因：{item.queueReason}</div>
                      <div className={sheet['queueMeta']}>
                        <span>团队：{item.teamName}</span>
                        <span className={sheet['waitingTime']}>
                          <Clock size={12} aria-hidden="true" />
                          <span>已等待 {formatDurationChinese(item.queuedDurationMs)}</span>
                        </span>
                        <span>
                          {item.callMode === 'personal_subscription' ? '个人订阅（不计金额）' : '团队 API 预算'}
                        </span>
                      </div>
                    </div>

                    <div className={sheet['actions']}>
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
        </SectionCard>

        {/* M4 Budget-Exceeded Hard-Limit Release Approvals */}
        {state.budgetReleases && state.budgetReleases.length > 0 ? (
          <SectionCard
            title={`超预算强制上限放行审批（${state.budgetReleases.filter((r) => r.status === 'pending').length} 待审批）`}
            subtitle="团队 API 达到硬上限且未配置降级模型时暂停派发，由团队负责人或预算管理员批准放行"
            testId="dispatch-budget-releases-card"
          >
            <ul className={sheet['list']}>
              {state.budgetReleases.map((rel) => (
                <li key={rel.id} data-testid={`budget-release-item-${rel.id}`} className={sheet['releaseRequest']}>
                  <Stack gap="1">
                    <Inline gap="2" wrap align="center">
                      <TabularNumber value={rel.workKey} />
                      <strong className={sheet['name']}>{rel.workTitle}</strong>
                      <span className={sheet['releaseReason']}>{rel.policyScopeLabel}</span>
                    </Inline>
                    <div className={sheet['caption']}>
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
                  </Stack>
                  {rel.status === 'pending' &&
                  canReleaseBudget &&
                  rel.canDecide !== false &&
                  actions.onDecideBudgetRelease ? (
                    <Inline gap="2">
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
                    </Inline>
                  ) : (
                    <span data-testid={`budget-release-status-${rel.id}`}>
                      {' '}
                      <StatusBadge
                        tone={rel.status === 'pending' ? 'warning' : rel.status === 'approved' ? 'success' : 'danger'}
                      >
                        {rel.status === 'pending'
                          ? '待审批'
                          : rel.status === 'approved'
                            ? '已批准放行（已审计）'
                            : '已拒绝放行'}
                      </StatusBadge>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </SectionCard>
        ) : null}

        {/* Bottom 2-column: L1/L2 Escalations + Team Pending Backlog */}
        <Grid gap="4" minItemWidth={340}>
          <SectionCard title={`L1 / L2 升级告警（${state.escalations.length}）`} testId="dispatch-escalations-card">
            {state.escalations.length === 0 ? (
              <StateView compact variant="empty" title="当前范围暂无超时升级待办。" />
            ) : (
              <ul className={sheet['list']}>
                {state.escalations.map((esc) => (
                  <li key={esc.todoId} data-testid={`escalation-item-${esc.workKey}`} className={sheet['escalation']}>
                    <Inline gap="2" wrap align="center">
                      <span className={sheet['level']}>
                        <AlertTriangle size={11} aria-hidden="true" />
                        <span>L{esc.escalationLevel} 升级</span>
                      </span>
                      {workLink(esc.workKey, esc.workId)}{' '}
                      <code>
                        {esc.todoCode} {esc.executionCode}
                      </code>
                      <strong className={sheet['taskName']}>{esc.title}</strong>
                    </Inline>
                    <div className={sheet['caption']}>
                      {esc.teamName} · 已抄送 {esc.escalatedTo} · 超时 {formatDurationChinese(esc.overdueDurationMs)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard
            title="团队待决定积压水位"
            subtitle="上限默认按「团队成员数 × 5」计算；达上限后自动暂停主动/定时工作"
            testId="dispatch-team-backlog-card"
          >
            <ul className={sheet['teams']}>
              {state.teamBacklogs.map((team) => {
                const pct = Math.min(100, Math.round((team.pendingCount / Math.max(1, team.pendingLimit)) * 100));
                return (
                  <li key={team.teamId} data-testid={`team-backlog-${team.teamId}`} className={sheet['team']}>
                    <div className={sheet['teamSummary']}>
                      <span className={sheet['teamName']}>
                        {team.teamName}（<TabularNumber value={team.memberCount} /> 人）
                      </span>
                      <span className={sheet['limit']}>
                        <TabularNumber value={`${team.pendingCount} / ${team.pendingLimit}`} />
                        {team.proactivePaused ? <span className={sheet['paused']}>主动/定时已暂停</span> : null}
                      </span>
                    </div>
                    <div className={sheet['progress']}>
                      <div
                        className={[sheet['progressFill'], team.proactivePaused && sheet['limitReached']]
                          .filter(Boolean)
                          .join(' ')}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </SectionCard>
        </Grid>
      </PageShell>
    </div>
  );
}
