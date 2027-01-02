import {
  FormError,
  TabBar,
  Button,
  Textarea,
  Checkbox,
  Input,
  ShieldCheck,
  Layers,
  List,
  Search,
  Select,
} from '@fasrun/ui';
// B15 Personal Workbench Activity Timeline Page: personal & own-team recent work, PR merge, handoff, and feedback activity feed (SF-9 T008, D-8, R-entry-010, R-insight-005, TC-UI-008).
import { sampleInputs } from './insight-dates.js';
import type { DateRange } from '@fasrun/ui';
import { useCallback, useState } from 'react';
import {
  ACTIVITY_TYPES,
  activityTypeForKind,
  type ActivityType,
  computePersonalActivity,
  type PersonalActivityItem,
  type UsageAttributionDailyRecord,
  type WorkFeedbackRecord,
} from '@fasrun/plugin-insight-common';
import {
  Drawer,
  Empty,
  Picker,
  Surface,
  Switcher,
  useReport,
  useFindShortcut,
  type LoadReport,
} from './personal-insight-ui.js';
import { stage } from './personal-insight-metrics.js';
import { ActivityFeed, ActivityTypes, type EventRow } from './ActivityFeed.js';
import type { InsightTask } from '@fasrun/plugin-insight-common';
import {
  XINGHE_INITIAL_WORK_FEEDBACKS,
  XINGHE_M5_ATTRIBUTION_DAILY_RECORDS,
  XINGHE_MEMBER_DISPLAY_NAMES,
  XINGHE_PORTAL_MEMBER_IDS,
  XINGHE_TEAM_DISPLAY_NAMES,
} from './xinghe-personal-insights-data.js';
import { XINGHE_USAGE_ORG_ID, XINGHE_USAGE_TEAM_IDS } from './xinghe-usage-data.js';

export interface PersonalActivityPageProps {
  readonly canViewAudit?: boolean;
  readonly teamFilter?: React.ReactNode;
  loadReport?: LoadReport<ReturnType<typeof computePersonalActivity>>;
  onDecide?: (
    id: string,
    opt: NonNullable<InsightTask['action']>['options'][number] | undefined,
    note: string,
  ) => Promise<void>;
  readonly report?: ReturnType<typeof computePersonalActivity>;
  readonly orgId?: string;
  readonly teamNames?: ReadonlyMap<string, string>;
  readonly orgName?: string;
  readonly memberId?: string;
  readonly memberDisplayName?: string;
  readonly scopeMode?: 'member' | 'team' | 'organization';
  readonly allowedTeamIds?: readonly string[] | null;
  readonly scopeLabel?: string;
  readonly attributionRows?: readonly UsageAttributionDailyRecord[];
  readonly feedbacks?: readonly WorkFeedbackRecord[];
  readonly onOpenWorkDetail?: (workId: string) => void;
}

const labels: Record<PersonalActivityItem['kind'], string> = {
  pr_merged: 'PR 合并',
  work_completed: '工作完成',
  work_needs_human: '需人工处理',
  work_received: '工作受理',
  feedback_submitted: '工作反馈',
};
export function PersonalActivityPage({
  canViewAudit = false,
  teamFilter,
  loadReport,
  onDecide,
  report,
  teamNames,
  orgId = XINGHE_USAGE_ORG_ID,
  orgName = '星河科技',
  memberId = XINGHE_PORTAL_MEMBER_IDS.guXingchen,
  memberDisplayName = '顾星辰',
  scopeMode = 'member',
  allowedTeamIds = [XINGHE_USAGE_TEAM_IDS.product],
  scopeLabel = '业务研发组',
  attributionRows = XINGHE_M5_ATTRIBUTION_DAILY_RECORDS,
  feedbacks = XINGHE_INITIAL_WORK_FEEDBACKS,
  onOpenWorkDetail,
}: PersonalActivityPageProps) {
  const sample = useCallback(
    (period?: number | DateRange) =>
      computePersonalActivity({
        ...sampleInputs('activity', period, { orgId, memberId, scopeMode, allowedTeamIds, attributionRows, feedbacks }),
        limit: Number.MAX_SAFE_INTEGER,
      }),
    [orgId, memberId, scopeMode, allowedTeamIds, attributionRows, feedbacks],
  );
  const state = useReport(report, loadReport, sample, true);
  const { items, details, scope } = state.value;
  const [view, setView] = useState('团队汇总'),
    [layout, group] = useState('时间线'),
    [query, find] = useState(''),
    [selected, open] = useState('');
  const [types, filter] = useState<readonly ActivityType[]>(ACTIVITY_TYPES),
    [works, pickWork] = useState<string[]>([]),
    [repos, pickRepo] = useState<string[]>([]);
  const [message, notice] = useState('');
  const ref = useFindShortcut();
  const team = (id: string) =>
    details?.teams.find((t) => t.id === id)?.name ??
    teamNames?.get(id) ??
    (!report ? XINGHE_TEAM_DISPLAY_NAMES[id] : undefined) ??
    scopeLabel;
  const workDetails = new Map(details?.works.map((w) => [w.id, w]));
  const keys = new Map(items.flatMap((i) => (i.workKey ? [[i.workId, i.workKey] as const] : [])));
  const received = new Set(items.filter((i) => i.kind === 'work_received').map((i) => i.workId));
  const events: EventRow[] = items.map((i) => {
    const w = workDetails.get(i.workId);
    return {
      id: i.id,
      work: i.workId,
      title: w?.title ?? '',
      key: w?.workKey ?? keys.get(i.workId) ?? '—',
      time: i.occurredAt,
      actor:
        i.actorId === memberId
          ? memberDisplayName
          : ((!report ? XINGHE_MEMBER_DISPLAY_NAMES[i.actorId] : undefined) ?? w?.actor ?? '团队成员'),
      repo: i.repository ?? w?.repo ?? '',
      mine: i.isPersonal,
      summary: labels[i.kind] + ' · ' + i.summary,
      type: i.activityType ?? activityTypeForKind(i.kind),
      team: team(i.teamId),
    };
  });
  for (const w of workDetails.values()) {
    const key = w.workKey ?? keys.get(w.id) ?? '—';
    function add(row: Omit<EventRow, 'work' | 'key' | 'title' | 'team' | 'repo' | 'mine'>) {
      const day = row.time.slice(0, 10);
      if (day < (scope.fromDate ?? '') || day > (scope.toDate ?? '9999-12-31')) return;
      events.push({
        ...row,
        work: w.id,
        key,
        title: w.title,
        team: team(w.team),
        repo: w.repo,
        mine: w.mine || !!row.task?.action,
      });
    }
    if (!received.has(w.id))
      add({ id: 'new-' + w.id, time: w.created, type: '执行', summary: '提交工作 ' + w.title, actor: w.actor });
    for (const r of w.runs) {
      const representative = w.actor + '，' + (r.subscription ? '个人订阅' : '团队 API');
      const base = { attempt: r.attempt, actor: '系统', type: '执行' as const };
      const run = key + ' ' + (r.executionCode ?? '执行 #' + r.attempt);
      add({
        ...base,
        id: r.id,
        time: r.started,
        summary:
          (r.queuedOnly ? '排队等待 ' : '开始执行 ') + run + '（代表 ' + representative + '，' + r.executor + '）',
        ...(!r.queuedOnly ? { tone: 'started', representative } : {}),
      });
      if (r.finished && (r.status === 'failed' || r.status === 'cancelled' || r.status === 'completed')) {
        add({
          ...base,
          id: 'end-' + r.id,
          time: r.finished,
          tone: r.status,
          summary: run + { failed: ' 失败', cancelled: ' 已取消', completed: ' 已完成' }[r.status],
        });
      }
    }
    w.steps.forEach((step, index) => {
      if (step.status !== 'failed' && step.status !== 'completed') return;
      const type = step.activityType ?? activityTypeForKind(step.key);
      add({
        id: w.id + '-' + index,
        time: step.end,
        type,
        actor: '系统',
        summary:
          key + ' ' + (type === '执行' ? stage(step.key) : type) + (step.status === 'completed' ? ' 已完成' : ' 失败'),
        tone: step.status,
      });
    });
    for (const task of w.tasks) {
      const type = task.activityType ?? (task.title.startsWith('确认受理') ? '评审' : activityTypeForKind(task.kind));
      const question = task.kind === 'waiting_input' && type === '执行';
      add({
        id: task.id,
        time: task.time,
        type,
        actor: question ? '执行器' : '系统',
        task,
        summary: question ? '在 ' + key + ' 中提出问题' : task.title || w.title,
        ...(task.action?.reason ? { quote: task.action.reason } : {}),
        ...(question ? { tone: 'question' } : {}),
      });
    }
  }
  events.sort((a, b) => b.time.localeCompare(a.time) || a.id.localeCompare(b.id));
  const pending = events.filter((e) => e.task?.action);
  const tabs = [
    { label: '团队汇总', id: 'all', rows: events },
    { label: '我的', id: 'personal', rows: events.filter((e) => e.mine) },
    { label: '待我响应', id: 'pending', rows: pending },
  ];
  const current = tabs.find((t) => t.label === view)!;
  const filtered = current.rows.filter(
    (e) =>
      types.includes(e.type) &&
      (!repos.length || repos.includes(e.repo)) &&
      (!works.length || works.includes(e.work)) &&
      [e.actor, e.key, e.title, e.summary, e.repo, e.team, e.type, e.quote]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const grouped = layout === '按工作聚合';
  const chosen = events.find((e) => e.id === selected);
  const options = (list: string[]) => [...new Set(list.filter(Boolean))].map((id) => ({ id, name: id }));
  const workOptions = new Map(
    events.map((e) => [e.work, { id: e.work, name: e.key, searchText: e.title || e.summary }]),
  );
  const selectedWork = works.length === 1 ? workOptions.get(works[0]!) : undefined;
  const days = typeof state.period === 'number' ? state.period || 2 : undefined;
  function reset() {
    filter(ACTIVITY_TYPES);
    pickRepo([]);
    pickWork([]);
    find('');
  }
  return (
    <Surface
      page="activity"
      title="活动日志"
      subtitle="我与我团队的工作动态，点击任意一条在抽屉查看详情或直接处理"
      tabs={tabs.map((t) => (
        <TabBar.Item
          key={t.id}
          selected={view === t.label}
          data-testid={'b15-filter-' + t.id}
          onClick={() => setView(t.label)}
        >
          {t.label}
          <span className="ip-count" data-pending={t.id === 'pending' && pending.length > 0}>
            {t.rows.length}
          </span>
        </TabBar.Item>
      ))}
      controls={
        <>
          {teamFilter}
          {loadReport && (
            <span className="ip-live" role="status" data-error={!!state.error}>
              {state.error ? '同步失败' : '实时同步'}
            </span>
          )}
          <Select
            aria-label="活动时间范围"
            disabled={!state.available || state.busy}
            value={days ? String(days) : ''}
            onValueChange={(value) => {
              reset();
              void state.refresh(Number(value));
            }}
          >
            {state.custom && (
              <option disabled value="">
                自定义
              </option>
            )}
            {[2, 7, 30].map((v) => (
              <option key={v} value={String(v)}>
                最近 {v} 天
              </option>
            ))}
          </Select>
          {state.calendar('活动日志日期范围', reset)}
          {state.button}
        </>
      }
      error={state.error}
    >
      {message && <div role="status">{message}</div>}
      <section aria-label={orgName + '工作动态'} className="ip-feed">
        <div className="ip-between ip-tools">
          <div className="ip-line">
            <label className="ip-search field-frame field-search">
              <Search size={14} aria-hidden="true" />
              <Input
                variant="embedded"
                ref={ref}
                type="search"
                aria-label="搜索活动"
                placeholder="搜索工作编号、成员、PR 或关键词..."
                value={query}
                onChange={(e) => find(e.target.value)}
              />
              <kbd aria-hidden="true">/</kbd>
            </label>
            <Picker
              className="ip-work-picker"
              label={'工作 · ' + (selectedWork?.name ?? (works.length || '全部'))}
              options={[...workOptions.values()]}
              selected={works}
              change={pickWork}
            />
            <Picker
              className="ip-repo-picker"
              label={'仓库 · ' + (repos.length || '全部')}
              options={options(events.map((e) => e.repo))}
              selected={repos}
              change={pickRepo}
            />
            <ActivityTypes events={events} selected={types} change={filter} />
          </div>
          <Switcher
            label="活动视图"
            icons={{
              时间线: <List size={13} aria-hidden="true" />,
              按工作聚合: <Layers size={13} aria-hidden="true" />,
            }}
            items={['时间线', '按工作聚合']}
            value={layout}
            change={group}
          />
        </div>
        <aside className="ip-between ip-audit">
          <ShieldCheck size={15} aria-hidden="true" />
          <span>
            这里只显示与你和所选团队相关的工作动态。完整的合规审计记录（权限、安全策略、配置、导出等）存放在组织配置中心的「审计日志」中。
          </span>
          {canViewAudit && (
            <a href="/admin/audit" target="_blank" rel="noopener noreferrer">
              前往审计日志
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M14 3h7v7m0-7L11 13M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" />
              </svg>
            </a>
          )}
        </aside>
        <ActivityFeed
          key={JSON.stringify([view, layout, query, works, repos, types, state.period])}
          rows={filtered}
          grouped={grouped}
          selected={selected}
          open={(id) => {
            notice('');
            open(id);
          }}
        />
        <footer className="ip-between ip-feed-footer">
          <div className="ip-line">
            <span>
              显示 {filtered.length} / {events.length} 条动态
            </span>
            {!!(types.length !== ACTIVITY_TYPES.length || works.length || repos.length || query) && (
              <Button variant="rimless" embedded className="ip-bare" onClick={reset}>
                重置筛选
              </Button>
            )}
          </div>
          <small className="ip-tabs-meta">
            {days ? '最近 ' + days + ' 天' : scope.fromDate + ' 至 ' + scope.toDate}
            {pending.length > 0 && (
              <>
                <span>·</span>
                <strong>{pending.length} 项待处理</strong>
              </>
            )}
          </small>
          <div className="ip-keys">
            <kbd>↑</kbd>
            <kbd>↓</kbd> 选择 <kbd>Enter</kbd> 打开抽屉 <kbd>/</kbd> 搜索
          </div>
        </footer>
      </section>
      {selected && (
        <Drawer title="活动详情" close={() => open('')}>
          {chosen ? (
            <>
              <div className="ip-stack ip-box ip-pad">
                <h3>
                  {chosen.key} · {chosen.type}
                </h3>
                {chosen.summary}
                <small>
                  {chosen.actor} · {chosen.team} · {chosen.repo} · {chosen.time}
                </small>
                {onOpenWorkDetail && (
                  <Button
                    variant="rimless"
                    embedded
                    data-testid={'b15-open-work-' + chosen.id}
                    onClick={() => onOpenWorkDetail(chosen.work)}
                  >
                    查看工作
                  </Button>
                )}
              </div>
              {chosen.task?.action && onDecide ? (
                <Action
                  key={chosen.id}
                  task={chosen.task}
                  decide={onDecide}
                  refresh={state.refresh}
                  done={() => {
                    notice('已提交处理结果');
                    open('');
                  }}
                />
              ) : (
                chosen.task && <div role="status">当前状态 {chosen.task.status}</div>
              )}
              <h3>同一工作动态</h3>
              {events
                .filter((e) => e.work === chosen.work)
                .map((e) => (
                  <Button variant="rimless" embedded key={e.id} className="ip-bare" onClick={() => open(e.id)}>
                    {e.time.slice(5, 16)} · {e.summary}
                  </Button>
                ))}
            </>
          ) : (
            <Empty>该活动已更新，请刷新列表。</Empty>
          )}
        </Drawer>
      )}
    </Surface>
  );
}
function Action({
  task,
  decide,
  refresh,
  done,
}: {
  task: InsightTask;
  decide: NonNullable<PersonalActivityPageProps['onDecide']>;
  refresh: () => Promise<void>;
  done: () => void;
}) {
  const [note, write] = useState(''),
    [risk, confirm] = useState(false),
    [pending, lock] = useState(false),
    [error, fail] = useState('');
  const action = task.action!;
  async function send(opt?: (typeof action.options)[number]) {
    if (pending) return;
    lock(true);
    try {
      await decide(task.id, opt, note.trim());
      done();
    } catch {
      fail('提交失败，正在同步最新状态，请检查是否已在其他渠道处理。');
    } finally {
      await refresh();
      lock(false);
    }
  }
  return (
    <div className="ip-stack ip-box ip-pad">
      <h3>待我响应</h3>
      {action.reason}
      <Textarea
        showCount={false}
        aria-label="回复或处理意见"
        value={note}
        onChange={(e) => write(e.target.value)}
        disabled={pending}
      />
      {action.options.some((o) => o.danger) && (
        <label>
          <Checkbox labelled checked={risk} onChange={(e) => confirm(e.target.checked)} /> 我已了解并确认操作风险
        </label>
      )}
      <div className="ip-line">
        {action.options.map((o) => (
          <Button
            variant="rimless"
            embedded
            key={o.id}
            disabled={pending || (o.requireNote && !note.trim()) || (o.danger && !risk)}
            onClick={() => void send(o)}
          >
            {o.label}
          </Button>
        ))}
        {action.freeText && (
          <Button variant="rimless" embedded disabled={pending || !note.trim()} onClick={() => void send()}>
            发送回复
          </Button>
        )}
      </div>
      {error && <FormError as="div">{error}</FormError>}
    </div>
  );
}
