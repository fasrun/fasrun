import { AutopilotPolicyFields } from './AutopilotPolicyFields.js';
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react';
import { Button, Alert, Switch, Input, NumberInput, Select, type ShellToast, Tag, X } from '@fasrun/ui';
import {
  DEFAULT_TEAM_EXECUTION_POLICY,
  UpdateTeamExecutionPolicySchema,
  type TeamExecutionPolicy,
  type TeamExecutionPolicyResponse,
} from '@fasrun/plugin-orchestration-common';

type Form = TeamExecutionPolicy & { maxPendingDecisions: number };
export interface PolicyProps {
  teamId: string;
  canViewTemplates?: boolean;
  navigate: (path: string) => void;
  notify?: (message: string) => void;
  toast?: (item: ShellToast) => void;
  markDirty?: (value: boolean) => void;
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
type Group = 'queue' | 'pending' | 'budget' | 'timeouts' | 'autopilot';
type Edit = { patch: Partial<Form>; readyAt: number; failure?: string };
type GroupProps = {
  title: string;
  disabled: boolean;
  reset?: () => void;
  canReset: boolean;
  retry?: () => void;
  error?: string | undefined;
};

function PolicyGroup({
  title,
  disabled,
  reset,
  canReset,
  retry,
  error,
  children,
}: GroupProps & { children: ReactNode }) {
  return (
    <fieldset disabled={disabled}>
      <legend>
        <span className="ep-group-heading">
          <span>{title}</span>
          {reset && (
            <Button
              type="button"
              variant="ghost"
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
        <button
          type="button"
          aria-label="清空标签输入"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            input.current?.focus();
            onChange('');
          }}
        >
          <X size={11} aria-hidden="true" />
        </button>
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

function TeamPolicyEditor({ teamId, canViewTemplates, api, navigate, markDirty, notify, toast }: PolicyProps) {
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
    ...edits.autopilot?.patch,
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
    const id = 'execution-policy-' + teamId;
    const timer = setTimeout(() => toast?.({ id, tone: 'loading', message: '保存中', closable: false }), 300);
    try {
      const result = await api.saveExecutionPolicy(teamId, payload);
      setData(result);
      finish();
      const message = result.clampedFields?.length
        ? '已按组织上限钳位：' + result.clampedFields.join('、')
        : '团队执行策略已保存';
      if (toast) toast({ id, tone: 'success', message });
      else notify?.(message);
    } catch (err) {
      const failure = err instanceof Error && err.message ? err.message : '执行策略保存失败';
      finish(failure);
      toast?.({ id, tone: 'error', message: failure });
    } finally {
      clearTimeout(timer);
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
    const labels = [...new Set([...draft.preferredNodeLabels, ...tag.split(labelSeparator).filter(Boolean)])];
    change('queue', { preferredNodeLabels: labels });
    setTag('');
  }
  const baseline = data?.orgBaseline;
  const inherited = !Object.keys(draft?.autopilot ?? {}).length;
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
      <Alert className="ep-note">更改后自动保存。重置仅恢复当前分组的默认值。</Alert>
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
            title="待决定积压阈值"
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
          <PolicyGroup title="自动探索与棘轮策略" {...groupProps('autopilot', { autopilot: {} })}>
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
