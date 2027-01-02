import sheet from './AdminTracesPage.module.css';
import {
  PageHeader,
  FormError,
  Box,
  Inline,
  Stack,
  Grid,
  StatusBadge,
  FilterBar,
  ConfigSkeleton,
  Input,
  TicketBadge,
  Activity,
  Button,
  SectionCard,
  CheckCircle2,
  CostDisplay,
  formatDurationChinese,
  Search,
  ShieldCheck,
  TabularNumber,
  Terminal,
} from '@fasrun/ui';
// C2 Observable Execution Traces Page: Search, Span Tree Waterfall, Correlated Logs & Audit Usage Reconciliation (SF-7 T009, D-7, D-8, 1.6 Figma 可观测执行链路, TC-UI-004).
import { useEffect, useMemo, useState } from 'react';
import type { InsightTracesActions, InsightTracesStateSnapshot, ObservableTraceModel } from './types.js';

const textAttribute = (value: unknown) => (typeof value === 'string' ? value : '');
type TraceStatusFilter = 'all' | 'error' | 'running' | 'ok';

export interface AdminTracesPageProps {
  embedded?: boolean;
  readonly onOpenWork?: (workId: string) => void;
  readonly state: InsightTracesStateSnapshot;
  readonly actions?: InsightTracesActions;
  readonly initialWorkFilter?: string;
  readonly initialTraceId?: string | null;
}

const TRACE_STATUS_META = {
  ok: { label: '正常', tone: 'success' },
  error: { label: '异常', tone: 'danger' },
  running: { label: '进行中 / 等待关卡', tone: 'info' },
} as const;

export function AdminTracesPage({
  embedded,
  onOpenWork,
  state,
  actions,
  initialWorkFilter = '',
  initialTraceId = null,
}: AdminTracesPageProps) {
  const openWork = onOpenWork ?? actions?.onOpenWorkDetail;
  const [query, setQuery] = useState(initialWorkFilter);
  const [statusFilter, setStatusFilter] = useState<TraceStatusFilter>('all');
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(initialTraceId);
  const [selectedSpanId, setSelectedSpanId] = useState<string | null>(null);

  const [matches, setMatches] = useState<InsightTracesStateSnapshot['traces']>([]);
  const [searchFailed, setSearchFailed] = useState(false);
  useEffect(() => {
    setQuery(initialWorkFilter);
    setSelectedTraceId(initialTraceId);
    setStatusFilter('all');
    setSelectedSpanId(null);
  }, [initialWorkFilter, initialTraceId]);
  const search = actions?.searchTraces;
  useEffect(() => {
    setMatches([]);
    setSearchFailed(false);
    if (!search) return;
    const value = query.trim();
    const key = /^(?:nod_\w+|[a-z][a-z0-9_]*-[\w.-]+|[\w./-]*[#!]\d+)$/i.test(value)
      ? 'q'
      : value.startsWith('wrk_')
        ? 'workId'
        : value.startsWith('run_')
          ? 'executionId'
          : /^[a-f0-9]{32}$/i.test(value)
            ? 'traceId'
            : null;
    const target =
      initialTraceId && value === initialWorkFilter && !state.traces.some((t) => t.traceId === initialTraceId)
        ? initialTraceId
        : null;
    if (!target && !key) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const requests = [];
      if (key) requests.push(search({ key, value }, controller.signal));
      if (target) requests.push(search({ key: 'traceId', value: target }, controller.signal));
      void Promise.all(requests)
        .then((results) => {
          if (!controller.signal.aborted) setMatches(results.flat());
        })
        .catch(() => {
          if (!controller.signal.aborted) setSearchFailed(true);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, search, initialTraceId, initialWorkFilter, state.traces]);
  const traces = useMemo(
    () => [...new Map([...state.traces, ...matches].map((t) => [t.traceId, t])).values()],
    [matches, state.traces],
  );

  const filteredTraces = useMemo(() => {
    const q = query
      .trim()
      .toLowerCase()
      .replace(/^run-(?=\d)/, 'exe-');
    return traces.filter((trace) => {
      if (statusFilter !== 'all' && trace.status !== statusFilter) return false;
      if (!q) return true;
      return (
        matches.some((t) => t.traceId === trace.traceId) ||
        [trace.nodeCode, trace.externalTicketKey, trace.externalTicketLabel].some((v) =>
          v?.toLowerCase().includes(q),
        ) ||
        trace.workId.toLowerCase().includes(q) ||
        trace.executionId.toLowerCase().includes(q) ||
        trace.workKey.toLowerCase().includes(q) ||
        trace.workTitle.toLowerCase().includes(q) ||
        trace.traceId.toLowerCase().includes(q) ||
        trace.executionCode.toLowerCase().includes(q)
      );
    });
  }, [traces, query, statusFilter, matches]);

  const current: ObservableTraceModel | null = useMemo(() => {
    if (filteredTraces.length === 0) return null;
    return filteredTraces.find((t) => t.traceId === selectedTraceId) ?? filteredTraces[0] ?? null;
  }, [filteredTraces, selectedTraceId]);

  const [detail, show] = useState<ObservableTraceModel>();
  const [error, fail] = useState(false);
  const fetchDetail = actions?.loadTrace;
  useEffect(() => {
    if (!current || !fetchDetail) return;
    const ctrl = new AbortController();
    fail(false);
    show(undefined);
    setSelectedSpanId(null);
    void fetchDetail(current.traceId, ctrl.signal)
      .then((data) => {
        if (ctrl.signal.aborted) return;
        if (
          data.traceId !== current.traceId ||
          data.orgId !== current.orgId ||
          data.teamId !== (current.teamId || null)
        )
          throw Error();
        const spans: ObservableTraceModel['spans'][number][] = [];
        const start = Math.min(...data.spans.map((s) => s.startTimeMs));
        const total = Math.max(1, ...data.spans.map((s) => s.endTimeMs - start));
        function walk(nodes: typeof data.rootSpans, depth: number) {
          for (const { span: s, children } of nodes) {
            spans.push({
              spanId: s.spanId,
              parentSpanId: s.parentSpanId ?? null,
              depth,
              name: s.name,
              serviceName: s.kind,
              status: s.status === 'unset' ? 'waiting' : s.status,
              durationMs: s.durationMs,
              offsetPct: (100 * (s.startTimeMs - start)) / total,
              widthPct: Math.max(0.5, (100 * s.durationMs) / total),
              attributes: {
                工作: s.workId === current?.workId ? current.workKey : '',
                执行: s.executionId === current?.executionId ? current.executionCode : '',
                控制流: s.controlFlowVersion ?? '',
                步骤: s.stepId ?? '',
                模型: textAttribute(s.attributes['gen_ai.response.model'] ?? s.attributes['gen_ai.request.model']),
                路由依据: textAttribute(s.attributes['fasrun.model.routing_reason']),
                步骤实例: typeof s.attributes['stepRunId'] === 'string' ? s.attributes['stepRunId'] : '',
              },
              events: s.events.map((e) => ({
                name: e.name,
                timestamp: e.timestamp,
                detail: Object.values(e.attributes).map(String).join(' · '),
              })),
            });
            walk(children, depth + 1);
          }
        }
        walk(data.rootSpans, 0);
        const check = data.reconciliation;
        const hasTeamUsage = (check?.teamApiCalls ?? 0) > 0 || (check?.teamApiCostUsd ?? 0) > 0;
        const personal = check?.personalSubscriptionCalls ?? data.usage?.personalSubscriptionCalls ?? 0;
        const team = check?.teamApiCalls ?? data.usage?.teamApiCalls ?? 0;
        show({
          ...current,
          usageReconciliation:
            check || data.usage
              ? {
                  inputTokens: check?.otelInputTokens ?? data.usage.inputTokens,
                  outputTokens: check?.otelOutputTokens ?? data.usage.outputTokens,
                  auditInputTokens: check?.auditInputTokens ?? null,
                  auditOutputTokens: check?.auditOutputTokens ?? null,
                  callMode: hasTeamUsage || team > 0 ? 'team_api' : 'personal_subscription',
                  ...(check && hasTeamUsage ? { teamApiCostUsd: check.teamApiCostUsd } : {}),
                  matched: check?.matched ?? null,
                  summary:
                    (!check ? '暂无治理审计数据' : check.matched ? '核对一致' : '用量与审计记录不一致') +
                    ' · 个人订阅 ' +
                    String(personal) +
                    ' 次 · 团队 API ' +
                    String(team) +
                    ' 次',
                }
              : current.usageReconciliation,
          spans,
          logs: data.logs.map((l, index) => ({
            id: l.timestamp + index,
            level: l.level === 'warn' ? 'warn' : l.level === 'info' || l.level === 'debug' ? 'info' : 'error',
            spanId: l.spanId,
            timestamp: l.timestamp,
            message:
              l.message +
              (typeof l.attributes['seq'] === 'number'
                ? ' #' +
                  String(l.attributes['seq']) +
                  ' · ' +
                  String(l.attributes['stream']) +
                  ' · ' +
                  String(l.attributes['length']) +
                  ' 字符'
                : ''),
          })),
          auditEvents: data.auditEvents,
        });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail(true);
      });
    return () => ctrl.abort();
  }, [current, fetchDetail]);
  const activeTrace =
    detail && detail.orgId === current?.orgId && detail.traceId === current.traceId ? detail : current;
  const correlatedLogs = useMemo(() => {
    if (!activeTrace) return [];
    if (!selectedSpanId) return activeTrace.logs;
    return activeTrace.logs.filter((l) => l.spanId === selectedSpanId);
  }, [activeTrace, selectedSpanId]);

  const statusChips: ReadonlyArray<{ readonly key: TraceStatusFilter; readonly label: string }> = [
    { key: 'all', label: `全部 (${traces.length})` },
    { key: 'error', label: `异常 (${traces.filter((t) => t.status === 'error').length})` },
    { key: 'running', label: `进行中 (${traces.filter((t) => t.status === 'running').length})` },
    { key: 'ok', label: `正常 (${traces.filter((t) => t.status === 'ok').length})` },
  ];

  return (
    <div data-testid="page-admin-traces" className={sheet['page-admin-traces']}>
      {!embedded && (
        <PageHeader
          level={1}
          title="可观测执行链路"
          subtitle={
            <>
              统计口径：当前范围（{state.orgName} · {state.teamName}）内的调用链路，严格按 observe.view
              与组织/团队范围隔离（Jaeger v3 / VictoriaLogs 兼容）
            </>
          }
        />
      )}

      <FilterBar
        filters={
          <>
            <div className={'field-frame ' + sheet['search']}>
              <Search size={14} aria-hidden="true" />
              <Input
                variant="embedded"
                type="search"
                aria-label="按工作编号、执行号或 Trace ID 搜索链路"
                data-testid="traces-search-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="按工作编号（如 WRK-1001）、执行编号（如 EXE-1001-1）、节点或 Trace ID 搜索..."
                className={sheet['traces-search-input']}
              />
            </div>

            <div className={sheet['filters']}>
              {!embedded &&
                statusChips.map((chip) => {
                  const active = statusFilter === chip.key;
                  return (
                    <Button
                      variant="rimless"
                      embedded
                      key={chip.key}
                      type="button"
                      data-testid={`traces-filter-${chip.key}`}
                      aria-pressed={active}
                      onClick={() => setStatusFilter(chip.key)}
                      className={[sheet['filter'], active && sheet['activeFilter']].filter(Boolean).join(' ')}
                    >
                      {chip.label}
                    </Button>
                  );
                })}
            </div>
          </>
        }
      />

      {/* Trace List */}
      {searchFailed && <FormError as="p">查询链路失败，当前仅显示已加载的记录。</FormError>}
      <SectionCard title={`调用链路列表（${filteredTraces.length}）`} testId="traces-list-card">
        {filteredTraces.length === 0 ? (
          <Box padding="3" surface="subtle" radius="card">
            <p className={sheet['description']}>当前过滤条件下无调用链路记录。</p>
          </Box>
        ) : (
          <ul className={sheet['list']}>
            {filteredTraces.map((trace) => {
              const selected = activeTrace?.traceId === trace.traceId;
              const statusMeta = TRACE_STATUS_META[trace.status];
              return (
                <li key={trace.traceId}>
                  <Button
                    variant="rimless"
                    embedded
                    type="button"
                    data-testid={`trace-row-${trace.workKey}`}
                    aria-pressed={selected}
                    onClick={() => {
                      setSelectedTraceId(trace.traceId);
                      setSelectedSpanId(null);
                    }}
                    className={[sheet['trace'], selected && sheet['activeTrace']].filter(Boolean).join(' ')}
                  >
                    <div className={sheet['stack']}>
                      <Inline gap="2" wrap align="center">
                        <Activity size={14} aria-hidden="true" />
                        <TabularNumber value={trace.workKey} /> <TicketBadge ticket={trace} />{' '}
                        {trace.nodeCode && <code>{trace.nodeCode}</code>}
                        <strong className={sheet['name']}>{trace.workTitle}</strong>
                        <StatusBadge tone={statusMeta.tone}>{statusMeta.label}</StatusBadge>
                      </Inline>
                      <div className={sheet['caption']}>
                        执行 <TabularNumber value={trace.executionCode} /> · Trace{' '}
                        <TabularNumber value={trace.traceId} /> · {trace.teamName} ·{' '}
                        <TabularNumber value={trace.spanCount ?? trace.spans.length} /> 个跨度 · 总耗时{' '}
                        {formatDurationChinese(trace.totalDurationMs)}
                      </div>
                    </div>

                    {trace.usageReconciliation && (
                      <CostDisplay
                        callMode={trace.usageReconciliation.callMode}
                        {...(trace.usageReconciliation.costCents !== undefined
                          ? { costCents: trace.usageReconciliation.costCents }
                          : {})}
                      />
                    )}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>

      {/* Selected Trace Drill-Down: Span Tree Waterfall + Correlated Logs + Audit Usage Reconciliation */}
      {activeTrace ? (
        <div className={sheet['trace-drilldown-panel']} data-testid="trace-drilldown-panel">
          <SectionCard
            title={`跨度瀑布树 · ${activeTrace.workKey} / ${activeTrace.executionCode}`}
            subtitle={`Trace ID: ${activeTrace.traceId} · 点击任意跨度可按跨度筛选下方关联日志`}
            testId="trace-span-tree-card"
            actions={
              <Inline gap="2" wrap>
                {actions?.onOpenExecutionDetail ? (
                  <Button
                    variant="secondary"
                    data-testid="trace-jump-execution-btn"
                    onClick={() => actions.onOpenExecutionDetail?.(activeTrace.executionId)}
                  >
                    打开执行详情
                  </Button>
                ) : null}
                {activeTrace.workId && openWork ? (
                  <Button variant="ghost" onClick={() => openWork(activeTrace.workId)}>
                    查看工作详情 →
                  </Button>
                ) : null}
              </Inline>
            }
          >
            <Stack gap="2">
              {error && <FormError as="p">读取链路详情失败</FormError>}
              {fetchDetail && !error && !detail && <ConfigSkeleton heading={false} />}
              {activeTrace.spans.map((span) => {
                const isSpanSelected = selectedSpanId === span.spanId;
                const barColor =
                  span.status === 'error'
                    ? 'var(--fasrun-color-danger)'
                    : span.status === 'waiting'
                      ? 'var(--fasrun-color-waiting)'
                      : 'var(--fasrun-color-accent)';
                return (
                  <Button
                    variant="rimless"
                    embedded
                    key={span.spanId}
                    type="button"
                    data-testid={`trace-span-${span.spanId}`}
                    aria-pressed={isSpanSelected}
                    onClick={() => setSelectedSpanId((prev) => (prev === span.spanId ? null : span.spanId))}
                    className={[sheet['spanRow'], isSpanSelected && sheet['activeSpan']].filter(Boolean).join(' ')}
                    style={{ paddingLeft: `${12 + span.depth * 20}px` }}
                  >
                    <Inline gap="2" wrap justify="space-between" align="center">
                      <span className={sheet['label']}>
                        {span.name} <span className={sheet['spanKind']}>({span.serviceName})</span>
                      </span>
                      <span className={sheet['spanTime']}>{formatDurationChinese(span.durationMs)}</span>
                    </Inline>

                    {/* Waterfall Timing Bar */}
                    <div className={sheet['track']}>
                      <div
                        className={sheet['duration']}
                        style={
                          {
                            left: `${span.offsetPct}%`,
                            width: `${Math.max(4, span.widthPct)}%`,
                            '--chart-fill': barColor,
                          } as React.CSSProperties
                        }
                      />
                    </div>

                    {isSpanSelected && (
                      <span className={sheet['attribute']}>
                        Span ID <code>{span.spanId}</code>
                        {Object.entries(span.attributes)
                          .filter(([, v]) => v)
                          .map(([k, v]) => (
                            <span key={k}>
                              {' '}
                              · {k} <code>{String(v)}</code>
                            </span>
                          ))}
                      </span>
                    )}
                    {/* Span Events */}
                    {span.events.length > 0 ? (
                      <div className={sheet['metadata']}>
                        {span.events.map((ev, idx) => (
                          <div key={idx}>
                            <TabularNumber value={ev.timestamp} /> · <strong>{ev.name}</strong>：{ev.detail}
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </Button>
                );
              })}
            </Stack>
          </SectionCard>

          <Grid gap="4" minItemWidth={340}>
            {/* Correlated Logs */}
            <SectionCard
              title={`关联脱敏日志（${correlatedLogs.length}）`}
              subtitle={selectedSpanId ? `已按跨度 ${selectedSpanId} 过滤` : '展示整条链路关联的结构化日志'}
              testId="trace-correlated-logs-card"
              {...(selectedSpanId
                ? {
                    actions: (
                      <Button variant="ghost" onClick={() => setSelectedSpanId(null)}>
                        显示全部跨度日志
                      </Button>
                    ),
                  }
                : {})}
            >
              <div className={sheet['logs']}>
                {correlatedLogs.map((log) => (
                  <div
                    key={log.id}
                    className={sheet['logEntry']}
                    style={
                      {
                        '--chart-ink':
                          log.level === 'error'
                            ? 'var(--fasrun-color-danger-text)'
                            : log.level === 'warn'
                              ? 'var(--fasrun-color-warning-text)'
                              : 'var(--fasrun-color-text-primary)',
                      } as React.CSSProperties
                    }
                  >
                    <Terminal size={12} aria-hidden="true" className={sheet['terminal']} />
                    <TabularNumber value={log.timestamp} />
                    <span>{log.message}</span>
                  </div>
                ))}
              </div>
            </SectionCard>

            {activeTrace.auditEvents && (
              <SectionCard title={'关联审计事件（' + activeTrace.auditEvents.length + '）'}>
                {activeTrace.auditEvents.map((e) => (
                  <p key={e.id} className={sheet['message']}>
                    <time>{e.createdAt}</time> · {e.action} · {e.actorId} · <code>{e.requestId}</code>
                  </p>
                ))}
              </SectionCard>
            )}
            {/* Governance Audit Usage Reconciliation */}
            {activeTrace.usageReconciliation && (
              <SectionCard
                title="用量与治理审计核对"
                subtitle="自动比对 OTel 跨度用量与治理域审计表记录，个人订阅绝不折算金额"
                testId="trace-audit-reconciliation-card"
              >
                <div className={sheet['usage']}>
                  <div
                    className={sheet['reconciliation']}
                    style={
                      {
                        '--chart-fill':
                          activeTrace.usageReconciliation.matched === null
                            ? 'var(--fasrun-color-neutral-bg)'
                            : activeTrace.usageReconciliation.matched
                              ? 'var(--fasrun-color-success-bg)'
                              : 'var(--fasrun-color-danger-bg)',
                        '--chart-ink':
                          activeTrace.usageReconciliation.matched === null
                            ? 'var(--fasrun-color-text-muted)'
                            : activeTrace.usageReconciliation.matched
                              ? 'var(--fasrun-color-success-text)'
                              : 'var(--fasrun-color-danger-text)',
                      } as React.CSSProperties
                    }
                  >
                    {activeTrace.usageReconciliation.matched ? (
                      <CheckCircle2 size={15} aria-hidden="true" />
                    ) : (
                      <ShieldCheck size={15} aria-hidden="true" />
                    )}
                    <span>{activeTrace.usageReconciliation.summary}</span>
                  </div>

                  <dl className={sheet['facts']}>
                    <div>
                      <dt className={sheet['term']}>OTel 跨度 Token</dt>
                      <dd className={sheet['amount']}>
                        <TabularNumber
                          value={`${activeTrace.usageReconciliation.inputTokens.toLocaleString()} / ${activeTrace.usageReconciliation.outputTokens.toLocaleString()}`}
                        />
                      </dd>
                    </div>
                    <div>
                      <dt className={sheet['term']}>治理审计 Token</dt>
                      <dd className={sheet['amount']}>
                        <TabularNumber
                          value={`${activeTrace.usageReconciliation.auditInputTokens?.toLocaleString() ?? '—'} / ${activeTrace.usageReconciliation.auditOutputTokens?.toLocaleString() ?? '—'}`}
                        />
                      </dd>
                    </div>
                  </dl>
                  <div>
                    {activeTrace.usageReconciliation.teamApiCostUsd !== undefined ? (
                      <span>团队 API {'$' + activeTrace.usageReconciliation.teamApiCostUsd.toFixed(2)}</span>
                    ) : activeTrace.usageReconciliation.matched === null ? null : (
                      <CostDisplay
                        callMode={activeTrace.usageReconciliation.callMode}
                        {...(activeTrace.usageReconciliation.costCents !== undefined
                          ? { costCents: activeTrace.usageReconciliation.costCents }
                          : {})}
                      />
                    )}
                  </div>
                </div>
              </SectionCard>
            )}
          </Grid>
        </div>
      ) : null}
    </div>
  );
}
