import { type ReactNode, useEffect, useEffectEvent, useState } from 'react';
import { Button, Info } from '@fasrun/ui';
import {
  DEFAULT_TEAM_EXECUTION_POLICY,
  UpdateTeamExecutionPolicySchema,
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
type Group = 'queue' | 'pending' | 'budget' | 'timeouts';
type Edit = { patch: Partial<Form>; readyAt: number; failure?: string };
type GroupProps = {
  title: string;
  disabled: boolean;
  reset?: () => void;
  canReset: boolean;
  retry?: () => void;
  error?: string | undefined;
  saving: boolean;
};

function PolicyGroup({
  title,
  disabled,
  reset,
  canReset,
  retry,
  error,
  saving,
  children,
}: GroupProps & { children: ReactNode }) {
  return (
    <fieldset disabled={disabled}>
      <legend>
        <span className="ep-group-heading">
          <span>{title}</span>
          {saving && <small role="status">正在保存…</small>}
          {reset && (
            <Button
              size="sm"
              type="button"
              variant="secondary"
              style={{ height: 30, paddingInline: 15, fontSize: 14, color: 'var(--fasrun-color-text-secondary)' }}
              disabled={!canReset}
              aria-label={'重置' + title}
              title="恢复本组默认值并自动保存"
              onClick={reset}
            >
              重置
            </Button>
          )}
        </span>
      </legend>
      {error && (
        <div role="alert">
          {error}{' '}
          {retry && (
            <Button size="sm" type="button" onClick={retry}>
              重试
            </Button>
          )}
        </div>
      )}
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

function TeamPolicyEditor({ teamId, api, navigate, markDirty, notify }: PolicyProps) {
  const [data, setData] = useState<TeamExecutionPolicyResponse>();
  const [tag, setTag] = useState('');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [edits, setEdits] = useState<Partial<Record<Group, Edit>>>({});
  const [saving, setSaving] = useState<Group>();
  const dirty = !!tag.trim() || Object.keys(edits).length > 0;
  useEffect(() => {
    markDirty?.(dirty);
    return () => markDirty?.(false);
  }, [dirty, markDirty]);

  const load = useEffectEvent(async (signal: AbortSignal) => {
    if (!api) return;
    try {
      const loaded = await api.loadExecutionPolicy(teamId, signal);
      if (!signal.aborted) setData(loaded);
    } catch (err) {
      if (!signal.aborted) setError(err instanceof Error ? err.message : '获取执行策略失败');
    }
  });
  const connected = !!api;
  useEffect(() => {
    if (!teamId || !connected) return;
    const controller = new AbortController();
    setError('');
    void load(controller.signal);
    return () => controller.abort();
  }, [teamId, connected, retry]);

  const saved = data && fields(data);
  const draft = saved && {
    ...saved,
    ...edits.queue?.patch,
    ...edits.pending?.patch,
    ...edits.budget?.patch,
    ...edits.timeouts?.patch,
  };
  function editable(group: Group) {
    return (
      !!data?.canEdit &&
      (group !== 'pending' || data.canEditPendingLimit) &&
      (group !== 'budget' || data.orgBaseline.allowP1BudgetExempt)
    );
  }
  function change(group: Group, patch: Partial<Form>, delay = 0) {
    if (!editable(group)) return;
    const readyAt = Date.now() + delay;
    setEdits((prev) => ({ ...prev, [group]: { patch: { ...prev[group]?.patch, ...patch }, readyAt } }));
  }
  function issue(group: Group) {
    const edit = edits[group];
    if (!data || !edit) return;
    return edit.failure ?? validate(edit.patch, data);
  }

  // Serialize partial writes. A response updates the baseline, never another group's
  // draft or edits made while this request was in flight.
  const next = (Object.keys(edits) as Group[])
    .filter((group) => editable(group) && !issue(group))
    .sort((a, b) => edits[a]!.readyAt - edits[b]!.readyAt)[0];
  const edit = next && edits[next];
  const persist = useEffectEvent(async (group: Group, current: Edit) => {
    if (!api || !saved || saving || edits[group] !== current || !editable(group) || issue(group)) return;
    const payload = Object.fromEntries(
      Object.entries(current.patch).filter(
        ([key, value]) => JSON.stringify(saved[key as keyof Form]) !== JSON.stringify(value),
      ),
    );
    const finish = (failure?: string) =>
      setEdits((prev) => {
        if (prev[group] !== current) return prev;
        const remaining = { ...prev };
        if (failure) remaining[group] = { ...current, failure };
        else delete remaining[group];
        return remaining;
      });
    if (!Object.keys(payload).length) return finish();
    setSaving(group);
    try {
      const result = await api.saveExecutionPolicy(teamId, payload);
      setData(result);
      finish();
      notify?.('团队执行策略已保存');
    } catch (err) {
      finish(err instanceof Error && err.message ? err.message : '执行策略保存失败');
    } finally {
      setSaving(undefined);
    }
  });
  useEffect(() => {
    if (!next || !edit || saving) return;
    const timer = setTimeout(() => void persist(next, edit), Math.max(0, edit.readyAt - Date.now()));
    return () => clearTimeout(timer);
  }, [next, edit, saving]);
  function groupProps(group: Group, defaults: Partial<Form>) {
    return {
      disabled: group !== 'budget' && !editable(group),
      canReset: editable(group),
      saving: saving === group,
      error: issue(group),
      ...(data?.canEdit && {
        reset: () => {
          if (group === 'queue') setTag('');
          change(group, defaults);
        },
      }),
      ...(edits[group]?.failure && { retry: () => change(group, {}) }),
    };
  }
  function addTag() {
    if (!draft || !tag.trim()) return;
    const labels = [...new Set([...draft.preferredNodeLabels, ...tag.split(/[\s,，]+/).filter(Boolean)])];
    change('queue', { preferredNodeLabels: labels });
    setTag('');
  }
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
      </header>
      <p className="ep-note">
        <Info size={16} />
        更改后自动保存。重置仅恢复当前分组的默认值。
      </p>
      {!teamId || !api ? (
        <p>{teamId ? '请连接服务后查看团队执行策略' : '请选择团队'}</p>
      ) : data && draft && baseline ? (
        <div className="ep-groups">
          {!data.canEdit && <small>只读 · 当前账号无执行策略修改权限</small>}
          <PolicyGroup
            title="并发与队列默认值"
            {...groupProps('queue', {
              teamMaxConcurrency: null,
              defaultPriority: DEFAULT_TEAM_EXECUTION_POLICY.defaultPriority,
              preferredNodeLabels: [],
            })}
          >
            <PolicyRow label="团队最大并发数" htmlFor="ep-concurrency">
              <input
                id="ep-concurrency"
                type="number"
                min={1}
                max={baseline.orgMaxConcurrency}
                disabled={draft.teamMaxConcurrency === null}
                value={(draft.teamMaxConcurrency ?? baseline.defaultTeamMaxConcurrency) || ''}
                onChange={(e) => change('queue', { teamMaxConcurrency: Number(e.target.value) }, 500)}
              />
              <label>
                <input
                  type="checkbox"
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
              <select
                id="ep-priority"
                value={draft.defaultPriority}
                onChange={(e) => change('queue', { defaultPriority: e.target.value as Form['defaultPriority'] })}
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
                onBlur={addTag}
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
                    onClick={() =>
                      change('queue', { preferredNodeLabels: draft.preferredNodeLabels.filter((x) => x !== v) })
                    }
                  >
                    {v}
                    {data.canEdit ? ' ×' : ''}
                  </button>
                ))}
              </div>
            </PolicyRow>
          </PolicyGroup>
          <PolicyGroup
            title="待决定积压阈值"
            {...groupProps('pending', {
              maxPendingDecisions: Math.min(
                data.pendingDecisionLimit.defaultMaxPendingDecisions,
                baseline.maxPendingDecisionsCap ?? Infinity,
              ),
            })}
          >
            <PolicyRow label="待决定事项上限" htmlFor="ep-pending">
              <input
                id="ep-pending"
                type="number"
                min={1}
                disabled={!data.canEditPendingLimit}
                max={baseline.maxPendingDecisionsCap ?? undefined}
                value={draft.maxPendingDecisions || ''}
                onChange={(e) => {
                  if (data.canEditPendingLimit) change('pending', { maxPendingDecisions: Number(e.target.value) }, 500);
                }}
              />

              <small>
                组织硬顶 {baseline.maxPendingDecisionsCap ?? '不限'} · 当前团队 {data.pendingDecisionLimit.memberCount}{' '}
                人，推荐值为成员数 × 5（
                {data.pendingDecisionLimit.defaultMaxPendingDecisions}）
              </small>
              {capped(data.pendingDecisionLimit.maxPendingDecisions, data.effective?.maxPendingDecisions)}
              {!data.canEditPendingLimit && <small>只读 · 调整此项需要主动工作管理权限</small>}
              <p>达到上限后仅暂停主动与定时发起，人工发起的工作不受影响。</p>
            </PolicyRow>
          </PolicyGroup>
          <PolicyGroup
            title="预算降级与超预算豁免"
            {...groupProps('budget', { budgetDowngradeExemptP1: baseline.allowP1BudgetExempt })}
          >
            <PolicyRow label="P1 任务豁免">
              <label>
                <input
                  type="checkbox"
                  role="switch"
                  disabled={!editable('budget')}
                  checked={baseline.allowP1BudgetExempt && draft.budgetDowngradeExemptP1}
                  onChange={(e) => change('budget', { budgetDowngradeExemptP1: e.target.checked })}
                />
                达到 {baseline.budgetDowngradeThresholdPct}% 月度预算阈值时，P1 任务豁免自动降级（转为超预算放行审批）
              </label>
              {!baseline.allowP1BudgetExempt && (
                <small className="ep-cap">已由组织执行策略全局禁用，请联系组织管理员</small>
              )}
              <button
                type="button"
                className="ep-budget-link"
                onClick={() => navigate('/admin/team/budgets?team=' + encodeURIComponent(teamId))}
              >
                配置团队月度预算
              </button>
            </PolicyRow>
          </PolicyGroup>
          <PolicyGroup
            title="超时升级规则与节点版本基线"
            {...groupProps('timeouts', {
              l1EscalationMinutes: baseline.defaultL1EscalationMinutes,
              l2EscalationMinutes: baseline.defaultL2EscalationMinutes,
            })}
          >
            <PolicyRow label="L1 升级宽限（分钟）" htmlFor="ep-l1">
              <input
                id="ep-l1"
                type="number"
                min={5}
                max={baseline.maxL1EscalationMinutes}
                value={draft.l1EscalationMinutes || ''}
                onChange={(e) => change('timeouts', { l1EscalationMinutes: Number(e.target.value) }, 500)}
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
                onChange={(e) => change('timeouts', { l2EscalationMinutes: Number(e.target.value) }, 500)}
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
