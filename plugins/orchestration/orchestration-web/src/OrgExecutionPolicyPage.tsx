import { type ReactNode } from 'react';
import { Input, NumberInput, Switch } from '@fasrun/ui';
import {
  DEFAULT_ORGANIZATION_EXECUTION_POLICY as defaults,
  OrganizationExecutionPolicySchema,
  type OrganizationExecutionPolicy as Policy,
  type OrganizationExecutionPolicyResponse as Response,
} from '@fasrun/plugin-orchestration-common';
import { AutopilotPolicyCeilingSchema } from '@fasrun/plugin-workflow-common';
import { AutopilotPolicyFields } from './AutopilotPolicyFields.js';
import { ExecutionPolicyPage, PolicyGroup, PolicyRow, type PolicyFeedback } from './ExecutionPolicyPage.js';

export interface OrgPolicyProps extends PolicyFeedback {
  navigate: (path: string) => void;
  api?: {
    loadOrgExecutionPolicy: (signal: AbortSignal) => Promise<Response>;
    saveOrgExecutionPolicy: (value: Partial<Policy>) => Promise<Response>;
  };
}

function validate(patch: Partial<Policy>, data: Response) {
  const parsed = OrganizationExecutionPolicySchema.safeParse({ ...data.policy, ...patch });
  if (!parsed.success)
    return parsed.error.issues.find((x) => x.code === 'custom')?.message ?? '请检查各项数值范围和节点版本格式';
  if (parsed.data.orgMaxConcurrency > data.platformBaseline.platformMaxConcurrency) return '组织总并发不得超过平台上限';
}

type NumericKey = { [K in keyof Policy]-?: Policy[K] extends number | null ? K : never }[keyof Policy];

export function OrgExecutionPolicyPage({ api, navigate, ...feedback }: OrgPolicyProps) {
  function link(label: string, path: string) {
    return (
      <a
        className="ep-budget-link"
        href={path}
        onClick={(event) => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          navigate(path);
        }}
      >
        {label} ↗
      </a>
    );
  }
  return (
    <ExecutionPolicyPage<Policy, Response>
      {...feedback}
      connected={!!api}
      load={(signal) => api!.loadOrgExecutionPolicy(signal)}
      save={(patch) => api!.saveOrgExecutionPolicy(patch)}
      fields={(data) => data.policy}
      validate={validate}
    >
      {({ data, draft, change, groupProps }) => {
        const { nodeVersionPolicy: versions, platformMaxConcurrency, defaultConcurrency } = data.platformBaseline;
        const orgMaxConcurrency = Math.min(
          defaultConcurrency?.orgMaxConcurrency ?? defaults.orgMaxConcurrency,
          platformMaxConcurrency,
        );
        const exploration = AutopilotPolicyCeilingSchema.parse({});
        const resetExploration: Policy['autopilot'] = { ...exploration };
        if (typeof data.policy.autopilot?.maxRunCostUsdCap !== 'number') delete resetExploration.maxRunCostUsdCap;
        function numberInput(
          group: 'queue' | 'pending' | 'timeouts' | 'budget',
          key: NumericKey,
          label: string,
          min: number,
          max: number,
          hint?: ReactNode,
          action?: ReactNode,
        ) {
          const optional = key === 'maxPendingDecisionsCap';
          return (
            <PolicyRow label={label} htmlFor={'ep-org-' + key}>
              <NumberInput
                id={'ep-org-' + key}
                min={min}
                max={max}
                required={!optional}
                placeholder={optional ? '不限' : undefined}
                value={draft[key] || null}
                onValueChange={(value) => change(group, { [key]: optional ? value : (value ?? 0) }, 500)}
              />
              {hint && <small>{hint}</small>}
              {action}
            </PolicyRow>
          );
        }
        function versionInput(
          key: 'minNodeVersion' | 'maxNodeVersion' | 'recommendedNodeVersion',
          label: string,
          placeholder?: string,
        ) {
          return (
            <PolicyRow label={label} htmlFor={'ep-org-' + key}>
              <Input
                id={'ep-org-' + key}
                className="ep-version"
                value={draft[key] ?? ''}
                placeholder={placeholder ?? '不限'}
                onChange={(e) => change('timeouts', { [key]: e.target.value.trim() || null }, 500)}
              />
              <small>留空继承平台基线（{placeholder ?? '不限'}）</small>
              {key === 'minNodeVersion' && link('执行节点', '/machines')}
            </PolicyRow>
          );
        }
        return (
          <>
            <PolicyGroup
              {...groupProps('queue', {
                orgMaxConcurrency,
                defaultTeamMaxConcurrency: Math.min(
                  defaultConcurrency?.defaultTeamMaxConcurrency ?? defaults.defaultTeamMaxConcurrency,
                  orgMaxConcurrency,
                ),
              })}
            >
              {numberInput(
                'queue',
                'orgMaxConcurrency',
                '组织总并发上限',
                1,
                platformMaxConcurrency,
                '平台允许最多 ' + platformMaxConcurrency + ' 并发。',
                link('排队与调度', '/works?tab=queue'),
              )}
              {numberInput(
                'queue',
                'defaultTeamMaxConcurrency',
                '默认团队并发上限',
                1,
                draft.orgMaxConcurrency,
                '团队并发不得超过组织总并发。',
              )}
            </PolicyGroup>
            <PolicyGroup {...groupProps('pending', { maxPendingDecisionsCap: defaults.maxPendingDecisionsCap })}>
              {numberInput(
                'pending',
                'maxPendingDecisionsCap',
                '团队待决定积压硬顶',
                1,
                2147483647,
                '留空不设硬顶。收紧上限后，超出上限的团队按新上限执行。',
              )}
            </PolicyGroup>
            <PolicyGroup
              {...groupProps('budget', {
                budgetDowngradeThresholdPct: defaults.budgetDowngradeThresholdPct,
                allowP1BudgetExempt: defaults.allowP1BudgetExempt,
              })}
            >
              {numberInput(
                'budget',
                'budgetDowngradeThresholdPct',
                '月度预算降级阈值（%）',
                50,
                100,
                '允许 50%–100%，仅按团队 API 费用计算。',
              )}
              <PolicyRow label="P1 任务豁免" htmlFor="ep-org-allowP1BudgetExempt">
                <Switch
                  id="ep-org-allowP1BudgetExempt"
                  checked={draft.allowP1BudgetExempt}
                  onCheckedChange={(allowP1BudgetExempt) => change('budget', { allowP1BudgetExempt })}
                />
                <small>允许团队开启 P1 豁免降级，转超预算放行审批</small>
                {!draft.allowP1BudgetExempt && (
                  <small className="ep-cap">关闭后将覆盖所有团队的豁免设置，P1 任务也将自动降级。</small>
                )}
              </PolicyRow>
            </PolicyGroup>
            <PolicyGroup
              {...groupProps('timeouts', {
                defaultL1EscalationMinutes: defaults.defaultL1EscalationMinutes,
                maxL1EscalationMinutes: defaults.maxL1EscalationMinutes,
                defaultL2EscalationMinutes: defaults.defaultL2EscalationMinutes,
                maxL2EscalationMinutes: defaults.maxL2EscalationMinutes,
                minNodeVersion: null,
                recommendedNodeVersion: null,
                maxNodeVersion: null,
                traceRetentionDays: defaults.traceRetentionDays,
              })}
            >
              {numberInput(
                'timeouts',
                'defaultL1EscalationMinutes',
                'L1 默认宽限（分钟）',
                5,
                1440,
                '允许 5–1440 分钟，从待办截止时间起算。',
              )}
              {numberInput('timeouts', 'maxL1EscalationMinutes', 'L1 宽限上限（分钟）', 5, 1440)}
              {numberInput(
                'timeouts',
                'defaultL2EscalationMinutes',
                'L2 默认宽限（分钟）',
                5,
                2880,
                '允许 5–2880 分钟，从待办截止时间起算。',
              )}
              {numberInput('timeouts', 'maxL2EscalationMinutes', 'L2 宽限上限（分钟）', 5, 2880)}
              {versionInput('minNodeVersion', '最低支持版本', versions.minSupportedVersion)}
              {versionInput('recommendedNodeVersion', '推荐版本', versions.recommendedVersion ?? '未指定')}
              {versionInput('maxNodeVersion', '最高支持版本', versions.maxSupportedVersion)}
              {numberInput(
                'timeouts',
                'traceRetentionDays',
                '执行链路与日志留存天数',
                7,
                365,
                '允许 7–365 天。过期的链路、日志和指标将定期删除，无法恢复。',
                link('执行链路', '/works?tab=traces'),
              )}
            </PolicyGroup>
            <PolicyGroup {...groupProps('autopilot', { autopilot: resetExploration })}>
              <AutopilotPolicyFields
                value={draft.autopilot ?? {}}
                disabled={!data.canEdit}
                onChange={(patch) => change('autopilot', { autopilot: patch }, 400)}
              />
            </PolicyGroup>
          </>
        );
      }}
    </ExecutionPolicyPage>
  );
}
