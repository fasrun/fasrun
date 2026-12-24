// B15 Personal Workbench Activity Timeline Page: personal & own-team recent work, PR merge, handoff, and feedback activity feed (SF-9 T008, D-8, R-entry-010, R-insight-005, TC-UI-008).
import { useMemo, useState } from 'react';
import {
  computePersonalActivity,
  type PersonalActivityItem,
  type UsageAttributionDailyRecord,
  type WorkFeedbackRecord,
} from '@fasrun/plugin-insight-common';
import { Activity, CheckCircle2, GitPullRequest, Clock, User } from '@fasrun/ui';
import {
  Drawer,
  Empty,
  Picker,
  Surface,
  Switcher,
  shortId,
  useReport,
  useFindShortcut,
  type LoadReport,
} from './personal-insight-ui.js';
import { stage } from './personal-insight-metrics.js';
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
interface EventRow {
  id: string;
  work: string;
  key: string;
  time: string;
  actor: string;
  repo: string;
  mine: boolean;
  summary: string;
  type: string;
  team: string;
  task?: InsightTask;
}
export function PersonalActivityPage({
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
  const initial = useMemo(() => {
    if (report) return report;
    const teamRows = attributionRows.filter(
      (r) => r.orgId === orgId && (allowedTeamIds === null || allowedTeamIds.includes(r.teamId)),
    );
    const teamFeedbacks = feedbacks.filter(
      (f) => f.orgId === orgId && (allowedTeamIds === null || allowedTeamIds.includes(f.teamId)),
    );
    return computePersonalActivity({
      orgId,
      scope: {
        mode: scopeMode,
        memberId,
        teamIds: allowedTeamIds ? [...allowedTeamIds] : null,
        fromDate: '2026-12-13',
        toDate: '2026-12-15',
      },
      teamRows,
      teamFeedbacks,
      limit: 50,
    });
  }, [report, orgId, memberId, scopeMode, allowedTeamIds, attributionRows, feedbacks]);

  const state = useReport(initial, loadReport, true);
  const { items, details, scope } = state.value;
  const [view, setView] = useState('团队'),
    [layout, group] = useState('时间线'),
    [query, find] = useState(''),
    [selected, open] = useState('');
  const [types, filter] = useState<string[]>([]),
    [works, pickWork] = useState<string[]>([]),
    [repos, pickRepo] = useState<string[]>([]);
  const [message, notice] = useState('');
  const ref = useFindShortcut();
  const team = (id: string) =>
    details?.teams.find((t) => t.id === id)?.name ??
    teamNames?.get(id) ??
    (!report ? XINGHE_TEAM_DISPLAY_NAMES[id] : undefined) ??
    scopeLabel;
  const events: EventRow[] = items.map((i) => ({
    id: i.id,
    work: i.workId,
    key: i.workKey ?? shortId(i.workId),
    time: i.occurredAt,
    actor:
      i.actorId === memberId
        ? memberDisplayName
        : ((!report ? XINGHE_MEMBER_DISPLAY_NAMES[i.actorId] : undefined) ??
          details?.works.find((w) => w.id === i.workId)?.actor ??
          '团队成员'),
    repo: i.repository ?? '',
    mine: i.isPersonal,
    summary: i.summary,
    type: labels[i.kind],
    team: team(i.teamId),
  }));
  for (const w of details?.works ?? []) {
    const add = (id: string, time: string, type: string, summary: string, actor: string, task?: InsightTask) => {
      const day = time.slice(0, 10);
      if (day < (scope.fromDate ?? '') || day > (scope.toDate ?? '9999-12-31')) return;
      if (events.some((e) => e.work === w.id && e.type === type && (e.time === time || type === '工作受理'))) return;
      events.push({
        id,
        work: w.id,
        key: shortId(w.id),
        actor,
        time,
        type,
        summary,
        team: team(w.team),
        repo: w.repo,
        mine: w.mine || !!task?.action,
        ...(task ? { task } : {}),
      });
    };
    add('new-' + w.id, w.created, '工作受理', w.title, w.actor);
    for (const r of w.runs)
      add(
        r.id,
        r.started,
        '执行',
        '执行 #' +
          r.attempt +
          ' · ' +
          w.title +
          '（' +
          r.executor +
          '，' +
          (r.subscription ? '个人订阅' : '团队 API') +
          '）',
        '系统',
      );
    w.steps.forEach((s, i) => {
      if (['completed', 'failed'].includes(s.status))
        add(
          w.id + '-' + i,
          s.end,
          stage(s.key),
          w.title + ' · ' + s.key + (s.status === 'completed' ? ' 已完成' : ' 失败'),
          '系统',
        );
    });
    for (const t of w.tasks)
      add(t.id, t.time, /deploy|accept/.test(t.kind) ? '部署' : '评审', t.title || w.title, '系统', t);
  }
  events.sort((a, b) => b.time.localeCompare(a.time));
  const tabs = [
    { label: '团队', id: 'all', rows: events },
    { label: '我的', id: 'personal', rows: events.filter((e) => e.mine) },
    { label: '待我响应', id: 'pending', rows: events.filter((e) => e.task?.action) },
  ];
  const current = tabs.find((t) => t.label === view)!;
  const filtered = current.rows.filter(
    (e) =>
      (!types.length || types.includes(e.type)) &&
      (!repos.length || repos.includes(e.repo)) &&
      (!works.length || works.includes(e.work)) &&
      [e.actor, e.key, e.summary, e.repo, e.team, e.type].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  );
  const grouped = layout === '按工作聚合';
  const groups = Map.groupBy(filtered, (e) => (grouped ? e.work : e.time.slice(0, 10)));
  const chosen = events.find((e) => e.id === selected);
  const options = (list: string[]) => [...new Set(list.filter(Boolean))].map((id) => ({ id, name: id }));
  const days = state.period || 2;
  function reset() {
    filter([]);
    pickRepo([]);
    pickWork([]);
    find('');
  }
  return (
    <Surface
      page="activity"
      title="活动"
      subtitle="我与我团队的工作动态，点击任意一条在抽屉查看详情或直接处理"
      icon={<Activity size={19} />}
      controls={
        <>
          {loadReport && <small className="ip-live">{state.error ? '同步失败' : '● 实时同步'}</small>}
          <select
            aria-label="活动时间范围"
            disabled={!loadReport || state.busy}
            value={days}
            onChange={(e) => {
              reset();
              void state.refresh(Number(e.target.value));
            }}
          >
            {[2, 7, 30].map((v) => (
              <option key={v} value={v}>
                最近 {v} 天
              </option>
            ))}
          </select>
          {state.button}
        </>
      }
      error={state.error}
    >
      <div className="ip-between ip-tabs">
        <div className="ip-line">
          {tabs.map((t) => (
            <button
              key={t.id}
              aria-pressed={view === t.label}
              data-testid={'b15-filter-' + t.id}
              onClick={() => setView(t.label)}
            >
              {t.label} <span className="ip-tag">{t.rows.length}</span>
            </button>
          ))}
        </div>
        <small>
          {scopeLabel} · 最近 {days} 天 · {tabs[2]!.rows.length} 项待处理
        </small>
      </div>
      {message && <div role="status">{message}</div>}
      <section aria-label={orgName + '工作动态'} className="ip-box">
        <div className="ip-between ip-tools">
          <div className="ip-line">
            <input
              ref={ref}
              type="search"
              aria-label="搜索活动"
              placeholder="搜索工作、人员、仓库… ⌘K"
              value={query}
              onChange={(e) => find(e.target.value)}
            />
            <Picker
              label={'工作 · ' + (works.length || '全部')}
              options={[
                ...new Map(events.map((e) => [e.work, { id: e.work, name: e.key + ' ' + e.summary }])).values(),
              ]}
              selected={works}
              change={pickWork}
            />
            <Picker
              label={'仓库 · ' + (repos.length || '全部')}
              options={options(events.map((e) => e.repo))}
              selected={repos}
              change={pickRepo}
            />
            <Picker
              label={'类型 · ' + (types.length || '全部')}
              options={options(events.map((e) => e.type))}
              selected={types}
              change={filter}
            />
            {!!(types.length || works.length || repos.length || query) && <button onClick={reset}>重置</button>}
          </div>
          <Switcher label="活动视图" items={['时间线', '按工作聚合']} value={layout} change={group} />
        </div>
        {!filtered.length && <Empty>当前范围暂无活动</Empty>}
        {[...groups].map(([key, rows]) => (
          <div key={key}>
            <div className="ip-between ip-day">
              <b>
                {grouped
                  ? rows[0]!.key
                  : new Date(key + 'T00:00:00Z').toLocaleDateString('zh-CN', {
                      month: 'long',
                      day: 'numeric',
                      weekday: 'short',
                      timeZone: 'UTC',
                    })}
              </b>
              <span>{rows.length} 条</span>
            </div>
            {rows.map((e, i) => {
              const Icon = e.task?.action
                ? Clock
                : e.type === 'PR 合并'
                  ? GitPullRequest
                  : e.mine
                    ? User
                    : CheckCircle2;
              return (
                <div
                  key={e.id}
                  className="ip-event"
                  data-testid={'b15-item-' + e.id}
                  data-is-personal={String(e.mine)}
                  data-last={i === rows.length - 1}
                >
                  <button
                    className="ip-bare ip-event-main"
                    onClick={() => {
                      notice('');
                      open(e.id);
                    }}
                  >
                    <span className="ip-dot">
                      <Icon size={15} />
                    </span>
                    <span className="ip-description">
                      <span>
                        <b>{e.actor}</b> {e.summary}
                      </span>
                      <small className="ip-line">
                        <span className="ip-tag">{e.type}</span>
                        {e.key} {e.repo}
                      </small>
                    </span>
                  </button>
                  {e.task?.action && (
                    <button className="ip-answer" onClick={() => open(e.id)}>
                      {e.type === '部署' ? '待验收' : '待回答'} →
                    </button>
                  )}
                  <small>
                    {grouped && e.time.slice(5, 10) + ' '}
                    {e.time.slice(11, 16)}
                  </small>
                </div>
              );
            })}
          </div>
        ))}
        <details className="ip-pad">
          <summary>快速筛选</summary>
          <div className="ip-line">
            <button data-testid="b15-filter-feedback" onClick={() => filter(['工作反馈'])}>
              工作反馈
            </button>
            <button data-testid="b15-filter-merged" onClick={() => filter(['PR 合并'])}>
              PR 合并
            </button>
          </div>
        </details>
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
                  <button data-testid={'b15-open-work-' + chosen.id} onClick={() => onOpenWorkDetail(chosen.work)}>
                    查看工作
                  </button>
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
                  <button key={e.id} className="ip-bare" onClick={() => open(e.id)}>
                    {e.time.slice(5, 16)} · {e.summary}
                  </button>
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
      <textarea aria-label="回复或处理意见" value={note} onChange={(e) => write(e.target.value)} disabled={pending} />
      {action.options.some((o) => o.danger) && (
        <label>
          <input type="checkbox" checked={risk} onChange={(e) => confirm(e.target.checked)} /> 我已了解并确认操作风险
        </label>
      )}
      <div className="ip-line">
        {action.options.map((o) => (
          <button
            key={o.id}
            disabled={pending || (o.requireNote && !note.trim()) || (o.danger && !risk)}
            onClick={() => void send(o)}
          >
            {o.label}
          </button>
        ))}
        {action.freeText && (
          <button disabled={pending || !note.trim()} onClick={() => void send()}>
            发送回复
          </button>
        )}
      </div>
      {error && <div role="alert">{error}</div>}
    </div>
  );
}
