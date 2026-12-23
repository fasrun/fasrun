// B13 Personal Workbench Analytics Page: personal delivery + own-team summary, 8-channel entry habits, work types, and 5-stage conversion funnel (SF-9 T008, D-8, R-entry-010, R-insight-005, TC-UI-008).
import { useMemo } from 'react';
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
  const analytics = useMemo(() => {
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
    <div data-testid="page-personal-analytics" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
      <header style={{ display: 'grid', gap: '4px' }}>
        <h1
          style={{
            margin: 0,
            fontSize: '20px',
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <Activity size={20} aria-hidden="true" />
          <span>分析</span>
        </h1>
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
          {memberDisplayName} · {orgName} / {scopeLabel}
        </p>
      </header>

      {/* Top 4 KPI Cards */}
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
              borderRadius: 'var(--fasrun-radius-sm)',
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
    </div>
  );
}
