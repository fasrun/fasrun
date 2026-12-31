// C6 Budgets & Costs Page: Hierarchical budgets, warn_only/hard_limit, parent>=child validation, personal subscription zero-money display (SF-8 T011, D-9, R-governance-001, TC-UI-006).
import { Fragment, useId, useState, type FormEvent } from 'react';
import type { BudgetMode, BudgetScopeType } from '@fasrun/plugin-governance-common';
import { AlertTriangle, Button, FormLabel, CheckCircle2, Alert, Input, Select, SlideOverDrawer } from '@fasrun/ui';
import type { BudgetPolicyView } from './types.js';
import { XINGHE_BUDGET_POLICIES } from './xinghe-governance-data.js';

export interface AdminBudgetsPageProps {
  readonly team?: boolean;
  readonly orgId?: string;
  readonly orgName?: string;
  readonly teamId?: string | null;
  readonly teamName?: string | null;
  readonly teams?: readonly { teamId: string; name: string }[];
  readonly orgBudget?: Pick<BudgetPolicyView, 'id' | 'scopeLabel' | 'monthlyLimitUsd'>;
  readonly onCreatePolicy?: (input: {
    scopeType: Exclude<BudgetScopeType, 'member'>;
    scopeRefId: string;
    parentPolicyId: string | null;
    monthlyLimitUsd: number;
    warnThresholdPct: number;
    mode: BudgetMode;
  }) => void | Promise<void>;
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

function validateBudget(limit: string, warning: string) {
  if (!Number.isInteger(Number(warning)) || Number(warning) < 1 || Number(warning) > 100)
    return '预警阈值必须为 1 到 100 的整数。';
  if (!Number.isFinite(Number(limit)) || Number(limit) <= 0) return '月度预算上限必须为大于 0 的有效美元数值。';
  return '';
}

export function AdminBudgetsPage(props: AdminBudgetsPageProps) {
  const {
    team,
    policies: initialPolicies,
    readOnlyReason,
    canManageBudgets = true,
    onUpdatePolicy,
    onCreatePolicy,
  } = props;
  const [creating, setCreating] = useState(false);
  const [localPolicies, setLocalPolicies] = useState<readonly BudgetPolicyView[]>(
    initialPolicies ?? XINGHE_BUDGET_POLICIES,
  );
  const policies = initialPolicies ?? localPolicies;

  const orgBudget = props.orgBudget ?? policies.find((p) => p.scopeType === 'organization');
  const createButton = (empty = false) =>
    canManageBudgets &&
    onCreatePolicy && (
      <Button
        variant="primary"
        disabled={saving}
        data-testid={empty ? 'c6-setup-team' : 'c6-create'}
        onClick={() => {
          setEditingId(null);
          setValidationError(null);
          setSavedMessage(null);
          setCreating(true);
        }}
      >
        {empty ? '为当前团队设置预算' : '+ 新增预算策略'}
      </Button>
    );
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
    const error = validateBudget(limitDraft, warning);
    if (error) {
      setValidationError(error);
      return;
    }
    const parsed = Number(limitDraft);

    // Strict hierarchical rule: child limit MUST NOT exceed parent limit (R-governance-001.S1)
    if (policy.parentPolicyId || policy.scopeType === 'team') {
      const parent =
        policies.find((p) => p.id === policy.parentPolicyId) ?? (policy.scopeType === 'team' ? orgBudget : undefined);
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
      <header style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <h1 style={{ margin: 0, fontSize: '20px', fontWeight: 700 }}>{team ? '团队预算策略' : '组织预算策略'}</h1>
        {!canManageBudgets && (
          <span
            data-testid="c6-readonly-badge"
            title={readOnlyReason ?? '修改限额需预算管理员权限'}
            style={{
              padding: '2px 6px',
              borderRadius: 'var(--fasrun-radius, 3px)',
              backgroundColor: 'var(--fasrun-color-warning-bg)',
              color: 'var(--fasrun-color-warning)',
              fontSize: '12px',
              whiteSpace: 'nowrap',
            }}
          >
            仅查看
          </span>
        )}
        <div style={{ marginLeft: 'auto' }}>{createButton()}</div>
      </header>
      {creating && canManageBudgets && onCreatePolicy && (
        <BudgetCreateDrawer
          key={props.teamId ?? props.orgId}
          {...props}
          policies={policies}
          {...(orgBudget ? { orgBudget } : {})}
          onCreatePolicy={onCreatePolicy}
          close={() => setCreating(false)}
        />
      )}
      <Alert className="ep-note">
        治理视角：配置组织、团队与项目的分层预算红线、自动降级与超限放行策略。个人订阅独立统计，不计入金额。
      </Alert>
      {team && orgBudget && (
        <div>
          上级组织预算上限：<strong>{formatUsd(orgBudget.monthlyLimitUsd)}</strong>
        </div>
      )}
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
                <td colSpan={6}>当前范围尚无预算策略。{team && createButton(true)}</td>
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

function BudgetCreateDrawer({
  team,
  teamId,
  teamName,
  orgId,
  orgName,
  orgBudget,
  teams = [],
  policies,
  onCreatePolicy,
  close,
}: AdminBudgetsPageProps &
  Required<Pick<AdminBudgetsPageProps, 'policies' | 'onCreatePolicy'>> & { close: () => void }) {
  const fieldId = useId();
  const teamPolicies = policies.filter((p) => p.scopeType === 'team');
  const current = teamPolicies.find((p) => p.scopeRefId === teamId);
  const available = teams.filter((t) => !teamPolicies.some((p) => p.scopeRefId === t.teamId));
  const [scope, setScope] = useState<'organization' | 'team' | 'project'>(
    team ? (current ? 'project' : 'team') : orgBudget ? 'team' : 'organization',
  );
  const [selected, setSelected] = useState(available[0]?.teamId ?? '');
  const [parentId, setParentId] = useState('');
  const [project, setProject] = useState('');
  const [limit, setLimit] = useState<string>();
  const [warning, setWarning] = useState('80');
  const [mode, setMode] = useState<BudgetMode>('warn_only');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const owner = team ? current : teamPolicies.find((p) => p.id === parentId);
  const parent = scope === 'organization' ? undefined : scope === 'project' && owner ? owner : orgBudget;
  const target = scope === 'organization' ? orgId : scope === 'team' ? (team ? teamId : selected) : project.trim();
  const capLabel = owner && scope === 'project' ? '团队' : '组织';
  const full = scope === 'team' && !team && available.length === 0;
  const duplicate = policies.some(
    (p) => p.scopeType === scope && (p.scopeRefId === target || (scope === 'project' && p.scopeLabel === target)),
  );
  const invalid = full
    ? '所有团队均已配置预算，请在表格中调整限额。'
    : scope !== 'organization' && !parent
      ? '请先设置组织预算策略。'
      : duplicate
        ? '该对象已配置预算，请在表格中调整限额。'
        : parent && Number(limit) > parent.monthlyLimitUsd
          ? '月度预算不得超过' + capLabel + '上限 ' + formatUsd(parent.monthlyLimitUsd) + '。'
          : validateBudget(limit ?? '', warning);
  async function create(event: FormEvent) {
    event.preventDefault();
    if (!target || invalid || saving) return;
    setSaving(true);
    try {
      await onCreatePolicy({
        scopeType: scope,
        scopeRefId: target,
        parentPolicyId: parent?.id ?? null,
        monthlyLimitUsd: Number(limit),
        warnThresholdPct: Number(warning),
        mode,
      });
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : '创建失败，请重试。');
      setSaving(false);
    }
  }
  return (
    <SlideOverDrawer title="新增预算策略" size="detail" onClose={close} closeDisabled={saving}>
      <form className="ext-form" noValidate onSubmit={(e) => void create(e)} onChange={() => setError('')}>
        <div className="form-field">
          <FormLabel htmlFor={fieldId + '-scope'}>范围</FormLabel>
          {team || !orgBudget ? (
            <Input id={fieldId + '-scope'} readOnly value={SCOPE_LABELS[scope]} />
          ) : (
            <Select
              id={fieldId + '-scope'}
              aria-label="范围"
              value={scope}
              disabled={saving}
              onValueChange={(v) => {
                setScope(v === 'team' ? 'team' : 'project');
                setError('');
              }}
            >
              <option value="team">团队级</option>
              <option value="project">项目级</option>
            </Select>
          )}
        </div>
        {scope === 'organization' && (
          <div className="form-field">
            <FormLabel htmlFor={fieldId + '-target'}>配额对象</FormLabel>
            <Input id={fieldId + '-target'} readOnly value={orgName ?? orgId ?? ''} />
          </div>
        )}
        {scope === 'team' && !full && (
          <div className="form-field">
            <FormLabel htmlFor={fieldId + '-target'}>配额对象</FormLabel>
            {team ? (
              <Input id={fieldId + '-target'} readOnly value={teamName ?? teamId ?? ''} />
            ) : (
              <Select
                id={fieldId + '-target'}
                aria-label="配额对象"
                value={selected}
                disabled={saving}
                onValueChange={(v) => {
                  setSelected(v);
                  setError('');
                }}
              >
                {available.map((t) => (
                  <option key={t.teamId} value={t.teamId}>
                    {t.name}
                  </option>
                ))}
              </Select>
            )}
          </div>
        )}
        {scope === 'project' && (
          <>
            <div className="form-field">
              <FormLabel htmlFor={fieldId + '-parent'} optional={!team}>
                上级预算
              </FormLabel>
              {team ? (
                <Input id={fieldId + '-parent'} readOnly value={owner?.scopeLabel ?? ''} />
              ) : (
                <Select
                  id={fieldId + '-parent'}
                  aria-label="上级预算"
                  value={parentId}
                  disabled={saving}
                  onValueChange={(v) => {
                    setParentId(v);
                    setError('');
                  }}
                >
                  <option value="">组织预算（{orgName}）</option>
                  {teamPolicies.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.scopeLabel}
                    </option>
                  ))}
                </Select>
              )}
            </div>
            <div className="form-field">
              <FormLabel htmlFor={fieldId + '-project'} required>
                项目 / 仓库标识
              </FormLabel>
              <Input
                id={fieldId + '-project'}
                data-testid="c6-create-project"
                required
                maxLength={200}
                disabled={saving}
                placeholder="owner/repo"
                value={project}
                onChange={(e) => setProject(e.target.value)}
              />
            </div>
          </>
        )}
        {!full && (
          <>
            <div className="form-field">
              <FormLabel htmlFor={fieldId + '-amount'} required>
                月度上限（USD）
              </FormLabel>
              <Input
                id={fieldId + '-amount'}
                data-testid="c6-create-limit"
                type="number"
                required
                min={0.01}
                step={0.01}
                max={parent?.monthlyLimitUsd}
                disabled={saving}
                value={limit ?? ''}
                onChange={(e) => setLimit(e.target.value)}
              />
            </div>
            {parent && (
              <small>
                不得超过{capLabel}上限 {formatUsd(parent.monthlyLimitUsd)}
              </small>
            )}
            <div className="form-field">
              <FormLabel htmlFor={fieldId + '-warning'} required help="当月用量达到该比例时，系统发出预算预警。">
                预警阈值（%）
              </FormLabel>
              <Input
                id={fieldId + '-warning'}
                type="number"
                required
                min={1}
                max={100}
                disabled={saving}
                value={warning}
                onChange={(e) => setWarning(e.target.value)}
              />
            </div>
            <div className="form-field">
              <FormLabel htmlFor={fieldId + '-mode'}>超限模式</FormLabel>
              <Select
                id={fieldId + '-mode'}
                aria-label="超限模式"
                value={mode}
                disabled={saving}
                onValueChange={(v) => {
                  setMode(v as BudgetMode);
                  setError('');
                }}
              >
                <option value="warn_only">{MODE_LABELS.warn_only}</option>
                <option value="hard_limit">{MODE_LABELS.hard_limit}</option>
              </Select>
            </div>
          </>
        )}
        {(error ||
          (invalid &&
            (full ||
              limit !== undefined ||
              warning !== '80' ||
              (!parent && scope !== 'organization') ||
              duplicate))) && (
          <div role="alert" style={{ color: 'var(--fasrun-color-danger)' }}>
            {error || invalid}
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button type="button" disabled={saving} onClick={close}>
            取消
          </Button>
          <Button
            type="submit"
            variant="primary"
            data-testid="c6-create-submit"
            disabled={saving || !!invalid || !target}
          >
            创建预算策略
          </Button>
        </div>
      </form>
    </SlideOverDrawer>
  );
}
