// B3 Split-Pane Work List (SF-7 T009, D-8, 1.6 Figma 工作列表, TC-UI-003).
import { useMemo, useState } from 'react';
import {
  Activity,
  Button,
  Card,
  ExecutionStatusBadge,
  formatDurationChinese,
  Search,
  TabularNumber,
  WorkStatusBadge,
} from '@fasrun/ui';
import type { OrchestrationActions, OrchestrationStateSnapshot } from './types.js';

type StatusFilter = 'all' | 'action_needed' | 'executing' | 'review';

export interface WorkListPageProps {
  readonly state: OrchestrationStateSnapshot;
  readonly actions: OrchestrationActions;
}

export function WorkListPage({ state, actions }: WorkListPageProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filteredWorks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.works.filter((work) => {
      if (statusFilter === 'action_needed' && work.status !== 'waiting_input' && work.status !== 'needs_human') {
        return false;
      }
      if (statusFilter === 'executing' && work.status !== 'executing' && work.status !== 'checking') {
        return false;
      }
      if (
        statusFilter === 'review' &&
        work.status !== 'spec_review' &&
        work.status !== 'pending_review' &&
        work.status !== 'pending_merge'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        work.key.toLowerCase().includes(q) ||
        work.title.toLowerCase().includes(q) ||
        work.repository.toLowerCase().includes(q) ||
        work.triggerMemberName.toLowerCase().includes(q)
      );
    });
  }, [state.works, query, statusFilter]);

  const activeWork = useMemo(() => {
    if (filteredWorks.length === 0) return null;
    return filteredWorks.find((w) => w.id === selectedId) ?? filteredWorks[0] ?? null;
  }, [filteredWorks, selectedId]);

  const activeExecution = useMemo(() => {
    if (!activeWork) return null;
    return state.executions.find((e) => e.id === activeWork.latestExecutionId) ?? null;
  }, [activeWork, state.executions]);

  const filterChips: ReadonlyArray<{ readonly key: StatusFilter; readonly label: string }> = [
    { key: 'all', label: `全部 (${state.works.length})` },
    {
      key: 'action_needed',
      label: `待人介入 (${state.works.filter((w) => w.status === 'waiting_input' || w.status === 'needs_human').length})`,
    },
    {
      key: 'executing',
      label: `执行中 (${state.works.filter((w) => w.status === 'executing' || w.status === 'checking').length})`,
    },
    {
      key: 'review',
      label: `评审与合并 (${state.works.filter((w) => w.status === 'spec_review' || w.status === 'pending_review' || w.status === 'pending_merge').length})`,
    },
  ];

  return (
    <div
      data-testid="page-work-list"
      style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 'var(--fasrun-space-4)', minWidth: 0 }}
    >
      <header style={{ display: 'grid', gap: '4px' }}>
        <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 700, color: 'var(--fasrun-color-text-primary)' }}>
          工作列表
        </h1>
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
          统计口径：当前范围（{state.orgName} · {state.teamName}
          ）内你有权查看的工作项；「最近一次执行失败」为执行层提示标记，不改变工作状态
        </p>
      </header>

      {/* Filter Toolbar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--fasrun-space-3)', alignItems: 'center' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            flex: '1 1 260px',
            maxWidth: '420px',
            padding: '7px 12px',
            borderRadius: 'var(--fasrun-radius-md)',
            border: '1px solid var(--fasrun-color-border)',
            backgroundColor: 'var(--fasrun-color-surface)',
          }}
        >
          <Search size={14} aria-hidden="true" />
          <input
            type="search"
            aria-label="按编号、标题或仓库筛选工作"
            data-testid="work-list-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="按编号（如 SF-1051）、标题或仓库筛选..."
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              backgroundColor: 'transparent',
              color: 'var(--fasrun-color-text-primary)',
              fontSize: '13px',
            }}
          />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {filterChips.map((chip) => {
            const active = statusFilter === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                data-testid={`work-filter-${chip.key}`}
                aria-pressed={active}
                onClick={() => setStatusFilter(chip.key)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 'var(--fasrun-radius-full)',
                  border: active ? '1px solid var(--fasrun-color-accent)' : '1px solid var(--fasrun-color-border)',
                  backgroundColor: active ? 'var(--fasrun-color-accent)' : 'var(--fasrun-color-surface)',
                  color: active ? 'var(--fasrun-color-accent-contrast)' : 'var(--fasrun-color-text-secondary)',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Split Pane: Left List + Right Preview Detail */}
      <div
        data-testid="work-list-split-pane"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))',
          gap: 'var(--fasrun-space-4)',
          alignItems: 'start',
        }}
      >
        {/* Left List */}
        <Card title={`工作清单（${filteredWorks.length}）`} testId="work-list-left-pane">
          {filteredWorks.length === 0 ? (
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
              当前筛选条件下暂无匹配的工作项。
            </p>
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '8px' }}>
              {filteredWorks.map((work) => {
                const selected = activeWork?.id === work.id;
                return (
                  <li key={work.id}>
                    <button
                      type="button"
                      data-testid={`work-row-${work.key}`}
                      aria-pressed={selected}
                      onClick={() => setSelectedId(work.id)}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '12px',
                        borderRadius: 'var(--fasrun-radius-md)',
                        border: selected
                          ? '1px solid var(--fasrun-color-accent)'
                          : '1px solid var(--fasrun-color-border)',
                        backgroundColor: selected
                          ? 'var(--fasrun-color-surface-elevated)'
                          : 'var(--fasrun-color-surface)',
                        color: 'var(--fasrun-color-text-primary)',
                        display: 'grid',
                        gap: '6px',
                        cursor: 'pointer',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '8px',
                        }}
                      >
                        <div
                          style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', minWidth: 0 }}
                        >
                          <TabularNumber value={work.key} />
                          <span style={{ fontSize: '14px', fontWeight: 600 }}>{work.title}</span>
                        </div>
                        <div style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
                          <WorkStatusBadge status={work.status} />
                        </div>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: '8px',
                          alignItems: 'center',
                          fontSize: '12px',
                          color: 'var(--fasrun-color-text-muted)',
                        }}
                      >
                        <span>{work.teamName}</span>
                        <span>·</span>
                        <span>{work.repository}</span>
                        <span>·</span>
                        <span>触发人 {work.triggerMemberName}</span>
                        <span>·</span>
                        <span>自主等级 {work.autonomyLevel}</span>
                        {work.lastExecutionFailed ? (
                          <span
                            data-testid={`work-failed-hint-${work.key}`}
                            style={{
                              padding: '1px 6px',
                              borderRadius: 'var(--fasrun-radius-sm)',
                              backgroundColor: 'var(--fasrun-color-danger-bg)',
                              color: 'var(--fasrun-color-danger)',
                              fontSize: '11px',
                              fontWeight: 600,
                            }}
                          >
                            最近一次执行失败
                          </span>
                        ) : null}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* Right Split Preview Pane */}
        <Card
          title={activeWork ? `${activeWork.key} · 分屏预览` : '工作分屏预览'}
          testId="work-list-right-preview"
          {...(activeWork
            ? {
                subtitle: `${activeWork.sourceChannel} · 累计耗时 ${formatDurationChinese(activeWork.activeDurationMs)}`,
                actions: (
                  <Button
                    variant="primary"
                    data-testid="open-full-work-detail-btn"
                    onClick={() => actions.onOpenWorkDetail(activeWork.id, 'spec')}
                  >
                    打开完整工作详情
                  </Button>
                ),
              }
            : {})}
        >
          {!activeWork ? (
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
              在左侧选择任意工作项查看规格、控制流与最新执行概要。
            </p>
          ) : (
            <div style={{ display: 'grid', gap: 'var(--fasrun-space-3)' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                <strong style={{ fontSize: '16px' }}>{activeWork.title}</strong>
                <WorkStatusBadge status={activeWork.status} showPrimaryAction />
              </div>

              <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-secondary)', lineHeight: 1.6 }}>
                {activeWork.summary}
              </p>

              <dl
                style={{
                  margin: 0,
                  padding: '12px',
                  borderRadius: 'var(--fasrun-radius-md)',
                  backgroundColor: 'var(--fasrun-color-surface-elevated)',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: '10px',
                  fontSize: '12px',
                }}
              >
                <div>
                  <dt style={{ color: 'var(--fasrun-color-text-muted)' }}>团队 / 仓库</dt>
                  <dd style={{ margin: '2px 0 0', fontWeight: 600 }}>
                    {activeWork.teamName} · {activeWork.repository}
                  </dd>
                </div>
                <div>
                  <dt style={{ color: 'var(--fasrun-color-text-muted)' }}>触发人 / 自主等级</dt>
                  <dd style={{ margin: '2px 0 0', fontWeight: 600 }}>
                    {activeWork.triggerMemberName} · {activeWork.autonomyLevel}
                  </dd>
                </div>
                <div>
                  <dt style={{ color: 'var(--fasrun-color-text-muted)' }}>规格 PR / 代码 PR</dt>
                  <dd style={{ margin: '2px 0 0', fontWeight: 600 }}>
                    <TabularNumber value={activeWork.specPrs.length} /> 个规格 PR ·{' '}
                    <TabularNumber value={activeWork.reviewPrs.length} /> 个代码 PR
                  </dd>
                </div>
              </dl>

              {activeExecution ? (
                <div
                  style={{
                    padding: '12px',
                    borderRadius: 'var(--fasrun-radius-md)',
                    border: '1px solid var(--fasrun-color-border)',
                    display: 'grid',
                    gap: '8px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontSize: '13px',
                        fontWeight: 600,
                      }}
                    >
                      <Activity size={14} aria-hidden="true" />
                      <span>最近执行：{activeExecution.code}</span>
                    </span>
                    <ExecutionStatusBadge status={activeExecution.status} />
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}>
                    {activeExecution.agentDisplayName} · 代表 {activeExecution.actingForMemberName} · 节点{' '}
                    {activeExecution.nodeHostname} · 耗时 {formatDurationChinese(activeExecution.durationMs)}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    <Button
                      variant="secondary"
                      data-testid="preview-open-execution-btn"
                      onClick={() => actions.onOpenExecutionDetail(activeExecution.id)}
                    >
                      查看实时执行流（B5）
                    </Button>
                    <Button variant="ghost" onClick={() => actions.onOpenWorkDetail(activeWork.id, 'plan')}>
                      查看控制流计划
                    </Button>
                    <Button variant="ghost" onClick={() => actions.onOpenWorkDetail(activeWork.id, 'review')}>
                      查看评审 PR 链
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
