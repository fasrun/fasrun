import { groups } from './RuleConditions.js';
import {
  PROACTIVE_DEGRADED_REASONS,
  PROACTIVE_MODE_RANK,
  proactiveMetrics,
  WORK_TYPES,
} from '@fasrun/plugin-orchestration-common';
import { estimatedUsd, formatTime, Metrics, ModeSelector, modes, useProactiveData } from './proactive-shared.js';
import { AutomationEditor, type Editor } from './AutomationEditor.js';
import { useEffect, useState, type ReactNode } from 'react';
import { Input, Button, Select, Dialog } from '@fasrun/ui';
import type {
  ScheduleRuleRecord,
  ScheduleTriggerOutcome,
  ProactiveRuleRecord,
  ProactiveCalibrationSummary,
  ProactiveDryRun,
  ProactiveObservationRecord,
  ProactivePolicyRecord,
  ProactiveEventEvaluationResult,
  ProactiveObservationStatus,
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
export type Catalog = {
  calibration?: ProactiveCalibrationSummary | undefined;
  capacity: { pendingCount: number; maxPendingDecisions: number };
  sources: { github: boolean; jira: boolean; alert?: boolean; feishu?: boolean };
  schedules: ScheduleRuleRecord[];
  rules: ProactiveRuleRecord[];
  policies: ProactivePolicyRecord[];
  observations: ProactiveObservationRecord[];
  accounts: Account[];
  repos: { id: string; repo: string; teamId: string }[];
  flows: { id: string; name: string }[];
};
export interface AutomationApi {
  update: (kind: Kind, id: string, body: object) => Promise<unknown>;
  remove: (kind: Kind, id: string) => Promise<unknown>;
  setLimit: (max: number) => Promise<unknown>;
  observations: (status: ProactiveObservationStatus | '') => Promise<ProactiveObservationRecord[]>;
  scope: string;
  orgId: string;
  teamId: string;
  label: (id: string) => string;
  admin: boolean;
  canCreate: boolean;
  load: (signal: AbortSignal) => Promise<Catalog>;
  createAccount: (team: string) => Promise<string>;
  createSchedule: (payload: CreateScheduleRulePayload) => Promise<unknown>;
  dryRun?: (payload: CreateProactiveRulePayload) => Promise<ProactiveDryRun>;
  createRule: (payload: CreateProactiveRulePayload) => Promise<unknown>;
  toggle: (kind: 'schedules' | 'proactive/rules', id: string, enabled: boolean) => Promise<unknown>;
  trigger: (id: string) => Promise<ScheduleTriggerOutcome>;
  evaluate: (payload: EvaluateProactiveEventPayload) => Promise<ProactiveEventEvaluationResult>;
  policy: (payload: UpsertProactivePolicyPayload) => Promise<unknown>;
  decide: (id: string, action: 'convert' | 'ignore', body: object) => Promise<unknown>;
}
export type Kind = 'schedules' | 'proactive/rules';
const tabs = ['本来会接的工作（观察记录）', '主动工作规则', '定时任务规则（Cron）'];
const sources: Record<string, string> = {
  github: 'GitHub',
  alert: '告警 Webhook',
  jira: 'Jira',
  feishu: '飞书',
  feishu_group: '飞书群',
};
function observationReason(o: ProactiveObservationRecord) {
  const reason =
    o.degradedReason && Object.hasOwn(PROACTIVE_DEGRADED_REASONS, o.degradedReason)
      ? PROACTIVE_DEGRADED_REASONS[o.degradedReason as keyof typeof PROACTIVE_DEGRADED_REASONS]
      : undefined;
  const triage = o.payload?.triage;
  const candidates = Array.isArray(triage?.duplicateCandidates)
    ? triage.duplicateCandidates.filter(
        (w) =>
          w && typeof w.workId === 'string' && w.workId && typeof w.workKey === 'string' && typeof w.title === 'string',
      )
    : [];
  const evidence = Array.isArray(triage?.evidence) ? triage.evidence.filter((item) => typeof item === 'string') : [];
  const decision =
    o.decisionReason || (!reason && typeof o.payload?.reason === 'string' ? o.payload.reason : undefined);
  return (
    <>
      {triage && (
        <div className="pw-triage">
          <div>{typeof triage.summary === 'string' ? triage.summary : '暂无研判摘要'}</div>
          {!!candidates.length && (
            <div className="pw-duplicates">
              <strong>疑似重复工作</strong>
              {candidates.map((w) => (
                <span key={w.workId} title={w.title}>
                  {workLink(w.workId, w.workKey)}{' '}
                  {w.status === 'completed'
                    ? '已完成'
                    : w.status === 'cancelled'
                      ? '已取消'
                      : w.status === 'failed'
                        ? '已失败'
                        : '进行中'}
                </span>
              ))}
            </div>
          )}
          <details>
            <summary>研判依据 · 预计费用 {estimatedUsd(triage.estimatedCostUsd)}</summary>
            <ul>
              {evidence.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </details>
        </div>
      )}
      {decision && decision !== reason ? decision : !reason && !triage && '命中规则条件'}
      {reason && (
        <small>
          <span className="pw-badge">{reason}</span>
        </small>
      )}
    </>
  );
}
const statusLabels = { pending: '待研判', converted: '已转为工作', ignored: '已忽略' };
const confidence = { low: '低', medium: '中', high: '高' };
const workTypes = { feature: '功能', bug: '缺陷', maintenance: '维护', exploration: '探索' };
type Decision =
  | { kind: 'convert' | 'ignore'; item: ProactiveObservationRecord }
  | { kind: 'delete'; item: ScheduleRuleRecord | ProactiveRuleRecord }
  | { kind: 'limit' };
function adoption(items: ProactiveObservationRecord[], id: string) {
  const rate = proactiveMetrics(items.filter((o) => o.ruleId === id)).adoptionRate;
  return rate === null ? '—' : rate + '%';
}
function Table({ titles, rows }: { titles: string[]; rows: ReactNode[] }) {
  return (
    <div className="pw-scroll">
      <table>
        <thead>
          <tr>
            {titles.map((t) => (
              <th key={t}>{t}</th>
            ))}
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
      {!rows.length && <p>暂无符合条件的记录</p>}
    </div>
  );
}
function workLink(id: string, key?: string) {
  return <a href={'/works/detail?work=' + encodeURIComponent(id)}>{key || '查看工作'} ↗</a>;
}
export function AutomationPanel({ api, zone }: { api: AutomationApi; zone: string }) {
  const { data, run, busy, feedback, error, setError, setNotice } = useProactiveData(api.load);
  const [tab, setTab] = useState(0),
    [decision, confirm] = useState<Decision>(),
    [editor, edit] = useState<Editor>();
  const [status, setStatus] = useState<ProactiveObservationStatus | ''>(''),
    [source, setSource] = useState(''),
    [level, setLevel] = useState(''),
    [q, search] = useState('');
  const [filtered, update] = useState<ProactiveObservationRecord[]>();
  const target = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('observation') : null;
  useEffect(() => {
    let current = true;
    update(undefined);
    if (status && data)
      void api
        .observations(status)
        .then((items) => {
          if (current) update(items);
        })
        .catch(() => {
          if (current) setError('观察记录筛选失败，请刷新重试');
        });
    return () => {
      current = false;
    };
  }, [api, status, data, setError]);
  useEffect(() => {
    if (data && target) document.getElementById('observation-' + target)?.scrollIntoView?.({ block: 'center' });
  }, [data, target]);
  if (!data) return feedback;
  const { policies, observations, rules, schedules, flows, sources: ready, capacity } = data;
  const ceiling = policies.find((p) => p.scopeType === 'organization')?.mode ?? 'observe';
  const teamPolicy = policies.find((p) => p.scopeType === 'team' && p.scopeRefId === api.teamId);
  const mode = teamPolicy?.mode ?? ceiling;
  const actual = PROACTIVE_MODE_RANK[mode] > PROACTIVE_MODE_RANK[ceiling] ? ceiling : mode;
  const stats = proactiveMetrics(observations);
  const rows = (status ? (filtered ?? []) : observations).filter(
    (o) =>
      (!source || o.sourceSystem.toLowerCase() === source) &&
      (!level || level === o.confidence) &&
      [o.title, o.observationCode, o.repo, o.ruleName, o.externalEventId, o.convertedWorkKey]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  const actions = (item: ScheduleRuleRecord | ProactiveRuleRecord) => {
    const cron = 'cronExpr' in item;
    return (
      <div className="pw-line">
        <Button
          size="sm"
          role="switch"
          aria-checked={item.enabled}
          disabled={busy}
          onClick={() => void run(() => api.toggle(cron ? 'schedules' : 'proactive/rules', item.id, !item.enabled))}
        >
          {item.enabled ? '停用' : '启用'}
        </Button>
        <Button size="sm" onClick={() => edit(cron ? { kind: 'cron', item } : { kind: 'hook', item })}>
          编辑
        </Button>
        {cron ? (
          <Button
            size="sm"
            disabled={!item.enabled || busy}
            onClick={() =>
              void run(
                async () => {
                  const out = await api.trigger(item.id);
                  if (out.status !== 'triggered')
                    throw new Error(
                      out.status === 'paused_by_pending_limit'
                        ? '待决定已达上限'
                        : out.status === 'skipped_previous_active'
                          ? '上次工作仍在进行中'
                          : '规则已停用',
                    );
                  return out.work.workKey;
                },
                (key) => '已触发定时工作 · ' + key,
              )
            }
          >
            立即触发一次
          </Button>
        ) : (
          <Button size="sm" disabled={busy} onClick={() => edit({ kind: 'test', item })}>
            模拟事件
          </Button>
        )}
        <Button size="sm" variant="ghost" className="pw-danger" onClick={() => confirm({ kind: 'delete', item })}>
          删除
        </Button>
      </div>
    );
  };
  const modalTitle =
    decision &&
    { delete: '删除规则', limit: '调整待决定上限', convert: '转为工作', ignore: '忽略观察记录' }[decision.kind];
  return (
    <>
      {feedback}
      <div className="pw-box">
        <ModeSelector
          calibration={data.calibration}
          value={mode}
          ceiling={ceiling}
          api={api}
          run={run}
          busy={busy}
          error={error}
        />
        <p>
          组织上限 {modes[ceiling]} / 团队设置 {modes[mode]} / 实际生效 {modes[actual]}
          {teamPolicy?.highConfidenceOnly && ' · 仅高置信度'}
          {ceiling !== 'auto' ? ' 超过组织上限的模式不可选。' : !api.admin ? ' 仅组织管理员可确认自动接收。' : ''}
        </p>
      </div>
      <Metrics
        items={[
          ['本来会接（近 7 天）', stats.hits],
          ['待研判', stats.pending],
          ['已转为工作', stats.converted],
          ['已忽略', stats.ignored],
          ['人工采纳率', stats.adoptionRate === null ? '—' : stats.adoptionRate + '%'],
        ]}
      />
      <div className="pw-pair">
        <div className="pw-box">
          <div className="pw-line">
            <strong>待决定上限</strong>
            <span data-full={capacity && capacity.pendingCount >= capacity.maxPendingDecisions}>
              {capacity ? capacity.pendingCount + ' / ' + capacity.maxPendingDecisions : '暂不可用'}
            </span>
            <Button size="sm" disabled={!capacity} onClick={() => confirm({ kind: 'limit' })}>
              调整上限
            </Button>
          </div>
          <p>默认值为活跃成员数 × 5，至少 5 项。达到上限后自动接收转为观察。</p>
        </div>
        <div className="pw-box">
          <strong>事件源</strong>
          <p className="pw-line">
            {(['github', 'jira', 'alert', 'feishu'] as const).map((k) => (
              <span key={k}>
                {k === 'github' ? 'GitHub（Issues / 安全告警 / CI）' : k === 'feishu' ? '飞书群' : sources[k]}{' '}
                {ready?.[k] ? '已连接' : '未就绪'}
              </span>
            ))}
            <span>飞书群仅限观察模式</span>
          </p>
        </div>
      </div>
      <nav className="pw-tabs" aria-label="主动工作分区">
        {tabs.map((label, index) => (
          <button key={label} aria-pressed={index === tab} onClick={() => setTab(index)}>
            {label}
          </button>
        ))}
      </nav>
      {tab === 0 && (
        <>
          <div className="pw-line" data-fasrun-form="">
            <Select aria-label="状态" value={status} onValueChange={(s) => setStatus(s as typeof status)}>
              <option value="">全部状态</option>
              {Object.entries(statusLabels).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
            <Select aria-label="来源" value={source} onValueChange={setSource}>
              <option value="">全部来源</option>
              {[...new Set(observations.map((o) => o.sourceSystem.toLowerCase()))].map((k) => (
                <option key={k} value={k}>
                  {sources[k] ?? k}
                </option>
              ))}
            </Select>
            <Select aria-label="置信度" value={level} onValueChange={setLevel}>
              <option value="">全部置信度</option>
              {Object.entries(confidence).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
            <Input
              aria-label="搜索观察记录"
              placeholder="搜索编号、标题、仓库或规则"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <Table
            titles={['观察记录', '来源 / 仓库', '命中规则 / 预计流程', '置信度', '研判理由', '状态 / 观察时间', '操作']}
            rows={rows.map((o) => (
              <tr key={o.id} id={'observation-' + o.id} data-target={target === o.id}>
                <td>
                  {o.title}
                  <small>{o.observationCode ?? o.externalEventId}</small>
                </td>
                <td>
                  {sources[o.sourceSystem.toLowerCase()] ?? o.sourceSystem}
                  <small>{o.repo}</small>
                </td>
                <td>
                  {o.ruleName}
                  <small>{flows.find((f) => f.id === o.predictedProcessTemplateId)?.name ?? '默认流程'}</small>
                </td>
                <td>
                  <span className="pw-badge" data-level={o.confidence}>
                    {confidence[o.confidence]}
                  </span>
                </td>
                <td>{observationReason(o)}</td>
                <td>
                  {statusLabels[o.status]}
                  <small>{formatTime(o.createdAt, zone)}</small>
                </td>
                <td>
                  {o.status === 'pending' ? (
                    <div className="pw-line">
                      <Button size="sm" onClick={() => confirm({ kind: 'convert', item: o })}>
                        转为工作
                      </Button>
                      <Button size="sm" onClick={() => confirm({ kind: 'ignore', item: o })}>
                        忽略
                      </Button>
                    </div>
                  ) : o.convertedWorkId ? (
                    workLink(o.convertedWorkId, o.convertedWorkKey)
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            ))}
          />
        </>
      )}
      {tab === 1 && (
        <>
          <div className="pw-line">
            <Button size="sm" variant="primary" onClick={() => edit({ kind: 'hook' })}>
              新建主动工作规则
            </Button>
            优先级数值越大越优先。模拟事件仅测试匹配，不会创建工作。
          </div>
          <Table
            titles={['规则 / 来源', '仓库通配符', '优先级', '匹配条件', '自动护栏', '近 7 天命中 / 人工采纳率', '操作']}
            rows={rules.map((r) => (
              <tr key={r.id}>
                <td>
                  {r.name}
                  <small>{sources[r.sourceSystem.toLowerCase()] ?? r.sourceSystem}</small>
                </td>
                <td>{r.repoPattern}</td>
                <td>{r.priority}</td>
                <td>
                  {r.conditionGroup ? (
                    <div className="pw-labels">
                      {(['must', 'should', 'mustNot'] as const).map((k) => (
                        <span key={k} className="pw-badge">
                          {groups[k]} {r.conditionGroup?.[k].length}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <>
                      {r.matchLabels.join('、') || '不限标签'}
                      <small>
                        {Object.entries(r.matchFields)
                          .map(([k, v]) => k + '=' + v)
                          .join('、') || '不限字段'}
                      </small>
                    </>
                  )}
                </td>
                <td>
                  <span className="pw-badge" data-level={r.autoMinConfidence ?? 'high'}>
                    {confidence[r.autoMinConfidence ?? 'high']}置信度
                  </span>
                  <small>
                    冷却 {Number(((r.cooldownMinutes ?? 1440) / 60).toFixed(2))} 小时 · 每日 {r.dailyLimit ?? 20} 项
                  </small>
                </td>
                <td>
                  {stats.ruleHits[r.id] ?? 0} / {adoption(observations, r.id)}
                </td>
                <td>{actions(r)}</td>
              </tr>
            ))}
          />
        </>
      )}
      {tab === 2 && (
        <>
          <div>
            <Button size="sm" variant="primary" onClick={() => edit({ kind: 'cron' })}>
              新建定时规则
            </Button>
          </div>
          <Table
            titles={['规则 / 仓库', 'Cron / 时区', '服务账号', '上次触发', '操作']}
            rows={schedules.map((r) => {
              const account = data.accounts.find((a) => a.id === r.serviceAccountId);
              return (
                <tr key={r.id}>
                  <td>
                    {r.name}
                    <small>{r.repo}</small>
                  </td>
                  <td>
                    {r.cronExpr}
                    <small>{r.timezone}</small>
                  </td>
                  <td>{account ? account.name + ' · ' + (account.deactivatedAt ? '停用' : '正常') : '不可用'}</td>
                  <td>
                    {formatTime(r.lastTriggeredAt, zone)}
                    <small>{r.lastWorkId && workLink(r.lastWorkId)}</small>
                  </td>
                  <td>{actions(r)}</td>
                </tr>
              );
            })}
          />
        </>
      )}
      {editor && (
        <AutomationEditor
          editor={editor}
          api={api}
          data={data}
          zone={zone}
          run={run}
          busy={busy}
          error={error}
          close={() => {
            edit(undefined);
            setError('');
          }}
          result={setNotice}
        />
      )}
      {decision && (
        <Dialog
          title={modalTitle!}
          onClose={() => {
            confirm(undefined);
            setError('');
          }}
          closeDisabled={busy}
          footer={
            <>
              <Button size="sm" disabled={busy} onClick={() => confirm(undefined)}>
                取消
              </Button>
              <Button
                form="pw-decision"
                type="submit"
                size="sm"
                variant={decision.kind === 'delete' ? 'danger' : 'primary'}
                disabled={busy}
              >
                确认
                {decision.kind === 'delete'
                  ? '删除'
                  : decision.kind === 'ignore'
                    ? '忽略'
                    : decision.kind === 'convert'
                      ? '转为工作'
                      : '调整'}
              </Button>
            </>
          }
        >
          <form
            id="pw-decision"
            className="pw-form"
            data-fasrun-form=""
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const text = (key: string) => {
                const value = form.get(key);
                return typeof value === 'string' ? value.trim() : '';
              };
              void run(async () => {
                if (decision.kind === 'delete')
                  return api.remove('cronExpr' in decision.item ? 'schedules' : 'proactive/rules', decision.item.id);
                if (decision.kind === 'limit') return api.setLimit(Number(text('limit')));
                const note = text('note');
                return api.decide(
                  decision.item.id,
                  decision.kind,
                  decision.kind === 'ignore'
                    ? {
                        ...(text('exclude')
                          ? {
                              appendExclusion: {
                                field: decision.item.fingerprint ? 'fingerprint' : 'title',
                                operator: 'eq',
                                value: decision.item.fingerprint || decision.item.title,
                              },
                            }
                          : {}),
                        reason: [text('reason'), note].filter(Boolean).join(' · '),
                      }
                    : {
                        workType: text('workType'),
                        ...(text('flow') ? { processTemplateId: text('flow') } : {}),
                        note,
                      },
                );
              }).then((ok) => {
                if (ok) confirm(undefined);
              });
            }}
          >
            {decision.kind === 'delete' ? (
              <p>确认删除「{decision.item.name}」？历史工作及观察记录将保留。</p>
            ) : decision.kind === 'limit' ? (
              <label>
                待决定上限
                <Input
                  name="limit"
                  type="number"
                  min={1}
                  max={2147483647}
                  defaultValue={capacity.maxPendingDecisions}
                  required
                />
              </label>
            ) : (
              <>
                <strong>{decision.item.title}</strong>
                {decision.kind === 'convert' ? (
                  <>
                    <label>
                      工作类型
                      <Select name="workType" defaultValue="feature">
                        {WORK_TYPES.map((k) => (
                          <option key={k} value={k}>
                            {workTypes[k]}
                          </option>
                        ))}
                      </Select>
                    </label>
                    <label>
                      工作流程
                      <Select name="flow" defaultValue="">
                        <option value="">沿用预计流程</option>
                        {flows.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </Select>
                    </label>
                  </>
                ) : (
                  <label>
                    忽略原因
                    <Select name="reason" defaultValue="重复事件">
                      {['重复事件', '无需处理', '规则误判', '其他'].map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </Select>
                  </label>
                )}
                {decision.kind === 'ignore' && (
                  <label className="pw-exclude">
                    <input type="checkbox" name="exclude" />
                    <span>
                      反哺规则去噪（追加到规则「均不满足」排除条件）
                      <small>
                        {decision.item.fingerprint ? '相同指纹' : '相同标题'} ·{' '}
                        {decision.item.fingerprint || decision.item.title}
                      </small>
                    </span>
                  </label>
                )}
                <label>
                  补充说明
                  <Input name="note" maxLength={480} />
                </label>
              </>
            )}
            {error && <span role="alert">{error}</span>}
          </form>
        </Dialog>
      )}
    </>
  );
}
