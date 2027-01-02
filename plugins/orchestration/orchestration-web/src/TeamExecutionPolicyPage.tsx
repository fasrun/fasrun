import { Button, Checkbox, Switch, Input, NumberInput, Select, Tag, X } from '@fasrun/ui';
import { ExecutionPolicyPage, PolicyGroup, PolicyRow, type PolicyFeedback } from './ExecutionPolicyPage.js';
import { AutopilotPolicyFields } from './AutopilotPolicyFields.js';
import { useRef, useState } from 'react';
import {
  DEFAULT_TEAM_EXECUTION_POLICY,
  UpdateTeamExecutionPolicySchema,
  type TeamExecutionPolicy,
  type TeamExecutionPolicyResponse,
} from '@fasrun/plugin-orchestration-common';

type Form = TeamExecutionPolicy & { maxPendingDecisions: number };
export interface PolicyProps extends PolicyFeedback {
  teamId: string;
  canViewTemplates?: boolean;
  navigate: (path: string) => void;
  api?: {
    loadExecutionPolicy: (teamId: string, signal: AbortSignal) => Promise<TeamExecutionPolicyResponse>;
    saveExecutionPolicy: (
      teamId: string,
      body: Partial<TeamExecutionPolicy> & { maxPendingDecisions?: number },
    ) => Promise<TeamExecutionPolicyResponse>;
  };
}
function fields({ autopilotOverrides, policy, pendingDecisionLimit }: TeamExecutionPolicyResponse): Form {
  const {
    teamMaxConcurrency,
    defaultPriority,
    defaultEnvTemplateId,
    budgetDowngradeExemptP1,
    l1EscalationMinutes,
    l2EscalationMinutes,
    preferredNodeLabels,
  } = policy;
  return {
    autopilot: autopilotOverrides ?? policy.autopilot ?? {},
    teamMaxConcurrency,
    defaultPriority,
    defaultEnvTemplateId,
    budgetDowngradeExemptP1,
    l1EscalationMinutes,
    l2EscalationMinutes,
    preferredNodeLabels,
    maxPendingDecisions: pendingDecisionLimit.maxPendingDecisions,
  };
}
const labelSeparator = /[\s,，、]+/;

function NodeLabelInput({
  value,
  onChange,
  onCommit,
}: {
  value: string;
  onChange: (value: string) => void;
  onCommit: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const current = value.split(labelSeparator).at(-1) ?? '';
  return (
    <div
      className="fr-input field-frame ep-label-input"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onCommit();
      }}
    >
      <Input
        ref={input}
        id="ep-labels"
        type="text"
        variant="embedded"
        value={value}
        aria-describedby="ep-label-count"
        placeholder="linux、gpu、pay-runner"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            onCommit();
          }
        }}
      />
      {value && (
        <Button
          variant="rimless"
          embedded
          type="button"
          aria-label="清空标签输入"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            input.current?.focus();
            onChange('');
          }}
        >
          <X size={11} aria-hidden="true" />
        </Button>
      )}
      <span className="fr-input-count" id="ep-label-count" title="每个标签最多 64 个字符，最多 32 个标签">
        {Array.from(current).length}/64
      </span>
    </div>
  );
}

function validate(patch: Partial<Form>, data: TeamExecutionPolicyResponse) {
  const org = data.orgBaseline;
  if (patch.teamMaxConcurrency != null && patch.teamMaxConcurrency > org.orgMaxConcurrency)
    return '团队最大并发数不得超过组织上限 ' + org.orgMaxConcurrency;
  if (patch.maxPendingDecisions !== undefined && patch.maxPendingDecisions > (org.maxPendingDecisionsCap ?? Infinity))
    return '待决定事项上限不得超过组织硬顶';
  if (
    (patch.l1EscalationMinutes ?? 0) > org.maxL1EscalationMinutes ||
    (patch.l2EscalationMinutes ?? 0) > org.maxL2EscalationMinutes
  )
    return '升级宽限不得超过组织上限';
  if (
    (patch.l2EscalationMinutes ?? data.policy.l2EscalationMinutes) <=
    (patch.l1EscalationMinutes ?? data.policy.l1EscalationMinutes)
  )
    return 'L2 升级宽限必须大于 L1';
  const parsed = UpdateTeamExecutionPolicySchema.safeParse(patch);
  if (!parsed.success)
    return parsed.error.issues[0]?.path[0] === 'preferredNodeLabels'
      ? '最多 32 个标签，每个标签限 64 个字符，请使用文字、数字或 _ . : -'
      : '请在允许范围内输入正整数';
  return undefined;
}

export function TeamExecutionPolicyPage(props: PolicyProps) {
  return <TeamPolicyEditor key={props.teamId} {...props} />;
}

function TeamPolicyEditor({ teamId, canViewTemplates, api, navigate, ...feedback }: PolicyProps) {
  const [tag, setTag] = useState('');
  return (
    <ExecutionPolicyPage<Form, TeamExecutionPolicyResponse>
      {...feedback}
      teamId={teamId}
      connected={!!api}
      load={(signal) => api!.loadExecutionPolicy(teamId, signal)}
      save={(patch) => api!.saveExecutionPolicy(teamId, patch)}
      validate={validate}
      fields={fields}
      extraDirty={!!tag.trim()}
      onReset={(group) => {
        if (group === 'queue') setTag('');
      }}
      canEditGroup={(group, data) =>
        (group !== 'pending' || data.canEditPendingLimit) &&
        (group !== 'budget' || data.orgBaseline.allowP1BudgetExempt)
      }
    >
      {({ data, draft, change, editable, groupProps }) => {
        function addTag() {
          if (!tag.trim()) return;
          const labels = [...new Set([...draft.preferredNodeLabels, ...tag.split(labelSeparator).filter(Boolean)])];
          change('queue', { preferredNodeLabels: labels });
          setTag('');
        }
        const baseline = data.orgBaseline;
        const inherited = !Object.keys(draft?.autopilot ?? {}).length;
        const version = baseline?.nodeVersionPolicy;
        const capped = (saved: number | null, effective?: number) =>
          saved != null && effective != null && saved > effective ? (
            <small className="ep-cap">
              当前值超出组织上限，实际运行时已自动按组织上限生效。当前受组织上限钳制为 {effective}
            </small>
          ) : null;

        return (
          <>
            <PolicyGroup
              {...groupProps('queue', {
                teamMaxConcurrency: null,
                defaultPriority: DEFAULT_TEAM_EXECUTION_POLICY.defaultPriority,
                preferredNodeLabels: [],
                defaultEnvTemplateId: null,
              })}
            >
              <PolicyRow label="团队最大并发数" htmlFor="ep-concurrency">
                <NumberInput
                  id="ep-concurrency"
                  required
                  min={1}
                  max={baseline.orgMaxConcurrency}
                  disabled={draft.teamMaxConcurrency === null}
                  value={(draft.teamMaxConcurrency ?? baseline.defaultTeamMaxConcurrency) || null}
                  onValueChange={(value) => change('queue', { teamMaxConcurrency: value ?? 0 }, 500)}
                />
                <label>
                  <Checkbox
                    labelled

                    checked={draft.teamMaxConcurrency === null}
                    onChange={(e) =>
                      change(
                        'queue',
                        { teamMaxConcurrency: e.target.checked ? null : baseline.defaultTeamMaxConcurrency },
                        e.target.checked ? 0 : 500,
                      )
                    }
                  />
                  继承组织默认（当前 {baseline.defaultTeamMaxConcurrency}）
                </label>

                <small>不得超过组织上限 {baseline.orgMaxConcurrency}</small>
                {capped(data.policy.teamMaxConcurrency, data.policy.effectiveTeamMaxConcurrency)}
              </PolicyRow>
              <PolicyRow label="默认任务优先级" htmlFor="ep-priority">
                <Select
                  id="ep-priority"
                  className="ep-priority"
                  searchable
                  clearableSearch
                  required
                  placeholder="请选择"
                  disabled={!data.canEdit}
                  value={draft.defaultPriority}
                  onValueChange={(value) => change('queue', { defaultPriority: value as Form['defaultPriority'] })}
                >
                  {['P1', 'P2', 'P3'].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </Select>
              </PolicyRow>
              <PolicyRow label="默认环境模板" htmlFor="ep-template">
                <Select
                  id="ep-template"
                  aria-label="默认环境模板"
                  value={draft.defaultEnvTemplateId ?? ''}
                  disabled={!data.canEdit}
                  onValueChange={(value) => change('queue', { defaultEnvTemplateId: value || null })}
                >
                  <option value="">继承组织默认</option>
                  {baseline.envTemplates?.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}（{t.templateCode ? t.templateCode + ' · ' : ''}v{t.version}）
                    </option>
                  ))}
                </Select>
                <small>
                  新接入仓库或未单独指定模板的仓库默认使用本模板；环境模板由组织在「组织管理 → 执行管理 →{' '}
                  {canViewTemplates ? (
                    <a
                      href="/admin/env-templates"
                      className="ep-budget-link"
                      onClick={(e) => {
                        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                        e.preventDefault();
                        navigate('/admin/env-templates');
                      }}
                    >
                      环境模板
                    </a>
                  ) : (
                    '环境模板'
                  )}
                  」统一维护。
                </small>
              </PolicyRow>
              <PolicyRow label="默认优选节点标签" htmlFor="ep-labels">
                <NodeLabelInput value={tag} onChange={setTag} onCommit={addTag} />
                <div className="ep-tags">
                  {draft.preferredNodeLabels.map((v) => (
                    <Tag
                      key={v}
                      variant="selector"
                      onRemove={
                        data.canEdit
                          ? () =>
                              change('queue', { preferredNodeLabels: draft.preferredNodeLabels.filter((x) => x !== v) })
                          : undefined
                      }
                    >
                      {v}
                    </Tag>
                  ))}
                </div>
              </PolicyRow>
            </PolicyGroup>

            <PolicyGroup
              {...groupProps('pending', {
                maxPendingDecisions: Math.min(
                  data.pendingDecisionLimit.defaultMaxPendingDecisions,
                  baseline.maxPendingDecisionsCap ?? Infinity,
                ),
              })}
            >
              <PolicyRow label="待决定事项上限" htmlFor="ep-pending">
                <NumberInput
                  id="ep-pending"
                  required
                  min={1}
                  disabled={!data.canEditPendingLimit}
                  max={baseline.maxPendingDecisionsCap ?? undefined}
                  value={draft.maxPendingDecisions || null}
                  onValueChange={(value) => {
                    if (data.canEditPendingLimit) change('pending', { maxPendingDecisions: value ?? 0 }, 500);
                  }}
                />

                <small>
                  组织硬顶 {baseline.maxPendingDecisionsCap ?? '不限'} · 当前团队{' '}
                  {data.pendingDecisionLimit.memberCount} 人，推荐值为成员数 × 5（
                  {data.pendingDecisionLimit.defaultMaxPendingDecisions}）
                </small>
                {capped(data.pendingDecisionLimit.maxPendingDecisions, data.effective?.maxPendingDecisions)}
                {!data.canEditPendingLimit && <small>只读 · 调整此项需要主动工作管理权限</small>}
                <p>达到上限后仅暂停主动与定时发起，人工发起的工作不受影响。</p>
              </PolicyRow>
            </PolicyGroup>
            <PolicyGroup {...groupProps('budget', { budgetDowngradeExemptP1: baseline.allowP1BudgetExempt })}>
              <PolicyRow label="P1 任务豁免">
                <label>
                  <Switch
                    disabled={!editable('budget')}
                    checked={baseline.allowP1BudgetExempt && draft.budgetDowngradeExemptP1}
                    onChange={(e) => change('budget', { budgetDowngradeExemptP1: e.target.checked })}
                  />
                  达到 {baseline.budgetDowngradeThresholdPct}% 月度预算阈值时，P1 任务豁免自动降级（转为超预算放行审批）
                </label>
                {!baseline.allowP1BudgetExempt && (
                  <small className="ep-cap">已由组织执行策略全局禁用，请联系组织管理员</small>
                )}
                <Button
                  variant="rimless"
                  embedded
                  type="button"
                  className="ep-budget-link"
                  onClick={() => navigate('/admin/team/budgets?team=' + encodeURIComponent(teamId))}
                >
                  配置团队月度预算
                </Button>
              </PolicyRow>
            </PolicyGroup>
            <PolicyGroup
              {...groupProps('timeouts', {
                l1EscalationMinutes: baseline.defaultL1EscalationMinutes,
                l2EscalationMinutes: baseline.defaultL2EscalationMinutes,
              })}
            >
              <PolicyRow label="L1 升级宽限（分钟）" htmlFor="ep-l1">
                <NumberInput
                  id="ep-l1"
                  required
                  min={5}
                  max={baseline.maxL1EscalationMinutes}
                  value={draft.l1EscalationMinutes || null}
                  onValueChange={(value) => change('timeouts', { l1EscalationMinutes: value ?? 0 }, 500)}
                />
                <small>
                  组织默认 {baseline.defaultL1EscalationMinutes} 分钟，允许范围 5–{baseline.maxL1EscalationMinutes}{' '}
                  分钟。提醒触发人和团队负责人。
                </small>
                {capped(data.policy.l1EscalationMinutes, data.effective?.l1EscalationMinutes)}
              </PolicyRow>
              <PolicyRow label="L2 升级宽限（分钟）" htmlFor="ep-l2">
                <NumberInput
                  id="ep-l2"
                  aria-invalid={draft.l2EscalationMinutes <= draft.l1EscalationMinutes}
                  required
                  min={5}
                  max={baseline.maxL2EscalationMinutes}
                  value={draft.l2EscalationMinutes || null}
                  onValueChange={(value) => change('timeouts', { l2EscalationMinutes: value ?? 0 }, 500)}
                />
                <small>
                  组织默认 {baseline.defaultL2EscalationMinutes} 分钟，允许范围 5–{baseline.maxL2EscalationMinutes}{' '}
                  分钟。升级至组织管理员或运维。
                </small>
                {capped(data.policy.l2EscalationMinutes, data.effective?.l2EscalationMinutes)}
              </PolicyRow>
              <PolicyRow label="节点准入基线">
                <span>
                  最低支持版本 {version?.minSupportedVersion} · 推荐版本 {version?.recommendedVersion ?? '未指定'} ·
                  最高支持版本 {version?.maxSupportedVersion ?? '不限'}
                </span>
              </PolicyRow>
              <PolicyRow label="链路留存">{baseline.traceRetentionDays} 天</PolicyRow>
            </PolicyGroup>
            <PolicyGroup {...groupProps('autopilot', { autopilot: {} })}>
              <PolicyRow label="继承组织自动探索策略" htmlFor="ep-inherit">
                <Switch
                  id="ep-inherit"
                  aria-label="继承组织自动探索策略"
                  checked={inherited}
                  onCheckedChange={(yes) =>
                    change('autopilot', {
                      autopilot: yes ? {} : { enabled: baseline.autopilot?.enabled ?? true },
                    })
                  }
                />
                {data.hasHiddenBudgetOverride && <small>本团队另有预算上限覆写，恢复继承仅重置可见配置。</small>}
                {data.clampedFields?.length ? (
                  <small role="status" className="ep-cap">
                    已按组织上限钳位：{data.clampedFields.join('、')}
                  </small>
                ) : null}
              </PolicyRow>
              <AutopilotPolicyFields
                value={{ ...baseline.autopilot, ...draft.autopilot }}
                baseline={baseline.autopilot ?? {}}
                disabled={inherited || !data.canEdit}
                capped={capped}
                onChange={(patch) => change('autopilot', { autopilot: { ...draft.autopilot, ...patch } }, 400)}
              />
            </PolicyGroup>
          </>
        );
      }}
    </ExecutionPolicyPage>
  );
}
