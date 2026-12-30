import { useEffect, useState, type FormEvent } from 'react';
import { Input, Button, Card } from '@fasrun/ui';
import type {
  ScheduleRuleRecord,
  ScheduleTriggerOutcome,
  ProactiveRuleRecord,
  ProactiveObservationRecord,
  ProactivePolicyRecord,
  ProactiveEventEvaluationResult,
  ProactiveMode,
  CreateScheduleRulePayload,
  CreateProactiveRulePayload,
  EvaluateProactiveEventPayload,
  UpsertProactivePolicyPayload,
} from '@fasrun/plugin-orchestration-common';

type Account = {
  orgId: string;
  id: string;
  name: string;
  scopeType: 'organization' | 'team';
  scopeRefId: string;
  deactivatedAt: string | null;
};
type Catalog = {
  schedules: ScheduleRuleRecord[];
  rules: ProactiveRuleRecord[];
  policies: ProactivePolicyRecord[];
  observations: ProactiveObservationRecord[];
  accounts: Account[];
  repos: { id: string; repo: string; teamId: string }[];
  flows: { id: string; name: string }[];
};
export interface AutomationApi {
  teamIds?: readonly string[];
  scope: string;
  orgId: string;
  teamId: string | null;
  label: (id: string) => string;
  admin: boolean;
  canCreate: boolean;
  load: (signal: AbortSignal) => Promise<Catalog>;
  createAccount: (team: string) => Promise<string>;
  createSchedule: (payload: CreateScheduleRulePayload) => Promise<unknown>;
  createRule: (payload: CreateProactiveRulePayload) => Promise<unknown>;
  toggle: (kind: 'schedules' | 'proactive/rules', id: string, enabled: boolean) => Promise<unknown>;
  trigger: (id: string) => Promise<ScheduleTriggerOutcome>;
  evaluate: (payload: EvaluateProactiveEventPayload) => Promise<ProactiveEventEvaluationResult>;
  policy: (payload: UpsertProactivePolicyPayload) => Promise<unknown>;
  decide: (id: string, action: 'convert' | 'ignore') => Promise<unknown>;
}
const modes: ProactiveMode[] = ['off', 'observe', 'auto'];
const modeNames = { off: '关闭', observe: '观察', auto: '自动' };
const presets = [
  ['每小时', '0 * * * *'],
  ['每天 03:00', '0 3 * * *'],
  ['工作日 09:00', '0 9 * * 1-5'],
  ['每周一 09:00', '0 9 * * 1'],
];
const failure = (e: unknown) => (e instanceof Error ? e.message : '操作失败，请重试');
const skipNames: Record<string, string> = {
  rule_disabled: '规则停用',
  paused_by_pending_limit: '团队待决定数量已达上限',
  previous_work_still_active: '上次工作仍在进行中',
};

export function AutomationPanel({
  api,
  organizationTimezone = 'Asia/Shanghai',
}: {
  api: AutomationApi;
  organizationTimezone?: string;
}) {
  const [catalog, setCatalog] = useState<Catalog>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [team, setTeam] = useState(api.teamId ?? '');
  const [editor, setEditor] = useState<'cron' | 'hook'>();
  const [account, setAccount] = useState('');
  const [cron, setCron] = useState('0 3 * * *');
  const [confirm, setConfirm] = useState<'team' | 'organization'>();
  const [signal] = useState(() => new AbortController());
  useEffect(() => {
    const initial = new AbortController();
    void api
      .load(initial.signal)
      .then((data) => {
        if (!initial.signal.aborted) setCatalog(data);
      })
      .catch((e: unknown) => {
        if (!initial.signal.aborted) setError(failure(e));
      });
    return () => initial.abort();
  }, [api]);
  async function run(task: () => Promise<string>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      setMessage(await task());
      setCatalog(await api.load(signal.signal));
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  const notice = (
    <>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </>
  );
  if (!catalog)
    return (
      <section>
        <h1>主动工作</h1>
        {notice}
        {error ? (
          <Button disabled={busy} onClick={() => void run(() => Promise.resolve(''))}>
            重新加载
          </Button>
        ) : (
          <p>正在读取规则…</p>
        )}
      </section>
    );
  const data = catalog;
  const teams = api.teamIds ?? [
    ...new Set(
      [...data.repos, ...data.schedules, ...data.rules, ...data.observations].map((r) => r.teamId).filter(Boolean),
    ),
  ];
  const teamId = team || teams[0] || '';
  const repos = data.repos.filter((r) => r.teamId === teamId);
  const accounts = data.accounts.filter((a) =>
    a.scopeType === 'organization' ? a.scopeRefId === api.orgId : a.scopeRefId === teamId,
  );
  const orgMode =
    data.policies.find((p) => p.scopeType === 'organization' && p.scopeRefId === api.orgId)?.mode ?? 'observe';
  const teamMode = data.policies.find((p) => p.scopeType === 'team' && p.scopeRefId === teamId)?.mode ?? orgMode;
  const effective = modes.indexOf(orgMode) < modes.indexOf(teamMode) ? orgMode : teamMode;
  const flowName = (id: string | null) => (id ? (data.flows.find((f) => f.id === id)?.name ?? id) : '自动路由');
  const rules = data.rules.filter((r) => r.teamId === teamId);
  const schedules = data.schedules.filter((r) => r.teamId === teamId);
  const observations = data.observations.filter((r) => r.teamId === teamId);
  function policy(scopeType: 'team' | 'organization', mode: ProactiveMode) {
    setConfirm(undefined);
    void run(async () => {
      await api.policy({
        scopeType,
        scopeRefId: scopeType === 'team' ? teamId : api.orgId,
        mode,
        orgAdminConfirmed: mode === 'auto',
      });
      return '接收模式已更新';
    });
  }
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const text = (key: string) => {
      const value = form.get(key);
      return typeof value === 'string' ? value.trim() : '';
    };
    const projectId = text('projectId');
    const target = repos.find((r) => r.id === projectId);
    if (!target) return setError('请选择当前团队的仓库');
    const name = text('name');
    const processTemplateId = text('flow');
    const base = { name, projectId, teamId, enabled: true, ...(processTemplateId ? { processTemplateId } : {}) };
    void run(async () => {
      if (editor === 'cron') {
        await api.createSchedule({
          ...base,
          repo: target.repo,
          cronExpr: cron.trim(),
          timezone: text('zone'),
          serviceAccountId: text('account'),
        });
      } else {
        await api.createRule({
          ...base,
          sourceSystem: text('source'),
          repoPattern: target.repo,
          matchLabels: text('labels')
            .split(/[,，]/)
            .map((s) => s.trim())
            .filter(Boolean),
          matchFields: {},
          priority: 100,
        });
      }
      setEditor(undefined);
      return '已创建规则「' + name + '」';
    });
  }
  const fields = (
    <form onSubmit={save} key={editor}>
      <label>
        规则名称
        <Input name="name" required maxLength={200} />
      </label>
      <label>
        目标仓库
        <select name="projectId" required>
          {repos.map((r) => (
            <option key={r.id} value={r.id}>
              {r.repo}
            </option>
          ))}
        </select>
      </label>
      <label>
        目标工作流
        <select name="flow">
          <option value="">自动路由</option>
          {data.flows.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      {editor === 'cron' ? (
        <>
          <label>
            Cron 预设
            <select value={presets.find((p) => p[1] === cron)?.[1] ?? ''} onChange={(e) => setCron(e.target.value)}>
              <option value="">自定义</option>
              {presets.map(([label, value]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Cron（分 时 日 月 周）
            <Input required value={cron} onChange={(e) => setCron(e.target.value)} />
          </label>
          <label>
            时区
            <Input name="zone" required defaultValue={organizationTimezone} />
          </label>
          {api.canCreate ? (
            <>
              <label>
                服务账号
                <select
                  name="account"
                  required
                  value={account || accounts[0]?.id || ''}
                  onChange={(e) => setAccount(e.target.value)}
                >
                  {!accounts.length && <option value="">暂无可用账号</option>}
                  {accounts.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
              {!accounts.some((r) => r.scopeType === 'team') && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    void run(async () => {
                      setAccount(await api.createAccount(teamId));
                      return '已创建团队定时服务账号，仅预授权创建和查看工作';
                    })
                  }
                >
                  一键生成默认服务账号
                </Button>
              )}
            </>
          ) : (
            <label>
              服务账号 ID
              <Input name="account" required placeholder="请向组织管理员获取团队服务账号" />
            </label>
          )}
        </>
      ) : (
        <>
          <label>
            来源系统
            <Input required name="source" list="hook-systems" defaultValue="GitHub" />
            <datalist id="hook-systems">
              <option value="GitHub" />
              <option value="Sentry" />
            </datalist>
          </label>
          <label>
            匹配标签
            <Input name="labels" placeholder="逗号分隔，留空不限" />
          </label>
        </>
      )}
      <div className="automation-row">
        <Button type="submit">保存规则</Button>
        <Button variant="secondary" type="button" onClick={() => setEditor(undefined)}>
          取消
        </Button>
      </div>
    </form>
  );
  function toggle(kind: 'schedules' | 'proactive/rules', r: ScheduleRuleRecord | ProactiveRuleRecord) {
    return (
      <Button
        type="button"
        variant={r.enabled ? 'danger' : 'secondary'}
        size="sm"
        onClick={() =>
          void run(async () => {
            await api.toggle(kind, r.id, !r.enabled);
            return r.enabled ? '已停用' : '已启用';
          })
        }
      >
        {r.enabled ? '停用' : '启用'}
      </Button>
    );
  }
  return (
    <section className="automation-panel">
      <style>{`
 .automation-panel{display:grid;gap:16px;color:var(--fasrun-color-text-primary);font-size:13px}
 .automation-panel fieldset{display:grid;gap:16px;min-width:0;border:0;margin:0;padding:0}
 .automation-panel .automation-row,.automation-panel article{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
 .automation-panel article{border-top:1px solid var(--fasrun-color-border);padding-block:14px}
 .automation-panel article>div{display:grid;gap:5px;flex:1 1 300px;overflow-wrap:anywhere}
 .automation-panel small{font-size:12px;color:var(--fasrun-color-text-secondary)}
 .automation-panel form{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:14px;align-items:end;padding:14px;border-radius:10px;background:var(--fasrun-bg-canvas);margin-block:12px}
 .automation-panel label{display:grid;gap:5px;font-size:12px;font-weight:600}
 .automation-panel :is(input,select){font:inherit;color:inherit;min-width:0;max-width:100%;background:var(--fasrun-bg-surface);border:1px solid var(--fasrun-color-border);border-radius:7px;padding:8px}
 .automation-panel :is([role=status],[role=alert]){margin:0;padding:10px;background:var(--fasrun-brand-50);border-radius:8px;overflow-wrap:anywhere}
 .automation-panel [role=alert]{background:var(--fasrun-color-warning-bg)}
 `}</style>
      <h1>主动工作</h1>
      {notice}
      <fieldset disabled={busy} aria-label="自动化管理">
        <div className="automation-row">
          <label>
            团队
            <select
              value={teamId}
              onChange={(e) => {
                setTeam(e.target.value);
                setEditor(undefined);
                setAccount('');
                setConfirm(undefined);
                setMessage('');
                setError('');
              }}
            >
              {!teams.length && <option value="">暂无可用团队</option>}
              {teams.map((id) => (
                <option key={id} value={id}>
                  {api.label(id)}
                </option>
              ))}
            </select>
          </label>
          <Button variant="secondary" onClick={() => void run(() => Promise.resolve(''))}>
            刷新列表
          </Button>
          {!repos.length && <a href="/repos">前往接入仓库</a>}
        </div>
        <Card title="定时规则（Cron）">
          <Button disabled={!repos.length} onClick={() => setEditor('cron')}>
            + 新建定时规则
          </Button>
          {editor === 'cron' && fields}
          {!schedules.length && <p>暂无定时规则</p>}
          {schedules.map((r) => (
            <article key={r.id}>
              <div>
                <strong>
                  {r.name} · {r.enabled ? '启用' : '停用'}
                </strong>
                <span>
                  {r.repo} · {r.cronExpr} · {r.timezone} · {flowName(r.processTemplateId)}
                </span>
                <small>
                  服务账号 {accounts.find((a) => a.id === r.serviceAccountId)?.name ?? r.serviceAccountId} · 上次触发{' '}
                  {r.lastTriggeredAt ? new Date(r.lastTriggeredAt).toLocaleString() : '尚未触发'}
                  {r.lastSkipReason && ' · 跳过原因 ' + (skipNames[r.lastSkipReason] ?? r.lastSkipReason)}
                </small>
              </div>
              {toggle('schedules', r)}
              <Button
                disabled={!r.enabled}
                size="sm"
                onClick={() =>
                  void run(async () => {
                    const outcome = await api.trigger(r.id);
                    return outcome.status === 'triggered' ? '已触发工作 ' + outcome.work.workKey : outcome.reason;
                  })
                }
              >
                立即触发一次
              </Button>
            </article>
          ))}
        </Card>
        <Card title="Webhook / 主动规则">
          <div className="automation-row">
            {(['organization', 'team'] as const).map((scope) => (
              <label key={scope}>
                {scope === 'organization' ? '组织接收上限' : '团队接收模式'}
                <select
                  disabled={scope === 'organization' ? !api.admin : !teamId}
                  value={scope === 'organization' ? orgMode : teamMode}
                  onChange={(e) => {
                    const mode = e.target.value as ProactiveMode;
                    if (mode === 'auto') setConfirm(scope);
                    else policy(scope, mode);
                  }}
                >
                  {modes.map((m, i) => (
                    <option
                      key={m}
                      value={m}
                      disabled={(m === 'auto' && !api.admin) || (scope === 'team' && i > modes.indexOf(orgMode))}
                    >
                      {modeNames[m]}（{m}）
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <span>当前生效 · {modeNames[effective]}</span>
          </div>
          {confirm && (
            <div className="automation-row" role="alert">
              自动模式将为匹配事件创建真实工作并记录审计。
              <Button onClick={() => policy(confirm, 'auto')}>确认开启自动模式</Button>
              <Button variant="secondary" onClick={() => setConfirm(undefined)}>
                取消
              </Button>
            </div>
          )}
          <details>
            <summary>入站回调端点说明</summary>
            <p>
              POST <code>/api/orchestration/v1/proactive/evaluate</code> 需要具备 automation.manage 权限的身份。提交
              JSON 字段 teamId、projectId、sourceSystem、externalEventId、repo、title 和 labels。每个事件使用唯一
              externalEventId。外部事件须先由连接器校验平台签名并防重，再以已授权身份调用此端点。请勿把访问令牌提供给外部平台。
            </p>
          </details>
          <p>测试事件按当前模式真实处理。自动模式会创建工作。</p>
          <Button disabled={!repos.length} onClick={() => setEditor('hook')}>
            + 新建 Webhook 规则
          </Button>
          {editor === 'hook' && fields}
          {!rules.length && <p>暂无 Webhook 规则</p>}
          {rules.map((r) => {
            const repo = repos.find((item) => item.id === r.projectId)?.repo;
            return (
              <article key={r.id}>
                <div>
                  <strong>
                    {r.name} · {r.enabled ? '启用' : '停用'}
                  </strong>
                  <span>
                    {r.sourceSystem} · {r.repoPattern} · {r.matchLabels.join('、') || '不限标签'} ·{' '}
                    {flowName(r.processTemplateId)}
                  </span>
                </div>
                {toggle('proactive/rules', r)}
                <Button
                  size="sm"
                  disabled={!r.enabled || !repo}
                  onClick={() =>
                    void run(async () => {
                      if (!repo) return '请先接入仓库';
                      const result = await api.evaluate({
                        teamId,
                        projectId: r.projectId,
                        repo,
                        sourceSystem: r.sourceSystem,
                        externalEventId: 'test-' + crypto.randomUUID(),
                        title: '测试事件 · ' + r.name,
                        labels: [...r.matchLabels],
                        fields: { ...r.matchFields },
                        confidence: 'medium',
                      });
                      if ('work' in result) return '已创建工作 ' + result.work.workKey;
                      if ('reason' in result) return result.reason;
                      return result.decision === 'observed'
                        ? '已写入观察记录 · ' + result.observation.ruleName
                        : '接收模式已关闭，未创建工作';
                    })
                  }
                >
                  模拟发送测试事件
                </Button>
              </article>
            );
          })}
        </Card>
        <Card title="观察记录">
          {!observations.length && <p>暂无观察记录</p>}
          {observations.map((o) => (
            <article key={o.id}>
              <div>
                <strong>{o.title}</strong>
                <small>
                  {o.ruleName} · {o.repo} · {o.externalEventId} · {o.convertedWorkKey ?? o.status}
                </small>
              </div>
              {o.status === 'pending' &&
                (['convert', 'ignore'] as const).map((action) => (
                  <Button
                    key={action}
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      void run(async () => {
                        await api.decide(o.id, action);
                        return action === 'convert' ? '已转为工作' : '已忽略';
                      })
                    }
                  >
                    {action === 'convert' ? '转为工作' : '忽略'}
                  </Button>
                ))}
            </article>
          ))}
        </Card>
      </fieldset>
    </section>
  );
}
