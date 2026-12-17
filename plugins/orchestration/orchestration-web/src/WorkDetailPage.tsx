// B4 Four-Tab Work Detail: 规格 / 计划(控制流DAG+数据引用审计) / 执行 / 评审(PR链与风险信号) (SF-7 T009, D-8, 1.6 Figma 工作详情, TC-UI-003).
import { useState } from 'react';
import {
  Activity,
  Button,
  Card,
  CheckCircle2,
  CostDisplay,
  ExecutionStatusBadge,
  Eye,
  FileText,
  formatDurationChinese,
  GitPullRequest,
  ShieldCheck,
  TabBar,
  TabularNumber,
  WorkStatusBadge,
} from '@fasrun/ui';
import type {
  DetailedWorkModel,
  ExecutionDetailModel,
  OrchestrationActions,
  OrchestrationStateSnapshot,
} from './types.js';

export type WorkDetailTabKey = 'spec' | 'plan' | 'executions' | 'review';

export interface WorkDetailPageProps {
  readonly state: OrchestrationStateSnapshot;
  readonly actions: OrchestrationActions;
  readonly workId?: string | null;
  readonly initialTab?: WorkDetailTabKey;
  readonly canReadDataRef?: boolean;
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
  canReadDataRef = true,
  onBackToList,
}: WorkDetailPageProps) {
  const [activeTab, setActiveTab] = useState<WorkDetailTabKey>(initialTab);
  const [inspectedRefs, setInspectedRefs] = useState<Record<string, string>>({});
  const [feedbackRating, setFeedbackRating] = useState<'satisfied' | 'unsatisfied'>('satisfied');
  const [feedbackComment, setFeedbackComment] = useState('');
  const [localSubmittedFeedback, setLocalSubmittedFeedback] = useState<{
    readonly workId: string;
    readonly rating: 'satisfied' | 'unsatisfied';
    readonly comment: string;
  } | null>(null);

  const work: DetailedWorkModel | undefined = state.works.find((w) => w.id === workId) ?? state.works[0];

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
    actions.onAuditDataRefRead(work.id, refId);
    setInspectedRefs((prev) => ({
      ...prev,
      [refId]: `${summary}（已按权限校验并写入数据引用访问审计）`,
    }));
  };

  return (
    <div
      data-testid="page-work-detail"
      style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 'var(--fasrun-space-4)', minWidth: 0 }}
    >
      <header style={{ display: 'grid', gap: '8px' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' }}>
            <Button variant="ghost" onClick={onBackToList}>
              ← 返回工作列表
            </Button>
            <TabularNumber value={work.key} />
            <WorkStatusBadge status={work.status} showPrimaryAction />
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <Button
              variant="secondary"
              data-testid="work-detail-open-trace-btn"
              onClick={() => actions.onOpenTraceForWork(work.key, work.latestTraceId)}
            >
              下钻调用链路（C2）
            </Button>
            <Button
              variant="primary"
              data-testid="work-detail-open-latest-exec-btn"
              onClick={() => actions.onOpenExecutionDetail(work.latestExecutionId)}
            >
              进入最新执行（B5）
            </Button>
          </div>
        </div>

        <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 700, color: 'var(--fasrun-color-text-primary)' }}>
          {work.key} · {work.title}
        </h1>
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
          {work.teamName} · {work.repository} · 来源 {work.sourceChannel} · 触发人 {work.triggerMemberName} · 自主等级{' '}
          {work.autonomyLevel} · 累计耗时 {formatDurationChinese(work.activeDurationMs)}
        </p>
      </header>

      <TabBar
        label="工作详情四标签"
        activeKey={activeTab}
        onSelect={(key) => setActiveTab(key as WorkDetailTabKey)}
        tabs={[
          { key: 'spec', label: '规格', badgeCount: work.specPrs.length },
          { key: 'plan', label: '计划', badgeCount: work.planSteps.length },
          { key: 'executions', label: '执行', badgeCount: workExecutions.length },
          { key: 'review', label: '评审', badgeCount: work.reviewPrs.length },
        ]}
      />

      {/* Tab 1: 规格 */}
      {activeTab === 'spec' ? (
        <section data-testid="work-tab-spec" style={{ display: 'grid', gap: 'var(--fasrun-space-3)' }}>
          <Card title="规格层 PR 链" subtitle="确认状态由代码仓规格 PR 评审结果实时同步，主操作为「在 PR 中评审」">
            {work.specPrs.length === 0 ? (
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>暂无规格 PR 记录。</p>
            ) : (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '10px' }}>
                {work.specPrs.map((pr) => {
                  const statusStyle = CONFIRM_LABELS[pr.confirmationStatus];
                  return (
                    <li
                      key={pr.id}
                      data-testid={`spec-pr-${pr.prNumber}`}
                      style={{
                        padding: '12px',
                        borderRadius: 'var(--fasrun-radius-md)',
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
                          <FileText size={14} aria-hidden="true" />
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: 600,
                              padding: '2px 7px',
                              borderRadius: 'var(--fasrun-radius-full)',
                              backgroundColor: 'var(--fasrun-color-info-bg)',
                              color: 'var(--fasrun-color-info)',
                            }}
                          >
                            {pr.layerLabel}
                          </span>
                          <TabularNumber value={`PR #${pr.prNumber}`} />
                          <strong style={{ fontSize: '14px' }}>{pr.title}</strong>
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                          评审人：{pr.reviewers.join('、')} · 同步时间：{pr.syncedFromPrAt}
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                        <span
                          style={{
                            fontSize: '12px',
                            fontWeight: 600,
                            padding: '3px 9px',
                            borderRadius: 'var(--fasrun-radius-full)',
                            backgroundColor: statusStyle.bg,
                            color: statusStyle.color,
                          }}
                        >
                          {statusStyle.text}
                        </span>
                        <a
                          href={pr.prUrl}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            padding: '6px 12px',
                            borderRadius: 'var(--fasrun-radius-md)',
                            backgroundColor: 'var(--fasrun-color-accent)',
                            color: 'var(--fasrun-color-accent-contrast)',
                            textDecoration: 'none',
                            fontSize: '12px',
                            fontWeight: 600,
                          }}
                        >
                          <GitPullRequest size={13} aria-hidden="true" />
                          <span>在 PR 中评审</span>
                        </a>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </section>
      ) : null}

      {/* Tab 2: 计划（控制流 DAG + 数据引用权限审计） */}
      {activeTab === 'plan' ? (
        <section data-testid="work-tab-plan" style={{ display: 'grid', gap: 'var(--fasrun-space-3)' }}>
          <Card
            title="控制流计划（DAG 步骤与数据引用边界）"
            subtitle="步骤之间仅传递数据引用，查看引用内容需经权限校验并记入审计"
          >
            {work.planSteps.length === 0 ? (
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
                规格评审通过后自动生成控制流步骤计划。
              </p>
            ) : (
              <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '12px' }}>
                {work.planSteps.map((step) => (
                  <li
                    key={step.stepId}
                    data-testid={`plan-step-${step.stepId}`}
                    style={{
                      padding: '14px',
                      borderRadius: 'var(--fasrun-radius-md)',
                      border: '1px solid var(--fasrun-color-border)',
                      backgroundColor: 'var(--fasrun-color-surface-elevated)',
                      display: 'grid',
                      gap: '8px',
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
                        <strong style={{ fontSize: '14px' }}>{step.name}</strong>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 600,
                            padding: '2px 7px',
                            borderRadius: 'var(--fasrun-radius-full)',
                            backgroundColor: 'var(--fasrun-color-info-bg)',
                            color: 'var(--fasrun-color-info)',
                          }}
                        >
                          {EXECUTOR_LABELS[step.executorKind]}
                        </span>
                        {step.cacheHit ? (
                          <span
                            style={{
                              fontSize: '11px',
                              padding: '2px 7px',
                              borderRadius: 'var(--fasrun-radius-full)',
                              backgroundColor: 'var(--fasrun-color-success-bg)',
                              color: 'var(--fasrun-color-success)',
                            }}
                          >
                            命中缓存
                          </span>
                        ) : null}
                      </div>
                      <span style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                        来源：{step.workflowSource}（v{step.workflowVersion}）
                      </span>
                    </div>

                    <div
                      style={{
                        fontSize: '12px',
                        color: 'var(--fasrun-color-text-secondary)',
                        display: 'grid',
                        gap: '3px',
                      }}
                    >
                      <div>
                        依赖前置：{step.dependsOn.length > 0 ? step.dependsOn.join(' → ') : '起始节点（无前置依赖）'}
                      </div>
                      {step.waitingRole ? <div>人工关卡等待角色：{step.waitingRole}</div> : null}
                      {step.agentDataScope ? <div>Agent 数据范围：{step.agentDataScope}</div> : null}
                      <div>校验结果：{step.validationResult}</div>
                    </div>

                    {step.dataRefs.length > 0 ? (
                      <div
                        style={{
                          display: 'grid',
                          gap: '6px',
                          paddingTop: '6px',
                          borderTop: '1px solid var(--fasrun-color-border)',
                        }}
                      >
                        <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--fasrun-color-text-muted)' }}>
                          数据引用（默认仅展示引用标识，展开内容写入审计）
                        </div>
                        {step.dataRefs.map((ref) => {
                          const inspected = inspectedRefs[ref.refId];
                          return (
                            <div
                              key={ref.refId}
                              style={{
                                display: 'grid',
                                gap: '6px',
                                padding: '8px 10px',
                                borderRadius: 'var(--fasrun-radius-sm)',
                                backgroundColor: 'var(--fasrun-color-surface)',
                                border: '1px solid var(--fasrun-color-border)',
                              }}
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  gap: '8px',
                                  flexWrap: 'wrap',
                                }}
                              >
                                <span style={{ fontSize: '12px' }}>
                                  <TabularNumber value={ref.refId} /> · {ref.label}
                                </span>
                                <Button
                                  variant="secondary"
                                  data-testid={`inspect-data-ref-${ref.refId}`}
                                  disabled={!canReadDataRef}
                                  onClick={() => handleInspectRef(ref.refId, ref.previewSummary)}
                                >
                                  <Eye size={13} aria-hidden="true" />
                                  <span>{canReadDataRef ? '查看引用内容（记入审计）' : '无权限查看引用'}</span>
                                </Button>
                              </div>
                              {inspected ? (
                                <div
                                  role="status"
                                  data-testid={`data-ref-content-${ref.refId}`}
                                  style={{
                                    fontSize: '12px',
                                    padding: '6px 8px',
                                    borderRadius: 'var(--fasrun-radius-sm)',
                                    backgroundColor: 'var(--fasrun-color-info-bg)',
                                    color: 'var(--fasrun-color-info)',
                                  }}
                                >
                                  {inspected}
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </section>
      ) : null}

      {/* Tab 3: 执行 */}
      {activeTab === 'executions' ? (
        <section data-testid="work-tab-executions" style={{ display: 'grid', gap: 'var(--fasrun-space-3)' }}>
          <Card title={`执行记录（${workExecutions.length}）`} subtitle="执行状态为第二层状态；个人订阅不显示金额">
            {workExecutions.length === 0 ? (
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>暂无执行记录。</p>
            ) : (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '10px' }}>
                {workExecutions.map((exec) => (
                  <li
                    key={exec.id}
                    data-testid={`work-exec-row-${exec.code}`}
                    style={{
                      padding: '12px',
                      borderRadius: 'var(--fasrun-radius-md)',
                      border: '1px solid var(--fasrun-color-border)',
                      backgroundColor: 'var(--fasrun-color-surface-elevated)',
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '10px',
                    }}
                  >
                    <div style={{ display: 'grid', gap: '4px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <Activity size={14} aria-hidden="true" />
                        <TabularNumber value={exec.code} />
                        <ExecutionStatusBadge status={exec.status} />
                        <span style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}>
                          {exec.agentDisplayName} · 代表 {exec.actingForMemberName} · {exec.nodeHostname}
                        </span>
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '12px',
                          flexWrap: 'wrap',
                          fontSize: '12px',
                          color: 'var(--fasrun-color-text-muted)',
                        }}
                      >
                        <span>耗时：{formatDurationChinese(exec.durationMs)}</span>
                        <CostDisplay
                          callMode={exec.callMode}
                          {...(exec.costCents !== undefined ? { costCents: exec.costCents } : {})}
                        />
                      </div>
                    </div>
                    <Button
                      variant="primary"
                      data-testid={`open-exec-${exec.code}`}
                      onClick={() => actions.onOpenExecutionDetail(exec.id)}
                    >
                      查看执行详情
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>
      ) : null}

      {/* Tab 4: 评审（按依赖顺序排列的 PR 链 + 职责分离 + 风险分与范围核对） */}
      {activeTab === 'review' ? (
        <section data-testid="work-tab-review" style={{ display: 'grid', gap: 'var(--fasrun-space-3)' }}>
          <Card
            title="评审与合并（按依赖顺序排列的 PR 链）"
            subtitle="遵循职责分离：触发人不可单独批准自己的 PR，需至少 1 位独立评审人与明确合并审批人"
          >
            {work.reviewPrs.length === 0 ? (
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
                执行完成并提交代码 PR 后将在此展示依赖链、风险信号与范围核对结果。
              </p>
            ) : (
              <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '14px' }}>
                {work.reviewPrs.map((pr) => (
                  <li
                    key={pr.id}
                    data-testid={`review-pr-${pr.prNumber}`}
                    style={{
                      padding: '14px',
                      borderRadius: 'var(--fasrun-radius-md)',
                      border: '1px solid var(--fasrun-color-border)',
                      backgroundColor: 'var(--fasrun-color-surface-elevated)',
                      display: 'grid',
                      gap: '10px',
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
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: 'var(--fasrun-radius-full)',
                            backgroundColor: 'var(--fasrun-color-accent)',
                            color: 'var(--fasrun-color-accent-contrast)',
                          }}
                        >
                          顺序 #{pr.order}
                        </span>
                        <TabularNumber value={`PR #${pr.prNumber}`} />
                        <strong style={{ fontSize: '14px' }}>{pr.title}</strong>
                        {pr.dependsOnPrNumber ? (
                          <span style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>
                            （依赖 PR #{pr.dependsOnPrNumber}）
                          </span>
                        ) : null}
                      </div>

                      <span
                        style={{
                          fontSize: '12px',
                          fontWeight: 700,
                          padding: '3px 9px',
                          borderRadius: 'var(--fasrun-radius-full)',
                          backgroundColor:
                            pr.riskLevel === 'low'
                              ? 'var(--fasrun-color-success-bg)'
                              : pr.riskLevel === 'medium'
                                ? 'var(--fasrun-color-warning-bg)'
                                : 'var(--fasrun-color-danger-bg)',
                          color:
                            pr.riskLevel === 'low'
                              ? 'var(--fasrun-color-success)'
                              : pr.riskLevel === 'medium'
                                ? 'var(--fasrun-color-warning)'
                                : 'var(--fasrun-color-danger)',
                        }}
                      >
                        风险分 <TabularNumber value={pr.riskScore} />
                      </span>
                    </div>

                    {/* Separation of duties notice */}
                    <div
                      style={{
                        padding: '8px 10px',
                        borderRadius: 'var(--fasrun-radius-sm)',
                        backgroundColor: 'var(--fasrun-color-surface)',
                        border: '1px solid var(--fasrun-color-border)',
                        fontSize: '12px',
                        color: 'var(--fasrun-color-text-secondary)',
                      }}
                    >
                      <ShieldCheck
                        size={13}
                        aria-hidden="true"
                        style={{ verticalAlign: 'middle', marginRight: '6px' }}
                      />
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
                          borderRadius: 'var(--fasrun-radius-sm)',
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
                            borderRadius: 'var(--fasrun-radius-sm)',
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
                              borderRadius: 'var(--fasrun-radius-sm)',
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
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </section>
      ) : null}

      {/* Completed-Work Lightweight Feedback Card (R-insight-005.S2, TC-UI-008) */}
      {work.status === 'completed' ? (
        <Card
          title="轻量工作反馈"
          subtitle="仅用于团队洞察汇总与归档复盘，备注文本绝不进入产品遥测事件（product_event）"
          testId="work-feedback-card"
        >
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
                    borderRadius: 'var(--fasrun-radius-sm)',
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
                      borderRadius: 'var(--fasrun-radius-sm)',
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
