import { useEffect, useState } from 'react';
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
      body: TeamExecutionPolicy & { maxPendingDecisions?: number },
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
    const value = { ...policy, preferredNodeLabels: labels() };
    if ((policy.teamMaxConcurrency ?? 0) > data.orgBaseline.orgMaxConcurrency)
      return setError('团队最大并发数不得超过组织上限 ' + data.orgBaseline.orgMaxConcurrency);
    if (
      !TeamExecutionPolicySchema.safeParse(value).success ||
      !Number.isInteger(maxPendingDecisions) ||
      maxPendingDecisions < 1
    )
      return setError('请检查并发数、待决定上限、节点标签和升级宽限时间');
    setSaving(true);
    try {
      const saved = await api.saveExecutionPolicy(teamId, {
        ...value,
        ...(maxPendingDecisions !== data.pendingDecisionLimit.maxPendingDecisions ? { maxPendingDecisions } : {}),
      });
      apply(saved);
      notify?.('团队执行策略已保存');
    } catch (err) {
      setError(err instanceof Error ? err.message : '执行策略保存失败');
    } finally {
      setSaving(false);
    }
  }
  const url = (path: string) => path + (path.includes('?') ? '&' : '?') + 'team=' + encodeURIComponent(teamId);
  const link = (path: string, text: string) => (
    <button type="button" className="ep-link" onClick={() => navigate(url(path))}>
      {text} ↗
    </button>
  );
  const baseline = data?.orgBaseline;
  const version = baseline?.nodeVersionPolicy;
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
          <div className="ep-grid">
            <fieldset disabled={!data.canEdit || saving}>
              <h3>并发与队列默认值</h3>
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
              <label>
                团队最大并发数
                <input
                  type="number"
                  min={1}
                  max={baseline.orgMaxConcurrency}
                  disabled={draft.teamMaxConcurrency === null}
                  value={(draft.teamMaxConcurrency ?? baseline.defaultTeamMaxConcurrency) || ''}
                  onChange={(e) => change({ teamMaxConcurrency: Number(e.target.value) })}
                />
              </label>
              <small>不得超过组织上限 {baseline.orgMaxConcurrency}</small>
              <label>
                默认任务优先级
                <select
                  value={draft.defaultPriority}
                  onChange={(e) => change({ defaultPriority: e.target.value as Form['defaultPriority'] })}
                >
                  {['P1', 'P2', 'P3'].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                默认优选节点标签
                <input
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
              </label>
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
            </fieldset>
            <fieldset disabled={!data.canEdit || saving}>
              <h3>待决定积压阈值</h3>
              <label>
                待决定事项上限
                <input
                  type="number"
                  min={1}
                  value={draft.maxPendingDecisions || ''}
                  onChange={(e) => change({ maxPendingDecisions: Number(e.target.value) })}
                />
              </label>
              <small>
                当前团队 {data.pendingDecisionLimit.memberCount} 人，推荐值为成员数 × 5（
                {data.pendingDecisionLimit.defaultMaxPendingDecisions}）
              </small>
              <p>达到上限后仅暂停主动与定时发起，人工发起的工作不受影响。</p>
            </fieldset>
            <fieldset>
              <h3>预算降级与超预算豁免</h3>
              <label>
                <input
                  type="checkbox"
                  role="switch"
                  disabled={!data.canEdit || saving}
                  checked={draft.budgetDowngradeExemptP1}
                  onChange={(e) => change({ budgetDowngradeExemptP1: e.target.checked })}
                />
                达到 95% 月度预算阈值时，P1 任务豁免自动降级（转为超预算放行审批）
              </label>
              {link('/admin/team/budgets', '配置团队月度预算')}
            </fieldset>
            <fieldset disabled={!data.canEdit || saving}>
              <h3>超时升级规则与节点版本基线</h3>
              <label>
                L1 升级宽限（分钟）
                <input
                  type="number"
                  min={5}
                  max={1440}
                  value={draft.l1EscalationMinutes || ''}
                  onChange={(e) => change({ l1EscalationMinutes: Number(e.target.value) })}
                />
              </label>
              <small>5–1440 分钟，提醒触发人和团队负责人</small>
              <label>
                L2 升级宽限（分钟）
                <input
                  type="number"
                  min={5}
                  max={2880}
                  value={draft.l2EscalationMinutes || ''}
                  onChange={(e) => change({ l2EscalationMinutes: Number(e.target.value) })}
                />
              </label>
              <small>5–2880 分钟，升级至组织管理员或运维</small>
              <b>当前生效的组织/平台节点准入基线</b>
              <p>
                最低支持版本 {version?.minSupportedVersion} · 推荐版本 {version?.recommendedVersion ?? '未指定'} ·
                最高支持版本 {version?.maxSupportedVersion ?? '不限'}
              </p>
            </fieldset>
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
          <div className="ep-grid" aria-busy="true">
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
