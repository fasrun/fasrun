// B2 Workbench Home Page with "需要你处理", unified count口径, and card edit mode (SF-7 T008, D-8, R-entry-006, 1.6 Figma).
import { useState } from 'react';
import {
  Activity,
  Bell,
  Button,
  Card,
  CheckCircle2,
  formatDurationChinese,
  Inbox,
  Server,
  SlidersHorizontal,
  Sparkles,
  TabularNumber,
  WorkStatusBadge,
} from '@fasrun/ui';
import type { WorkbenchActions, WorkbenchStateSnapshot } from './types.js';

export interface OptionalWorkbenchCardConfig {
  readonly id: string;
  readonly title: string;
  readonly description: string;
}

export const OPTIONAL_WORKBENCH_CARDS: readonly OptionalWorkbenchCardConfig[] = [
  { id: 'recent_works', title: '近期工作进展', description: '按当前范围展示进行中与待评审工作及耗时' },
  { id: 'connected_repos', title: '关联代码仓健康度', description: '展示接入网关托管仓库与活跃工作计数' },
  { id: 'pending_limit', title: '团队待决定水位', description: '监控团队未处理待办与上限（成员数 × 5）' },
];

export interface WorkbenchHomePageProps {
  readonly state: WorkbenchStateSnapshot;
  readonly actions: WorkbenchActions;
  readonly onNavigate: (path: string) => void;
}

export function WorkbenchHomePage({ state, actions, onNavigate }: WorkbenchHomePageProps) {
  const [editMode, setEditMode] = useState(false);
  const [enabledCards, setEnabledCards] = useState<readonly string[]>(['recent_works', 'connected_repos']);

  const pendingTodos = state.todos.filter((t) => t.status === 'pending');
  const unreadNotifications = state.notifications.filter((n) => n.readAt === null);
  const activeWorks = state.works.filter((w) => w.status !== 'completed' && w.status !== 'cancelled');
  const onlineNodes = state.nodes.filter((n) => n.status === 'online' || n.status === 'busy');

  const toggleCard = (cardId: string) => {
    setEnabledCards((prev) => (prev.includes(cardId) ? prev.filter((id) => id !== cardId) : [...prev, cardId]));
  };

  return (
    <div
      data-testid="page-workbench-home"
      style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 'var(--fasrun-space-5)', minWidth: 0 }}
    >
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 'var(--fasrun-space-3)',
        }}
      >
        <div style={{ display: 'grid', gap: '4px' }}>
          <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 700, color: 'var(--fasrun-color-text-primary)' }}>
            工作台
          </h1>
          <p
            data-testid="workbench-count-definition"
            style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}
          >
            统计口径：当前范围（{state.orgName} · {state.teamName}
            ）下分配给你的未处理待办与活跃工作，与侧栏「待我处理」严格一致
          </p>
        </div>

        <Button
          variant={editMode ? 'primary' : 'secondary'}
          data-testid="workbench-edit-toggle"
          onClick={() => setEditMode((prev) => !prev)}
        >
          <SlidersHorizontal size={14} aria-hidden="true" />
          <span>{editMode ? '完成编辑' : '编辑工作台'}</span>
        </Button>
      </header>

      {editMode ? (
        <section
          aria-label="编辑工作台卡片"
          data-testid="workbench-edit-panel"
          style={{
            padding: 'var(--fasrun-space-4)',
            borderRadius: 'var(--fasrun-radius-lg)',
            border: '1px dashed var(--fasrun-color-accent)',
            backgroundColor: 'var(--fasrun-color-info-bg)',
            display: 'grid',
            gap: 'var(--fasrun-space-3)',
          }}
        >
          <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--fasrun-color-text-primary)' }}>
            工作台编辑态：勾选要在首页展示的卡片（核心「需要你处理」卡片常驻不可移除）
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--fasrun-space-2)' }}>
            {OPTIONAL_WORKBENCH_CARDS.map((card) => {
              const active = enabledCards.includes(card.id);
              return (
                <button
                  key={card.id}
                  type="button"
                  data-testid={`toggle-card-${card.id}`}
                  aria-pressed={active}
                  onClick={() => toggleCard(card.id)}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 'var(--fasrun-radius-md)',
                    border: '1px solid var(--fasrun-color-border)',
                    backgroundColor: active ? 'var(--fasrun-color-surface)' : 'transparent',
                    color: 'var(--fasrun-color-text-primary)',
                    fontSize: '13px',
                    fontWeight: active ? 600 : 400,
                    cursor: 'pointer',
                  }}
                >
                  {active ? '✓ ' : '+ '}
                  {card.title}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* KPI Metric Strip — unified count口径 with sidebar & B16 */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 155px), 1fr))',
          gap: 'var(--fasrun-space-3)',
        }}
      >
        <div
          data-testid="kpi-pending-todos"
          style={{
            padding: 'var(--fasrun-space-4)',
            borderRadius: 'var(--fasrun-radius-lg)',
            border: '1px solid var(--fasrun-color-border)',
            backgroundColor: 'var(--fasrun-color-surface)',
            display: 'grid',
            gap: '6px',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '13px',
              color: 'var(--fasrun-color-text-secondary)',
            }}
          >
            <span>待我处理</span>
            <Inbox size={16} aria-hidden="true" />
          </div>
          <div
            data-testid="kpi-pending-todos-value"
            style={{ fontSize: '28px', fontWeight: 700, color: 'var(--fasrun-color-text-primary)' }}
          >
            <TabularNumber value={pendingTodos.length} />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>含待澄清、需人处理与评审关卡</div>
        </div>

        <div
          data-testid="kpi-active-works"
          style={{
            padding: 'var(--fasrun-space-4)',
            borderRadius: 'var(--fasrun-radius-lg)',
            border: '1px solid var(--fasrun-color-border)',
            backgroundColor: 'var(--fasrun-color-surface)',
            display: 'grid',
            gap: '6px',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '13px',
              color: 'var(--fasrun-color-text-secondary)',
            }}
          >
            <span>活跃工作</span>
            <Activity size={16} aria-hidden="true" />
          </div>
          <div style={{ fontSize: '28px', fontWeight: 700, color: 'var(--fasrun-color-text-primary)' }}>
            <TabularNumber value={activeWorks.length} />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
            共 <TabularNumber value={state.works.length} /> 项工作（当前范围）
          </div>
        </div>

        <div
          data-testid="kpi-unread-notifications"
          style={{
            padding: 'var(--fasrun-space-4)',
            borderRadius: 'var(--fasrun-radius-lg)',
            border: '1px solid var(--fasrun-color-border)',
            backgroundColor: 'var(--fasrun-color-surface)',
            display: 'grid',
            gap: '6px',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '13px',
              color: 'var(--fasrun-color-text-secondary)',
            }}
          >
            <span>未读通知</span>
            <Bell size={16} aria-hidden="true" />
          </div>
          <div style={{ fontSize: '28px', fontWeight: 700, color: 'var(--fasrun-color-text-primary)' }}>
            <TabularNumber value={unreadNotifications.length} />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>与待办分离，仅作状态知会</div>
        </div>

        <div
          data-testid="kpi-online-nodes"
          style={{
            padding: 'var(--fasrun-space-4)',
            borderRadius: 'var(--fasrun-radius-lg)',
            border: '1px solid var(--fasrun-color-border)',
            backgroundColor: 'var(--fasrun-color-surface)',
            display: 'grid',
            gap: '6px',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '13px',
              color: 'var(--fasrun-color-text-secondary)',
            }}
          >
            <span>执行节点在线</span>
            <Server size={16} aria-hidden="true" />
          </div>
          <div style={{ fontSize: '28px', fontWeight: 700, color: 'var(--fasrun-color-text-primary)' }}>
            <TabularNumber value={`${onlineNodes.length}/${state.nodes.length}`} />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>mTLS 双向流在线节点</div>
        </div>
      </div>

      {/* Core Card: 需要你处理 (Actionable Todos with One-Click Adopt Recommendation) */}
      <Card
        title={`需要你处理（${pendingTodos.length}）`}
        subtitle="与侧栏「待我处理」同口径；在此一键采纳推荐项将同步更新飞书卡片与工单/PR"
        actions={
          <Button variant="ghost" onClick={() => onNavigate('/todos')}>
            查看全部待办
          </Button>
        }
      >
        {pendingTodos.length === 0 ? (
          <div
            data-testid="home-todos-empty"
            style={{
              padding: 'var(--fasrun-space-5)',
              textAlign: 'center',
              color: 'var(--fasrun-color-text-muted)',
              display: 'grid',
              gap: '8px',
              justifyItems: 'center',
            }}
          >
            <CheckCircle2 size={24} aria-hidden="true" />
            <span>当前范围暂无待处理事项，所有人工关卡已畅通。</span>
          </div>
        ) : (
          <ul
            data-testid="home-needs-you-list"
            style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 'var(--fasrun-space-3)' }}
          >
            {pendingTodos.map((todo) => {
              const relatedWork = state.works.find((w) => w.id === todo.workId);
              const recommendedOption = todo.decisionCard.options.find(
                (opt) => opt.id === todo.decisionCard.recommendedOptionId || opt.recommended,
              );
              return (
                <li
                  key={todo.id}
                  data-testid={`home-todo-item-${todo.id}`}
                  style={{
                    padding: 'var(--fasrun-space-3)',
                    borderRadius: 'var(--fasrun-radius-md)',
                    border: '1px solid var(--fasrun-color-border)',
                    backgroundColor: 'var(--fasrun-color-surface-elevated)',
                    display: 'grid',
                    gap: '8px',
                    minWidth: 0,
                    overflowWrap: 'anywhere',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                      <strong style={{ fontSize: '14px', color: 'var(--fasrun-color-text-primary)' }}>
                        {todo.title}
                      </strong>
                      {relatedWork ? <WorkStatusBadge status={relatedWork.status} /> : null}
                      {todo.escalationLevel > 0 ? (
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 600,
                            padding: '2px 7px',
                            borderRadius: 'var(--fasrun-radius-full)',
                            backgroundColor: 'var(--fasrun-color-danger-bg)',
                            color: 'var(--fasrun-color-danger)',
                          }}
                        >
                          L{todo.escalationLevel} 已升级
                        </span>
                      ) : null}
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      {recommendedOption ? (
                        <Button
                          variant="primary"
                          data-testid={`home-adopt-${todo.id}`}
                          onClick={() =>
                            actions.resolveTodo({
                              todoId: todo.id,
                              selectedOptionId: recommendedOption.id,
                              adoptedRecommendation: true,
                            })
                          }
                        >
                          <Sparkles size={14} aria-hidden="true" />
                          <span>采纳推荐项</span>
                        </Button>
                      ) : null}
                      <Button variant="secondary" onClick={() => onNavigate('/todos')}>
                        展开决策卡
                      </Button>
                    </div>
                  </div>
                  <div style={{ fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
                    阻塞点：{todo.decisionCard.blockingReason}
                  </div>
                  {recommendedOption ? (
                    <div style={{ fontSize: '12px', color: 'var(--fasrun-color-info)' }}>
                      Agent 推荐：{recommendedOption.label}
                      {todo.decisionCard.recommendationReason ? ` — ${todo.decisionCard.recommendationReason}` : ''}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* Optional Customizable Workbench Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
          gap: 'var(--fasrun-space-4)',
        }}
      >
        {enabledCards.includes('recent_works') ? (
          <Card
            title="近期工作进展"
            subtitle="工作状态与执行状态双层区分；「最近一次执行失败」为提示标记"
            testId="workbench-card-recent_works"
          >
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '10px' }}>
              {state.works.map((work) => (
                <li
                  key={work.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                    paddingBottom: '8px',
                    borderBottom: '1px solid var(--fasrun-color-border)',
                  }}
                >
                  <div style={{ display: 'grid', gap: '3px', minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <TabularNumber value={work.key} />
                      <span style={{ fontSize: '13px', fontWeight: 600 }}>{work.title}</span>
                      {work.lastExecutionFailed ? (
                        <span
                          style={{
                            fontSize: '11px',
                            padding: '1px 6px',
                            borderRadius: 'var(--fasrun-radius-sm)',
                            backgroundColor: 'var(--fasrun-color-danger-bg)',
                            color: 'var(--fasrun-color-danger)',
                          }}
                        >
                          最近一次执行失败
                        </span>
                      ) : null}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                      {work.teamName} · {work.repository} · 触发人 {work.triggerMemberName}
                      {work.activeDurationMs ? ` · 耗时 ${formatDurationChinese(work.activeDurationMs)}` : ''}
                    </div>
                  </div>
                  <div style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
                    <WorkStatusBadge status={work.status} />
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        {enabledCards.includes('connected_repos') ? (
          <Card
            title="关联代码仓健康度"
            subtitle="凭据统一由接入网关信封加密托管"
            testId="workbench-card-connected_repos"
          >
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '8px' }}>
              {state.repos.map((repo) => (
                <li
                  key={repo.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 10px',
                    borderRadius: 'var(--fasrun-radius-md)',
                    backgroundColor: 'var(--fasrun-color-surface-elevated)',
                    fontSize: '13px',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>{repo.name}</div>
                    <div style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>
                      {repo.integrationName}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}>
                      活跃 <TabularNumber value={repo.activeWorksCount} />
                    </span>
                    <span
                      style={{
                        fontSize: '11px',
                        padding: '2px 7px',
                        borderRadius: 'var(--fasrun-radius-full)',
                        backgroundColor: 'var(--fasrun-color-success-bg)',
                        color: 'var(--fasrun-color-success)',
                      }}
                    >
                      健康
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        {enabledCards.includes('pending_limit') ? (
          <Card
            title="团队待决定水位"
            subtitle="达到成员数 × 5 上限时仅暂停主动/定时工作，人工发起不受限"
            testId="workbench-card-pending_limit"
          >
            <div style={{ display: 'grid', gap: '8px', fontSize: '13px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>当前范围未处理待办</span>
                <TabularNumber value={`${pendingTodos.length} / 20`} />
              </div>
              <div
                style={{
                  height: '8px',
                  borderRadius: 'var(--fasrun-radius-full)',
                  backgroundColor: 'var(--fasrun-color-surface-elevated)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${Math.min(100, (pendingTodos.length / 20) * 100)}%`,
                    height: '100%',
                    backgroundColor: 'var(--fasrun-color-accent)',
                  }}
                />
              </div>
              <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                当前水位健康，主动工作与定时任务正常派发。
              </div>
            </div>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
