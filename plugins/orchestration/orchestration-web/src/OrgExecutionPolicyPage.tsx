import { AutopilotPolicyFields } from './AutopilotPolicyFields.js';
import { useEffect, useState } from 'react';
import { Button, Alert, Switch, NumberInput } from '@fasrun/ui';
import {
  OrganizationExecutionPolicySchema,
  type OrganizationExecutionPolicy as Policy,
  type OrganizationExecutionPolicyResponse as Response,
} from '@fasrun/plugin-orchestration-common';

export interface OrgPolicyProps {
  navigate: (path: string) => void;
  notify?: (message: string) => void;
  markDirty?: (dirty: boolean) => void;
  api?: {
    loadOrgExecutionPolicy: (signal: AbortSignal) => Promise<Response>;
    saveOrgExecutionPolicy: (value: Policy) => Promise<Response>;
  };
}
export function OrgExecutionPolicyPage({ api, navigate, notify, markDirty }: OrgPolicyProps) {
  const [data, setData] = useState<Response>();
  const [draft, setDraft] = useState<Policy>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const dirty = !!data && JSON.stringify(data.policy) !== JSON.stringify(draft);
  useEffect(() => {
    markDirty?.(dirty);
    return () => markDirty?.(false);
  }, [dirty, markDirty]);
  const load = api?.loadOrgExecutionPolicy;
  function apply(value: Response) {
    setData(value);
    setDraft(value.policy);
    setError('');
  }
  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    setError('');
    void load(controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) apply(value);
      },
      (err: Error) => {
        if (!controller.signal.aborted) setError(err.message || '获取组织执行策略失败');
      },
    );
    return () => controller.abort();
  }, [load, retry]);
  const parsed = OrganizationExecutionPolicySchema.safeParse(draft);
  const invalid =
    dirty && !parsed.success
      ? (parsed.error.issues.find((x) => x.code === 'custom')?.message ?? '请检查各项数值范围和节点版本格式')
      : '';
  async function save() {
    if (!data?.canEdit || !api || !parsed.success || saving || !dirty) return;
    setSaving(true);
    try {
      apply(await api.saveOrgExecutionPolicy(parsed.data));
      notify?.('组织执行策略已保存');
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存组织执行策略失败');
    } finally {
      setSaving(false);
    }
  }
  function change(update: Partial<Policy>) {
    setDraft((old) => old && { ...old, ...update });
    setError('');
  }
  type NumericKey = { [K in keyof Policy]-?: Policy[K] extends number | null ? K : never }[keyof Policy];
  function numberInput(key: NumericKey, label: string, min: number, max: number) {
    return (
      <div className="ep-number-row">
        <label htmlFor={`ep-org-${key}`}>{label}</label>
        <NumberInput
          id={`ep-org-${key}`}
          min={min}
          max={max}
          required={key !== 'maxPendingDecisionsCap'}
          placeholder={key === 'maxPendingDecisionsCap' ? '不限' : undefined}
          value={draft?.[key] || null}
          onValueChange={(value) => change({ [key]: key === 'maxPendingDecisionsCap' ? value : (value ?? 0) })}
        />
      </div>
    );
  }
  const versions = data?.platformBaseline.nodeVersionPolicy;
  function versionInput(
    key: 'minNodeVersion' | 'maxNodeVersion' | 'recommendedNodeVersion',
    label: string,
    placeholder?: string,
  ) {
    return (
      <label>
        {label}
        <input
          value={draft?.[key] ?? ''}
          placeholder={placeholder ?? '不限'}
          onChange={(e) => change({ [key]: e.target.value.trim() || null })}
        />
      </label>
    );
  }
  const disabled = !data?.canEdit || saving;
  return (
    <section className="ep-policy" data-testid="page-admin-execution-governance">
      <header>
        <h2>组织执行策略</h2>
        <nav>
          {[
            ['排队与调度', '/works?tab=queue'],
            ['执行链路', '/works?tab=traces'],
            ['执行节点', '/machines'],
          ].map(([text, path]) => (
            <button type="button" key={path} className="ep-link" onClick={() => navigate(path!)}>
              {text} ↗
            </button>
          ))}
        </nav>
      </header>
      <Alert className="ep-note">
        配置全组织执行红线、默认参数与链路留存。各团队可在组织红线内微调，实时运维请前往工作台。
      </Alert>
      {!api ? (
        <p>请连接服务后查看组织执行策略</p>
      ) : data && draft && versions ? (
        <form
          noValidate
          onSubmit={(ev) => {
            ev.preventDefault();
            void save();
          }}
        >
          <div className="ep-grid">
            <fieldset disabled={disabled}>
              <h3>组织并发与默认额度</h3>
              {numberInput('orgMaxConcurrency', '组织总并发上限', 1, data.platformBaseline.platformMaxConcurrency)}
              {numberInput('defaultTeamMaxConcurrency', '默认团队并发上限', 1, draft.orgMaxConcurrency)}
              <small>
                平台允许最多 {data.platformBaseline.platformMaxConcurrency} 并发。团队并发不得超过组织总并发。
              </small>
              {numberInput('maxPendingDecisionsCap', '团队待决定积压硬顶', 1, 2147483647)}
              <small>留空不设硬顶。收紧上限后，超出上限的团队按新上限执行。</small>
            </fieldset>
            <fieldset disabled={disabled}>
              <h3>预算降级与豁免红线</h3>
              {numberInput('budgetDowngradeThresholdPct', '月度预算降级阈值（%）', 50, 100)}
              <small>允许 50%–100%，仅按团队 API 费用计算。</small>
              <label>
                <Switch
                  checked={draft.allowP1BudgetExempt}
                  onChange={(ev) => change({ allowP1BudgetExempt: ev.target.checked })}
                />
                允许团队开启 P1 豁免降级，转超预算放行审批
              </label>
              {!draft.allowP1BudgetExempt && <small>保存后立即覆盖所有团队的豁免设置，P1 任务也将自动降级。</small>}
            </fieldset>
            <fieldset disabled={disabled}>
              <h3>L1 / L2 超时升级默认与上限</h3>
              {numberInput('defaultL1EscalationMinutes', 'L1 默认宽限（分钟）', 5, 1440)}
              {numberInput('maxL1EscalationMinutes', 'L1 宽限上限（分钟）', 5, 1440)}
              {numberInput('defaultL2EscalationMinutes', 'L2 默认宽限（分钟）', 5, 2880)}
              {numberInput('maxL2EscalationMinutes', 'L2 宽限上限（分钟）', 5, 2880)}
              <small>L1 为 5–1440 分钟，L2 为 5–2880 分钟。两级宽限均从待办截止时间起算。</small>
            </fieldset>
            <fieldset disabled={disabled}>
              <legend>自动探索（Autopilot）策略上限</legend>
              <AutopilotPolicyFields
                value={draft.autopilot ?? {}}
                disabled={disabled}
                onChange={(patch) => change({ autopilot: { ...draft.autopilot, ...patch } })}
              />
            </fieldset>
            <fieldset disabled={disabled}>
              <h3>节点版本准入基线与链路留存</h3>
              <small>
                平台允许 {versions.minSupportedVersion} 至 {versions.maxSupportedVersion ?? '不限'}，推荐{' '}
                {versions.recommendedVersion ?? '未指定'}。留空继承平台基线。
              </small>
              {versionInput('minNodeVersion', '最低支持版本', versions.minSupportedVersion)}
              {versionInput('recommendedNodeVersion', '推荐版本', versions.recommendedVersion)}
              {versionInput('maxNodeVersion', '最高支持版本', versions.maxSupportedVersion)}
              {numberInput('traceRetentionDays', '执行链路与日志留存天数', 7, 365)}
              <small>允许 7–365 天。系统定期删除超过留存期的链路、日志和指标，删除后无法恢复。</small>
            </fieldset>
          </div>
          {invalid && <p role="alert">{invalid}</p>}
          <footer>
            {data.canEdit ? (
              <>
                {dirty && <span>有未保存的修改</span>}
                <Button type="button" disabled={!dirty || saving} onClick={() => apply(data)}>
                  重置
                </Button>
                <Button type="submit" variant="primary" disabled={!!invalid || !dirty || saving}>
                  保存
                </Button>
              </>
            ) : (
              <span>只读 · 仅组织管理员可修改组织执行策略</span>
            )}
          </footer>
        </form>
      ) : (
        !error && (
          <div className="ep-grid" aria-busy="true">
            {[1, 2, 3, 4].map((k) => (
              <div className="ep-skeleton" key={k} />
            ))}
          </div>
        )
      )}
      {error && (
        <p role="alert">
          {error}{' '}
          {!data && (
            <button type="button" onClick={() => setRetry(retry + 1)}>
              重试
            </button>
          )}
        </p>
      )}
    </section>
  );
}
