// C12 Risk-Tiered Auto-Merge Rules Page: risk threshold & extra high-risk paths, observe->auto guard requiring observation records, 5 mandatory manual-approval guards, and observation revert/defect tracking + recent auto-approved list (SF-9 T009, D-4, D-8, R-orchestration-012, R-entry-010, TC-UI-009).
import { useState } from 'react';
import {
  Input,
  AlertTriangle,
  Button,
  Card,
  CheckCircle2,
  GitPullRequest,
  ShieldCheck,
  TabularNumber,
} from '@fasrun/ui';

export type MergeRuleModeView = 'observe' | 'auto' | 'disabled';

export interface MergeAutoRuleView {
  readonly id: string;
  readonly scopeLabel: string;
  readonly repositoryPattern: string;
  readonly mode: MergeRuleModeView;
  readonly maxRiskScore: number;
  readonly orgMaxThreshold: number;
  readonly extraHighRiskPaths: readonly string[];
  readonly observationCount: number;
  readonly version: string;
}

export interface MergeRiskAssessmentView {
  readonly workId?: string;
  readonly id: string;
  readonly prNumber: number;
  readonly repository: string;
  readonly autonomyLevel: 'L1' | 'L2' | 'L3';
  readonly title: string;
  readonly deterministicFloor: number;
  readonly aiDelta: number;
  readonly finalScore: number;
  readonly decision: 'auto_approved' | 'observed_candidate' | 'manual_required' | 'blocked_by_ai';
  readonly ruleLabel: string;
  readonly guardTriggered?: string;
  readonly reverted: boolean;
  readonly defectCount: number;
  readonly assessedAt: string;
}

export interface AdminMergeRulesPageProps {
  readonly onNavigate?: (path: string) => void;
  readonly readOnly?: boolean;
  readonly orgName?: string;
  readonly currentActorName?: string;
  readonly initialRules?: readonly MergeAutoRuleView[];
  readonly initialAssessments?: readonly MergeRiskAssessmentView[];
  readonly onAuditNotice?: (message: string) => void;
}

export const XINGHE_MERGE_AUTO_RULES: readonly MergeAutoRuleView[] = [
  {
    id: 'mar_01J0XINGHE0000000000000001',
    scopeLabel: '业务研发组 · L3 低风险合并规则',
    repositoryPattern: 'xinghe/billing-service',
    mode: 'auto',
    maxRiskScore: 30,
    orgMaxThreshold: 35,
    extraHighRiskPaths: ['src/settlement/**', 'migrations/**'],
    observationCount: 14,
    version: 'v2.1',
  },
  {
    id: 'mar_01J0XINGHE0000000000000002',
    scopeLabel: '业务研发组 · 订单核心观察规则',
    repositoryPattern: 'xinghe/order-core',
    mode: 'observe',
    maxRiskScore: 25,
    orgMaxThreshold: 35,
    extraHighRiskPaths: ['src/refund/**', 'src/ledger/**'],
    observationCount: 6,
    version: 'v1.4',
  },
  {
    id: 'mar_01J0XINGHE0000000000000003',
    scopeLabel: '基础设施组 · 新仓库观察规则（无观察记录）',
    repositoryPattern: 'xinghe/deploy-charts',
    mode: 'observe',
    maxRiskScore: 20,
    orgMaxThreshold: 35,
    extraHighRiskPaths: ['charts/prod/**'],
    observationCount: 0,
    version: 'v1.0',
  },
];

export const XINGHE_MERGE_ASSESSMENTS: readonly MergeRiskAssessmentView[] = [
  {
    id: 'mra_01J0XINGHE0000000000000001',
    prNumber: 204,
    repository: 'xinghe/billing-service',
    autonomyLevel: 'L3',
    title: 'feat(billing-service): 增加多币种税率舍入配置与单测',
    deterministicFloor: 14,
    aiDelta: 4,
    finalScore: 18,
    decision: 'auto_approved',
    ruleLabel: 'L3 低风险自动合并规则 v2.1',
    reverted: false,
    defectCount: 0,
    assessedAt: '2026-12-13 11:18',
  },
  {
    id: 'mra_01J0XINGHE0000000000000002',
    prNumber: 215,
    repository: 'xinghe/order-core',
    autonomyLevel: 'L2',
    title: 'feat(order-core): 引入退款回调幂等补偿表结构与状态契约',
    deterministicFloor: 18,
    aiDelta: 4,
    finalScore: 22,
    decision: 'observed_candidate',
    ruleLabel: '订单核心观察规则 v1.4',
    reverted: false,
    defectCount: 0,
    assessedAt: '2026-12-15 09:40',
  },
  {
    id: 'mra_01J0XINGHE0000000000000003',
    prNumber: 216,
    repository: 'xinghe/order-core',
    autonomyLevel: 'L3',
    title: 'feat(order-core): 实现部分退款回调重试与对账补偿状态机',
    deterministicFloor: 52,
    aiDelta: 9,
    finalScore: 61,
    decision: 'manual_required',
    ruleLabel: '强制人工拦截守卫',
    guardTriggered: '命中高风险路径 src/refund/*',
    reverted: false,
    defectCount: 0,
    assessedAt: '2026-12-15 10:12',
  },
  {
    id: 'mra_01J0XINGHE0000000000000004',
    prNumber: 219,
    repository: 'xinghe/billing-service',
    autonomyLevel: 'L3',
    title: 'ci: 调整 GitHub Actions 缓存策略',
    deterministicFloor: 12,
    aiDelta: 0,
    finalScore: 12,
    decision: 'manual_required',
    ruleLabel: '五类强人工拦截守卫',
    guardTriggered: '修改 CI 配置路径 (.github/workflows/) 强制人工审批',
    reverted: false,
    defectCount: 0,
    assessedAt: '2026-12-15 10:55',
  },
];

const DECISION_BADGE = {
  auto_approved: {
    text: '已按规则自动放行',
    bg: 'var(--fasrun-color-success-bg)',
    color: 'var(--fasrun-color-success)',
  },
  observed_candidate: {
    text: '观察命中候选（未合并）',
    bg: 'var(--fasrun-color-info-bg)',
    color: 'var(--fasrun-color-info)',
  },
  manual_required: {
    text: '强制人工审批',
    bg: 'var(--fasrun-color-warning-bg)',
    color: 'var(--fasrun-color-warning)',
  },
  blocked_by_ai: {
    text: 'AI 严重阻断（走续修）',
    bg: 'var(--fasrun-color-danger-bg)',
    color: 'var(--fasrun-color-danger)',
  },
} as const;

export function AdminMergeRulesPage({
  readOnly = false,
  orgName = '星河科技',
  currentActorName = '陈明远',
  initialRules = XINGHE_MERGE_AUTO_RULES,
  initialAssessments = XINGHE_MERGE_ASSESSMENTS,
  onNavigate,
  onAuditNotice,
}: AdminMergeRulesPageProps) {
  const [rules, setRules] = useState<readonly MergeAutoRuleView[]>(() => [...initialRules]);
  const assessments = initialAssessments;
  const [extraPathInput, setExtraPathInput] = useState('');
  const [banner, setBanner] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  const notify = (kind: 'info' | 'error', text: string) => {
    setBanner({ kind, text });
    if (kind === 'info') onAuditNotice?.(text);
  };

  const handleModeSwitch = (rule: MergeAutoRuleView, nextMode: MergeRuleModeView) => {
    if (nextMode === 'auto' && rule.observationCount === 0) {
      notify(
        'error',
        `切换受阻（422 orchestration.merge_rule_observation_required）：规则「${rule.scopeLabel}」尚无已完成评估的观察记录，必须先在观察模式下积累验证记录后方可切换自动。`,
      );
      return;
    }
    setRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, mode: nextMode } : r)));
    notify(
      'info',
      `已将规则「${rule.scopeLabel}」切换至「${nextMode === 'auto' ? '自动合并' : nextMode === 'observe' ? '观察模式' : '已禁用'}」（操作人：${currentActorName}，已记审计）。`,
    );
  };

  const handleAddHighRiskPath = (ruleId: string) => {
    const trimmed = extraPathInput.trim();
    if (!trimmed) return;
    setRules((prev) =>
      prev.map((r) =>
        r.id === ruleId && !r.extraHighRiskPaths.includes(trimmed)
          ? { ...r, extraHighRiskPaths: [...r.extraHighRiskPaths, trimmed] }
          : r,
      ),
    );
    setExtraPathInput('');
    notify('info', `已追加高风险拦截路径「${trimmed}」（团队规则只能更严格，已记审计）。`);
  };

  return (
    <div data-testid="page-admin-merge-rules" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
      <header style={{ display: 'grid', gap: '4px' }}>
        <h1
          style={{
            margin: 0,
            fontSize: '20px',
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <GitPullRequest size={20} aria-hidden="true" />
          <span>风险分级合并</span>
        </h1>
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
          管理 {orgName} 的风险分级自动合并规则（确定性下限不可被 AI 调低，AI 评审意见永不计为人工批准）与观察可靠性追踪
        </p>
      </header>

      {banner ? (
        <div
          role={banner.kind === 'error' ? 'alert' : 'status'}
          data-testid="c12-status-banner"
          style={{
            padding: '10px 14px',
            borderRadius: 'var(--fasrun-radius, 3px)',
            border: '1px solid var(--fasrun-color-border)',
            backgroundColor: banner.kind === 'error' ? 'var(--fasrun-color-danger-bg)' : 'var(--fasrun-color-info-bg)',
            color: banner.kind === 'error' ? 'var(--fasrun-color-danger)' : 'var(--fasrun-color-info)',
            fontSize: '13px',
          }}
        >
          {banner.text}
        </div>
      ) : null}

      {/* Mandatory 5 Human-Approval Guards Notice */}
      <Card title="五类强制人工审批不变式（不可被规则绕过）" testId="c12-mandatory-guards-card">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', fontSize: '12px' }}>
          {[
            '① 所有规格 PR',
            '② 修改 CI 配置路径 (.github/workflows/*)',
            '③ 向上游提交的 fork PR',
            '④ 命中 Fasfile 或团队追加的高风险路径',
            '⑤ 多仓库 PR 组任一 PR 未达标时整组拦截',
          ].map((guard) => (
            <span
              key={guard}
              style={{
                padding: '4px 10px',
                borderRadius: 'var(--fasrun-radius-full)',
                backgroundColor: 'var(--fasrun-color-warning-bg)',
                color: 'var(--fasrun-color-warning)',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <ShieldCheck size={13} aria-hidden="true" />
              <span>{guard}</span>
            </span>
          ))}
        </div>
      </Card>

      {/* Merge Auto Rules Maintenance */}
      <Card
        title={`风险分级合并规则（${rules.length}）`}
        subtitle="团队阈值不得高于组织上限，切换自动模式前须具备已验证观察记录"
        testId="c12-rules-list"
      >
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '12px' }}>
          {rules.map((rule) => (
            <li
              key={rule.id}
              data-testid={`c12-rule-row-${rule.id}`}
              style={{
                padding: '14px',
                borderRadius: 'var(--fasrun-radius, 3px)',
                border: '1px solid var(--fasrun-color-border)',
                backgroundColor: 'var(--fasrun-color-surface-elevated)',
                display: 'grid',
                gap: '10px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '14px' }}>{rule.scopeLabel}</strong>
                  <TabularNumber value={rule.version} />
                  <span style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}>
                    仓库：{rule.repositoryPattern}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {(['observe', 'auto', 'disabled'] as const).map((m) => (
                    <Button
                      key={m}
                      variant={rule.mode === m ? (m === 'disabled' ? 'danger' : 'primary') : 'secondary'}
                      style={m === 'disabled' && rule.mode !== m ? { color: 'var(--fasrun-color-danger)' } : undefined}
                      data-testid={`c12-rule-${rule.id}-mode-${m}`}
                      disabled={readOnly}
                      onClick={() => handleModeSwitch(rule, m)}
                    >
                      {m === 'observe' ? '观察模式' : m === 'auto' ? '自动模式' : '禁用'}
                    </Button>
                  ))}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  gap: '16px',
                  flexWrap: 'wrap',
                  fontSize: '12px',
                  color: 'var(--fasrun-color-text-secondary)',
                }}
              >
                <span>
                  自动放行阈值：
                  <strong>
                    &lt; <TabularNumber value={rule.maxRiskScore} />
                  </strong>
                  （组织上限 ≤ <TabularNumber value={rule.orgMaxThreshold} />）
                </span>
                <span>
                  已累计观察记录：
                  <strong>
                    <TabularNumber value={rule.observationCount} />
                  </strong>{' '}
                  条
                </span>
                <span>
                  追加高风险路径：<code>{rule.extraHighRiskPaths.join(', ')}</code>
                </span>
              </div>

              {rule.id === rules[0]?.id ? (
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <label htmlFor="c12-extra-path-input" style={{ fontSize: '12px', fontWeight: 600 }}>
                    追加高风险路径：
                  </label>
                  <Input
                    id="c12-extra-path-input"
                    data-testid="c12-extra-path-input"
                    type="text"
                    value={extraPathInput}
                    onChange={(e) => setExtraPathInput(e.target.value)}
                    placeholder="例如：src/billing/tax/**"
                  />
                  <Button
                    variant="secondary"
                    data-testid="c12-add-path-btn"
                    disabled={readOnly}
                    onClick={() => handleAddHighRiskPath(rule.id)}
                  >
                    追加路径
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>

      {/* Recent Assessments, Auto-Approvals & Observation Revert/Defect Tracking */}
      <Card
        title="最近风险评估、自动放行与观察可靠性追踪"
        subtitle="追踪历史观察命中与自动放行 PR 的后续回退与关联缺陷数，确保放行决策可追溯"
        testId="c12-assessments-table"
      >
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--fasrun-color-border)', textAlign: 'left' }}>
                <th style={{ padding: '8px 10px' }}>PR</th>
                <th style={{ padding: '8px 10px' }}>仓库 / 自主等级</th>
                <th style={{ padding: '8px 10px' }}>风险分（下限 + AI）</th>
                <th style={{ padding: '8px 10px' }}>决策与规则</th>
                <th style={{ padding: '8px 10px' }}>回退 / 关联缺陷</th>
              </tr>
            </thead>
            <tbody>
              {assessments.map((a) => {
                const badge = DECISION_BADGE[a.decision];
                return (
                  <tr
                    key={a.id}
                    data-testid={`c12-assessment-row-${a.prNumber}`}
                    style={{ borderBottom: '1px solid var(--fasrun-color-border)' }}
                  >
                    <td style={{ padding: '8px 10px' }}>
                      {a.workId && onNavigate ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            onNavigate(
                              '/works/detail?' + new URLSearchParams({ work: a.workId!, tab: 'review' }).toString(),
                            )
                          }
                        >
                          #{a.prNumber} ↗
                        </Button>
                      ) : (
                        <TabularNumber value={`#${a.prNumber}`} />
                      )}
                      <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>{a.title}</div>
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      {a.repository} · <strong>{a.autonomyLevel}</strong>
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      <strong>
                        <TabularNumber value={a.finalScore} />
                      </strong>{' '}
                      <span style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                        (<TabularNumber value={a.deterministicFloor} /> + <TabularNumber value={a.aiDelta} />)
                      </span>
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: 'var(--fasrun-radius-full)',
                          backgroundColor: badge.bg,
                          color: badge.color,
                        }}
                      >
                        {badge.text}
                      </span>
                      <div style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)', marginTop: '3px' }}>
                        {a.guardTriggered ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <AlertTriangle size={12} aria-hidden="true" />
                            {a.guardTriggered}
                          </span>
                        ) : (
                          a.ruleLabel
                        )}
                      </div>
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          color:
                            a.reverted || a.defectCount > 0
                              ? 'var(--fasrun-color-danger)'
                              : 'var(--fasrun-color-success)',
                          fontSize: '12px',
                          fontWeight: 600,
                        }}
                      >
                        <CheckCircle2 size={13} aria-hidden="true" />
                        <span>
                          {a.reverted ? '已回退' : '0 回退'} · <TabularNumber value={a.defectCount} /> 缺陷
                        </span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
