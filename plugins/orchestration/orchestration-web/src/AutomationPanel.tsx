import type { ProactiveReplay } from '@fasrun/plugin-orchestration-common';
import { RuleRuns } from './RuleRuns.js';
import type { ProactiveRuleRun } from '@fasrun/plugin-orchestration-common';
import { EventSourceDrawer } from './EventSourceDrawer.js';
import { ProactiveOverview, sourceName } from './ProactiveOverview.js';
import { ProactiveDetails, type Detail } from './ProactiveDetails.js';
import { RuleTable } from './ProactiveTables.js';
import { PROACTIVE_MODE_RANK } from '@fasrun/plugin-orchestration-common';
import { ModeSelector, useProactiveData, type ProactiveNotify } from './proactive-shared.js';
import { AutomationEditor, type Editor } from './AutomationEditor.js';
import { WorkListSearch } from './WorkListPanels.js';
import { useEffect, useRef, useState } from 'react';
import { PageHeader, FormError, TabBar, Input, Button, Dialog, Info, Plus, isSearchShortcut } from '@fasrun/ui';
import type {
  ProactiveSources,
  UpdateFeishuGroup,
  ScheduleRuleRecord,
  ScheduleTriggerOutcome,
  ProactiveRuleRecord,
  ProactiveCalibrationSummary,
  ProactiveDryRun,
  ProactivePolicyRecord,
  ProactiveEventEvaluationResult,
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
  sources: ProactiveSources;
  schedules: ScheduleRuleRecord[];
  rules: ProactiveRuleRecord[];
  policies: ProactivePolicyRecord[];
  accounts: Account[];
  repos: { id: string; repo: string; teamId: string }[];
  flows: { id: string; name: string; templateKey?: string }[];
};
export interface AutomationApi {
  update: (kind: Kind, id: string, body: object) => Promise<unknown>;
  remove: (kind: Kind, id: string) => Promise<unknown>;
  setLimit: (max: number) => Promise<unknown>;
  scope: string;
  orgId: string;
  teamId: string;
  label: (id: string) => string;
  admin: boolean;
  canCreate: boolean;
  updateFeishuGroup?: (change: UpdateFeishuGroup) => Promise<unknown>;
  canManageIntegrations?: boolean;
  load: (signal: AbortSignal) => Promise<Catalog>;
  createAccount: (team: string) => Promise<string>;
  createSchedule: (payload: CreateScheduleRulePayload) => Promise<unknown>;
  replay?: (id: string) => Promise<ProactiveReplay>;
  runs?: (id: string, decision?: ProactiveRuleRun['decision']) => Promise<ProactiveRuleRun[]>;
  dryRun?: (payload: CreateProactiveRulePayload) => Promise<ProactiveDryRun>;
  importPresets: () => Promise<{ created: number; skipped: number }>;
  createRule: (payload: CreateProactiveRulePayload) => Promise<unknown>;
  toggle: (kind: 'schedules' | 'proactive/rules', id: string, enabled: boolean) => Promise<unknown>;
  trigger: (id: string) => Promise<ScheduleTriggerOutcome>;
  evaluate: (payload: EvaluateProactiveEventPayload) => Promise<ProactiveEventEvaluationResult>;
  policy: (payload: UpsertProactivePolicyPayload) => Promise<unknown>;
}
export type Kind = 'schedules' | 'proactive/rules';
const tabs = { rules: '事件规则', schedules: '定时任务' } as const;
type Decision = { kind: 'delete'; item: ScheduleRuleRecord | ProactiveRuleRecord } | { kind: 'limit' };
export function AutomationPanel({
  api,
  zone,
  notify,
  onNavigate,
}: {
  api: AutomationApi;
  zone: string;
  notify?: ProactiveNotify | undefined;
  onNavigate?: ((path: string) => void) | undefined;
}) {
  const [runRule, viewRuns] = useState<string>();
  function discoveryLink(label: string) {
    const path = '/works?tab=proactive&team=' + encodeURIComponent(api.teamId);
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
  const { data, run, busy, feedback, error, setError } = useProactiveData(api.load, notify);
  const [tab, setTab] = useState<keyof typeof tabs>('rules'),
    [detail, show] = useState<Detail>(),
    [decision, confirm] = useState<Decision>(),
    [editor, edit] = useState<Editor>();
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
  if (!data) return feedback;
  const { policies, rules, schedules, capacity } = data;
  const ceiling = policies.find((p) => p.scopeType === 'organization')?.mode ?? 'observe';
  const teamPolicy = policies.find((p) => p.scopeType === 'team' && p.scopeRefId === api.teamId);
  const mode = teamPolicy?.mode ?? ceiling;
  const actual = PROACTIVE_MODE_RANK[mode] > PROACTIVE_MODE_RANK[ceiling] ? ceiling : mode;
  const cron = tab === 'schedules';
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
        {!cron && api.runs && (
          <Button size="xs" variant="ghost" onClick={() => viewRuns(item.id)}>
            触发记录
          </Button>
        )}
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
  const modalTitle = decision && { delete: '删除规则', limit: '调整待决定上限' }[decision.kind];
  return (
    <>
      <div className="pw-team">
        <div className="pw-line pw-head">
          <PageHeader.Title>主动工作</PageHeader.Title>
          {discoveryLink('前往工作台处理待决定线索 ↗')}
        </div>
        <div className="pw-info" role="note">
          <Info size={16} aria-hidden="true" />
          <span>
            团队接收模式受组织上限约束。启用自动接收需组织管理员确认并记录审计，待决定数量达上限时转为观察。自动建单仍受预算和安全策略约束。{' '}
            <Button variant="rimless" embedded type="button" onClick={() => show({ kind: 'guide' })}>
              研判说明
            </Button>
          </span>
        </div>
        {feedback}
        <ProactiveOverview
          data={data}
          ceiling={ceiling}
          actual={actual}
          highOnly={!!teamPolicy?.highConfidenceOnly}
          busy={busy}
          onLimit={() => confirm({ kind: 'limit' })}
          onSource={(key) => show({ kind: 'source', key })}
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
        <section className="pw-rule-list" data-kind={tab}>
          <TabBar as="nav" label="主动工作分区" className="pw-tabs" variant="page" selectionMode="toggle">
            {(Object.keys(tabs) as (keyof typeof tabs)[]).map((key) => (
              <TabBar.Item
                key={key}
                data-tab={key}
                selected={tab === key}
                onClick={() => {
                  if (key !== tab) {
                    setRuleSearch('');
                    setTab(key);
                  }
                }}
              >
                {tabs[key]}
                <span>{counts[key]}</span>
              </TabBar.Item>
            ))}
          </TabBar>
          <div className="pw-line pw-rule-toolbar" data-fasrun-page-actions="">
            <Button size="sm" variant="primary" disabled={busy} onClick={create}>
              <Plus size={14} aria-hidden="true" />
              {cron ? '新建定时任务' : '新建事件规则'}
            </Button>
            {!cron && importButton}
            <span>
              共 {list.length} 项 · 启用 {list.filter((r) => r.enabled).length} 项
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
            actions={actions}
            busy={busy}
            zone={zone}
            toggle={(item) =>
              void run(() => api.toggle('cronExpr' in item ? 'schedules' : 'proactive/rules', item.id, !item.enabled))
            }
          />
        </section>
      </div>
      {detail?.kind === 'source' ? (
        <EventSourceDrawer
          source={detail.key}
          data={data}
          api={api}
          run={run}
          busy={busy}
          notify={notify}
          close={() => show(undefined)}
        />
      ) : (
        detail && <ProactiveDetails data={data} zone={zone} detail={detail} close={() => show(undefined)} />
      )}
      {runRule && api.runs && (
        <RuleRuns
          key={api.teamId}
          ruleId={runRule}
          load={api.runs}
          replay={api.replay}
          close={() => viewRuns(undefined)}
          zone={zone}
        />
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
                {decision.kind === 'delete' ? '删除' : '调整'}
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
                return api.setLimit(Number(text('limit')));
              }).then((ok) => {
                if (ok) confirm(undefined);
              });
            }}
          >
            {decision.kind === 'delete' ? (
              <p>确认删除「{decision.item.name}」？历史工作及观察记录将保留。</p>
            ) : (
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
            )}
            {error && <FormError as="span">{error}</FormError>}
          </form>
        </Dialog>
      )}
    </>
  );
}
