// B14 Personal Workbench Costs Page: personal & own-team API costs, per-PR cost, and strictly count-only personal subscription usage (NEVER displays monetary amount for personal subscriptions) (SF-9 T008, D-8, R-entry-010, R-insight-005, TC-UI-008).
import { useMemo, useState } from 'react';
import { computePersonalCosts, type UsageAttributionDailyRecord } from '@fasrun/plugin-insight-common';
import { Card, ShieldCheck, TabBar, TabularNumber } from '@fasrun/ui';
import {
  XINGHE_M5_ATTRIBUTION_DAILY_RECORDS,
  XINGHE_PORTAL_MEMBER_IDS,
  XINGHE_PROJECT_DISPLAY_NAMES,
} from './xinghe-personal-insights-data.js';
import { XINGHE_USAGE_ORG_ID, XINGHE_USAGE_TEAM_IDS } from './xinghe-usage-data.js';

export interface PersonalCostsPageProps {
  readonly report?: ReturnType<typeof computePersonalCosts>;
  readonly orgId?: string;
  readonly orgName?: string;
  readonly memberId?: string;
  readonly memberDisplayName?: string;
  readonly scopeMode?: 'member' | 'team' | 'organization';
  readonly allowedTeamIds?: readonly string[] | null;
  readonly scopeLabel?: string;
  readonly attributionRows?: readonly UsageAttributionDailyRecord[];
}

type CostBreakdownTab = 'byProject' | 'byRepository';

function fmtUsd(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

export function PersonalCostsPage({
  report,
  orgId = XINGHE_USAGE_ORG_ID,
  orgName = '星河科技',
  memberId = XINGHE_PORTAL_MEMBER_IDS.guXingchen,
  memberDisplayName = '顾星辰',
  scopeMode = 'member',
  allowedTeamIds = [XINGHE_USAGE_TEAM_IDS.product],
  scopeLabel = '业务研发组',
  attributionRows = XINGHE_M5_ATTRIBUTION_DAILY_RECORDS,
}: PersonalCostsPageProps) {
  const [breakdownTab, setBreakdownTab] = useState<CostBreakdownTab>('byProject');

  const costs = useMemo(() => {
    if (report) return report;
    const teamRows = attributionRows.filter(
      (r) => r.orgId === orgId && (allowedTeamIds === null || allowedTeamIds.includes(r.teamId)),
    );
    return computePersonalCosts({
      orgId,
      scope: {
        mode: scopeMode,
        memberId,
        teamIds: allowedTeamIds ? [...allowedTeamIds] : null,
        fromDate: '2026-12-13',
        toDate: '2026-12-15',
      },
      teamRows,
    });
  }, [report, orgId, memberId, scopeMode, allowedTeamIds, attributionRows]);

  const breakdownRows = breakdownTab === 'byProject' ? costs.byProject : costs.byRepository;

  return (
    <div data-testid="page-personal-costs" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
      <header style={{ display: 'grid', gap: '4px' }}>
        <h1 style={{ margin: 0, fontSize: '20px', fontWeight: 700 }}>成本</h1>
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
          {memberDisplayName}（本人）与 {orgName} / {scopeLabel} 团队 API 成本趋势 · 个人订阅仅记调用次数不显金额
        </p>
      </header>

      <div
        role="note"
        data-testid="b14-personal-sub-policy-note"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '10px 14px',
          borderRadius: 'var(--fasrun-radius-md)',
          border: '1px solid var(--fasrun-color-border)',
          backgroundColor: 'var(--fasrun-color-info-bg)',
          color: 'var(--fasrun-color-info)',
          fontSize: '13px',
          fontWeight: 500,
        }}
      >
        <ShieldCheck size={15} aria-hidden="true" />
        <span>{costs.personal.personalSubscriptionValuationNote}</span>
      </div>

      {/* 4 Cost KPI Cards */}
      <section
        aria-label="个人与团队成本概览"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: 'var(--fasrun-space-3)',
        }}
      >
        <Card title="本人团队 API 费用" testId="b14-personal-api-cost-card">
          <div style={{ fontSize: '26px', fontWeight: 700 }} data-testid="b14-personal-api-cost">
            <TabularNumber value={fmtUsd(costs.personal.teamApiCostUsd)} />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', marginTop: '4px' }}>
            仅统计使用团队共享密钥的 API 费用
          </div>
        </Card>

        <Card title="所在团队 API 总费用" testId="b14-team-api-cost-card">
          <div style={{ fontSize: '26px', fontWeight: 700 }} data-testid="b14-team-api-cost">
            <TabularNumber value={fmtUsd(costs.teamSummary.totalTeamApiCostUsd)} />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', marginTop: '4px' }}>
            每合并 PR 成本 <TabularNumber value={fmtUsd(costs.teamSummary.costPerMergedPrUsd)} /> · 每完成工作{' '}
            <TabularNumber value={fmtUsd(costs.teamSummary.costPerCompletedWorkUsd)} />
          </div>
        </Card>

        <Card title="本人个人订阅用量（不显金额）" testId="b14-personal-sub-card">
          <div style={{ fontSize: '26px', fontWeight: 700 }} data-testid="b14-personal-sub-calls">
            <TabularNumber value={`${costs.personal.personalSubscriptionCalls} 次`} />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', marginTop: '4px' }}>
            计费口径：仅统计调用次数，不折算费用
          </div>
        </Card>

        <Card title="团队个人订阅用量（不显金额）" testId="b14-team-sub-card">
          <div style={{ fontSize: '26px', fontWeight: 700 }} data-testid="b14-team-sub-calls">
            <TabularNumber value={`${costs.teamSummary.personalSubscriptionCalls} 次`} />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', marginTop: '4px' }}>
            个人订阅额度独立核算，无金额折算
          </div>
        </Card>
      </section>

      {/* Daily Trend */}
      <Card title="按日 API 成本与个人订阅调用趋势" testId="b14-daily-cost-table">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--fasrun-color-border)', textAlign: 'left' }}>
                <th style={{ padding: '8px 10px' }}>日期</th>
                <th style={{ padding: '8px 10px' }}>本人团队 API</th>
                <th style={{ padding: '8px 10px' }}>团队 API 合计</th>
                <th style={{ padding: '8px 10px' }}>本人个人订阅</th>
                <th style={{ padding: '8px 10px' }}>团队个人订阅</th>
              </tr>
            </thead>
            <tbody>
              {costs.dailySeries.map((row) => (
                <tr key={row.metricDate} style={{ borderBottom: '1px solid var(--fasrun-color-border)' }}>
                  <td style={{ padding: '8px 10px' }}>
                    <TabularNumber value={row.metricDate} />
                  </td>
                  <td style={{ padding: '8px 10px' }}>
                    <TabularNumber value={fmtUsd(row.personalTeamApiCostUsd)} />
                  </td>
                  <td style={{ padding: '8px 10px' }}>
                    <TabularNumber value={fmtUsd(row.teamApiCostUsd)} />
                  </td>
                  <td style={{ padding: '8px 10px' }}>
                    <TabularNumber value={`${row.personalSubscriptionCalls} 次`} />
                  </td>
                  <td style={{ padding: '8px 10px' }}>
                    <TabularNumber value={`${row.teamPersonalSubscriptionCalls} 次`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Breakdown by Project / Repository */}
      <Card title="按项目与仓库归因明细" testId="b14-breakdown-card">
        <div style={{ display: 'grid', gap: '12px' }}>
          <TabBar
            label="成本归因维度"
            activeKey={breakdownTab}
            onSelect={(k) => setBreakdownTab(k as CostBreakdownTab)}
            tabs={[
              { key: 'byProject', label: '按项目', badgeCount: costs.byProject.length },
              { key: 'byRepository', label: '按仓库', badgeCount: costs.byRepository.length },
            ]}
          />
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--fasrun-color-border)', textAlign: 'left' }}>
                  <th style={{ padding: '8px 10px' }}>{breakdownTab === 'byProject' ? '项目' : '仓库'}</th>
                  <th style={{ padding: '8px 10px' }}>完成工作</th>
                  <th style={{ padding: '8px 10px' }}>合并 PR</th>
                  <th style={{ padding: '8px 10px' }}>团队 API 费用</th>
                  <th style={{ padding: '8px 10px' }}>个人订阅调用（不显金额）</th>
                </tr>
              </thead>
              <tbody>
                {breakdownRows.map((item) => (
                  <tr key={item.key} style={{ borderBottom: '1px solid var(--fasrun-color-border)' }}>
                    <td style={{ padding: '8px 10px', fontWeight: 500 }}>
                      {!report && breakdownTab === 'byProject'
                        ? (XINGHE_PROJECT_DISPLAY_NAMES[item.key] ?? item.key)
                        : item.key}
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      <TabularNumber value={item.completedWorkCount} />
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      <TabularNumber value={item.mergedPrCount} />
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      <TabularNumber value={fmtUsd(item.teamApiCostUsd)} />
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      <TabularNumber value={`${item.personalSubscriptionCalls} 次`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Card>
    </div>
  );
}
