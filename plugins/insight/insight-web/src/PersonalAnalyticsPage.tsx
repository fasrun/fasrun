// B13 Personal Workbench Analytics Page: personal delivery + own-team summary, 8-channel entry habits, work types, and 5-stage conversion funnel (SF-9 T008, D-8, R-entry-010, R-insight-005, TC-UI-008).
import { TabBar, Input, Clock, RefreshCw, User, Users, Info, ShieldCheck as Shield } from '@fasrun/ui';
import type { InsightWork } from '@fasrun/plugin-insight-common';
import { Surface, Drawer, Meter, Picker, Empty, useReport, type LoadReport } from './personal-insight-ui.js';
import { StageTimes, WeeklyThroughput, DeliveryFunnel, ProcessPassRates } from './DeliveryCharts.js';
import { metrics, waitHours, checks, fixes, pct } from './personal-insight-metrics.js';
import { sampleInputs } from './insight-dates.js';
import type { DateRange } from '@fasrun/ui';
import { AdminUsageInsightsPage, type AdminUsageInsightsPageProps } from './AdminUsageInsightsPage.js';
import { useCallback, useState, useEffect } from 'react';
import {
  computePersonalAnalytics,
  M5_USAGE_ENTRY_CHANNELS,
  USAGE_WORK_TYPES,
  type M5UsageEntryChannel,
  type UsageAttributionDailyRecord,
  type UsageWorkType,
  type WorkFeedbackRecord,
} from '@fasrun/plugin-insight-common';
import { Activity, Select, Card, CheckCircle2, Layers, TabularNumber } from '@fasrun/ui';
import {
  XINGHE_M5_ATTRIBUTION_DAILY_RECORDS,
  XINGHE_INITIAL_WORK_FEEDBACKS,
  XINGHE_PORTAL_MEMBER_IDS,
} from './xinghe-personal-insights-data.js';
import { XINGHE_USAGE_ORG_ID, XINGHE_USAGE_TEAM_IDS } from './xinghe-usage-data.js';

export interface PersonalAnalyticsPageProps {
  readonly teamFilter?: React.ReactNode;
  readonly usage?: {
    initial: boolean;
    teamId: string | null;
    load?: (team: string | null, signal: AbortSignal) => Promise<NonNullable<AdminUsageInsightsPageProps['report']>>;
    exportCsv?: (team: string | null) => Promise<{ filename: string; csv: string; rowCount: number }>;
    onChange?: (active: boolean) => void;
  };
  loadReport?: LoadReport<ReturnType<typeof computePersonalAnalytics>>;
  onOpenWorkDetail?: (id: string) => void;
  readonly report?: ReturnType<typeof computePersonalAnalytics>;
  readonly orgId?: string;
  readonly orgName?: string;
  readonly memberId?: string;
  readonly memberDisplayName?: string;
  readonly scopeMode?: 'member' | 'team' | 'organization';
  readonly allowedTeamIds?: readonly string[] | null;
  readonly scopeLabel?: string;
  readonly attributionRows?: readonly UsageAttributionDailyRecord[];
  readonly feedbacks?: readonly WorkFeedbackRecord[];
}

const ENTRY_LABELS: Readonly<Record<M5UsageEntryChannel, string>> = {
  ticket: '工单系统',
  workbench: '个人工作台',
  cli: 'Dev CLI',
  mcp: 'MCP 客户端',
  chat: '协作工具',
  open_api: '开放 API',
  proactive: '主动工作',
  scheduled: '定时任务',
};

const WORK_TYPE_LABELS: Readonly<Record<UsageWorkType, string>> = {
  feature: '新功能',
  bug: '缺陷修复',
  maintenance: '维护加固',
  exploration: '调研探索',
};

function fmtPct(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}

export function PersonalAnalyticsPage(props: PersonalAnalyticsPageProps) {
  const { usage } = props;
  const [active, setActive] = useState(usage?.initial ?? false);
  useEffect(() => setActive(usage?.initial ?? false), [usage?.initial]);
  if (!usage) return <Overview {...props} />;
  return (
    <>
      <div
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}
      >
        <TabBar
          label="组织效能视图"
          activeKey={active ? 'attribution' : 'overview'}
          onSelect={(key) => {
            const selected = key === 'attribution';
            setActive(selected);
            usage.onChange?.(selected);
          }}
          tabs={[
            { key: 'overview', label: '效能概览' },
            { key: 'attribution', label: '使用洞察' },
          ]}
        />
        {active && props.teamFilter}
      </div>
      {active ? <UsageReport key={usage.teamId} {...props} usage={usage} /> : <Overview {...props} />}
    </>
  );
}
function UsageReport({
  usage: { load, teamId, exportCsv },
  orgId,
  orgName,
  scopeLabel,
  feedbacks,
}: PersonalAnalyticsPageProps & { usage: NonNullable<PersonalAnalyticsPageProps['usage']> }) {
  const [report, setReport] = useState<AdminUsageInsightsPageProps['report']>();
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    void load(teamId, controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        if (result.orgId !== orgId) setError(true);
        else setReport(result);
      },
      () => {
        if (!controller.signal.aborted) setError(true);
      },
    );
    return () => controller.abort();
  }, [load, teamId, orgId]);
  if (error) return <p role="alert">使用洞察加载失败，请刷新重试。</p>;
  if (load && !report) return <p role="status">正在加载使用洞察…</p>;
  return (
    <AdminUsageInsightsPage
      {...(orgId ? { orgId } : {})}
      {...(orgName ? { orgName } : {})}
      teamId={teamId}
      {...(scopeLabel ? { teamName: scopeLabel } : {})}
      {...(feedbacks ? { feedbacks } : {})}
      {...(load ? { report, m5AttributionRows: [], rollups: [] } : {})}
      {...(exportCsv ? { exportCsv: () => exportCsv(teamId) } : {})}
    />
  );
}
function Overview({
  teamFilter,
  loadReport,
  onOpenWorkDetail,
  report,
  orgId = XINGHE_USAGE_ORG_ID,
  orgName = '星河科技',
  memberId = XINGHE_PORTAL_MEMBER_IDS.guXingchen,
  memberDisplayName = '顾星辰',
  scopeMode = 'member',
  allowedTeamIds = [XINGHE_USAGE_TEAM_IDS.product],
  scopeLabel = '业务研发组',
  attributionRows = XINGHE_M5_ATTRIBUTION_DAILY_RECORDS,
  feedbacks = XINGHE_INITIAL_WORK_FEEDBACKS,
}: PersonalAnalyticsPageProps) {
  const sample = useCallback(
    (period?: number | DateRange) =>
      computePersonalAnalytics(
        sampleInputs('analytics', period, { orgId, memberId, scopeMode, allowedTeamIds, attributionRows, feedbacks }),
      ),
    [orgId, memberId, scopeMode, allowedTeamIds, attributionRows, feedbacks],
  );
  const state = useReport(report, loadReport, sample);
  const analytics = state.value;
  const [search, setSearch] = useState('');
  const [view, choose] = useState('团队汇总');
  const [ids, select] = useState<string[]>([]);
  const [sort, order] = useState('等待时长');
  const [drill, open] = useState<{ title: string; rows: InsightWork[] } | null>(null);
  const teams = analytics.details?.teams ?? [];
  const selected = teams.filter((t) => !ids.length || ids.includes(t.id));
  const mine = view === '我的';
  const from = analytics.scope.fromDate ?? '',
    to = analytics.scope.toDate ?? '9999-12-31';
  const works = (analytics.details?.works ?? []).filter(
    (w) => (!mine || w.mine) && (!ids.length || ids.includes(w.team)),
  );
  const done = works.filter(
    (w) => w.status === 'completed' && w.updated.slice(0, 10) >= from && w.updated.slice(0, 10) <= to,
  );
  const summary = metrics(done);
  const count =
    done.length || (!ids.length ? (mine ? analytics.personal : analytics.teamSummary).completedWorkCount : 0);
  const teamRows = selected
    .map((t) => ({ ...t, ...metrics(done.filter((w) => w.team === t.id)) }))
    .sort((a, b) =>
      sort === '一次通过率'
        ? (a.checked.length ? a.first.length / a.checked.length : 2) -
          (b.checked.length ? b.first.length / b.checked.length : 2)
        : sort === '完成数'
          ? b.done.length - a.done.length
          : (b.wait ?? -1) - (a.wait ?? -1),
    );
  const noop = works.filter((w) => w.status === 'no_action_needed');
  const stats = [
    {
      title: '完成的工作数',
      value: count,
      hint: mine ? '本人合计归档' : '所选团队合计归档',
      rows: done,
      Icon: CheckCircle2,
    },
    {
      title: '平均交付周期',
      value: summary.cycle === null ? '—' : (summary.cycle / 24).toFixed(1) + ' 天',
      hint: '接收至归档，按工作数加权',
      rows: done,
      Icon: Clock,
    },
    {
      title: '等待人的时长',
      value: summary.wait === null ? '—' : summary.wait.toFixed(1) + ' 小时',
      hint: '占交付周期 ' + pct(summary.wait ?? 0, summary.cycle ?? 0),
      rows: done.filter((w) => waitHours(w) > 0),
      Icon: Activity,
    },
    {
      title: '检查一次通过率',
      value: summary.pass,
      hint: summary.first.length + ' / ' + summary.checked.length + ' 项首次检查即通过',
      rows: summary.checked,
      Icon: Shield,
    },
    {
      title: '平均续修次数',
      value: summary.repairs === null ? '—' : summary.repairs.toFixed(1) + ' 次',
      hint: '检查未通过后的重新执行',
      rows: done.filter((w) => fixes(w) > 0),
      Icon: RefreshCw,
    },
    {
      title: '无需处理比例',
      value: pct(noop.length, noop.length + done.length),
      hint: '明确标记无需处理的工作',
      rows: noop,
      Icon: Layers,
    },
  ];
  const maxEntryCount = Math.max(1, ...M5_USAGE_ENTRY_CHANNELS.map((ch) => analytics.personal.entryDistribution[ch]));

  return (
    <Surface
      page="analytics"
      title="组织效能"
      subtitle="交付指标：从接收到归档的周期、等待人的时长、一次通过率与续修次数"
      error={state.error}
      controls={
        <>
          {teamFilter}
          <Select
            aria-label="统计月份"
            disabled={!state.available || state.busy}
            value={state.custom ? '' : String(state.period)}
            onValueChange={(v) => {
              if (v) void state.refresh(Number(v));
            }}
          >
            {state.custom && (
              <option disabled value="">
                自定义
              </option>
            )}
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i} value={String(-i)}>
                {i === 0 ? '本月' : i === 1 ? '上月' : i + ' 个月前'}
              </option>
            ))}
          </Select>
          {state.calendar('组织效能日期范围')}
          {state.button}
        </>
      }
    >
      <div className="ip-box ip-between ip-scope">
        <div className="ip-line">
          <div className="ip-switch">
            {['我的', '团队汇总'].map((v) => (
              <button key={v} aria-pressed={v === view} onClick={() => choose(v)}>
                {v === '我的' ? <User size={13} /> : <Users size={13} />}
                {v}
              </button>
            ))}
          </div>
          {!teamFilter && teams.length > 0 && (
            <Picker
              shortcut
              label={ids.length ? '已选团队 (' + selected.length + ')' : '全部授权团队 (' + teams.length + ')'}
              options={teams}
              selected={ids}
              change={select}
            />
          )}
        </div>
        <small className="ip-line">
          口径：{mine ? memberDisplayName : '已授权团队加权汇总'}（{selected.length || scopeLabel}）<Shield size={14} />
          授权边界内汇总
        </small>
      </div>
      <div className="ip-box ip-trio ip-kpis">
        {stats.map(({ title, value, hint, rows, Icon }, i) => (
          <button key={title} className="ip-stat" onClick={() => open({ title, rows })}>
            <small className="ip-line">
              <span className="ip-dot">
                <Icon size={14} />
              </span>
              <strong>{title}</strong>
              <Info size={12} />
            </small>
            <span className="ip-number">
              {typeof value === 'string' && value.includes(' ') ? (
                <>
                  {value.split(' ')[0]}
                  <small> {value.split(' ')[1]}</small>
                </>
              ) : (
                value
              )}
            </span>
            <small>{hint}</small>
            {i === 2 && !!summary.cycle && summary.wait !== null && summary.wait > summary.cycle / 2 && (
              <span className="ip-tag">主要瓶颈</span>
            )}
          </button>
        ))}
      </div>
      {!mine && teamRows.length > 1 && (
        <div className="ip-box ip-scroll">
          <div className="ip-between ip-pad">
            <div>
              <h3>各授权团队交付对比（{teamRows.length} 个团队）</h3>
              <small>按团队拆解周期、人工等待瓶颈与一次通过率，点击团队行切换到单团队视图</small>
            </div>
            <select aria-label="团队排序" value={sort} onChange={(e) => order(e.target.value)}>
              {['等待时长', '完成数', '一次通过率'].map((k) => (
                <option key={k} value={k}>
                  按{k}
                  {k === '一次通过率' ? '升序' : '降序'}
                </option>
              ))}
            </select>
          </div>
          <table>
            <thead>
              <tr>
                {['授权团队', '完成数', '平均交付周期', '等待人时长（占比）', '检查一次通过率', '端到端合并率'].map(
                  (t) => (
                    <th key={t}>{t}</th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {teamRows.map((t) => (
                <tr key={t.id} onClick={() => select([t.id])}>
                  <td>
                    <button
                      className="ip-bare"
                      onClick={(e) => {
                        e.stopPropagation();
                        select([t.id]);
                      }}
                    >
                      {t.name}
                    </button>
                  </td>
                  <td>{t.done.length}</td>
                  <td>{t.cycle === null ? '—' : (t.cycle / 24).toFixed(1) + ' 天'}</td>
                  <td>{t.wait === null ? '—' : t.wait.toFixed(1) + 'h (' + pct(t.wait, t.cycle ?? 0) + ')'}</td>
                  <td>
                    <div className="ip-line">
                      <Meter ratio={t.first.length / (t.checked.length || 1)} />
                      {t.pass}
                    </div>
                  </td>
                  <td>{pct(t.merged.length, t.done.length)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="ip-pair">
        <StageTimes done={done} open={open} />
        <WeeklyThroughput range={state.custom ? from : undefined} works={works} done={done} to={to} open={open} />
      </div>
      <div className="ip-pair">
        <DeliveryFunnel
          works={works}
          from={from}
          to={to}
          summary={!mine && !ids.length ? analytics.teamSummary.funnel : undefined}
          open={open}
        />
        <ProcessPassRates done={done} open={open} />
      </div>
      <details>
        <summary>
          本人和所在团队的同期汇总 · {orgName} / {scopeLabel}
        </summary>
        <section
          aria-label="个人与团队交付核心指标"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: 'var(--fasrun-space-3)',
          }}
        >
          <Card title="本人完成工作" testId="b13-personal-completed-card">
            <div style={{ fontSize: '26px', fontWeight: 700 }} data-testid="b13-personal-completed">
              <TabularNumber value={analytics.personal.completedWorkCount} />
            </div>
            <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', marginTop: '4px' }}>
              合并 PR <TabularNumber value={analytics.personal.mergedPrCount} /> 个 · 团队共完成{' '}
              <TabularNumber value={analytics.teamSummary.completedWorkCount} /> 项
            </div>
          </Card>

          <Card title="本人估算节省工时" testId="b13-personal-hours-card">
            <div style={{ fontSize: '26px', fontWeight: 700 }} data-testid="b13-personal-saved-hours">
              <TabularNumber value={`${analytics.personal.estimatedSavedHours} 小时`} />
            </div>
            <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', marginTop: '4px' }}>
              团队合计 <TabularNumber value={`${analytics.teamSummary.estimatedSavedHours} 小时`} />
            </div>
          </Card>

          <Card title="团队系统完成比例" testId="b13-team-system-rate-card">
            <div style={{ fontSize: '26px', fontWeight: 700 }} data-testid="b13-team-system-rate">
              <TabularNumber value={fmtPct(analytics.teamSummary.systemCompletionRate)} />
            </div>
            <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', marginTop: '4px' }}>
              团队活跃成员 <TabularNumber value={analytics.teamSummary.activeMemberCount} /> 人
            </div>
          </Card>

          <Card title="轻量工作反馈满意率" testId="b13-feedback-rate-card">
            <div style={{ fontSize: '26px', fontWeight: 700 }} data-testid="b13-feedback-satisfaction">
              <TabularNumber value={fmtPct(analytics.teamSummary.feedback.satisfactionRate)} />
            </div>
            <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', marginTop: '4px' }}>
              团队累计反馈 <TabularNumber value={analytics.teamSummary.feedback.totalCount} /> 条（本人{' '}
              <TabularNumber value={analytics.personal.feedback.totalCount} /> 条）
            </div>
          </Card>
        </section>

        {/* Two-Column Breakdown: Entry Habits & Work Types + Team Conversion Funnel */}
        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: 'var(--fasrun-space-3)',
          }}
        >
          <Card
            title="本人发起入口与工作类型分布"
            subtitle="统计本人经工单、工作台、CLI、MCP、协作工具、开放 API 与主动工作发起的交付习惯"
            testId="b13-entry-habits-card"
          >
            <div style={{ display: 'grid', gap: '10px' }}>
              {M5_USAGE_ENTRY_CHANNELS.map((channel) => {
                const count = analytics.personal.entryDistribution[channel];
                const pct = Math.round((count / maxEntryCount) * 100);
                return (
                  <div key={channel} style={{ display: 'grid', gap: '4px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                      <span>{ENTRY_LABELS[channel]}</span>
                      <strong data-testid={`b13-entry-${channel}`}>
                        <TabularNumber value={count} />
                      </strong>
                    </div>
                    <div
                      style={{
                        height: '6px',
                        borderRadius: 'var(--fasrun-radius-full)',
                        backgroundColor: 'var(--fasrun-color-surface-elevated)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          backgroundColor: 'var(--fasrun-color-accent)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div
              style={{
                marginTop: '14px',
                paddingTop: '12px',
                borderTop: '1px solid var(--fasrun-color-border)',
                display: 'flex',
                flexWrap: 'wrap',
                gap: '8px',
              }}
            >
              {USAGE_WORK_TYPES.map((wt) => (
                <span
                  key={wt}
                  data-testid={`b13-worktype-${wt}`}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 'var(--fasrun-radius-full)',
                    backgroundColor: 'var(--fasrun-color-surface-elevated)',
                    border: '1px solid var(--fasrun-color-border)',
                    fontSize: '12px',
                  }}
                >
                  {WORK_TYPE_LABELS[wt]}：<TabularNumber value={analytics.personal.workTypeDistribution[wt]} />
                </span>
              ))}
            </div>
          </Card>
        </section>

        {/* Daily Trend Table */}
        <Card title="按日交付对比（本人 vs 所在团队）" testId="b13-daily-table-card">
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--fasrun-color-border)', textAlign: 'left' }}>
                  <th style={{ padding: '8px 10px' }}>日期</th>
                  <th style={{ padding: '8px 10px' }}>本人完成</th>
                  <th style={{ padding: '8px 10px' }}>本人估算节省</th>
                  <th style={{ padding: '8px 10px' }}>团队完成</th>
                  <th style={{ padding: '8px 10px' }}>团队估算节省</th>
                </tr>
              </thead>
              <tbody>
                {analytics.dailySeries.map((day) => (
                  <tr key={day.metricDate} style={{ borderBottom: '1px solid var(--fasrun-color-border)' }}>
                    <td style={{ padding: '8px 10px' }}>
                      <TabularNumber value={day.metricDate} />
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      <TabularNumber value={day.personalCompletedWorkCount} />
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      <TabularNumber value={`${day.personalSavedHours} 小时`} />
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      <TabularNumber value={day.teamCompletedWorkCount} />
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      <CheckCircle2
                        size={13}
                        aria-hidden="true"
                        style={{ verticalAlign: 'middle', marginRight: '4px', color: 'var(--fasrun-color-success)' }}
                      />
                      <TabularNumber value={`${day.teamSavedHours} 小时`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </details>
      {drill && (
        <Drawer title={drill.title + ' · 工作明细'} close={() => open(null)}>
          {!drill.rows.length && <Empty />}
          <Input
            aria-label="搜索工作或执行编号"
            placeholder="搜索工作或执行编号"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {drill.rows
            .filter((w) =>
              [w.title, w.workKey, ...w.runs.map((r) => r.executionCode)].some((x) =>
                x?.toLowerCase().includes(search.trim().toLowerCase()),
              ),
            )
            .map((w) => (
              <div className="ip-box ip-pad ip-stack" key={w.id}>
                <div className="ip-between">
                  <b>
                    {w.workKey ?? '—'} · {w.title}{' '}
                    <code>
                      {w.runs
                        .map((r) => r.executionCode)
                        .filter(Boolean)
                        .join(' · ')}
                    </code>
                  </b>
                  {onOpenWorkDetail && <button onClick={() => onOpenWorkDetail(w.id)}>查看工作</button>}
                </div>
                <small>
                  {w.actor} · {w.repo} · 等待 {waitHours(w).toFixed(1)} 小时 · 续修 {fixes(w)} 次
                  {checks(w).map((s, i) => (
                    <span key={i}>
                      {' '}
                      · 第 {i + 1} 次检查{s.status === 'completed' ? '通过' : '未通过'}
                    </span>
                  ))}
                </small>
              </div>
            ))}
        </Drawer>
      )}
    </Surface>
  );
}
