import sheet from './AdminUsageInsightsPage.module.css';
import {
  FormError,
  Stack,
  Grid,
  DataTable,
  MetricCard,
  StatStrip,
  PageShell,
  Inline,
  Activity,
  Button,
  SectionCard,
  CheckCircle2,
  CostDisplay,
  FileText,
  formatDurationChinese,
  Layers,
  ShieldCheck,
  TabBar,
  TabularNumber,
} from '@fasrun/ui';
// C13 Customer-Side Usage Insights Page: 4 metric groups (Value, Reliance, Adoption, Cost & Outcome) + audited CSV export (SF-8 T012, D-9, R-insight-003, TC-UI-007).
import { useMemo, useState } from 'react';
import { roleLabelZh } from '@fasrun/plugin-identity-common';
import {
  computeM5HabitsAndAttribution,
  computeUsageInsightReport,
  computeWorkFeedbackSummary,
  formatUsageInsightCsv,
  M5_USAGE_ENTRY_CHANNELS,
  type AttributionSummaryRow,
  type M5UsageEntryChannel,
  type UsageAttributionDailyRecord,
  type UsageDailyRollupRecord,
  type WorkFeedbackRecord,
} from '@fasrun/plugin-insight-common';
import {
  XINGHE_C13_M5_COHORT_ATTRIBUTION_ROWS,
  XINGHE_INITIAL_WORK_FEEDBACKS,
  XINGHE_MEMBER_DISPLAY_NAMES,
  XINGHE_PROJECT_DISPLAY_NAMES,
  XINGHE_TEAM_DISPLAY_NAMES,
} from './xinghe-personal-insights-data.js';
import { XINGHE_USAGE_DAILY_ROLLUPS, XINGHE_USAGE_ORG_ID } from './xinghe-usage-data.js';

export interface AdminUsageInsightsPageProps {
  readonly onOpenAnalytics?: () => void;
  readonly report?: ReturnType<typeof computeUsageInsightReport> | undefined;
  readonly orgId?: string;
  readonly orgName?: string;
  readonly teamId?: string | null;
  readonly teamName?: string;
  readonly rollups?: readonly UsageDailyRollupRecord[];
  readonly m5AttributionRows?: readonly UsageAttributionDailyRecord[];
  readonly feedbacks?: readonly WorkFeedbackRecord[];
  readonly exportCsv?: () => Promise<{ filename: string; csv: string; rowCount: number }>;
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

const M5_ENTRY_LABELS: Readonly<Record<M5UsageEntryChannel, string>> = {
  ticket: '工单系统',
  workbench: '个人工作台',
  cli: 'Dev CLI',
  mcp: 'MCP 客户端',
  chat: '协作工具',
  open_api: '开放 API',
  proactive: '主动工作',
  scheduled: '定时任务',
};

function formatPct(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}

export function AdminUsageInsightsPage({
  onOpenAnalytics,
  orgId = XINGHE_USAGE_ORG_ID,
  orgName = '星河科技',
  teamId = null,
  teamName = '全部团队',
  report: provided,
  rollups = XINGHE_USAGE_DAILY_ROLLUPS,
  m5AttributionRows = XINGHE_C13_M5_COHORT_ATTRIBUTION_ROWS,
  feedbacks = XINGHE_INITIAL_WORK_FEEDBACKS,
  exportCsv,
  onExportCsv,
}: AdminUsageInsightsPageProps) {
  const [attrTab, setAttrTab] = useState<AttributionTabKey>('byTeam');
  const [m5AttrTab, setM5AttrTab] = useState<AttributionTabKey>('byTeam');
  const [csvPreview, setCsvPreview] = useState<{ readonly rowCount: number; readonly csv: string } | null>(null);

  const scopedRollups = useMemo(
    () => rollups.filter((r) => r.orgId === orgId && (teamId === null || r.teamId === teamId)),
    [rollups, orgId, teamId],
  );

  const m5Summary = useMemo(() => {
    const scopedRows = m5AttributionRows.filter((r) => r.orgId === orgId && (teamId === null || r.teamId === teamId));
    const scopedFeedbacks = feedbacks.filter((f) => f.orgId === orgId && (teamId === null || f.teamId === teamId));
    return {
      ...computeM5HabitsAndAttribution({ rows: scopedRows, asOfDate: provided?.scope.toDate ?? '2026-12-15' }),
      feedback: computeWorkFeedbackSummary(scopedFeedbacks),
    };
  }, [provided, m5AttributionRows, feedbacks, orgId, teamId]);

  const report = useMemo(
    () =>
      provided ??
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
    [provided, orgId, teamId, scopedRollups],
  );

  const attributionRows: readonly AttributionSummaryRow[] = report.value.attribution[attrTab];

  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const handleExportCsv = async () => {
    if (exportCsv) {
      setBusy(true);
      setFailed(false);
      setCsvPreview(null);
      try {
        const result = await exportCsv();
        if (typeof URL.createObjectURL === 'function') {
          const link = document.createElement('a');
          link.href = URL.createObjectURL(new Blob([result.csv], { type: 'text/csv;charset=utf-8' }));
          link.download = result.filename;
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        }
        setCsvPreview(result);
      } catch {
        setFailed(true);
      } finally {
        setBusy(false);
      }
      return;
    }
    const exported = formatUsageInsightCsv(report);
    setCsvPreview(exported);
    onExportCsv?.(exported.rowCount);
  };

  return (
    <div data-testid="page-admin-usage-insights">
      <PageShell
        title={
          <Inline gap="2">
            <Activity size={20} aria-hidden="true" />
            <span>使用洞察</span>
          </Inline>
        }
        subtitle={
          <>
            {' '}
            按团队、项目、仓库与触发人分析使用情况，导出 CSV 时记录审计。
            <br />
            统计范围：{orgName} / {teamName}（{report.scope.fromDate ?? '—'} 至 {report.scope.toDate ?? '—'} · 每日 RLS
            汇总，与 OpenTelemetry 运维链路严格分离）
          </>
        }
        actions={
          <div data-fasrun-page-actions="">
            <Inline wrap gap="2">
              {' '}
              {onOpenAnalytics && (
                <Button variant="ghost" onClick={onOpenAnalytics}>
                  前往工作台组织效能 →
                </Button>
              )}
              <Button
                variant="primary"
                data-testid="c13-export-csv-btn"
                disabled={busy}
                onClick={() => void handleExportCsv()}
              >
                <FileText size={14} aria-hidden="true" />
                <span>导出洞察 CSV（记审计）</span>
              </Button>
            </Inline>
          </div>
        }
      >
        {failed && <FormError as="p">导出失败，请检查权限后重试。</FormError>}

        {csvPreview ? (
          <SectionCard
            title={`已生成使用洞察 CSV（${csvPreview.rowCount} 行）并写入审计事件`}
            subtitle="个人订阅成本列固定标记为 N/A，且已启用公式注入防护"
            testId="c13-csv-preview"
          >
            <pre className={sheet['preview']}>{csvPreview.csv}</pre>
          </SectionCard>
        ) : null}

        {/* Group 1: Value */}
        <SectionCard
          title="一、价值产出与多维归因"
          subtitle={report.value.estimatedSavedHoursFormula}
          testId="c13-group-value"
        >
          <div className={sheet['stack']}>
            <StatStrip>
              <MetricCard
                valueTestId="c13-completed-works"
                label="已完成工作总数"
                value={
                  <>
                    <TabularNumber value={report.value.completedWorkCount} /> 项
                  </>
                }
              />
              <MetricCard
                valueTestId="c13-saved-hours"
                label="估算节省人时"
                value={
                  <>
                    <TabularNumber value={report.value.estimatedSavedHours} /> 小时
                  </>
                }
              />
              <MetricCard
                label="已合并 PR 数"
                value={
                  <>
                    <TabularNumber value={report.costAndOutcome.mergedPrCount} /> 个
                  </>
                }
              />
            </StatStrip>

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

            <Stack gap="2">
              {attributionRows.map((row) => (
                <div key={row.key} className={sheet['panel']}>
                  <strong>{row.key}</strong>
                  <div className={sheet['legend']}>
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
            </Stack>
          </div>
        </SectionCard>

        {/* Group 2: Reliance */}
        <SectionCard
          title="二、依赖程度与自主闭环质量"
          subtitle={report.reliance.systemCompletionDefinition}
          testId="c13-group-reliance"
        >
          <div className={sheet['stack']}>
            <StatStrip>
              <MetricCard
                valueTestId="c13-system-completion-rate"
                label="系统完成比例"
                value={
                  <>
                    <TabularNumber value={formatPct(report.reliance.systemCompletionRate)} />
                  </>
                }
                hint={
                  <>
                    {report.reliance.systemCompletedCount} / {report.reliance.totalClosedWorkCount}
                    （无接管且无「需人工处理」）
                  </>
                }
              />
              <MetricCard
                label="无需处理比例"
                value={
                  <>
                    <TabularNumber value={formatPct(report.reliance.noManualInterventionRate)} />
                  </>
                }
                hint={<>需人工处理：{report.reliance.needsHumanCount} 项</>}
              />
              <MetricCard
                label="人工接管比例"
                value={
                  <>
                    <TabularNumber value={formatPct(report.reliance.humanTakeoverRate)} />
                  </>
                }
                hint={<>共 {report.reliance.humanTakeoverCount} 项人工接管</>}
              />
              <MetricCard
                label="规格确认后修改率"
                value={
                  <>
                    <TabularNumber value={formatPct(report.reliance.specPostConfirmModificationRate)} />
                  </>
                }
                hint={
                  <>
                    {report.reliance.specModifiedAfterConfirmCount} / {report.reliance.specConfirmedCount} 份已确认规格
                  </>
                }
              />
            </StatStrip>

            <div className={sheet['meterGroup']}>
              <div className={sheet['caption']}>各角色人工关卡响应时长（中位数 / P90）</div>
              {report.reliance.gateResponseLatency.map((lat) => (
                <div key={`${lat.roleCode}-${lat.gateKind}`} className={sheet['summary']}>
                  <span>
                    <strong>{GATE_LABELS[lat.gateKind] ?? lat.gateKind}</strong> · 角色 {roleLabelZh(lat.roleCode)}
                    （样本 <TabularNumber value={lat.sampleCount} />）
                  </span>
                  <span>
                    中位数 {formatDurationChinese(lat.medianMs)} · P90 {formatDurationChinese(lat.p90Ms)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </SectionCard>

        {/* Group 3: Adoption & Group 4: Cost & Outcome */}
        <Grid gap="4" minItemWidth={320}>
          <SectionCard
            title="三、使用广度与入口分布"
            subtitle="展示活跃成员覆盖、入口渠道与工作类型结构"
            testId="c13-group-adoption"
          >
            <Stack gap="3">
              <MetricCard
                label="活跃参与成员数"
                value={
                  <>
                    <TabularNumber value={report.adoption.activeMemberCount} /> 人
                  </>
                }
              />
              <div>
                <div className={sheet['metricLabel']}>入口渠道分布</div>
                <div className={sheet['tags']}>
                  {Object.entries(report.adoption.entryChannelDistribution).map(([ch, cnt]) => (
                    <span key={ch} className={sheet['pill']}>
                      {CHANNEL_LABELS[ch] ?? ch}：<strong>{cnt}</strong>
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <div className={sheet['metricLabel']}>工作类型分布</div>
                <div className={sheet['tags']}>
                  {Object.entries(report.adoption.workTypeDistribution).map(([wt, cnt]) => (
                    <span key={wt} className={sheet['pill']}>
                      <Layers size={11} aria-hidden="true" /> {WORK_TYPE_LABELS[wt] ?? wt}：<strong>{cnt}</strong>
                    </span>
                  ))}
                </div>
              </div>
            </Stack>
          </SectionCard>

          <SectionCard
            title="四、成本与产出比（团队 API vs 个人订阅分离）"
            subtitle={report.costAndOutcome.personalSubscriptionValuationNote}
            testId="c13-group-cost"
          >
            <div className={sheet['usage']}>
              <MetricCard
                label="团队 API 总成本 / 单位产出成本"
                value={
                  <>
                    <TabularNumber value={`$${report.costAndOutcome.totalTeamApiCostUsd.toFixed(2)}`} />
                  </>
                }
                hint={
                  <>
                    单工作平均 ${report.costAndOutcome.costPerCompletedWorkUsd.toFixed(2)} · 单合并 PR 平均 $
                    {report.costAndOutcome.costPerMergedPrUsd.toFixed(2)}
                  </>
                }
              />
              <div data-testid="c13-personal-sub-box" className={sheet['personal-sub-box']}>
                <div className={sheet['metricLabel']}>个人订阅用量（独立计量 · 绝不折算金额）</div>
                <div className={sheet['content']}>
                  <CostDisplay callMode="personal_subscription" /> · 调用{' '}
                  <TabularNumber value={report.costAndOutcome.personalSubscriptionCalls} /> 次
                </div>
                <div className={sheet['hint']}>
                  <ShieldCheck size={12} aria-hidden="true" />
                  <span>不计入组织团队 API 财务成本</span>
                </div>
              </div>
              <div className={sheet['notice']}>
                <CheckCircle2 size={14} aria-hidden="true" />
                <span>已严格按组织/团队范围隔离计算（纯平台管理员不可访问）</span>
              </div>
            </div>
          </SectionCard>
        </Grid>

        {/* M5 Habits & Adoption Deep Dive: 7/30-Day Activation Retention, 5-Stage Conversion Funnel, Team/Role Intensity & 5-Dimension Output Attribution (SF-9 T009, R-insight-005, TC-UI-009) */}
        {m5AttributionRows.length > 0 && (
          <section data-testid="c13-m5-habits-section" className={sheet['m5-habits-section']}>
            <Grid gap="4" minItemWidth={300}>
              <SectionCard
                title="M5 激活留存（7 日 / 30 日）与工作反馈"
                subtitle={m5Summary.habits.retention.definitionNote}
                testId="c13-retention-card"
              >
                <div className={sheet['columns']}>
                  <MetricCard
                    testId="c13-retention-7d"
                    label="7 日激活留存率"
                    value={
                      <>
                        <TabularNumber value={formatPct(m5Summary.habits.retention.day7.retentionRate)} />
                      </>
                    }
                    hint={
                      <>
                        留存 {m5Summary.habits.retention.day7.retainedMemberCount} / 合格{' '}
                        {m5Summary.habits.retention.day7.eligibleMemberCount} 人
                      </>
                    }
                  />
                  <MetricCard
                    testId="c13-retention-30d"
                    label="30 日激活留存率"
                    value={
                      <>
                        <TabularNumber value={formatPct(m5Summary.habits.retention.day30.retentionRate)} />
                      </>
                    }
                    hint={
                      <>
                        留存 {m5Summary.habits.retention.day30.retainedMemberCount} / 合格{' '}
                        {m5Summary.habits.retention.day30.eligibleMemberCount} 人
                      </>
                    }
                  />
                  <MetricCard
                    testId="c13-feedback-summary"
                    label="工作反馈满意率"
                    value={
                      <>
                        <TabularNumber value={formatPct(m5Summary.feedback.satisfactionRate)} />
                      </>
                    }
                    hint={
                      <>
                        满意 {m5Summary.feedback.satisfiedCount} / 共 {m5Summary.feedback.totalCount} 条
                      </>
                    }
                  />
                </div>

                <div className={sheet['breakdown']}>
                  {M5_USAGE_ENTRY_CHANNELS.map((ch) => (
                    <span key={ch} className={sheet['pill']} data-testid={`c13-m5-entry-${ch}`}>
                      <span>{M5_ENTRY_LABELS[ch]}</span>
                      <strong>
                        <TabularNumber value={m5Summary.habits.entryDistribution[ch]} />
                      </strong>
                    </span>
                  ))}
                </div>
              </SectionCard>

              <SectionCard
                title="M5 五阶段交付转化漏斗"
                subtitle={`接收 → 需求层确认 → 执行完成 → 验收 → 合并（端到端转化率 ${formatPct(m5Summary.habits.funnel.overallConversionRate)}）`}
                testId="c13-conversion-funnel"
              >
                <ol className={sheet['steps']}>
                  {[
                    { label: '1. 接收工作', count: m5Summary.habits.funnel.receivedCount, rate: 1 },
                    {
                      label: '2. 需求层确认',
                      count: m5Summary.habits.funnel.specConfirmedCount,
                      rate: m5Summary.habits.funnel.specConfirmRate,
                    },
                    {
                      label: '3. 执行完成',
                      count: m5Summary.habits.funnel.executionCompletedCount,
                      rate: m5Summary.habits.funnel.executionCompleteRate,
                    },
                    {
                      label: '4. 验收通过',
                      count: m5Summary.habits.funnel.acceptedCount,
                      rate: m5Summary.habits.funnel.acceptanceRate,
                    },
                    {
                      label: '5. 合并交付',
                      count: m5Summary.habits.funnel.mergedCount,
                      rate: m5Summary.habits.funnel.mergeRate,
                    },
                  ].map((st, idx) => {
                    const pct =
                      m5Summary.habits.funnel.receivedCount > 0
                        ? Math.round((st.count / m5Summary.habits.funnel.receivedCount) * 100)
                        : 0;
                    return (
                      <li key={st.label} className={sheet['stage']}>
                        <Inline gap="0" justify="space-between">
                          <span>{st.label}</span>
                          <span>
                            <strong>
                              <TabularNumber value={st.count} />
                            </strong>{' '}
                            ({formatPct(st.rate)})
                          </span>
                        </Inline>
                        <div className={sheet['track']}>
                          <div
                            className={[sheet['bar'], idx === 4 && sheet['complete']].filter(Boolean).join(' ')}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </SectionCard>
            </Grid>

            {/* Team & Role Usage Intensity + M5 5-Dimension Output Attribution */}
            <div data-testid="c13-intensity-tables" className={sheet['intensity-tables']}>
              <SectionCard title="按团队与角色使用强度" subtitle="统计人均工作发起与完成强度">
                <div className={sheet['details']}>
                  <DataTable className={sheet['table']}>
                    <thead>
                      <tr className={sheet['row']}>
                        <th className={sheet['heading']}>团队</th>
                        <th className={sheet['heading']}>活跃成员</th>
                        <th className={sheet['heading']}>发起 / 完成</th>
                        <th className={sheet['heading']}>人均工作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {m5Summary.habits.intensityByTeam.map((row) => (
                        <tr key={row.teamId} className={sheet['dataRow']}>
                          <td className={sheet['cell']}>{XINGHE_TEAM_DISPLAY_NAMES[row.teamId] ?? row.teamId}</td>
                          <td className={sheet['heading']}>
                            <TabularNumber value={row.activeMemberCount} />
                          </td>
                          <td className={sheet['heading']}>
                            <TabularNumber value={`${row.totalWorkCount} / ${row.completedWorkCount}`} />
                          </td>
                          <td className={sheet['heading']}>
                            <TabularNumber value={row.worksPerActiveMember} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </DataTable>

                  <DataTable className={sheet['table']}>
                    <thead>
                      <tr className={sheet['row']}>
                        <th className={sheet['heading']}>角色</th>
                        <th className={sheet['heading']}>活跃成员</th>
                        <th className={sheet['heading']}>发起 / 完成</th>
                        <th className={sheet['heading']}>人均工作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {m5Summary.habits.intensityByRole.map((row) => (
                        <tr key={row.roleCode} className={sheet['dataRow']}>
                          <td className={sheet['cell']}>{roleLabelZh(row.roleCode)}</td>
                          <td className={sheet['heading']}>
                            <TabularNumber value={row.activeMemberCount} />
                          </td>
                          <td className={sheet['heading']}>
                            <TabularNumber value={`${row.totalWorkCount} / ${row.completedWorkCount}`} />
                          </td>
                          <td className={sheet['heading']}>
                            <TabularNumber value={row.worksPerActiveMember} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </DataTable>
                </div>
              </SectionCard>

              <SectionCard
                title="M5 五维度产出归因（团队 API 与个人订阅分列）"
                subtitle="个人订阅列仅计调用次数，成本恒为 null 不显金额"
                testId="c13-m5-attribution-card"
              >
                <div className={sheet['usage']}>
                  <TabBar
                    label="M5 产出归因维度"
                    activeKey={m5AttrTab}
                    onSelect={(k) => setM5AttrTab(k as AttributionTabKey)}
                    tabs={[
                      { key: 'byTeam', label: '团队' },
                      { key: 'byProject', label: '项目' },
                      { key: 'byRepository', label: '仓库' },
                      { key: 'byTriggerMember', label: '触发人' },
                      { key: 'byTicket', label: '工单' },
                    ]}
                  />
                  <div className={sheet['scroll']}>
                    <DataTable className={sheet['breakdownTable']}>
                      <thead>
                        <tr className={sheet['row']}>
                          <th className={sheet['heading']}>维度项</th>
                          <th className={sheet['heading']}>完成 / 合并 PR</th>
                          <th className={sheet['heading']}>团队 API</th>
                          <th className={sheet['heading']}>个人订阅（不计金额）</th>
                        </tr>
                      </thead>
                      <tbody>
                        {m5Summary.attribution[m5AttrTab].map((row) => {
                          const label =
                            m5AttrTab === 'byTeam'
                              ? provided
                                ? row.key
                                : (XINGHE_TEAM_DISPLAY_NAMES[row.key] ?? row.key)
                              : m5AttrTab === 'byProject'
                                ? provided
                                  ? row.key
                                  : (XINGHE_PROJECT_DISPLAY_NAMES[row.key] ?? row.key)
                                : m5AttrTab === 'byTriggerMember'
                                  ? provided
                                    ? row.key
                                    : (XINGHE_MEMBER_DISPLAY_NAMES[row.key] ?? row.key)
                                  : row.key;
                          return (
                            <tr key={row.key} className={sheet['dataRow']}>
                              <td className={sheet['dimension']}>{label}</td>
                              <td className={sheet['heading']}>
                                <TabularNumber value={`${row.completedWorkCount} / ${row.mergedPrCount}`} />
                              </td>
                              <td className={sheet['heading']}>
                                <TabularNumber value={`$${row.teamApiCostUsd.toFixed(2)}`} />
                              </td>
                              <td className={sheet['heading']}>
                                <TabularNumber value={`${row.personalSubscriptionCalls} 次`} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </DataTable>
                  </div>
                </div>
              </SectionCard>
            </div>
          </section>
        )}
      </PageShell>{' '}
    </div>
  );
}
