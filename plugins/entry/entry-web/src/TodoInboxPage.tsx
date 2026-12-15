// B16 Todo Inbox Page ("待我处理") with decision cards, one-click adopt, free-text reply, completed & invalidated tabs (SF-7 T008, D-4, D-8, 1.6 Figma).
import { useState } from 'react';
import { TODO_CHANNEL_LABELS, type TodoItem, type TodoStatus } from '@fasrun/plugin-entry-common';
import { AlertTriangle, Button, Card, CheckCircle2, Clock, Sparkles, TabBar, WorkStatusBadge } from '@fasrun/ui';
import type { WorkbenchActions, WorkbenchStateSnapshot } from './types.js';

export interface TodoInboxPageProps {
  readonly state: WorkbenchStateSnapshot;
  readonly actions: WorkbenchActions;
}

export function TodoInboxPage({ state, actions }: TodoInboxPageProps) {
  const [activeTab, setActiveTab] = useState<TodoStatus>('pending');
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [freeTextAnswers, setFreeTextAnswers] = useState<Record<string, string>>({});
  const [lastFeedback, setLastFeedback] = useState<string | null>(null);

  const pendingItems = state.todos.filter((t) => t.status === 'pending');
  const completedItems = state.todos.filter((t) => t.status === 'completed');
  const invalidatedItems = state.todos.filter((t) => t.status === 'invalidated');

  const visibleItems: readonly TodoItem[] =
    activeTab === 'pending' ? pendingItems : activeTab === 'completed' ? completedItems : invalidatedItems;

  const handleResolve = (todo: TodoItem, adoptedRecommendation: boolean) => {
    const recOpt = todo.decisionCard.options.find(
      (opt) => opt.id === todo.decisionCard.recommendedOptionId || opt.recommended,
    );
    const chosenId = adoptedRecommendation
      ? recOpt?.id
      : (selectedOptions[todo.id] ?? recOpt?.id ?? todo.decisionCard.options[0]?.id);
    const answerText = (freeTextAnswers[todo.id] ?? '').trim();

    actions.resolveTodo({
      todoId: todo.id,
      ...(chosenId ? { selectedOptionId: chosenId } : {}),
      ...(answerText ? { freeTextAnswer: answerText } : {}),
      adoptedRecommendation,
    });
    setLastFeedback(`已完成「${todo.title}」，结论已同步至飞书卡片与工单/PR。`);
  };

  return (
    <div data-testid="page-todo-inbox" style={{ display: 'grid', gap: 'var(--fasrun-space-4)', maxWidth: '980px' }}>
      <header style={{ display: 'grid', gap: '4px' }}>
        <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 700, color: 'var(--fasrun-color-text-primary)' }}>
          待我处理
        </h1>
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
          统计口径：当前范围（{state.orgName} · {state.teamName}
          ）内等待你做决定的关卡、需人处理与审批事项；支持工作台、飞书与工单/PR 三处实时同步
        </p>
      </header>

      <TabBar
        label="待我处理状态筛选"
        activeKey={activeTab}
        onSelect={(key) => setActiveTab(key as TodoStatus)}
        tabs={[
          { key: 'pending', label: '待处理', badgeCount: pendingItems.length },
          { key: 'completed', label: '已处理', badgeCount: completedItems.length },
          { key: 'invalidated', label: '已失效', badgeCount: invalidatedItems.length },
        ]}
      />

      {lastFeedback ? (
        <div
          role="status"
          data-testid="todo-feedback-banner"
          style={{
            padding: '10px 14px',
            borderRadius: 'var(--fasrun-radius-md)',
            backgroundColor: 'var(--fasrun-color-success-bg)',
            color: 'var(--fasrun-color-success)',
            fontSize: '13px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <CheckCircle2 size={16} aria-hidden="true" />
          <span>{lastFeedback}</span>
        </div>
      ) : null}

      {visibleItems.length === 0 ? (
        <Card title="暂无对应事项">
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
            当前标签页在所选范围内没有待办记录。
          </p>
        </Card>
      ) : (
        <div style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
          {visibleItems.map((todo) => {
            const relatedWork = state.works.find((w) => w.id === todo.workId);
            const recOpt = todo.decisionCard.options.find(
              (opt) => opt.id === todo.decisionCard.recommendedOptionId || opt.recommended,
            );
            const chosenId = selectedOptions[todo.id] ?? recOpt?.id ?? todo.decisionCard.options[0]?.id;

            return (
              <Card
                key={todo.id}
                title={todo.title}
                subtitle={
                  relatedWork
                    ? `${relatedWork.teamName} · ${relatedWork.repository} · 触发人 ${relatedWork.triggerMemberName}`
                    : `团队 ${todo.teamId}`
                }
                actions={
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {relatedWork ? <WorkStatusBadge status={relatedWork.status} /> : null}
                    {todo.escalationLevel > 0 ? (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          fontSize: '12px',
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: 'var(--fasrun-radius-full)',
                          backgroundColor: 'var(--fasrun-color-danger-bg)',
                          color: 'var(--fasrun-color-danger)',
                        }}
                      >
                        <AlertTriangle size={12} aria-hidden="true" />
                        <span>L{todo.escalationLevel} 升级待办</span>
                      </span>
                    ) : null}
                  </div>
                }
                testId={`todo-card-${todo.id}`}
              >
                <div style={{ display: 'grid', gap: 'var(--fasrun-space-3)' }}>
                  {/* Blocking reason */}
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 'var(--fasrun-radius-md)',
                      backgroundColor: 'var(--fasrun-color-surface-elevated)',
                      fontSize: '13px',
                      color: 'var(--fasrun-color-text-primary)',
                    }}
                  >
                    <strong>阻塞原因：</strong>
                    {todo.decisionCard.blockingReason}
                  </div>

                  {/* Change summary since last view */}
                  {todo.changeSummarySinceLastView.length > 0 ? (
                    <div style={{ display: 'grid', gap: '6px' }}>
                      <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--fasrun-color-text-secondary)' }}>
                        自上次查看以来的变化摘要
                      </div>
                      <ul
                        style={{
                          margin: 0,
                          paddingLeft: '18px',
                          display: 'grid',
                          gap: '4px',
                          fontSize: '12px',
                          color: 'var(--fasrun-color-text-muted)',
                        }}
                      >
                        {todo.changeSummarySinceLastView.map((entry, idx) => (
                          <li key={`${todo.id}-chg-${idx}`}>
                            <span>{entry.summary}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {/* Pending decision options & actions */}
                  {todo.status === 'pending' ? (
                    <div style={{ display: 'grid', gap: 'var(--fasrun-space-3)' }}>
                      {todo.decisionCard.options.length > 0 ? (
                        <fieldset style={{ border: 'none', margin: 0, padding: 0, display: 'grid', gap: '8px' }}>
                          <legend
                            style={{
                              fontSize: '12px',
                              fontWeight: 600,
                              color: 'var(--fasrun-color-text-secondary)',
                              marginBottom: '4px',
                            }}
                          >
                            可选处理方案
                          </legend>
                          {todo.decisionCard.options.map((opt) => {
                            const isSelected = chosenId === opt.id;
                            return (
                              <label
                                key={opt.id}
                                style={{
                                  display: 'flex',
                                  alignItems: 'flex-start',
                                  gap: '8px',
                                  padding: '8px 10px',
                                  borderRadius: 'var(--fasrun-radius-md)',
                                  border: isSelected
                                    ? '1px solid var(--fasrun-color-accent)'
                                    : '1px solid var(--fasrun-color-border)',
                                  backgroundColor: isSelected
                                    ? 'var(--fasrun-color-info-bg)'
                                    : 'var(--fasrun-color-surface)',
                                  cursor: 'pointer',
                                  fontSize: '13px',
                                }}
                              >
                                <input
                                  type="radio"
                                  name={`todo-opt-${todo.id}`}
                                  checked={isSelected}
                                  onChange={() => setSelectedOptions((prev) => ({ ...prev, [todo.id]: opt.id }))}
                                />
                                <span style={{ display: 'grid', gap: '2px' }}>
                                  <span style={{ fontWeight: isSelected ? 600 : 400 }}>
                                    {opt.label}
                                    {opt.recommended ? (
                                      <span
                                        style={{
                                          marginLeft: '6px',
                                          fontSize: '11px',
                                          padding: '1px 6px',
                                          borderRadius: 'var(--fasrun-radius-full)',
                                          backgroundColor: 'var(--fasrun-color-success-bg)',
                                          color: 'var(--fasrun-color-success)',
                                        }}
                                      >
                                        Agent 推荐
                                      </span>
                                    ) : null}
                                  </span>
                                  {opt.recommended && todo.decisionCard.recommendationReason ? (
                                    <span style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                                      理由：{todo.decisionCard.recommendationReason}
                                    </span>
                                  ) : null}
                                </span>
                              </label>
                            );
                          })}
                        </fieldset>
                      ) : null}

                      {todo.decisionCard.allowFreeTextAnswer ? (
                        <label
                          style={{
                            display: 'grid',
                            gap: '4px',
                            fontSize: '12px',
                            color: 'var(--fasrun-color-text-secondary)',
                          }}
                        >
                          <span>补充说明或自由回答（可选，可在工作台、飞书或原工单任一处回答）</span>
                          <input
                            type="text"
                            data-testid={`todo-reply-input-${todo.id}`}
                            placeholder="输入补充结论或澄清答复..."
                            value={freeTextAnswers[todo.id] ?? ''}
                            onChange={(e) => setFreeTextAnswers((prev) => ({ ...prev, [todo.id]: e.target.value }))}
                            style={{
                              padding: '8px 10px',
                              borderRadius: 'var(--fasrun-radius-md)',
                              border: '1px solid var(--fasrun-color-border)',
                              backgroundColor: 'var(--fasrun-color-surface)',
                              color: 'var(--fasrun-color-text-primary)',
                              fontSize: '13px',
                            }}
                          />
                        </label>
                      ) : null}

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                        {recOpt ? (
                          <Button
                            variant="primary"
                            data-testid={`todo-adopt-btn-${todo.id}`}
                            onClick={() => handleResolve(todo, true)}
                          >
                            <Sparkles size={14} aria-hidden="true" />
                            <span>一键采纳推荐项</span>
                          </Button>
                        ) : null}
                        <Button
                          variant="secondary"
                          data-testid={`todo-submit-btn-${todo.id}`}
                          onClick={() => handleResolve(todo, false)}
                        >
                          <span>提交处理结论</span>
                        </Button>
                        {todo.deadlineAt ? (
                          <span
                            style={{
                              marginLeft: 'auto',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontSize: '12px',
                              color: 'var(--fasrun-color-text-muted)',
                            }}
                          >
                            <Clock size={12} aria-hidden="true" />
                            <span>同步渠道：工作台 · 飞书 · 工单/PR</span>
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ) : todo.status === 'completed' ? (
                    <div
                      data-testid={`todo-resolved-info-${todo.id}`}
                      style={{
                        padding: '8px 12px',
                        borderRadius: 'var(--fasrun-radius-md)',
                        backgroundColor: 'var(--fasrun-color-success-bg)',
                        color: 'var(--fasrun-color-success)',
                        fontSize: '13px',
                        fontWeight: 500,
                      }}
                    >
                      已由 {todo.resolvedByName ?? '协作成员'} 在{' '}
                      {todo.resolvedChannel ? TODO_CHANNEL_LABELS[todo.resolvedChannel] : '工作台'} 处理
                    </div>
                  ) : (
                    <div
                      data-testid={`todo-invalidated-info-${todo.id}`}
                      style={{
                        padding: '8px 12px',
                        borderRadius: 'var(--fasrun-radius-md)',
                        backgroundColor: 'var(--fasrun-color-cancelled-bg)',
                        color: 'var(--fasrun-color-cancelled)',
                        fontSize: '13px',
                      }}
                    >
                      关联对象状态已变更或取消，本待办已自动失效，无需操作。
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
