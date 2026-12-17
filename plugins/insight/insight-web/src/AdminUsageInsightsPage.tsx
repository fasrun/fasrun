// C13 Customer-Side Usage Insights Page: 4 metric groups (Value, Reliance, Adoption, Cost & Outcome) + audited CSV export (SF-8 T012, D-9, R-insight-003, TC-UI-007).
import { useMemo, useState } from 'react';
import {
  computeUsageInsightReport,
  formatUsageInsightCsv,
  type AttributionSummaryRow,
  type UsageDailyRollupRecord,
} from '@fasrun/plugin-insight-common';
import {
  Activity,
  Button,
  Card,
  CheckCircle2,
  CostDisplay,
  FileText,
  formatDurationChinese,
  Layers,
  ShieldCheck,
  TabBar,
  TabularNumber,
} from '@fasrun/ui';
import { XINGHE_USAGE_DAILY_ROLLUPS, XINGHE_USAGE_ORG_ID } from './xinghe-usage-data.js';

export interface AdminUsageInsightsPageProps {
  readonly orgId?: string;
  readonly orgName?: string;
  readonly teamId?: string | null;
  readonly teamName?: string;
  readonly rollups?: readonly UsageDailyRollupRecord[];
  readonly onExportCsv?: (rowCount: number) => void;
}

type AttributionTabKey = 'byTeam' | 'byProject' | 'byRepository' | 'byTriggerMember' | 'byTicket';

const CHANNEL_LABELS: Readonly<Record<string, string>> = {
  workbench: '个人工作台',
  jira: 'Jira Cloud',
  github: 'GitHub',
  feishu: '飞书',
  cli: 'Dev CLI',
  mcp: 'MCP 客户端',
  schedule: '定时任务',
};

const WORK_TYPE_LABELS: Readonly<Record<string, string>> = {
  feature: '新功能',
  bug: '缺陷修复',
  maintenance: '维护加固',
  exploration: '调研探索',
};

const GATE_LABELS: Readonly<Record<string, string>> = {
  clarification: '边界澄清',
  spec_review: '规格评审',
  pr_review: '代码评审与合并',
  budget_release: '超预算放行',
  manual_takeover: '人工接管',
};

function formatPct(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}

export function AdminUsageInsightsPage({
  orgId = XINGHE_USAGE_ORG_ID,
  orgName = '星河科技',
  teamId = null,
  teamName = '全部团队',
  rollups = XINGHE_USAGE_DAILY_ROLLUPS,
  onExportCsv,
}: AdminUsageInsightsPageProps) {
  const [attrTab, setAttrTab] = useState<AttributionTabKey>('byTeam');
  const [csvPreview, setCsvPreview] = useState<{ readonly rowCount: number; readonly csv: string } | null>(null);

  const scopedRollups = useMemo(
    () => rollups.filter((r) => r.orgId === orgId && (teamId === null || r.teamId === teamId)),
    [rollups, orgId, teamId],
  );

  const report = useMemo(
    () =>
      computeUsageInsightReport({
        orgId,
        scope: {
          mode: teamId ? 'team' : 'organization',
          teamIds: teamId ? [teamId] : null,
          fromDate: '2026-12-13',
          toDate: '2026-12-15',
          projectId: null,
        },
        rollups: scopedRollups,
      }),
    [orgId, teamId, scopedRollups],
  );

  const attributionRows: readonly AttributionSummaryRow[] = report.value.attribution[attrTab];

  const handleExportCsv = () => {
    const exported = formatUsageInsightCsv(report);
    setCsvPreview(exported);
    onExportCsv?.(exported.rowCount);
  };

  return (
    <div data-testid="page-admin-usage-insights" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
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
            <span>使用洞察</span>
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
            统计范围：{orgName} / {teamName}（2026-12-13 至 2026-12-15 · 每日 RLS 汇总，与 OpenTelemetry
            运维链路严格分离）
          </p>
        </div>
        <Button variant="primary" data-testid="c13-export-csv-btn" onClick={handleExportCsv}>
          <FileText size={14} aria-hidden="true" />
          <span>导出洞察 CSV（记审计）</span>
        </Button>
      </header>

      {csvPreview ? (
        <Card
          title={`已生成使用洞察 CSV（${csvPreview.rowCount} 行）并写入审计事件`}
          subtitle="个人订阅成本列固定标记为 N/A，且已启用公式注入防护"
          testId="c13-csv-preview"
        >
          <pre
            style={{
              margin: 0,
              padding: '10px 12px',
              borderRadius: 'var(--fasrun-radius-sm)',
              backgroundColor: 'var(--fasrun-color-surface-elevated)',
              fontFamily: 'var(--fasrun-font-mono)',
              fontSize: '12px',
              overflowX: 'auto',
            }}
          >
            {csvPreview.csv}
          </pre>
        </Card>
      ) : null}

      {/* Group 1: Value */}
      <Card title="一、价值产出与多维归因" subtitle={report.value.estimatedSavedHoursFormula} testId="c13-group-value">
        <div style={{ display: 'grid', gap: '14px' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: 'var(--fasrun-space-3)',
            }}
          >
            <div style={metricBoxStyle}>
              <div style={metricLabelStyle}>已完成工作总数</div>
              <div data-testid="c13-completed-works" style={metricValStyle}>
                <TabularNumber value={report.value.completedWorkCount} /> 项
              </div>
            </div>
            <div style={metricBoxStyle}>
              <div style={metricLabelStyle}>估算节省人时</div>
              <div data-testid="c13-saved-hours" style={metricValStyle}>
                <TabularNumber value={report.value.estimatedSavedHours} /> 小时
              </div>
            </div>
            <div style={metricBoxStyle}>
              <div style={metricLabelStyle}>已合并 PR 数</div>
              <div style={metricValStyle}>
                <TabularNumber value={report.costAndOutcome.mergedPrCount} /> 个
              </div>
            </div>
          </div>

          <TabBar
            label="价值产出多维归因维度"
            activeKey={attrTab}
            onSelect={(k) => setAttrTab(k as AttributionTabKey)}
            tabs={[
              { key: 'byTeam', label: '按团队' },
              { key: 'byProject', label: '按项目' },
              { key: 'byRepository', label: '按仓库' },
              { key: 'byTriggerMember', label: '按触发人' },
              { key: 'byTicket', label: '按工单' },
            ]}
          />

          <div style={{ display: 'grid', gap: '8px' }}>
            {attributionRows.map((row) => (
              <div
                key={row.key}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px',
                  padding: '8px 12px',
                  borderRadius: 'var(--fasrun-radius-md)',
                  border: '1px solid var(--fasrun-color-border)',
                  fontSize: '13px',
                }}
              >
                <strong>{row.key}</strong>
                <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', fontSize: '12px' }}>
                  <span>
                    完成 <TabularNumber value={row.completedWorkCount} /> 项
                  </span>
                  <span>
                    节省 <TabularNumber value={row.estimatedSavedHours} /> 小时
                  </span>
                  <span>
                    合并 PR <TabularNumber value={row.mergedPrCount} />
                  </span>
                  <span>
                    团队 API 成本 <TabularNumber value={`$${row.teamApiCostUsd.toFixed(2)}`} />
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Card>

      {/* Group 2: Reliance */}
      <Card
        title="二、依赖程度与自主闭环质量"
        subtitle={report.reliance.systemCompletionDefinition}
        testId="c13-group-reliance"
      >
        <div style={{ display: 'grid', gap: '14px' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
              gap: 'var(--fasrun-space-3)',
            }}
          >
            <div style={metricBoxStyle}>
              <div style={metricLabelStyle}>系统完成比例</div>
              <div data-testid="c13-system-completion-rate" style={metricValStyle}>
                <TabularNumber value={formatPct(report.reliance.systemCompletionRate)} />
              </div>
              <div style={metricSubStyle}>
                {report.reliance.systemCompletedCount} / {report.reliance.totalClosedWorkCount}
                （无接管且无「需人工处理」）
              </div>
            </div>
            <div style={metricBoxStyle}>
              <div style={metricLabelStyle}>无需处理比例</div>
              <div style={metricValStyle}>
                <TabularNumber value={formatPct(report.reliance.noManualInterventionRate)} />
              </div>
              <div style={metricSubStyle}>需人工处理：{report.reliance.needsHumanCount} 项</div>
            </div>
            <div style={metricBoxStyle}>
              <div style={metricLabelStyle}>人工接管比例</div>
              <div style={metricValStyle}>
                <TabularNumber value={formatPct(report.reliance.humanTakeoverRate)} />
              </div>
              <div style={metricSubStyle}>共 {report.reliance.humanTakeoverCount} 项人工接管</div>
            </div>
            <div style={metricBoxStyle}>
              <div style={metricLabelStyle}>规格确认后修改率</div>
              <div style={metricValStyle}>
                <TabularNumber value={formatPct(report.reliance.specPostConfirmModificationRate)} />
              </div>
              <div style={metricSubStyle}>
                {report.reliance.specModifiedAfterConfirmCount} / {report.reliance.specConfirmedCount} 份已确认规格
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gap: '6px' }}>
            <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--fasrun-color-text-secondary)' }}>
              各角色人工关卡响应时长（中位数 / P90）
            </div>
            {report.reliance.gateResponseLatency.map((lat) => (
              <div
                key={`${lat.roleCode}-${lat.gateKind}`}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px',
                  padding: '8px 12px',
                  borderRadius: 'var(--fasrun-radius-md)',
                  border: '1px solid var(--fasrun-color-border)',
                  fontSize: '12px',
                }}
              >
                <span>
                  <strong>{GATE_LABELS[lat.gateKind] ?? lat.gateKind}</strong> · 角色 <code>{lat.roleCode}</code>（样本{' '}
                  <TabularNumber value={lat.sampleCount} />）
                </span>
                <span>
                  中位数 {formatDurationChinese(lat.medianMs)} · P90 {formatDurationChinese(lat.p90Ms)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </Card>

      {/* Group 3: Adoption & Group 4: Cost & Outcome */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: 'var(--fasrun-space-4)',
        }}
      >
        <Card
          title="三、使用广度与入口分布"
          subtitle="展示活跃成员覆盖、入口渠道与工作类型结构"
          testId="c13-group-adoption"
        >
          <div style={{ display: 'grid', gap: '12px' }}>
            <div style={metricBoxStyle}>
              <div style={metricLabelStyle}>活跃参与成员数</div>
              <div style={metricValStyle}>
                <TabularNumber value={report.adoption.activeMemberCount} /> 人
              </div>
            </div>
            <div>
              <div style={metricLabelStyle}>入口渠道分布</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                {Object.entries(report.adoption.entryChannelDistribution).map(([ch, cnt]) => (
                  <span key={ch} style={pillStyle}>
                    {CHANNEL_LABELS[ch] ?? ch}：<strong>{cnt}</strong>
                  </span>
                ))}
              </div>
            </div>
            <div>
              <div style={metricLabelStyle}>工作类型分布</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                {Object.entries(report.adoption.workTypeDistribution).map(([wt, cnt]) => (
                  <span key={wt} style={pillStyle}>
                    <Layers size={11} aria-hidden="true" /> {WORK_TYPE_LABELS[wt] ?? wt}：<strong>{cnt}</strong>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </Card>

        <Card
          title="四、成本与产出比（团队 API vs 个人订阅分离）"
          subtitle={report.costAndOutcome.personalSubscriptionValuationNote}
          testId="c13-group-cost"
        >
          <div style={{ display: 'grid', gap: '10px' }}>
            <div style={metricBoxStyle}>
              <div style={metricLabelStyle}>团队 API 总成本 / 单位产出成本</div>
              <div style={metricValStyle}>
                <TabularNumber value={`$${report.costAndOutcome.totalTeamApiCostUsd.toFixed(2)}`} />
              </div>
              <div style={metricSubStyle}>
                单工作平均 ${report.costAndOutcome.costPerCompletedWorkUsd.toFixed(2)} · 单合并 PR 平均 $
                {report.costAndOutcome.costPerMergedPrUsd.toFixed(2)}
              </div>
            </div>
            <div
              data-testid="c13-personal-sub-box"
              style={{
                ...metricBoxStyle,
                borderColor: 'var(--fasrun-color-accent)',
              }}
            >
              <div style={metricLabelStyle}>个人订阅用量（独立计量 · 绝不折算金额）</div>
              <div style={{ fontSize: '15px', fontWeight: 700, marginTop: '4px' }}>
                <CostDisplay callMode="personal_subscription" /> · 调用{' '}
                <TabularNumber value={report.costAndOutcome.personalSubscriptionCalls} /> 次
              </div>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '11px',
                  color: 'var(--fasrun-color-success)',
                  marginTop: '4px',
                }}
              >
                <ShieldCheck size={12} aria-hidden="true" />
                <span>不计入组织团队 API 财务成本</span>
              </div>
            </div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '12px',
                color: 'var(--fasrun-color-text-muted)',
              }}
            >
              <CheckCircle2 size={14} aria-hidden="true" />
              <span>已严格按组织/团队范围隔离计算（纯平台管理员不可访问）</span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

const metricBoxStyle: React.CSSProperties = {
  padding: '10px 12px',
  borderRadius: 'var(--fasrun-radius-md)',
  border: '1px solid var(--fasrun-color-border)',
  backgroundColor: 'var(--fasrun-color-surface-elevated)',
};

const metricLabelStyle: React.CSSProperties = {
  fontSize: '12px',
  color: 'var(--fasrun-color-text-muted)',
  fontWeight: 600,
};

const metricValStyle: React.CSSProperties = {
  fontSize: '22px',
  fontWeight: 700,
  marginTop: '4px',
};

const metricSubStyle: React.CSSProperties = {
  fontSize: '11px',
  color: 'var(--fasrun-color-text-muted)',
  marginTop: '2px',
};

const pillStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  padding: '3px 9px',
  borderRadius: 'var(--fasrun-radius-full)',
  border: '1px solid var(--fasrun-color-border)',
  backgroundColor: 'var(--fasrun-color-surface-elevated)',
  fontSize: '12px',
};
