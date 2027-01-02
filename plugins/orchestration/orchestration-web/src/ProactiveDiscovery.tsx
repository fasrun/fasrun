import { DataTable, Button, Eye, PanelLeft, RefreshCw, Select, Settings, X } from '@fasrun/ui';
import proactive from './Proactive.module.css';
import { useEffect, useId, useRef, useState } from 'react';
import { proactiveMetrics, type ProactiveObservationRecord } from '@fasrun/plugin-orchestration-common';
import { WorkListEmpty, WorkListOptions, useWorkListPopup } from './WorkListPanels.js';
import { ObservationTable } from './ProactiveTables.js';
import { ProactiveDetails, confidence, statusLabels } from './ProactiveDetails.js';
import { sourceName } from './ProactiveOverview.js';
import { estimatedUsd } from './proactive-shared.js';

export function inboxObservation(o: ProactiveObservationRecord) {
  const triage = o.payload?.triage;
  return {
    id: o.id,
    teamId: o.teamId,
    title: o.title,
    code: o.observationCode ?? o.externalEventId,
    repo: o.repo,
    source: sourceName(o.sourceSystem),
    ruleName: o.ruleName,
    summary:
      typeof triage?.summary === 'string'
        ? triage.summary
        : typeof o.payload?.reason === 'string'
          ? o.payload.reason
          : '命中规则条件',
    confidence: confidence[o.confidence],
    estimatedCost: estimatedUsd(triage?.estimatedCostUsd),
  };
}

export interface ProactiveDiscoveryProps {
  readonly teamFilter?: React.ReactNode;
  observations: ProactiveObservationRecord[];
  flows?: { id: string; name: string }[];
  canManageProactive: boolean;
  busy?: boolean;
  onConvertObservation?: (id: string) => void;
  onIgnoreObservation?: (id: string) => void;
  onOpenProactiveRules?: (() => void) | undefined;
}

type Metric = keyof typeof statusLabels | 'hits' | 'adoption';

function ObservationStats({
  observations,
  now,
  active,
  select,
}: {
  observations: ProactiveObservationRecord[];
  now: number;
  active: string;
  select: (metric: Metric) => void;
}) {
  const stats = proactiveMetrics(observations, now);
  const metrics: [Metric, string, string | number][] = [
    ['hits', '本来会接', stats.hits],
    ['pending', statusLabels.pending, stats.pending],
    ['converted', statusLabels.converted, stats.converted],
    ['ignored', statusLabels.ignored, stats.ignored],
    ['adoption', '人工采纳率', stats.adoptionRate === null ? '—' : stats.adoptionRate + '%'],
  ];
  return (
    <>
      <DataTable aria-label="近 7 天统计">
        <thead>
          <tr>
            <th scope="col">统计项</th>
            <th scope="col">数值</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map(([key, label, value]) => (
            <tr key={key} data-metric-row={key}>
              <td>
                <Button
                  variant="rimless"
                  embedded
                  type="button"
                  data-metric={key}
                  aria-pressed={key === active}
                  title={
                    key === 'adoption'
                      ? '人工转为工作数 ÷（人工转为工作数 + 忽略数）'
                      : key === 'pending'
                        ? '全部待研判记录'
                        : '查看近 7 天记录'
                  }
                  onClick={() => select(key)}
                >
                  {label}
                </Button>
              </td>
              <td>{value}</td>
            </tr>
          ))}
        </tbody>
      </DataTable>
      <small>待研判含全部未处理记录</small>
    </>
  );
}

export function ProactiveDiscovery({
  teamFilter,
  observations,
  flows = [],
  canManageProactive,
  busy,
  onConvertObservation,
  onIgnoreObservation,
  onOpenProactiveRules,
  target,
  grouped,
  onLayoutChange,
  onRefresh,
  refreshing,
}: ProactiveDiscoveryProps & {
  grouped: boolean;
  onLayoutChange: (grouped: boolean) => void;
  target: string | null;
  onRefresh?: (() => void) | undefined;
  refreshing?: boolean;
}) {
  const [expanded, setExpanded] = useState(true);
  const contentId = useId();
  const toggleLabel = expanded ? '收起近 7 天统计' : '展开近 7 天统计';
  const toggleRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  useEffect(() => {
    if (restoreFocus.current) {
      toggleRef.current?.focus({ preventScroll: true });
      restoreFocus.current = false;
    }
  }, [expanded]);
  const toggleButton = (
    <Button
      variant="rimless"
      embedded
      ref={toggleRef}
      type="button"
      aria-label={toggleLabel}
      title={toggleLabel}
      aria-expanded={expanded}
      aria-controls={contentId}
      onClick={(event) => {
        restoreFocus.current = event.detail === 0;
        setExpanded((open) => !open);
      }}
    >
      {expanded && <span>近 7 天统计</span>}
      <span className="pw-stats-toggle">
        <PanelLeft size={15} aria-hidden="true" />
      </span>
    </Button>
  );
  const [{ status, metric }, setFilter] = useState<{ status: string; metric?: Metric }>({
    status: target ? '' : 'pending',
  });
  const now = Date.now();
  const recent = metric && metric !== 'pending';
  const [source, setSource] = useState('');
  const [sort, setSort] = useState('default');
  const [query, setQuery] = useState('');
  const { popup, panel, toggle, setPopup } = useWorkListPopup(210);
  const table = useRef<HTMLDivElement>(null);
  const [detail, show] = useState<string>();
  const found = !!target && observations.some((o) => o.id === target);
  useEffect(() => {
    if (found) document.getElementById('observation-' + target)?.scrollIntoView?.({ block: 'center' });
  }, [target, found]);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const search = query.trim().toLowerCase();
  const rows = observations.filter(
    (o) =>
      (!status || o.status === status) &&
      (!recent || Date.parse(o.createdAt) >= now - 7 * 86400000) &&
      (metric !== 'adoption' ||
        o.status === 'ignored' ||
        (o.status === 'converted' && o.decidedBy !== 'system:proactive')) &&
      (!source || o.sourceSystem.toLowerCase() === source) &&
      (!search ||
        [o.observationCode, o.externalEventId, o.title, o.repo, o.convertedWorkKey].some((text) =>
          text?.toLowerCase().includes(search),
        )),
  );
  const scores = { high: 3, medium: 2, low: 1 };
  if (sort === 'confidence') rows.sort((a, b) => scores[b.confidence] - scores[a.confidence]);
  if (sort === 'recent' || sort === 'oldest')
    rows.sort((a, b) => (Date.parse(b.createdAt) - Date.parse(a.createdAt)) * (sort === 'recent' ? 1 : -1));
  const pendingOnly = status === 'pending' && !source && !search;
  function resetScroll() {
    if (table.current) table.current.scrollTop = 0;
  }
  function applyMetric(metric?: Metric) {
    setFilter(metric ? { status: metric === 'hits' || metric === 'adoption' ? '' : metric, metric } : { status: '' });
    setSource('');
    setQuery('');
    resetScroll();
  }
  const actions = (o: ProactiveObservationRecord) =>
    canManageProactive ? (
      <div className="pw-line pw-actions">
        {onConvertObservation && (
          <Button size="sm" disabled={busy} onClick={() => onConvertObservation(o.id)}>
            转为工作
          </Button>
        )}
        {onIgnoreObservation && (
          <Button
            size="sm"
            disabled={busy}
            onClick={() => {
              show(undefined);
              onIgnoreObservation(o.id);
            }}
          >
            忽略
          </Button>
        )}
      </div>
    ) : (
      statusLabels[o.status]
    );
  return (
    <section className={['pw-discovery', proactive['discovery']].join(' ')} aria-label="主动发现">
      <div className="wl-left" data-testid="work-list-left-pane">
        <header className="wl-header">
          <div className="wl-flex wl-views">
            <div className="wl-tabs" data-fasrun-page-tabs="">
              <Button
                variant="rimless"
                embedded
                type="button"
                aria-pressed="true"
                onClick={() => table.current?.focus()}
              >
                观察记录<span>{observations.length}</span>
              </Button>
            </div>
            {(!expanded || onRefresh || (canManageProactive && onOpenProactiveRules)) && (
              <div className="wl-tools">
                {onRefresh && (
                  <Button variant="rimless" embedded type="button" disabled={refreshing} onClick={onRefresh}>
                    <RefreshCw size={15} aria-hidden="true" />
                    刷新
                  </Button>
                )}
                {canManageProactive && onOpenProactiveRules && (
                  <Button variant="rimless" embedded type="button" onClick={onOpenProactiveRules}>
                    <Settings size={16} aria-hidden="true" />
                    主动规则配置
                  </Button>
                )}
                {!expanded && toggleButton}
              </div>
            )}
          </div>
          <div className="wl-flex wl-controls">
            <span className="wl-total">共 {rows.length} 项</span>
            {teamFilter}
            {!canManageProactive && <small>仅团队负责人或组织管理员可转工作或忽略</small>}
            <WorkListOptions
              grouped={grouped}
              onLayoutChange={onLayoutChange}
              sort={sort}
              onSort={setSort}
              filterCount={Number(!!source) + Number(!!recent || (!!status && status !== 'pending'))}
              filterOpen={!!popup}
              toggleFilters={toggle}
              query={query}
              onQuery={setQuery}
              reset={resetScroll}
              shortcut="/"
              searchLabel="搜索观察记录"
              placeholder="搜索观察编号、标题、仓库"
              testId="observation-list-search"
            >
              <option value="recent">最新观察</option>
              <option value="oldest">最早观察</option>
              <option value="confidence">置信度降序</option>
            </WorkListOptions>
          </div>
        </header>
        {popup && (
          <div
            className="wl-box wl-pop"
            ref={panel}
            style={{ top: popup.top, left: popup.left, width: 260 }}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !e.defaultPrevented) {
                e.stopPropagation();
                setPopup(null);
                popup.trigger.focus();
              }
            }}
          >
            <label>
              研判状态
              <Select
                aria-label="研判状态"
                value={status}
                onValueChange={(value) => {
                  setFilter({ status: value });
                  resetScroll();
                }}
              >
                <option value="">全部</option>
                {Object.entries(statusLabels).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              来源
              <Select
                aria-label="来源"
                value={source}
                onValueChange={(value) => {
                  setSource(value);
                  resetScroll();
                }}
              >
                <option value="">全部来源</option>
                {[...new Set(observations.map((o) => o.sourceSystem.toLowerCase()))].map((k) => (
                  <option key={k} value={k}>
                    {sourceName(k)}
                  </option>
                ))}
              </Select>
            </label>
            <Button
              variant="rimless"
              embedded
              type="button"
              onClick={() => {
                applyMetric();
                setPopup(null);
              }}
            >
              重置筛选
            </Button>
          </div>
        )}
        {target && !found && (
          <div role="status" className="pw-hint">
            当前团队未找到该线索，请确认所在团队。
          </div>
        )}
        <div className="wl-box wl-records">
          <div className="wl-table" ref={table} role="region" aria-label="观察记录" tabIndex={0}>
            <ObservationTable
              workbench
              grouped={grouped}
              rows={rows}
              flows={flows}
              target={target}
              zone={zone}
              show={show}
              actions={actions}
              empty={
                <WorkListEmpty
                  variant={!observations.length ? 'initial' : pendingOnly ? 'cleared' : 'filtered'}
                  title={pendingOnly ? '暂无待研判线索' : !observations.length ? '暂无观察记录' : '暂无符合条件的线索'}
                  description={
                    !observations.length
                      ? '外部事件命中主动规则后，观察记录会显示在这里。'
                      : pendingOnly
                        ? '当前线索均已处理，可查看已转工作或已忽略的记录。'
                        : '请调整搜索关键词、研判状态或来源。'
                  }
                >
                  {observations.length > 0 && (
                    <div className="wl-empty-actions">
                      <Button variant="rimless" embedded type="button" className="wl-btn" onClick={() => applyMetric()}>
                        {pendingOnly ? (
                          <>
                            <Eye size={14} />
                            查看全部记录
                          </>
                        ) : (
                          <>
                            <X size={14} />
                            清除所有筛选
                          </>
                        )}
                      </Button>
                    </div>
                  )}
                </WorkListEmpty>
              }
            />
          </div>
          <footer className="wl-flex">
            <span>
              显示 {rows.length} 项 · {status ? statusLabels[status as keyof typeof statusLabels] : '全部状态'}
              {recent && (metric === 'adoption' ? ' · 近 7 天人工决策' : ' · 近 7 天')}
              {source && ' · ' + sourceName(source)}
              {rows.length > 0 && <span className="wl-open-hint"> · 点击任意行打开详情抽屉</span>}
            </span>
          </footer>
        </div>
      </div>
      <aside className="wl-panel pw-stats" aria-label="观察记录统计" hidden={!expanded}>
        <h2>{expanded && toggleButton}</h2>
        <div id={contentId}>
          <ObservationStats
            observations={observations}
            now={now}
            active={metric ?? (status === 'pending' ? status : '')}
            select={applyMetric}
          />
        </div>
      </aside>
      {detail && (
        <ProactiveDetails
          data={{ observations, flows }}
          detail={{ kind: 'observation', id: detail }}
          close={() => show(undefined)}
          zone={zone}
          actions={actions}
        />
      )}
    </section>
  );
}
