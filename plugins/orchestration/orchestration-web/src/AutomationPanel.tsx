import { ProactiveOverview, sourceName, type QuickFilter } from './ProactiveOverview.js';
import { ProactiveDetails, confidence, statusLabels, type Detail } from './ProactiveDetails.js';
import { RuleTable, ObservationTable } from './ProactiveTables.js';
import { PROACTIVE_MODE_RANK, proactiveMetrics, WORK_TYPES } from '@fasrun/plugin-orchestration-common';
import { ModeSelector, useProactiveData } from './proactive-shared.js';
import { AutomationEditor, type Editor } from './AutomationEditor.js';
import { WorkListSearch } from './WorkListPanels.js';
import { useEffect, useRef, useState } from 'react';
import { Input, Button, Select, Dialog, Info, Plus, isSearchShortcut } from '@fasrun/ui';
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
  flows: { id: string; name: string; templateKey?: string }[];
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
  importPresets: () => Promise<{ created: number; skipped: number }>;
  createRule: (payload: CreateProactiveRulePayload) => Promise<unknown>;
  toggle: (kind: 'schedules' | 'proactive/rules', id: string, enabled: boolean) => Promise<unknown>;
  trigger: (id: string) => Promise<ScheduleTriggerOutcome>;
  evaluate: (payload: EvaluateProactiveEventPayload) => Promise<ProactiveEventEvaluationResult>;
  policy: (payload: UpsertProactivePolicyPayload) => Promise<unknown>;
  decide: (id: string, action: 'convert' | 'ignore', body: object) => Promise<unknown>;
}
export type Kind = 'schedules' | 'proactive/rules';
const tabs = { rules: '事件规则', schedules: '定时任务' } as const;
const workTypes = { feature: '功能', bug: '缺陷', maintenance: '维护', exploration: '探索' };
type Decision =
  | { kind: 'convert' | 'ignore'; item: ProactiveObservationRecord }
  | { kind: 'delete'; item: ScheduleRuleRecord | ProactiveRuleRecord }
  | { kind: 'limit' };
export function AutomationPanel({
  api,
  zone,
  onNavigate,
}: {
  api: AutomationApi;
  zone: string;
  onNavigate?: ((path: string) => void) | undefined;
}) {
  function discoveryLink(label: string, id?: string) {
    const path = '/works?tab=proactive' + (id ? '&observation=' + encodeURIComponent(id) : '');
    return (
      <a
        href={path}
        onClick={(event) => {
          if (
            !onNavigate ||
            event.defaultPrevented ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.altKey ||
            event.shiftKey
          )
            return;
          event.preventDefault();
          onNavigate(path);
        }}
      >
        {label}
      </a>
    );
  }
  const { data, run, busy, feedback, error, setError, setNotice } = useProactiveData(api.load);
  const target = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('observation') : null;
  const [tab, setTab] = useState<keyof typeof tabs>('rules'),
    [reviewing, setReviewing] = useState(!!target),
    [detail, show] = useState<Detail>(),
    [period, setPeriod] = useState<'week' | 'adoption'>(),
    [decision, confirm] = useState<Decision>(),
    [editor, edit] = useState<Editor>();
  const [status, setStatus] = useState<ProactiveObservationStatus | ''>(''),
    [source, setSource] = useState(''),
    [level, setLevel] = useState(''),
    [q, search] = useState('');
  const [ruleSearch, setRuleSearch] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (!searchRef.current || !isSearchShortcut(event)) return;
      event.preventDefault();
      searchRef.current.focus();
    }
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);
  const reset = (next?: QuickFilter) => {
    update(undefined);
    setStatus(next === 'pending' || next === 'converted' || next === 'ignored' ? next : '');
    setPeriod(!next || next === 'pending' ? undefined : next === 'adoption' ? 'adoption' : 'week');
    setLevel('');
    setSource('');
    search('');
  };
  useEffect(() => {
    if (target) {
      reset();
      setReviewing(true);
    }
  }, [target]);
  const [filtered, update] = useState<ProactiveObservationRecord[]>();
  useEffect(() => {
    let current = true;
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
    if (data && target && reviewing)
      document.getElementById('observation-' + target)?.scrollIntoView?.({ block: 'center' });
  }, [data, target, reviewing]);
  if (!data) return feedback;
  const { policies, observations, rules, schedules, flows, capacity } = data;
  const ceiling = policies.find((p) => p.scopeType === 'organization')?.mode ?? 'observe';
  const teamPolicy = policies.find((p) => p.scopeType === 'team' && p.scopeRefId === api.teamId);
  const mode = teamPolicy?.mode ?? ceiling;
  const actual = PROACTIVE_MODE_RANK[mode] > PROACTIVE_MODE_RANK[ceiling] ? ceiling : mode;
  const now = Date.now();
  const stats = proactiveMetrics(observations, now);
  const cron = tab === 'schedules';
  const hasFilter = !!(period || status || level || source || q);
  const counts = { rules: rules.length, schedules: schedules.length };
  const term = ruleSearch.trim().toLowerCase();
  const matches = (...values: (string | undefined | null)[]) => values.join(' ').toLowerCase().includes(term);
  const visibleRules =
    !term || cron
      ? rules
      : rules.filter((r) => matches(r.name, r.repoPattern, sourceName(r.sourceSystem), r.sourceSystem));
  const visibleSchedules =
    !term || !cron ? schedules : schedules.filter((r) => matches(r.name, r.repo, r.cronExpr, r.timezone));
  const list = cron ? visibleSchedules : visibleRules;
  const create = () => edit({ kind: cron ? 'cron' : 'hook' });
  const importButton = (
    <Button
      size="sm"
      disabled={busy}
      onClick={() =>
        void run(
          api.importPresets,
          ({ created, skipped }) => '已新增 ' + created + ' 条事件规则，跳过 ' + skipped + ' 条已有规则',
        ).then((ok) => {
          if (ok) setRuleSearch('');
        })
      }
    >
      导入推荐预设
    </Button>
  );
  const decide = (item: ProactiveObservationRecord) => (
    <div className="pw-line">
      <Button
        size="xs"
        disabled={busy}
        onClick={() => {
          show(undefined);
          confirm({ kind: 'convert', item });
        }}
      >
        转为工作
      </Button>
      <Button
        size="xs"
        variant="ghost"
        disabled={busy}
        onClick={() => {
          show(undefined);
          confirm({ kind: 'ignore', item });
        }}
      >
        忽略
      </Button>
    </div>
  );

  const rows = (status && filtered ? filtered : observations).filter(
    (o) =>
      (!status || o.status === status) &&
      (!period || Date.parse(o.createdAt) >= now - 7 * 86400000) &&
      (period !== 'adoption' ||
        o.status === 'ignored' ||
        (o.status === 'converted' && o.decidedBy !== 'system:proactive')) &&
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
      <div className="pw-line pw-actions">
        {' '}
        <Button
          size="xs"
          variant="ghost"
          disabled={busy}
          onClick={() => edit(cron ? { kind: 'cron', item } : { kind: 'hook', item })}
        >
          编辑
        </Button>
        {cron ? (
          <Button
            size="xs"
            variant="ghost"
            title="立即触发会创建真实工作"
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
          <Button size="xs" variant="ghost" disabled={busy} onClick={() => edit({ kind: 'test', item })}>
            模拟事件
          </Button>
        )}
        <Button
          size="xs"
          variant="ghost"
          disabled={busy}
          className="pw-danger"
          onClick={() => confirm({ kind: 'delete', item })}
        >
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
      <div className="pw-team">
        <h1>主动工作</h1>
        <div className="pw-info" role="note">
          <Info size={16} aria-hidden="true" />
          <span>
            团队接收模式受组织上限约束。启用自动接收需组织管理员确认并记录审计，待决定数量达上限时转为观察。自动建单仍受预算和安全策略约束。{' '}
            <button type="button" onClick={() => show({ kind: 'guide' })}>
              研判说明
            </button>
          </span>
        </div>
        {feedback}
        <ProactiveOverview
          data={data}
          stats={stats}
          ceiling={ceiling}
          actual={actual}
          highOnly={!!teamPolicy?.highConfidenceOnly}
          busy={busy}
          onLimit={() => confirm({ kind: 'limit' })}
          onSource={(key) => show({ kind: 'source', key })}
          onFilter={(id) => {
            reset(id);
            setReviewing(true);
          }}
        >
          <ModeSelector
            calibration={data.calibration}
            value={mode}
            ceiling={ceiling}
            api={api}
            run={run}
            busy={busy}
            error={error}
          />
        </ProactiveOverview>
        {!reviewing ? (
          <section className="pw-rule-list" data-kind={tab}>
            <nav className="pw-tabs" data-fasrun-page-tabs="" aria-label="主动工作分区">
              {(Object.keys(tabs) as (keyof typeof tabs)[]).map((key) => (
                <button
                  type="button"
                  key={key}
                  data-tab={key}
                  aria-pressed={tab === key}
                  onClick={() => {
                    if (key !== tab) {
                      setRuleSearch('');
                      setTab(key);
                    }
                  }}
                >
                  {tabs[key]}
                  <span>{counts[key]}</span>
                </button>
              ))}
            </nav>
            <div className="pw-line pw-rule-toolbar" data-fasrun-page-actions="">
              <Button size="sm" variant="primary" disabled={busy} onClick={create}>
                <Plus size={14} aria-hidden="true" />
                {cron ? '新建定时任务' : '新建事件规则'}
              </Button>
              {!cron && importButton}
              <span>
                共 {list.length} 项 · 启用 {list.filter((r) => r.enabled).length} 项
                {!cron && ' · 近 7 天命中 ' + visibleRules.reduce((n, r) => n + (stats.ruleHits[r.id] ?? 0), 0) + ' 次'}
              </span>
              <WorkListSearch
                inputRef={searchRef}
                searchLabel={cron ? '搜索定时任务' : '搜索事件规则'}
                placeholder={cron ? '搜索任务名、仓库、执行计划' : '搜索规则名、来源、仓库'}
                query={ruleSearch}
                onQuery={setRuleSearch}
                shortcut="/"
                testId="automation-search"
              />
            </div>
            <RuleTable
              importButton={importButton}
              onTemplate={(template) => edit({ kind: 'cron', template })}
              searching={!!term}
              data={{ ...data, rules: visibleRules, schedules: visibleSchedules }}
              cron={cron}
              stats={stats}
              actions={actions}
              busy={busy}
              zone={zone}
              toggle={(item) =>
                void run(() => api.toggle('cronExpr' in item ? 'schedules' : 'proactive/rules', item.id, !item.enabled))
              }
            />
          </section>
        ) : (
          <section>
            <div className="pw-line pw-head">
              <div className="pw-line">
                <h2>观察记录</h2>
                {discoveryLink('前往工作台处理待研判线索（' + stats.pending + '）→')}
                <span>
                  共 {rows.length} 条匹配记录（总计 {observations.length} 条）
                </span>
              </div>
              <Button
                size="sm"
                onClick={() => {
                  reset();
                  setReviewing(false);
                }}
              >
                返回规则列表
              </Button>
            </div>
            <div className="pw-line pw-filters" data-fasrun-form="">
              <Select
                aria-label="状态"
                value={status}
                onValueChange={(s) => {
                  setPeriod(undefined);
                  update(undefined);
                  setStatus(s as typeof status);
                }}
              >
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
                    {sourceName(k)}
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
                type="search"
                aria-label="搜索观察记录"
                placeholder="搜索编号、标题、仓库或规则"
                value={q}
                onChange={(e) => search(e.target.value)}
              />

              {period && <span className="pw-badge">{period === 'week' ? '近 7 天' : '近 7 天人工决策'}</span>}
              {hasFilter && (
                <Button variant="ghost" size="sm" onClick={() => reset()}>
                  重置
                </Button>
              )}
            </div>
            <ObservationTable
              rows={rows}
              zone={zone}
              target={target}
              flows={flows}
              actions={(item) => (
                <div className="pw-line">
                  {decide(item)}
                  {discoveryLink('前往研判 →', item.id)}
                </div>
              )}
              show={(id) => show({ kind: 'observation', id })}
              empty={
                hasFilter ? '暂无符合筛选条件的记录，请调整或重置筛选。' : '暂无观察记录，命中规则后将在这里显示。'
              }
            />
          </section>
        )}
      </div>
      {detail && (
        <ProactiveDetails actions={decide} data={data} zone={zone} detail={detail} close={() => show(undefined)} />
      )}
      {editor && (
        <AutomationEditor
          key={editor.kind}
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
                <small>默认值为活跃成员数 × 5，至少 5 项。达到上限后自动接收转为观察。</small>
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
