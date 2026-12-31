import { type ReactNode, useEffect, useState } from 'react';
import { Button, Info } from '@fasrun/ui';
import {
  TeamExecutionPolicySchema,
  type TeamExecutionPolicy,
  type TeamExecutionPolicyResponse,
} from '@fasrun/plugin-orchestration-common';

type Form = TeamExecutionPolicy & { maxPendingDecisions: number };
export interface PolicyProps {
  teamId: string;
  navigate: (path: string) => void;
  notify?: (message: string) => void;
  markDirty?: (value: boolean) => void;
  api?: {
    loadExecutionPolicy: (teamId: string, signal: AbortSignal) => Promise<TeamExecutionPolicyResponse>;
    saveExecutionPolicy: (
      teamId: string,
      body: Partial<TeamExecutionPolicy> & { maxPendingDecisions?: number },
    ) => Promise<TeamExecutionPolicyResponse>;
  };
}
function fields({ policy, pendingDecisionLimit }: TeamExecutionPolicyResponse): Form {
  const {
    teamMaxConcurrency,
    defaultPriority,
    budgetDowngradeExemptP1,
    l1EscalationMinutes,
    l2EscalationMinutes,
    preferredNodeLabels,
  } = policy;
  return {
    teamMaxConcurrency,
    defaultPriority,
    budgetDowngradeExemptP1,
    l1EscalationMinutes,
    l2EscalationMinutes,
    preferredNodeLabels,
    maxPendingDecisions: pendingDecisionLimit.maxPendingDecisions,
  };
}
function PolicyGroup({ title, disabled, children }: { title: string; disabled?: boolean; children: ReactNode }) {
  return (
    <fieldset disabled={disabled}>
      <legend>{title}</legend>
      <div className="ep-fields">
        <div className="ep-row ep-columns" aria-hidden="true">
          <span>配置项</span>
          <span>策略设置</span>
        </div>
        {children}
      </div>
    </fieldset>
  );
}

function PolicyRow({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="ep-row">
      {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <span>{label}</span>}
      <div className="ep-value">{children}</div>
    </div>
  );
}

export function TeamExecutionPolicyPage({ teamId, api, navigate, markDirty, notify }: PolicyProps) {
  const [data, setData] = useState<TeamExecutionPolicyResponse>();
  const [draft, setDraft] = useState<Form>();
  const [tag, setTag] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);
  const dirty = !!data && (JSON.stringify(draft) !== JSON.stringify(fields(data)) || !!tag.trim());
  useEffect(() => {
    markDirty?.(dirty);
    return () => markDirty?.(false);
  }, [dirty, markDirty]);
  const load = api?.loadExecutionPolicy;
  function apply(value: TeamExecutionPolicyResponse) {
    setData(value);
    setDraft(fields(value));
    setTag('');
    setError('');
  }
  useEffect(() => {
    if (!teamId || !load) return;
    const controller = new AbortController();
    setError('');
    void load(teamId, controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) apply(value);
      },
      (err: Error) => {
        if (!controller.signal.aborted) setError(err.message || '获取执行策略失败');
      },
    );
    return () => controller.abort();
  }, [load, teamId, retry]);
  function change(patch: Partial<Form>) {
    setDraft((old) => old && { ...old, ...patch });
    setError('');
  }
  function labels() {
    return [...new Set([...(draft?.preferredNodeLabels ?? []), ...tag.split(/[\s,，]+/).filter(Boolean)])];
  }
  function addTag() {
    if (!TeamExecutionPolicySchema.shape.preferredNodeLabels.safeParse(labels()).success) {
      setError('最多 32 个标签，每个标签限 64 个字符，请使用文字、数字或 _ . : -');
      return;
    }
    change({ preferredNodeLabels: labels() });
    setTag('');
  }
  async function save() {
    if (!api || !data?.canEdit || !draft || saving) return;
    const { maxPendingDecisions, ...policy } = draft;
    const baseline = data.orgBaseline;
    const old = fields(data);
    const value = { ...policy, preferredNodeLabels: labels() };
    if (value.l2EscalationMinutes <= value.l1EscalationMinutes) return setError('L2 升级宽限必须大于 L1');
    if (
      (value.l1EscalationMinutes !== old.l1EscalationMinutes &&
        value.l1EscalationMinutes > baseline.maxL1EscalationMinutes) ||
      (value.l2EscalationMinutes !== old.l2EscalationMinutes &&
        value.l2EscalationMinutes > baseline.maxL2EscalationMinutes)
    )
      return setError('升级宽限不得超过组织上限');
    if (
      maxPendingDecisions !== old.maxPendingDecisions &&
      baseline.maxPendingDecisionsCap != null &&
      maxPendingDecisions > baseline.maxPendingDecisionsCap
    )
      return setError('待决定事项上限不得超过组织硬顶');
    if (
      policy.teamMaxConcurrency !== old.teamMaxConcurrency &&
      (policy.teamMaxConcurrency ?? 0) > data.orgBaseline.orgMaxConcurrency
    )
      return setError('团队最大并发数不得超过组织上限 ' + data.orgBaseline.orgMaxConcurrency);
    if (
      !TeamExecutionPolicySchema.safeParse(value).success ||
      !Number.isInteger(maxPendingDecisions) ||
      maxPendingDecisions < 1
    )
      return setError('请检查并发数、待决定上限、节点标签和升级宽限时间');
    const payload = {
      ...Object.fromEntries(
        Object.entries(value).filter(
          ([key, v]) => JSON.stringify(old[key as keyof TeamExecutionPolicy]) !== JSON.stringify(v),
        ),
      ),
      ...(data.canEditPendingLimit && maxPendingDecisions !== data.pendingDecisionLimit.maxPendingDecisions
        ? { maxPendingDecisions }
        : {}),
    };
    if (!Object.keys(payload).length) return apply(data);
    setSaving(true);
    try {
      const saved = await api.saveExecutionPolicy(teamId, payload);
      apply(saved);
      notify?.('团队执行策略已保存');
    } catch (err) {
      setError(err instanceof Error ? err.message : '执行策略保存失败');
    } finally {
      setSaving(false);
    }
  }
  const url = (path: string) =>
    !teamId ? path : path + (path.includes('?') ? '&' : '?') + 'team=' + encodeURIComponent(teamId);
  const link = (path: string, text: string) => (
    <button type="button" className="ep-link" onClick={() => navigate(url(path))}>
      {text} ↗
    </button>
  );
  const baseline = data?.orgBaseline;
  const version = baseline?.nodeVersionPolicy;
  const capped = (saved: number | null, effective?: number) =>
    saved != null && effective != null && saved > effective ? (
      <small className="ep-cap">
        当前值超出组织上限，实际运行时已自动按组织上限生效。当前受组织上限钳制为 {effective}
      </small>
    ) : null;
  return (
    <section className="ep-policy" data-testid="page-admin-execution-policy">
      <header>
        <h2>执行策略</h2>
        <nav>
          {link('/works?tab=queue', '排队与调度')}
          {link('/works?tab=traces', '执行链路')}
          {link('/machines', '执行节点')}
        </nav>
      </header>
      <p className="ep-note">
        <Info size={16} />
        仅配置本团队静态执行边界与升级规则。实时排队、链路追踪与节点排空请前往工作台。
      </p>
      {!teamId || !api ? (
        <p>{teamId ? '请连接服务后查看团队执行策略' : '请选择团队'}</p>
      ) : data && draft && baseline ? (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="ep-groups">
            <PolicyGroup title="并发与队列默认值" disabled={!data.canEdit || saving}>
              <PolicyRow label="团队最大并发数" htmlFor="ep-concurrency">
                <input
                  id="ep-concurrency"
                  type="number"
                  min={1}
                  max={baseline.orgMaxConcurrency}
                  disabled={draft.teamMaxConcurrency === null}
                  value={(draft.teamMaxConcurrency ?? baseline.defaultTeamMaxConcurrency) || ''}
                  onChange={(e) => change({ teamMaxConcurrency: Number(e.target.value) })}
                />
                <label>
                  <input
                    type="checkbox"
                    checked={draft.teamMaxConcurrency === null}
                    onChange={(e) =>
                      change({ teamMaxConcurrency: e.target.checked ? null : baseline.defaultTeamMaxConcurrency })
                    }
                  />
                  继承组织默认（当前 {baseline.defaultTeamMaxConcurrency}）
                </label>

                <small>不得超过组织上限 {baseline.orgMaxConcurrency}</small>
                {capped(data.policy.teamMaxConcurrency, data.policy.effectiveTeamMaxConcurrency)}
              </PolicyRow>
              <PolicyRow label="默认任务优先级" htmlFor="ep-priority">
                <select
                  id="ep-priority"
                  value={draft.defaultPriority}
                  onChange={(e) => change({ defaultPriority: e.target.value as Form['defaultPriority'] })}
                >
                  {['P1', 'P2', 'P3'].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </PolicyRow>
              <PolicyRow label="默认优选节点标签" htmlFor="ep-labels">
                <input
                  id="ep-labels"
                  type="text"
                  value={tag}
                  placeholder="linux、gpu、pay-runner"
                  onChange={(e) => setTag(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                />

                <div className="ep-tags">
                  {draft.preferredNodeLabels.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => change({ preferredNodeLabels: draft.preferredNodeLabels.filter((x) => x !== v) })}
                    >
                      {v}
                      {data.canEdit ? ' ×' : ''}
                    </button>
                  ))}
                  {tag.trim() && (
                    <button type="button" onClick={addTag}>
                      添加标签
                    </button>
                  )}
                </div>
              </PolicyRow>
            </PolicyGroup>
            <PolicyGroup title="待决定积压阈值" disabled={!data.canEdit || saving}>
              <PolicyRow label="待决定事项上限" htmlFor="ep-pending">
                <input
                  id="ep-pending"
                  type="number"
                  min={1}
                  disabled={!data.canEditPendingLimit}
                  max={baseline.maxPendingDecisionsCap ?? undefined}
                  value={draft.maxPendingDecisions || ''}
                  onChange={(e) => {
                    if (data.canEditPendingLimit) change({ maxPendingDecisions: Number(e.target.value) });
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
            <PolicyGroup title="预算降级与超预算豁免">
              <PolicyRow label="P1 任务豁免">
                <label>
                  <input
                    type="checkbox"
                    role="switch"
                    disabled={!data.canEdit || saving || !baseline.allowP1BudgetExempt}
                    checked={baseline.allowP1BudgetExempt && draft.budgetDowngradeExemptP1}
                    onChange={(e) => change({ budgetDowngradeExemptP1: e.target.checked })}
                  />
                  达到 {baseline.budgetDowngradeThresholdPct}% 月度预算阈值时，P1 任务豁免自动降级（转为超预算放行审批）
                </label>
                {!baseline.allowP1BudgetExempt && (
                  <small className="ep-cap">已由组织执行策略全局禁用，请联系组织管理员</small>
                )}
                {link('/admin/team/budgets', '配置团队月度预算')}
              </PolicyRow>
            </PolicyGroup>
            <PolicyGroup title="超时升级规则与节点版本基线" disabled={!data.canEdit || saving}>
              <PolicyRow label="L1 升级宽限（分钟）" htmlFor="ep-l1">
                <input
                  id="ep-l1"
                  type="number"
                  min={5}
                  max={baseline.maxL1EscalationMinutes}
                  value={draft.l1EscalationMinutes || ''}
                  onChange={(e) => change({ l1EscalationMinutes: Number(e.target.value) })}
                />
                <small>
                  组织默认 {baseline.defaultL1EscalationMinutes} 分钟，允许范围 5–{baseline.maxL1EscalationMinutes}{' '}
                  分钟。提醒触发人和团队负责人。
                </small>
                {capped(data.policy.l1EscalationMinutes, data.effective?.l1EscalationMinutes)}
              </PolicyRow>
              <PolicyRow label="L2 升级宽限（分钟）" htmlFor="ep-l2">
                <input
                  id="ep-l2"
                  type="number"
                  min={5}
                  max={baseline.maxL2EscalationMinutes}
                  value={draft.l2EscalationMinutes || ''}
                  onChange={(e) => change({ l2EscalationMinutes: Number(e.target.value) })}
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
          </div>
          <footer>
            {data.canEdit ? (
              <>
                {dirty && <span>有未保存的修改</span>}
                <Button type="button" disabled={!dirty || saving} onClick={() => apply(data)}>
                  重置
                </Button>
                <Button variant="primary" type="submit" disabled={!dirty || saving}>
                  保存
                </Button>
              </>
            ) : (
              <span>只读 · 当前账号无执行策略修改权限</span>
            )}
          </footer>
        </form>
      ) : (
        !error && (
          <div className="ep-groups" aria-busy="true">
            {[1, 2, 3, 4].map((n) => (
              <div className="ep-skeleton" key={n} />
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
