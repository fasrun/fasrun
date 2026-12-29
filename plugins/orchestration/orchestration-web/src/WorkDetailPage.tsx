import { DecisionCard, ReviewCard, type WorkDecision } from './WorkListPanels.js';
import { Badge } from './work-list-row.js';
import { workListStyles } from './work-list-styles.js';
import { workDetailStyles } from './work-detail-styles.js';
import { useId, useState } from 'react';
import {
  ExecutionSpinner,
  Button,
  Card,
  CheckCircle2,
  CostDisplay,
  ExecutionStatusBadge,
  Eye,
  overflowTooltip,
  formatDurationChinese,
  GitPullRequest,
  ShieldCheck,
  TabularNumber,
} from '@fasrun/ui';
import type {
  DetailedWorkModel,
  ExecutionDetailModel,
  OrchestrationActions,
  OrchestrationStateSnapshot,
} from './types.js';

export type WorkDetailTabKey = 'spec' | 'plan' | 'executions' | 'review' | 'activity';

export interface WorkDetailPageProps {
  readonly state: OrchestrationStateSnapshot;
  readonly actions: Partial<OrchestrationActions>;
  readonly workId?: string | null;
  readonly renderContext?: (id: string, tab: string) => React.ReactNode;
  readonly initialTab?: WorkDetailTabKey;
  readonly canReadDataRef?: boolean;
  readonly hasPermission?: (permission: string) => boolean;
  readonly canViewLogs?: boolean;
  readonly canViewCost?: boolean;
  readonly getDecision?: (id: string) => WorkDecision | undefined;
  readonly openTodos?: () => void;
  readonly onBackToList: () => void;
}

const CONFIRM_LABELS = {
  approved: { text: '已批准（同步自 PR）', bg: 'var(--fasrun-color-success-bg)', color: 'var(--fasrun-color-success)' },
  pending_review: { text: '待 PR 评审', bg: 'var(--fasrun-color-warning-bg)', color: 'var(--fasrun-color-warning)' },
  changes_requested: { text: '要求修改', bg: 'var(--fasrun-color-danger-bg)', color: 'var(--fasrun-color-danger)' },
} as const;

const EXECUTOR_LABELS = {
  system: '系统执行',
  agent: 'Agent 执行',
  human_gate: '人工关卡',
} as const;

export function WorkDetailPage({
  state,
  actions,
  workId,
  initialTab = 'spec',
  renderContext,
  canReadDataRef = true,
  canViewCost = false,
  hasPermission = (permission) => permission === 'work.view',
  canViewLogs = false,
  getDecision,
  openTodos,
  onBackToList,
}: WorkDetailPageProps) {
  const prefix = useId();
  const [activeTab, setActiveTab] = useState<WorkDetailTabKey>(initialTab);
  const [inspectedRefs, setInspectedRefs] = useState<Record<string, string>>({});
  const [feedbackRating, setFeedbackRating] = useState<'satisfied' | 'unsatisfied'>('satisfied');
  const [feedbackComment, setFeedbackComment] = useState('');
  const [localSubmittedFeedback, setLocalSubmittedFeedback] = useState<{
    readonly workId: string;
    readonly rating: 'satisfied' | 'unsatisfied';
    readonly comment: string;
  } | null>(null);

  const work: DetailedWorkModel | undefined = workId ? state.works.find((w) => w.id === workId) : state.works[0];

  if (!work) {
    return (
      <Card title="工作详情" testId="page-work-detail-empty">
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
          当前范围内没有可查看的工作项。
        </p>
      </Card>
    );
  }

  const workExecutions: readonly ExecutionDetailModel[] = state.executions.filter((e) => e.workId === work.id);

  const handleInspectRef = (refId: string, summary: string) => {
    if (!actions.onAuditDataRefRead) return;
    actions.onAuditDataRefRead(work.id, refId);
    setInspectedRefs((prev) => ({
      ...prev,
      [refId]: `${summary}（已按权限校验并写入数据引用访问审计）`,
    }));
  };

  const latest = workExecutions.find((e) => e.id === work.latestExecutionId);
  const pendingDecision = getDecision?.(work.id);
  const decision =
    work.phase === 'execution' && ['waiting_input', 'needs_human'].includes(pendingDecision?.kind ?? '')
      ? undefined
      : pendingDecision;
  const pendingPr = work.status === 'pending_review' && work.reviewPrs.find((pr) => pr.status === 'pending_review');
  const activity = [
    ...workExecutions.map((e) => ({
      id: 'exec-' + e.id,
      time: e.startedAt,
      text: e.agentDisplayName + ' 在 ' + e.nodeHostname + ' 启动了 ' + e.code,
    })),
    ...work.specPrs.map((pr) => ({
      id: 'pr-' + pr.id,
      time: pr.syncedFromPrAt,
      text: '同步了' + pr.layerLabel + ' PR #' + pr.prNumber + ' · ' + CONFIRM_LABELS[pr.confirmationStatus].text,
    })),
    ...(work.feedback
      ? [{ id: 'feedback', time: work.feedback.submittedAt, text: work.feedback.submittedBy + ' 提交了工作反馈' }]
      : []),
  ]
    .filter((event) => Number.isFinite(Date.parse(event.time)))
    .sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
  const tabs = [
    ['spec', '概览与规格', null],
    ['plan', '控制流计划', work.planSteps.length],
    ['executions', '执行记录', workExecutions.length],
    ['review', '评审 PR 链', work.reviewPrs.length],
    ['activity', '活动时间线', activity.length],
  ] as const;
  return (
    <div className="wd" data-testid="page-work-detail">
      <style>
        {workListStyles}
        {workDetailStyles}
      </style>
      <header>
        <button className="wd-back" onClick={onBackToList}>
          ← 返回列表
        </button>
        <div className="wd-title wl">
          <code>{work.key}</code>
          <h1 ref={overflowTooltip}>{work.title}</h1>
          <span className="wl-level">{work.autonomyLevel}</span>
          <Badge work={work} />
        </div>
      </header>
      <div role="tablist" aria-label="工作详情" className="wd-tabs">
        {tabs.map(([key, label, count], i) => (
          <button
            key={key}
            role="tab"
            id={prefix + key}
            aria-selected={key === activeTab}
            aria-controls={prefix + 'panel'}
            tabIndex={key === activeTab ? 0 : -1}
            onClick={() => setActiveTab(key)}
            onKeyDown={(e) => {
              const index = (
                {
                  ArrowLeft: (i + tabs.length - 1) % tabs.length,
                  ArrowRight: (i + 1) % tabs.length,
                  Home: 0,
                  End: tabs.length - 1,
                } as Record<string, number>
              )[e.key];
              if (index === undefined) return;
              e.preventDefault();
              const next = tabs[index];
              if (next) {
                setActiveTab(next[0]);
                document.getElementById(prefix + next[0])?.focus();
              }
            }}
          >
            {renderContext ? ['规格', '计划', '执行', '评审', '活动'][i] : label}
            {!renderContext && count !== null && <span>{count}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={prefix + 'panel'} aria-labelledby={prefix + activeTab} tabIndex={0}>
        {renderContext?.(
          work.id,
          { spec: '规格', plan: '计划', executions: '执行', review: '评审', activity: '活动' }[activeTab],
        )}
        {activeTab === 'spec' && (
          <section data-testid="work-tab-spec">
            <div className="wl wd-focus">
              {decision ? (
                <DecisionCard
                  key={decision.id}
                  decision={decision}
                  todos={openTodos}
                  stage={latest?.steps.find((step) => step.status === 'waiting_input')?.name}
                />
              ) : pendingPr ? (
                <ReviewCard pr={pendingPr} open={() => setActiveTab('review')} />
              ) : (
                latest && (
                  <div className="wl-focus" data-tone={work.status}>
                    <strong>{latest.code} · 最新执行</strong> <ExecutionStatusBadge status={latest.status} />
                    <button className="wl-btn" onClick={() => setActiveTab('executions')}>
                      查看执行记录
                    </button>
                  </div>
                )
              )}
            </div>
            <article className="wd-card">
              <strong>业务规格与目标</strong>
              <p>{work.summary}</p>
              <div className="wd-row">
                <code>ref://work/{work.key}</code>
                <code>ref://repo/{work.repository}</code>
                {work.autonomyLevel && <code>分级 {work.autonomyLevel}</code>}
                {work.authorizationRecordId && <code>授权记录 · {work.authorizationRecordId}</code>}
                {work.externalUrl && (
                  <a href={work.externalUrl} rel="noreferrer" target="_blank">
                    GitHub Issue
                  </a>
                )}
              </div>
            </article>
            {!renderContext && (
              <details className="wd-card">
                <summary>规格 PR 链（{work.specPrs.length}）</summary>
                <p>
                  {work.teamName} · 来源 {work.sourceChannel} · 发起人 {work.triggerMemberName} · 累计耗时{' '}
                  {formatDurationChinese(work.activeDurationMs)}
                </p>
                {work.specPrs.length === 0 && '暂无规格 PR 记录'}
                {work.specPrs.map((pr) => (
                  <div className="wd-item" key={pr.id} data-testid={'spec-pr-' + pr.prNumber}>
                    <div>
                      <strong>
                        {pr.layerLabel} · PR #{pr.prNumber} · {pr.title}
                      </strong>
                      <small>
                        评审人 {pr.reviewers.join('、') || '待指定'} · 同步于{' '}
                        {new Date(pr.syncedFromPrAt).toLocaleString('zh-CN')}
                      </small>
                    </div>
                    <span className="wd-pill" data-status={pr.confirmationStatus}>
                      {CONFIRM_LABELS[pr.confirmationStatus].text}
                    </span>
                    <a href={pr.prUrl} target="_blank" rel="noreferrer">
                      <GitPullRequest size={13} /> 在 PR 中评审
                    </a>
                  </div>
                ))}
              </details>
            )}
          </section>
        )}
        {!renderContext && activeTab === 'plan' && (
          <section data-testid="work-tab-plan">
            {!work.planSteps.length && <p>暂无控制流计划</p>}
            {work.planSteps.map((step, i) => (
              <article className="wd-card wd-plan" key={step.stepId} data-testid={'plan-step-' + step.stepId}>
                <div className="wd-row">
                  <strong>
                    步骤 {i + 1} · {step.name.replace(/^S\d+\s+/, '')}
                  </strong>
                  <span className="wd-end">
                    {step.status === 'running' && <ExecutionSpinner inline />}
                    {
                      { completed: '已完成', running: '执行中', waiting: '等待中', pending: '待执行', failed: '失败' }[
                        step.status
                      ]
                    }
                  </span>
                </div>
                <div className="wd-row">
                  依赖：
                  {step.dependsOn
                    .map((id) => {
                      const index = work.planSteps.findIndex((item) => item.stepId === id);
                      return index < 0 ? id : '步骤 ' + (index + 1);
                    })
                    .join('、') || '无'}
                  {step.dataRefs.map((ref) => (
                    <button
                      key={ref.refId}
                      className="wd-ref"
                      title={
                        canReadDataRef && hasPermission(ref.requiredPermission)
                          ? '查看引用内容，访问将记入审计'
                          : '无权限查看引用'
                      }
                      data-testid={'inspect-data-ref-' + ref.refId}
                      disabled={!canReadDataRef || !hasPermission(ref.requiredPermission)}
                      onClick={() => handleInspectRef(ref.refId, ref.previewSummary)}
                    >
                      <Eye size={13} /> {ref.label} · {ref.refId}
                    </button>
                  ))}
                </div>
                {canReadDataRef &&
                  step.dataRefs.map(
                    (ref) =>
                      hasPermission(ref.requiredPermission) &&
                      inspectedRefs[ref.refId] && (
                        <p key={ref.refId} role="status" data-testid={'data-ref-content-' + ref.refId}>
                          {inspectedRefs[ref.refId]}
                        </p>
                      ),
                  )}
                <details>
                  <summary>{EXECUTOR_LABELS[step.executorKind]} · 查看步骤详情</summary>
                  <p>
                    来源 {step.workflowSource} · v{step.workflowVersion}
                    {step.cacheHit && ' · 命中缓存'}
                    <br />
                    {step.validationResult}
                  </p>
                  {step.waitingRole && <p>等待 {step.waitingRole}</p>}
                  {step.agentDataScope && <p>数据范围 {step.agentDataScope}</p>}
                </details>
              </article>
            ))}
          </section>
        )}
        {!renderContext && activeTab === 'executions' && (
          <section data-testid="work-tab-executions">
            {latest && (
              <div className="wd-row wd-tools">
                {canViewLogs && work.latestTraceId && (
                  <button
                    className="wd-back"
                    data-testid="work-detail-open-trace-btn"
                    onClick={() => actions.onOpenTraceForWork?.(work.key, work.latestTraceId)}
                  >
                    查看调用链
                  </button>
                )}
                <button
                  className="wd-back"
                  data-testid="work-detail-open-latest-exec-btn"
                  onClick={() => actions.onOpenExecutionDetail?.(latest.id)}
                >
                  进入最新执行
                </button>
              </div>
            )}
            {!workExecutions.length ? (
              <p>暂无执行记录</p>
            ) : (
              <div className="wd-card wd-table">
                <table aria-label="执行记录">
                  <thead>
                    <tr>
                      {['执行编号', '状态', '执行器 · 节点', '耗时', '成本'].map((label) => (
                        <th key={label}>{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {workExecutions.map((exec) => (
                      <tr key={exec.id} data-testid={'work-exec-row-' + exec.code}>
                        <td>
                          <button
                            data-testid={'open-exec-' + exec.code}
                            onClick={() => actions.onOpenExecutionDetail?.(exec.id)}
                          >
                            {exec.code}
                          </button>
                        </td>
                        <td>
                          <ExecutionStatusBadge status={exec.status} />
                        </td>
                        <td title={'代表 ' + exec.actingForMemberName}>
                          {exec.agentDisplayName} · {exec.nodeHostname}
                        </td>
                        <td>{formatDurationChinese(exec.durationMs)}</td>
                        <td>
                          {exec.callMode === 'personal_subscription' ? (
                            '个人订阅'
                          ) : canViewCost && exec.costCents !== undefined ? (
                            <CostDisplay callMode={exec.callMode} costCents={exec.costCents} />
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {latest && canViewLogs && (
              <article className="wd-card">
                <strong>最新执行日志（{latest.code}）</strong>
                <pre>
                  {latest.logs.map((log) => '[' + log.timestamp + '] ' + log.message).join('\n') || '暂无执行日志'}
                </pre>
              </article>
            )}
          </section>
        )}
        {!renderContext && activeTab === 'activity' && (
          <section data-testid="work-tab-activity" className="wd-card">
            {!activity.length
              ? '暂无活动记录'
              : activity.map((event) => (
                  <div className="wd-item" key={event.id}>
                    {event.text}
                    <time dateTime={event.time}>{new Date(event.time).toLocaleString('zh-CN')}</time>
                  </div>
                ))}
          </section>
        )}
        {!renderContext && activeTab === 'review' && (
          <section data-testid="work-tab-review">
            {!work.reviewPrs.length && <p>暂无评审 PR</p>}
            {work.reviewPrs.map((pr) => (
              <details key={pr.id} className="wd-card" data-testid={'review-pr-' + pr.prNumber}>
                <summary>
                  <span className="wd-row">
                    <span>
                      <strong>PR #{pr.prNumber}</strong> · {pr.title}{' '}
                      {pr.dependsOnPrNumber && '依赖 PR #' + pr.dependsOnPrNumber}
                    </span>
                    <span className="wd-pill wd-end" data-status={pr.status}>
                      {
                        {
                          approved: '已批准',
                          merged: '已合并',
                          pending_review: '待评审',
                          merge_queued: '合并队列中',
                          auto_released: '规则放行',
                          closed: '已关闭',
                          changes_requested: '要求修改',
                        }[pr.status]
                      }
                    </span>
                  </span>
                </summary>
                <div className="wd-risk">
                  <div className="wd-row">
                    <a href={pr.prUrl} target="_blank" rel="noreferrer">
                      在 PR 中评审
                    </a>
                    风险分 {pr.riskScore} · {{ high: '高风险', medium: '中风险', low: '低风险' }[pr.riskLevel]}
                  </div>
                  {/* Separation of duties notice */}
                  <div
                    style={{
                      padding: '8px 10px',
                      borderRadius: 'var(--fasrun-radius, 3px)',
                      backgroundColor: 'var(--fasrun-color-surface)',
                      border: '1px solid var(--fasrun-color-border)',
                      fontSize: '12px',
                      color: 'var(--fasrun-color-text-secondary)',
                    }}
                  >
                    <ShieldCheck size={13} aria-hidden="true" style={{ verticalAlign: 'middle', marginRight: '6px' }} />
                    触发人 <strong>{pr.triggerMemberName}</strong> 不可单独批准 · 独立评审人（至少 1 位）：
                    <strong>{pr.independentReviewers.join('、')}</strong> · 合并审批人：
                    <strong>{pr.mergeApprover}</strong>
                  </div>

                  {/* M5 Deterministic Floor + AI Review Delta Breakdown (R-orchestration-012) */}
                  {pr.deterministicFloor !== undefined ? (
                    <div
                      data-testid={`review-risk-breakdown-${pr.prNumber}`}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 'var(--fasrun-radius, 3px)',
                        backgroundColor: 'var(--fasrun-color-surface)',
                        border: '1px solid var(--fasrun-color-border)',
                        display: 'grid',
                        gap: '6px',
                        fontSize: '12px',
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center' }}>
                        <span>
                          确定性信号下限：
                          <strong>
                            <TabularNumber value={pr.deterministicFloor} />
                          </strong>
                        </span>
                        <span>
                          AI 评审补充分（只增不减）：
                          <strong>
                            +<TabularNumber value={pr.aiReviewDelta ?? 0} />
                          </strong>
                        </span>
                        <span>
                          最终风险分：
                          <strong>
                            <TabularNumber value={pr.riskScore} />
                          </strong>
                          {pr.autoMergeRule?.maxRiskThreshold !== undefined ? (
                            <span style={{ color: 'var(--fasrun-color-text-muted)' }}>
                              {' '}
                              / 自动合并阈值 &lt; <TabularNumber value={pr.autoMergeRule.maxRiskThreshold} />
                            </span>
                          ) : null}
                        </span>
                        <span style={{ color: 'var(--fasrun-color-text-muted)' }}>
                          AI 评审意见不计为人工批准 · 严重阻断：
                          <TabularNumber value={pr.aiBlockingIssuesCount ?? 0} /> 项
                        </span>
                      </div>
                      {pr.fasfileReviewRulesApplied && pr.fasfileReviewRulesApplied.length > 0 ? (
                        <div style={{ color: 'var(--fasrun-color-text-secondary)' }}>
                          已执行 Fasfile 专门评审规则：{pr.fasfileReviewRulesApplied.join('、')}
                        </div>
                      ) : null}
                      {pr.autoMergeRule?.guardReason ? (
                        <div style={{ color: 'var(--fasrun-color-warning)', fontWeight: 600 }}>
                          强人工拦截守卫：{pr.autoMergeRule.guardReason}
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Risk signals & Auto-merge rule */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                    {pr.riskSignals.map((sig) => (
                      <span
                        key={sig.name}
                        style={{
                          fontSize: '12px',
                          padding: '3px 8px',
                          borderRadius: 'var(--fasrun-radius, 3px)',
                          backgroundColor:
                            sig.level === 'ok'
                              ? 'var(--fasrun-color-success-bg)'
                              : sig.level === 'warn'
                                ? 'var(--fasrun-color-warning-bg)'
                                : 'var(--fasrun-color-danger-bg)',
                          color:
                            sig.level === 'ok'
                              ? 'var(--fasrun-color-success)'
                              : sig.level === 'warn'
                                ? 'var(--fasrun-color-warning)'
                                : 'var(--fasrun-color-danger)',
                        }}
                      >
                        {sig.name}：{sig.value}
                      </span>
                    ))}
                    {pr.autoMergeRule ? (
                      <span style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                        放行规则：{pr.autoMergeRule.ruleName}（{pr.autoMergeRule.ruleVersion}，风险分{' '}
                        <TabularNumber value={pr.riskScore} /> ·{' '}
                        {pr.autoMergeRule.decision === 'auto_eligible' ? '允许低风险自动合并' : '需人工审批合并'}）
                      </span>
                    ) : null}
                  </div>

                  {/* External checks & Execution scope verification */}
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '8px',
                      paddingTop: '8px',
                      borderTop: '1px solid var(--fasrun-color-border)',
                      fontSize: '12px',
                    }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {pr.externalChecks.map((chk) => (
                        <span
                          key={chk.name}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '2px 7px',
                            borderRadius: 'var(--fasrun-radius, 3px)',
                            backgroundColor:
                              chk.status === 'passed'
                                ? 'var(--fasrun-color-success-bg)'
                                : chk.status === 'warn'
                                  ? 'var(--fasrun-color-warning-bg)'
                                  : chk.status === 'running'
                                    ? 'var(--fasrun-color-info-bg)'
                                    : 'var(--fasrun-color-danger-bg)',
                            color:
                              chk.status === 'passed'
                                ? 'var(--fasrun-color-success)'
                                : chk.status === 'warn'
                                  ? 'var(--fasrun-color-warning)'
                                  : chk.status === 'running'
                                    ? 'var(--fasrun-color-info)'
                                    : 'var(--fasrun-color-danger)',
                          }}
                        >
                          <span>
                            {chk.status === 'running' && <ExecutionSpinner inline />}
                            {chk.name} (
                            {chk.status === 'passed'
                              ? '通过'
                              : chk.status === 'warn'
                                ? '警告'
                                : chk.status === 'running'
                                  ? '运行中'
                                  : '失败'}
                            ){chk.summary ? ` · ${chk.summary}` : ''}
                          </span>
                          {chk.detailsUrl ? (
                            <a
                              href={chk.detailsUrl}
                              target="_blank"
                              rel="noreferrer"
                              style={{ color: 'inherit', fontWeight: 600, textDecoration: 'underline' }}
                            >
                              详情 ↗
                            </a>
                          ) : null}
                        </span>
                      ))}
                    </div>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        color: pr.executionScopeCheck.passed
                          ? 'var(--fasrun-color-success)'
                          : 'var(--fasrun-color-danger)',
                        fontWeight: 600,
                      }}
                    >
                      <CheckCircle2 size={13} aria-hidden="true" />
                      <span>执行范围核对：{pr.executionScopeCheck.summary}</span>
                    </span>
                  </div>
                </div>
              </details>
            ))}
          </section>
        )}
      </div>
      {/* Completed-Work Lightweight Feedback Card (R-insight-005.S2, TC-UI-008) */}
      {work.status === 'completed' && (actions.onSubmitWorkFeedback || work.feedback) ? (
        <Card title="工作反馈" subtitle="反馈用于团队复盘，备注不会用于产品使用分析。" testId="work-feedback-card">
          {(() => {
            const effectiveFeedback =
              work.feedback ??
              (localSubmittedFeedback && localSubmittedFeedback.workId === work.id
                ? {
                    rating: localSubmittedFeedback.rating,
                    comment: localSubmittedFeedback.comment,
                    submittedBy: work.triggerMemberName,
                    submittedAt: '刚刚',
                  }
                : null);

            if (effectiveFeedback) {
              return (
                <div
                  role="status"
                  data-testid="work-feedback-submitted-banner"
                  style={{
                    padding: '10px 12px',
                    borderRadius: 'var(--fasrun-radius, 3px)',
                    backgroundColor: 'var(--fasrun-color-success-bg)',
                    color: 'var(--fasrun-color-success)',
                    fontSize: '13px',
                    display: 'grid',
                    gap: '4px',
                  }}
                >
                  <strong>
                    已收到工作反馈：{effectiveFeedback.rating === 'satisfied' ? '满意' : '不满意'}（仅枚举评分已写入
                    product_event）
                  </strong>
                  {effectiveFeedback.comment ? <span>一句话备注：{effectiveFeedback.comment}</span> : null}
                </div>
              );
            }

            return (
              <form
                style={{ display: 'grid', gap: '10px' }}
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = feedbackComment.trim();
                  setLocalSubmittedFeedback({ workId: work.id, rating: feedbackRating, comment: trimmed });
                  actions.onSubmitWorkFeedback?.(work.id, feedbackRating, trimmed);
                }}
              >
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }} role="group" aria-label="满意度选择">
                  <Button
                    type="button"
                    variant={feedbackRating === 'satisfied' ? 'primary' : 'secondary'}
                    data-testid="work-feedback-satisfied-btn"
                    onClick={() => setFeedbackRating('satisfied')}
                  >
                    满意
                  </Button>
                  <Button
                    type="button"
                    variant={feedbackRating === 'unsatisfied' ? 'primary' : 'secondary'}
                    data-testid="work-feedback-unsatisfied-btn"
                    onClick={() => setFeedbackRating('unsatisfied')}
                  >
                    不满意
                  </Button>
                </div>

                <div style={{ display: 'grid', gap: '4px' }}>
                  <label
                    htmlFor={`work-feedback-comment-${work.id}`}
                    style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}
                  >
                    一句话补充说明（可选，最多 500 字，仅用于复盘与洞察）
                  </label>
                  <input
                    id={`work-feedback-comment-${work.id}`}
                    data-testid="work-feedback-comment-input"
                    type="text"
                    maxLength={500}
                    value={feedbackComment}
                    onChange={(e) => setFeedbackComment(e.target.value)}
                    placeholder="例如：规格评审准确，低风险自动合并节省了等待时间"
                    style={{
                      padding: '8px 10px',
                      borderRadius: 'var(--fasrun-radius, 3px)',
                      border: '1px solid var(--fasrun-color-border)',
                      backgroundColor: 'var(--fasrun-color-surface)',
                      color: 'var(--fasrun-color-text-primary)',
                      fontSize: '13px',
                    }}
                  />
                </div>

                <div>
                  <Button type="submit" variant="primary" data-testid="work-feedback-submit-btn">
                    提交轻量反馈
                  </Button>
                </div>
              </form>
            );
          })()}
        </Card>
      ) : null}
    </div>
  );
}
