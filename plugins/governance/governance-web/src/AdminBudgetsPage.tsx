import { Input, Select, ShieldCheck } from '@fasrun/ui';
// C6 Budgets & Costs Page: Hierarchical budgets, warn_only/hard_limit, parent>=child validation, personal subscription zero-money display (SF-8 T011, D-9, R-governance-001, TC-UI-006).
import { Fragment, useState, type FormEvent } from 'react';
import type { BudgetMode, BudgetScopeType } from '@fasrun/plugin-governance-common';
import { AlertTriangle, Button, CheckCircle2, SlidersHorizontal } from '@fasrun/ui';
import type { BudgetPolicyView } from './types.js';
import { XINGHE_BUDGET_POLICIES } from './xinghe-governance-data.js';

export interface AdminBudgetsPageProps {
  readonly team?: boolean;
  readonly onOpenCostDetails?: () => void;
  readonly policies?: readonly BudgetPolicyView[];
  readonly readOnlyReason?: string;
  readonly canManageBudgets?: boolean;
  readonly onUpdatePolicy?: (
    policyId: string,
    patch: { readonly monthlyLimitUsd: number; readonly mode: BudgetMode; readonly warnThresholdPct: number },
  ) => void | Promise<void>;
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
  team,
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

  const [saving, setSaving] = useState(false);
  const [warning, setWarning] = useState('80');
  const beginEdit = (policy: BudgetPolicyView) => {
    setEditingId(policy.id);
    setLimitDraft(String(policy.monthlyLimitUsd));
    setWarning(String(policy.warnThresholdPct));
    setModeDraft(policy.mode);
    setValidationError(null);
    setSavedMessage(null);
  };

  const handleSaveEdit = async (event: FormEvent, policy: BudgetPolicyView) => {
    event.preventDefault();
    if (saving) return;
    if (!Number.isInteger(Number(warning)) || Number(warning) < 1 || Number(warning) > 100) {
      setValidationError('预警阈值必须为 1 到 100 的整数。');
      return;
    }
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
        prev.map((p) =>
          p.id === policy.id
            ? { ...p, monthlyLimitUsd: parsed, mode: modeDraft, warnThresholdPct: Number(warning) }
            : p,
        ),
      );
    }
    if (onUpdatePolicy) {
      setSaving(true);
      try {
        await onUpdatePolicy(policy.id, {
          monthlyLimitUsd: parsed,
          mode: modeDraft,
          warnThresholdPct: Number(warning),
        });
      } catch (error) {
        setValidationError(error instanceof Error ? error.message : '保存失败，请重试。');
        return;
      } finally {
        setSaving(false);
      }
    }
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
            <span>{team ? '团队预算策略' : '组织预算策略'}</span>
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
            治理视角：配置组织、团队与项目的分层预算红线、自动降级与超限放行策略。个人订阅独立统计，不计入金额。
          </p>
        </div>
        {onOpenCostDetails && (
          <Button variant="ghost" onClick={onOpenCostDetails}>
            查看实时成本明细 ↗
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

      <div className="config-data-list">
        <table aria-label="分层预算策略">
          <thead>
            <tr>
              {['范围', '配额对象', '月度上限', '预警阈值', '超限模式', '操作'].map((label) => (
                <th key={label}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {!policies.length && (
              <tr>
                <td colSpan={6}>当前范围尚无预算策略。</td>
              </tr>
            )}
            {policies.map((policy) => (
              <Fragment key={policy.id}>
                <tr data-testid={`c6-policy-row-${policy.id}`}>
                  <td>{SCOPE_LABELS[policy.scopeType]}</td>
                  <td>{policy.scopeLabel}</td>
                  <td>{formatUsd(policy.monthlyLimitUsd)}</td>
                  <td>{policy.warnThresholdPct}%</td>
                  <td>{MODE_LABELS[policy.mode]}</td>
                  <td>
                    {canManageBudgets ? (
                      <Button
                        disabled={saving}
                        variant="secondary"
                        data-testid={`c6-edit-btn-${policy.id}`}
                        onClick={() => beginEdit(policy)}
                      >
                        调整限额
                      </Button>
                    ) : (
                      '只读'
                    )}
                  </td>
                </tr>
                {canManageBudgets && editingId === policy.id && (
                  <tr>
                    <td colSpan={6}>
                      <form
                        noValidate
                        onSubmit={(e) => void handleSaveEdit(e, policy)}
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
                            step="0.01"
                            required
                            aria-label={`${policy.scopeLabel} 月度上限（USD）`}
                            data-testid={`c6-limit-input-${policy.id}`}
                            value={limitDraft}
                            onChange={(e) => setLimitDraft(e.target.value)}
                          />
                        </label>
                        <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
                          <span>预警阈值（%）</span>
                          <Input
                            type="number"
                            required
                            min={1}
                            max={100}
                            value={warning}
                            onChange={(e) => setWarning(e.target.value)}
                          />
                        </label>
                        <label style={{ display: 'grid', gap: 4 }}>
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
                        <Button
                          disabled={saving}
                          type="submit"
                          variant="primary"
                          data-testid={`c6-save-btn-${policy.id}`}
                        >
                          保存预算策略
                        </Button>
                        <Button disabled={saving} variant="secondary" onClick={() => setEditingId(null)}>
                          取消
                        </Button>
                      </form>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  padding: '6px 10px',
  borderRadius: 'var(--fasrun-radius, 3px)',
  border: '1px solid var(--fasrun-color-border)',
  backgroundColor: 'var(--fasrun-color-surface)',
  color: 'var(--fasrun-color-text-primary)',
  fontSize: '13px',
};
