import { Input, Select } from '@fasrun/ui';
// C6 Budgets & Costs Page: Hierarchical budgets, warn_only/hard_limit, parent>=child validation, personal subscription zero-money display (SF-8 T011, D-9, R-governance-001, TC-UI-006).
import { useState, type FormEvent } from 'react';
import type { BudgetMode, BudgetScopeType } from '@fasrun/plugin-governance-common';
import {
  AlertTriangle,
  Button,
  Card,
  CheckCircle2,
  CostDisplay,
  formatCostDisplay,
  Layers,
  ShieldCheck,
  SlidersHorizontal,
  TabularNumber,
} from '@fasrun/ui';
import type { BudgetPolicyView } from './types.js';
import { XINGHE_BUDGET_POLICIES } from './xinghe-governance-data.js';

export interface AdminBudgetsPageProps {
  readonly onOpenCostDetails?: () => void;
  readonly policies?: readonly BudgetPolicyView[];
  readonly readOnlyReason?: string;
  readonly canManageBudgets?: boolean;
  readonly onUpdatePolicy?: (
    policyId: string,
    patch: { readonly monthlyLimitUsd: number; readonly mode: BudgetMode },
  ) => void;
}

const SCOPE_LABELS: Readonly<Record<BudgetScopeType, string>> = {
  organization: '组织级',
  team: '团队级',
  project: '项目级',
  member: '成员级',
};

const MODE_LABELS: Readonly<Record<BudgetMode, string>> = {
  warn_only: '仅告警（不阻断）',
  hard_limit: '强制上限（超限自动降级/需放行）',
};

function formatUsd(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

export function AdminBudgetsPage({
  onOpenCostDetails,
  policies: initialPolicies,
  readOnlyReason,
  canManageBudgets = true,
  onUpdatePolicy,
}: AdminBudgetsPageProps) {
  const [localPolicies, setLocalPolicies] = useState<readonly BudgetPolicyView[]>(
    initialPolicies ?? XINGHE_BUDGET_POLICIES,
  );
  const policies = initialPolicies ?? localPolicies;

  const [editingId, setEditingId] = useState<string | null>(null);
  const [limitDraft, setLimitDraft] = useState<string>('');
  const [modeDraft, setModeDraft] = useState<BudgetMode>('warn_only');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  const orgPolicy = policies.find((p) => p.scopeType === 'organization') ?? policies[0];
  const totalTeamApiSpendUsd = orgPolicy?.teamApiSpendUsd ?? 0;
  const totalTeamApiCalls = orgPolicy?.teamApiCallCount ?? 0;
  const totalPersonalCalls = orgPolicy?.personalSubscriptionCallCount ?? 0;
  const totalPersonalTokens = orgPolicy?.personalSubscriptionTokens ?? 0;

  const beginEdit = (policy: BudgetPolicyView) => {
    setEditingId(policy.id);
    setLimitDraft(String(policy.monthlyLimitUsd));
    setModeDraft(policy.mode);
    setValidationError(null);
    setSavedMessage(null);
  };

  const handleSaveEdit = (event: FormEvent, policy: BudgetPolicyView) => {
    event.preventDefault();
    const parsed = Number(limitDraft);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setValidationError('月度预算上限必须为大于 0 的有效美元数值。');
      return;
    }

    // Strict hierarchical rule: child limit MUST NOT exceed parent limit (R-governance-001.S1)
    if (policy.parentPolicyId) {
      const parent = policies.find((p) => p.id === policy.parentPolicyId);
      if (parent && parsed > parent.monthlyLimitUsd) {
        setValidationError(
          `分层预算校验拦截：${policy.scopeLabel} 上限（${formatUsd(parsed)}）不可高于上级「${parent.scopeLabel}」上限（${formatUsd(parent.monthlyLimitUsd)}）。`,
        );
        return;
      }
    }

    // Also check children if lowering a parent
    const maxChild = policies
      .filter((p) => p.parentPolicyId === policy.id)
      .reduce((max, child) => Math.max(max, child.monthlyLimitUsd), 0);
    if (maxChild > 0 && parsed < maxChild) {
      setValidationError(
        `分层预算校验拦截：上级上限（${formatUsd(parsed)}）不可低于已设置的下级预算上限（${formatUsd(maxChild)}）。`,
      );
      return;
    }

    setValidationError(null);
    if (!initialPolicies) {
      setLocalPolicies((prev) =>
        prev.map((p) => (p.id === policy.id ? { ...p, monthlyLimitUsd: parsed, mode: modeDraft } : p)),
      );
    }
    onUpdatePolicy?.(policy.id, { monthlyLimitUsd: parsed, mode: modeDraft });
    setSavedMessage(`已更新「${policy.scopeLabel}」月度预算为 ${formatUsd(parsed)}（${MODE_LABELS[modeDraft]}）。`);
    setEditingId(null);
  };

  return (
    <div data-testid="page-admin-budgets" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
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
            <SlidersHorizontal size={20} aria-hidden="true" />
            <span>预算与成本</span>
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
            治理视角：配置组织、团队与项目的分层预算红线、自动降级与超限放行策略。个人订阅独立统计，不计入金额。
          </p>
        </div>
        {onOpenCostDetails && (
          <Button variant="ghost" onClick={onOpenCostDetails}>
            前往工作台查看实时消耗明细 →
          </Button>
        )}
        {!canManageBudgets ? (
          <span
            data-testid="c6-readonly-badge"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '5px 10px',
              borderRadius: 'var(--fasrun-radius-full)',
              border: '1px solid var(--fasrun-color-border)',
              backgroundColor: 'var(--fasrun-color-surface-elevated)',
              fontSize: '12px',
              color: 'var(--fasrun-color-text-secondary)',
            }}
          >
            <ShieldCheck size={14} aria-hidden="true" />
            <span>{readOnlyReason ?? '当前角色仅具成本查看权限（修改限额需预算管理员）'}</span>
          </span>
        ) : null}
      </header>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: 'var(--fasrun-space-3)',
        }}
      >
        <Card title="本月团队 API 已消耗" subtitle="来自 TokenHub 真实调用对账">
          <div data-testid="c6-team-api-spend" style={{ fontSize: '24px', fontWeight: 700 }}>
            <TabularNumber
              value={
                formatCostDisplay({
                  callMode: 'team_api',
                  costCents: Math.round(totalTeamApiSpendUsd * 100),
                  currencySymbol: '$',
                }).displayText
              }
            />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', marginTop: '4px' }}>
            组织月度上限 {orgPolicy ? formatUsd(orgPolicy.monthlyLimitUsd) : '$0.00'} · 调用{' '}
            <TabularNumber value={totalTeamApiCalls} /> 次
          </div>
        </Card>

        <Card title="个人订阅调用统计" subtitle="独立计量，绝不折算或展示任何金额" testId="c6-personal-sub-card">
          <div style={{ fontSize: '15px', fontWeight: 700, marginBottom: '4px' }}>
            <CostDisplay callMode="personal_subscription" />
          </div>
          <div style={{ fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
            本月调用 <TabularNumber value={totalPersonalCalls} /> 次 · 约{' '}
            <TabularNumber value={Math.round(totalPersonalTokens / 1000)} />k tokens
          </div>
        </Card>

        <Card title="强制上限策略数" subtitle="触达硬阈值自动降级模型或生成放行待办">
          <div style={{ fontSize: '24px', fontWeight: 700 }}>
            <TabularNumber value={policies.filter((p) => p.mode === 'hard_limit').length} />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', marginTop: '4px' }}>
            总策略数 <TabularNumber value={policies.length} /> 条（下级不可超上级）
          </div>
        </Card>
      </div>

      {savedMessage ? (
        <div
          role="status"
          data-testid="c6-saved-message"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '10px 12px',
            borderRadius: 'var(--fasrun-radius, 3px)',
            backgroundColor: 'var(--fasrun-color-success-bg)',
            color: 'var(--fasrun-color-success)',
            fontSize: '13px',
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={15} aria-hidden="true" />
          <span>{savedMessage}</span>
        </div>
      ) : null}

      {validationError ? (
        <div
          role="alert"
          data-testid="c6-validation-error"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '10px 12px',
            borderRadius: 'var(--fasrun-radius, 3px)',
            backgroundColor: 'var(--fasrun-color-danger-bg)',
            color: 'var(--fasrun-color-danger)',
            fontSize: '13px',
            fontWeight: 600,
          }}
        >
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{validationError}</span>
        </div>
      ) : null}

      <Card
        title="分层预算策略与实时消耗（团队 API vs 个人订阅分离）"
        subtitle="下级（团队 / 项目）月度上限严禁超过上级限额；个人订阅调用仅展示次数与 Token 量"
      >
        <div style={{ display: 'grid', gap: '12px' }}>
          {!policies.length && <p>当前范围尚无预算策略，请联系预算管理员配置。</p>}
          {policies.map((policy) => {
            const pct = Math.min(100, Math.round((policy.teamApiSpendUsd / policy.monthlyLimitUsd) * 100));
            const warnReached = pct >= policy.warnThresholdPct;
            const indentPx = policy.scopeType === 'organization' ? 0 : policy.scopeType === 'team' ? 16 : 32;
            const isEditing = editingId === policy.id;

            return (
              <div
                key={policy.id}
                data-testid={`c6-policy-row-${policy.id}`}
                style={{
                  marginLeft: `${indentPx}px`,
                  padding: '12px 14px',
                  borderRadius: 'var(--fasrun-radius, 3px)',
                  border: '1px solid var(--fasrun-color-border)',
                  backgroundColor: 'var(--fasrun-color-surface)',
                  display: 'grid',
                  gap: '10px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                    gap: '10px',
                  }}
                >
                  <div style={{ display: 'grid', gap: '4px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <Layers size={14} aria-hidden="true" />
                      <strong style={{ fontSize: '14px' }}>{policy.scopeLabel}</strong>
                      <span style={pillStyle}>{SCOPE_LABELS[policy.scopeType]}</span>
                      <span
                        style={{
                          ...pillStyle,
                          backgroundColor:
                            policy.mode === 'hard_limit'
                              ? 'var(--fasrun-color-warning-bg)'
                              : 'var(--fasrun-color-surface-elevated)',
                          color:
                            policy.mode === 'hard_limit'
                              ? 'var(--fasrun-color-warning)'
                              : 'var(--fasrun-color-text-secondary)',
                          fontWeight: 600,
                        }}
                      >
                        {MODE_LABELS[policy.mode]}
                      </span>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                      告警阈值 {policy.warnThresholdPct}% · 强制阈值 {policy.hardThresholdPct}%
                      {policy.downgradeModelProfile ? ` · 自动降级配置：${policy.downgradeModelProfile}` : ''}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <div style={{ textAlign: 'right', fontSize: '13px' }}>
                      <div>
                        团队 API：<strong>{formatUsd(policy.teamApiSpendUsd)}</strong> /{' '}
                        <TabularNumber value={formatUsd(policy.monthlyLimitUsd)} />（<TabularNumber value={pct} />
                        %）
                      </div>
                      <div
                        data-testid={`c6-policy-personal-${policy.id}`}
                        style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}
                      >
                        个人订阅：
                        <CostDisplay callMode="personal_subscription" /> · 调用{' '}
                        <TabularNumber value={policy.personalSubscriptionCallCount} /> 次
                      </div>
                    </div>
                    {canManageBudgets && !isEditing ? (
                      <Button
                        variant="secondary"
                        data-testid={`c6-edit-btn-${policy.id}`}
                        onClick={() => beginEdit(policy)}
                      >
                        调整限额
                      </Button>
                    ) : null}
                  </div>
                </div>

                {/* Progress bar */}
                <div
                  role="progressbar"
                  aria-label={`${policy.scopeLabel} 团队 API 预算消耗进度`}
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  style={{
                    height: '8px',
                    borderRadius: 'var(--fasrun-radius-full)',
                    backgroundColor: 'var(--fasrun-color-surface-elevated)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${pct}%`,
                      height: '100%',
                      backgroundColor: warnReached ? 'var(--fasrun-color-warning)' : 'var(--fasrun-color-accent)',
                    }}
                  />
                </div>

                {isEditing ? (
                  <form
                    onSubmit={(e) => handleSaveEdit(e, policy)}
                    data-testid={`c6-edit-form-${policy.id}`}
                    style={{
                      display: 'flex',
                      alignItems: 'end',
                      flexWrap: 'wrap',
                      gap: '10px',
                      paddingTop: '8px',
                      borderTop: '1px solid var(--fasrun-color-border)',
                    }}
                  >
                    <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
                      <span>月度上限（USD）</span>
                      <Input
                        type="number"
                        step="10"
                        aria-label={`${policy.scopeLabel} 月度上限（USD）`}
                        data-testid={`c6-limit-input-${policy.id}`}
                        value={limitDraft}
                        onChange={(e) => setLimitDraft(e.target.value)}
                      />
                    </label>
                    <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
                      <span>超限模式</span>
                      <Select
                        aria-label={`${policy.scopeLabel} 超限模式`}
                        data-testid={`c6-mode-select-${policy.id}`}
                        value={modeDraft}
                        onValueChange={(selectedValue) => setModeDraft(selectedValue as BudgetMode)}
                        style={inputStyle}
                      >
                        <option value="warn_only">仅告警（warn_only）</option>
                        <option value="hard_limit">强制上限（hard_limit）</option>
                      </Select>
                    </label>
                    <Button type="submit" variant="primary" data-testid={`c6-save-btn-${policy.id}`}>
                      保存预算策略
                    </Button>
                    <Button variant="secondary" onClick={() => setEditingId(null)}>
                      取消
                    </Button>
                  </form>
                ) : null}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

const pillStyle: React.CSSProperties = {
  padding: '2px 8px',
  borderRadius: 'var(--fasrun-radius-full)',
  border: '1px solid var(--fasrun-color-border)',
  backgroundColor: 'var(--fasrun-color-surface-elevated)',
  fontSize: '11px',
  color: 'var(--fasrun-color-text-secondary)',
};

const inputStyle: React.CSSProperties = {
  padding: '6px 10px',
  borderRadius: 'var(--fasrun-radius, 3px)',
  border: '1px solid var(--fasrun-color-border)',
  backgroundColor: 'var(--fasrun-color-surface)',
  color: 'var(--fasrun-color-text-primary)',
  fontSize: '13px',
};
