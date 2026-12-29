// B13 Personal Workbench Analytics Page: personal delivery + own-team summary, 8-channel entry habits, work types, and 5-stage conversion funnel (SF-9 T008, D-8, R-entry-010, R-insight-005, TC-UI-008).
import { Clock, RefreshCw, User, Users, Info, ChartNoAxesCombined, ShieldCheck as Shield } from '@fasrun/ui';
import type { InsightWork } from '@fasrun/plugin-insight-common';
import { Surface, Drawer, Meter, Picker, Empty, spanLabel, useReport, type LoadReport } from './personal-insight-ui.js';
import { metrics, waitHours, hours, stage, fixes, pct } from './personal-insight-metrics.js';
import { useMemo, useState } from 'react';
import {
  computePersonalAnalytics,
  M5_USAGE_ENTRY_CHANNELS,
  USAGE_WORK_TYPES,
  type M5UsageEntryChannel,
  type UsageAttributionDailyRecord,
  type UsageWorkType,
  type WorkFeedbackRecord,
} from '@fasrun/plugin-insight-common';
import { Activity, Card, CheckCircle2, Layers, ShieldCheck, TabularNumber } from '@fasrun/ui';
import {
  XINGHE_M5_ATTRIBUTION_DAILY_RECORDS,
  XINGHE_INITIAL_WORK_FEEDBACKS,
  XINGHE_PORTAL_MEMBER_IDS,
} from './xinghe-personal-insights-data.js';
import { XINGHE_USAGE_ORG_ID, XINGHE_USAGE_TEAM_IDS } from './xinghe-usage-data.js';

export interface PersonalAnalyticsPageProps {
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

export function PersonalAnalyticsPage({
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
  const initial = useMemo(() => {
    if (report) return report;
    const teamRows = attributionRows.filter(
      (r) => r.orgId === orgId && (allowedTeamIds === null || allowedTeamIds.includes(r.teamId)),
    );
    const teamFeedbacks = feedbacks.filter(
      (f) => f.orgId === orgId && (allowedTeamIds === null || allowedTeamIds.includes(f.teamId)),
    );
    return computePersonalAnalytics({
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
    });
  }, [report, orgId, memberId, scopeMode, allowedTeamIds, attributionRows, feedbacks]);

  const state = useReport(initial, loadReport);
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
  const stages = ['接收', '澄清分级', '规格', '执行', '检查', '评审验收', '合并', '归档'].map((label) => {
    const values = done.map((w) => ({
      w,
      n: w.steps
        .filter((s) => stage(s.key) === label && s.status === 'completed')
        .reduce((sum, s) => sum + hours(s.start, s.end), 0),
    }));
    return {
      label,
      rows: values.filter((v) => v.n > 0).map((v) => v.w),
      n: values.reduce((sum, v) => sum + v.n, 0) / Math.max(1, done.length),
    };
  });
  const weeks = new Map<string, InsightWork[]>();
  for (const w of done) {
    const d = new Date(w.updated);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    const key = d.toISOString().slice(0, 10);
    weeks.set(key, [...(weeks.get(key) ?? []), w]);
  }
  const funnelStages = [
    { label: '接收工作', count: analytics.teamSummary.funnel.receivedCount, rate: 1 },
    {
      label: '需求层确认',
      count: analytics.teamSummary.funnel.specConfirmedCount,
      rate: analytics.teamSummary.funnel.specConfirmRate,
    },
    {
      label: '执行完成',
      count: analytics.teamSummary.funnel.executionCompletedCount,
      rate: analytics.teamSummary.funnel.executionCompleteRate,
    },
    {
      label: '验收通过',
      count: analytics.teamSummary.funnel.acceptedCount,
      rate: analytics.teamSummary.funnel.acceptanceRate,
    },
    {
      label: '合并交付',
      count: analytics.teamSummary.funnel.mergedCount,
      rate: analytics.teamSummary.funnel.mergeRate,
    },
  ];

  const maxEntryCount = Math.max(1, ...M5_USAGE_ENTRY_CHANNELS.map((ch) => analytics.personal.entryDistribution[ch]));

  return (
    <Surface
      page="analytics"
      title="分析"
      icon={<ChartNoAxesCombined size={19} />}
      subtitle="交付指标：从接收到归档的周期、等待人的时长、一次通过率与续修次数"
      error={state.error}
      controls={
        <>
          <div className="ip-period">
            <button
              aria-label="上一个月"
              disabled={!loadReport || state.period <= -11}
              onClick={() => void state.refresh(state.period - 1)}
            >
              «
            </button>
            <select
              aria-label="统计月份"
              value={state.period}
              disabled={!loadReport}
              onChange={(e) => void state.refresh(Number(e.target.value))}
            >
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i} value={-i}>
                  {i === 0 ? '本月' : i === 1 ? '上月' : i + ' 个月前'}{' '}
                  {state.period === -i && spanLabel(analytics.scope)}
                </option>
              ))}
            </select>
            <button
              aria-label="下一个月"
              disabled={state.period === 0}
              onClick={() => void state.refresh(state.period + 1)}
            >
              »
            </button>
          </div>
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
          {teams.length > 0 && (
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
      <div className="ip-trio">
        {stats.map(({ title, value, hint, rows, Icon }, i) => (
          <button key={title} className="ip-box ip-stat" onClick={() => open({ title, rows })}>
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
        <div className="ip-box ip-stack ip-pad">
          <h3>
            各阶段耗时分布 <small>每项工作平均，单位小时</small>
          </h3>
          {stages.map((x) => (
            <button key={x.label} className="ip-bare ip-stage" onClick={() => open({ title: x.label, rows: x.rows })}>
              <span>{x.label}</span>
              <Meter
                ratio={x.n / Math.max(...stages.map((t) => t.n), 0.01)}
                tone={x.label === '评审验收' ? '#ea580c' : undefined}
              />
              <b>{x.rows.length ? x.n.toFixed(2) : '—'}</b>
            </button>
          ))}
        </div>
        <div className="ip-box ip-pad">
          <h3>
            每周吞吐量 <small>完成的工作数（按归档周统计）</small>
          </h3>
          <div className="ip-bars">
            {!weeks.size && <Empty />}
            {[...weeks]
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([week, rows]) => (
                <button className="ip-bare" key={week} onClick={() => open({ title: week + ' 所在周', rows })}>
                  {rows.length}
                  <i style={{ height: (rows.length / Math.max(...[...weeks.values()].map((r) => r.length))) * 140 }} />
                  <small>{week.slice(5)}</small>
                </button>
              ))}
          </div>
        </div>
      </div>
      <div className="ip-pair">
        <div className="ip-box ip-pad ip-stack">
          <h3>交付转化漏斗</h3>
          {['接收', '规格', '执行', '评审验收', '合并'].map((label) => {
            const rows = works.filter((w) =>
              label === '接收'
                ? w.created.slice(0, 10) >= from
                : label === '执行'
                  ? w.runs.some((r) => r.status === 'completed' || r.status === 'succeeded')
                  : w.steps.some((s) => stage(s.key) === label && s.status === 'completed'),
            );
            return (
              <button key={label} className="ip-bare ip-stage" onClick={() => open({ title: label, rows })}>
                <span>{label}</span>
                <Meter ratio={rows.length / (works.length || 1)} />
                {rows.length}
              </button>
            );
          })}
        </div>
        <div className="ip-box ip-pad ip-stack">
          <h3>工作流</h3>
          {['已归档', '续修', '等待处理'].map((label, i) => {
            const rows =
              i === 0
                ? done
                : i === 1
                  ? stats[4]!.rows
                  : works.filter((w) => w.tasks.some((t) => t.status === 'pending'));
            return (
              <button key={label} className="ip-bare ip-stage" onClick={() => open({ title: label, rows })}>
                <span>{label}</span>
                <Meter ratio={rows.length / (works.length || 1)} />
                {rows.length}
              </button>
            );
          })}
        </div>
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

          <Card
            title="团队交付五阶段转化漏斗"
            subtitle={`端到端合并转化率 ${fmtPct(analytics.teamSummary.funnel.overallConversionRate)}`}
            testId="b13-team-funnel-card"
          >
            <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '10px' }}>
              {funnelStages.map((stage, idx) => {
                const barPct =
                  analytics.teamSummary.funnel.receivedCount > 0
                    ? Math.round((stage.count / analytics.teamSummary.funnel.receivedCount) * 100)
                    : 0;
                return (
                  <li key={stage.label} style={{ display: 'grid', gap: '4px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <Layers size={13} aria-hidden="true" />
                        <span>
                          {idx + 1}. {stage.label}
                        </span>
                      </span>
                      <span>
                        <strong>
                          <TabularNumber value={stage.count} />
                        </strong>{' '}
                        <span style={{ color: 'var(--fasrun-color-text-muted)' }}>({fmtPct(stage.rate)})</span>
                      </span>
                    </div>
                    <div
                      style={{
                        height: '8px',
                        borderRadius: 'var(--fasrun-radius-full)',
                        backgroundColor: 'var(--fasrun-color-surface-elevated)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${barPct}%`,
                          height: '100%',
                          backgroundColor: idx === 4 ? 'var(--fasrun-color-success)' : 'var(--fasrun-color-info)',
                        }}
                      />
                    </div>
                  </li>
                );
              })}
            </ol>

            <div
              style={{
                marginTop: '14px',
                padding: '8px 10px',
                borderRadius: 'var(--fasrun-radius, 3px)',
                backgroundColor: 'var(--fasrun-color-surface-elevated)',
                fontSize: '12px',
                color: 'var(--fasrun-color-text-secondary)',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <ShieldCheck size={14} aria-hidden="true" />
              <span>仅展示本人与授权团队汇总数据，不包含其他团队或跨组织指标。</span>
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
          <input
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
                </small>
              </div>
            ))}
        </Drawer>
      )}
    </Surface>
  );
}
