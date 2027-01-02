// C7 Audit Logs Page: Separate organization and platform chains, hash-chain verification, search & audited sanitized CSV/JSON export (SF-8 T011, D-9, R-governance-003, TC-UI-006).
import {
  PageHeader,
  FormError,
  TabBar,
  ConfigSkeleton,
  ChevronsDown,
  Button,
  Card,
  Alert,
  DateRangePicker,
  Avatar,
  Activity,
  User,
  Shield,
  Settings,
  GitPullRequest,
  RefreshCw,
  Copy,
  ChevronRight,
  Dropdown,
  Input,
  Select,
} from '@fasrun/ui';
import { DomainEvents, type EventRequest } from './DomainEvents.js';
import { useMemo, useState, useEffect, useLayoutEffect, useRef } from 'react';
import {
  auditActionLabel,
  AUDIT_CATEGORY_LABELS,
  AUDIT_RESOURCE_LABELS,
  AUDIT_CATEGORIES,
  classifyAuditEvent,
  formatAuditHeadline,
  type AuditCategory,
  type AuditResource,
  type AuditSummary,
  sanitizeAuditExportDetails,
  type AuditChainVerificationSummary,
  type AuditExportFormat,
  type AuditCondition,
} from '@fasrun/plugin-governance-common';
import type { GovernanceAuditEventView } from './types.js';
import { XINGHE_AUDIT_EVENTS } from './xinghe-governance-data.js';

import { auditActorLabel, AuditConditions, defaultConditions, matchesConditions } from './AuditConditions.js';

export type AuditPageFilters = {
  filterAst?: string;
  from: string;
  to: string;
  category?: AuditCategory;
  resource?: AuditResource;
  teamId?: string;
  q?: string;
  includeSummary?: boolean;
  conditions?: AuditCondition[];
};
function dateText(d: Date) {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}
function recent(days: number, end = new Date()) {
  const start = new Date(end);
  start.setDate(start.getDate() - days + 1);
  return [dateText(start), dateText(end)] as const;
}
const icons = {
  user_action: User,
  execution: Activity,
  identity_permission: Shield,
  config_plugin: Settings,
  review_sync: GitPullRequest,
};
const orgResources: AuditResource[] = [
  'work',
  'execution',
  'spec',
  'review',
  'machine',
  'member',
  'plugin',
  'budget',
  'policy',
];
const platformResources: AuditResource[] = ['organization', 'platform', 'member', 'plugin', 'integration'];
const platformCategories: AuditCategory[] = ['config_plugin', 'identity_permission', 'user_action'];
type Team = { teamId: string; name: string };
type Row = GovernanceAuditEventView;
function teamLabel(row: Row, teams: readonly Team[]) {
  const id = row.teamId ?? row.details.teamId ?? (row.details.scopeType === 'team' ? row.details.scopeRefId : null);
  return row.teamName || teams.find((t) => t.teamId === id)?.name || detail(row, 'teamName');
}
function dayLabel(day: string) {
  const date = new Date(day + 'T12:00:00');
  return (
    (date.getFullYear() === new Date().getFullYear() ? '' : date.getFullYear() + ' 年 ') +
    (date.getMonth() + 1) +
    ' 月 ' +
    date.getDate() +
    ' 日 周' +
    '日一二三四五六'[date.getDay()]
  );
}
function groupDays(rows: readonly Row[]) {
  const days = new Map<string, Row[]>();
  for (const row of rows) {
    const day = dateText(new Date(row.createdAt));
    const group = days.get(day) ?? [];
    group.push(row);
    days.set(day, group);
  }
  return days;
}
function detail(row: GovernanceAuditEventView, ...keys: string[]) {
  for (const k of keys) {
    const v = row.details[k];
    if (typeof v === 'string' && v) return v;
  }
  return '';
}
export interface AdminAuditPageProps {
  readonly lockedTeam?: string;
  readonly eventRequest?: EventRequest;
  readonly canRetryEvents?: boolean;
  readonly renderViews?: (selected: string, apply: (value: string) => void) => React.ReactNode;

  readonly teams?: readonly Team[];
  readonly onNavigate?: (path: string) => void;
  readonly canNavigate?: (path: string) => boolean;
  readonly orgId?: string;
  readonly orgName?: string;
  readonly events?: readonly GovernanceAuditEventView[];
  readonly platformOnly?: boolean;
  readonly canViewPlatformChain?: boolean;
  readonly currentActorDisplay?: string;
  readonly verifyOrganizationAudit?: (signal: AbortSignal) => Promise<AuditChainVerificationSummary>;
  readonly queryOrganizationAudit?: (
    filters: AuditPageFilters,
    signal: AbortSignal,
    cursorSeq?: number,
  ) => Promise<{ items: Row[]; nextCursorSeq: number | null; summary?: AuditSummary; teams?: Team[] }>;
  readonly downloadOrganizationAudit?: (
    format: AuditExportFormat,
    filters: AuditPageFilters & { cursorSeq?: number },
  ) => Promise<number | { count: number; nextCursorSeq: number }>;
  readonly notify?: (message: string, tone: 'success' | 'error') => void;
  readonly onExportAudit?: (format: AuditExportFormat, chain: 'organization' | 'platform', count: number) => void;
}

function verifyChainIntegrity(
  orgId: string,
  chainEvents: readonly GovernanceAuditEventView[],
): AuditChainVerificationSummary {
  const ordered = [...chainEvents].sort((a, b) => a.seq - b.seq);
  for (let i = 1; i < ordered.length; i += 1) {
    const prev = ordered[i - 1]!;
    const curr = ordered[i]!;
    if (curr.prevHash !== prev.eventHash) {
      return {
        chainOrgId: curr.orgId,
        ok: false,
        checkedCount: i + 1,
        brokenAtSeq: curr.seq,
        reason: `seq ${curr.seq} 的 prevHash 与 seq ${prev.seq} 的 eventHash 不一致`,
      };
    }
  }
  return {
    chainOrgId: ordered[0]?.orgId ?? orgId,
    ok: true,
    checkedCount: ordered.length,
  };
}

export function AdminAuditPage(props: AdminAuditPageProps) {
  // Never render previous-chain data while the next scope is loading.
  const scope =
    (props.platformOnly ? 'platform/' : 'organization/') + (props.orgId ?? '') + '/' + (props.lockedTeam ?? '');
  return <AuditChainPage key={scope} {...props} />;
}

function AuditChainPage({
  orgId = '',
  teams = [],
  onNavigate,
  canNavigate,
  events: initialEvents,
  platformOnly = false,
  lockedTeam,
  eventRequest,
  canRetryEvents,
  renderViews,
  currentActorDisplay = '审计查看人',
  notify,
  onExportAudit,
  downloadOrganizationAudit,
  queryOrganizationAudit,
  verifyOrganizationAudit,
}: AdminAuditPageProps) {
  const [localEvents, setLocalEvents] = useState<readonly GovernanceAuditEventView[]>(
    initialEvents ?? XINGHE_AUDIT_EVENTS,
  );
  const events = initialEvents ?? localEvents;

  const chain = platformOnly ? 'platform' : 'organization';
  const [windowSize, windowChange] = useState('2');
  const [range, dates] = useState(() =>
    recent(
      2,
      !queryOrganizationAudit && !initialEvents && events.find((e) => e.chain === chain)
        ? new Date(events.find((e) => e.chain === chain)!.createdAt)
        : new Date(),
    ),
  );
  const [teamId, setTeam] = useState(lockedTeam ?? '');
  const [filterAst, setAst] = useState(''),
    [tab, switchTab] = useState('events');
  const [category, setCategory] = useState<AuditCategory>();
  const [resource, setResource] = useState<AuditResource>();
  const [search, setSearch] = useState('');
  const [keyword, setKeyword] = useState('');
  const [revision, refresh] = useState(0);
  const [summary, setSummary] = useState<AuditSummary>();
  const [directory, setDirectory] = useState<readonly Team[]>();
  const choices = directory ?? teams;
  const period = windowSize === 'custom' ? range.join(' 至 ') : '最近 ' + windowSize + ' 天';
  const scope = platformOnly
    ? '平台'
    : teamId
      ? (choices.find((t) => t.teamId === teamId)?.name ?? '所选团队')
      : '全组织';
  useEffect(() => {
    if (search === keyword) return;
    const timer = setTimeout(() => setKeyword(search), 250);
    return () => clearTimeout(timer);
  }, [search, keyword]);
  const [conditions, change] = useState(() => defaultConditions(platformOnly));
  const [applied, apply] = useState(conditions);
  useEffect(() => {
    if (conditions === applied) return;
    const timer = setTimeout(() => apply(conditions), 250);
    return () => clearTimeout(timer);
  }, [conditions, applied]);
  const active = useMemo(
    () => applied.filter((c) => c.value.trim()).map((c) => ({ ...c, value: c.value.trim() })),
    [applied],
  );
  const [filter, expand] = useState(false),
    [selected, inspect] = useState<string>();
  const [rows, show] = useState<GovernanceAuditEventView[]>(),
    [failure, fail] = useState(false),
    [loading, setLoading] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const loadMore = useRef<(() => void) | undefined>(undefined);
  const remote = queryOrganizationAudit;
  const valid = !!range[0] && !!range[1] && range[0] <= range[1] && range[0].length === 10 && range[1].length === 10;
  const filters = useMemo(
    () =>
      valid
        ? {
            from: new Date(range[0] + 'T00:00:00').toISOString(),
            to: new Date(range[1] + 'T23:59:59.999').toISOString(),
            ...(keyword.trim() ? { q: keyword.trim() } : {}),
            ...(category ? { category } : {}),
            ...(resource ? { resource } : {}),
            ...(filterAst ? { filterAst } : {}),
            ...(!platformOnly && teamId ? { teamId } : {}),
            ...(active.length ? { conditions: active } : {}),
          }
        : undefined,
    [range, valid, active, keyword, category, resource, platformOnly, teamId, filterAst],
  );
  const currentFilters = useRef(filters);
  useLayoutEffect(() => {
    currentFilters.current = filters;
  }, [filters]);
  useEffect(() => {
    show(undefined);
    setReceipt('');
    continueAt(undefined);
    inspect(undefined);
    setSummary(undefined);
    fail(false);
    setLoading(false);
    if (list.current) list.current.scrollTop = 0;
    if (!filters || !remote) return;
    const controller = new AbortController();
    const { signal } = controller;
    let cursor: number | undefined;
    let pending = false;
    async function load() {
      if (!remote || !filters || pending || signal.aborted) return;
      pending = true;
      setLoading(true);
      fail(false);
      try {
        const { items, nextCursorSeq, summary, teams } = await remote(
          cursor === undefined ? { ...filters, includeSummary: true } : filters,
          signal,
          cursor,
        );
        if (signal.aborted) return;
        if (cursor === undefined) {
          setSummary(summary);
          setDirectory(teams);
        }
        if (nextCursorSeq !== null && cursor !== undefined && nextCursorSeq >= cursor) throw Error('无效的日志游标');
        show((previous) => (previous ? [...previous, ...items] : items));
        if (nextCursorSeq === null) loadMore.current = undefined;
        else cursor = nextCursorSeq;
      } catch {
        if (!signal.aborted) fail(true);
      } finally {
        pending = false;
        if (!signal.aborted) setLoading(false);
      }
    }
    loadMore.current = () => void load();
    loadMore.current();
    return () => {
      controller.abort();
      loadMore.current = undefined;
    };
  }, [filters, remote, orgId, chain, revision]);

  const [exportPreview, setExportPreview] = useState<{
    readonly format: AuditExportFormat;
    readonly recordCount: number;
    readonly snippet: string;
  } | null>(null);

  const chainEvents = useMemo(() => events.filter((e) => e.chain === chain), [events, chain]);

  const scoped = useMemo(
    () =>
      !filters || remote
        ? []
        : chainEvents.filter(
            (e) =>
              Date.parse(e.createdAt) >= Date.parse(filters.from) &&
              Date.parse(e.createdAt) <= Date.parse(filters.to) &&
              (!filters.teamId ||
                (e.teamId ?? e.details.teamId ?? (e.details.scopeType === 'team' ? e.details.scopeRefId : null)) ===
                  filters.teamId),
          ),
    [remote, filters, chainEvents],
  );
  const totals = useMemo(() => {
    if (remote) return summary;
    const counts: AuditSummary = {
      user_action: 0,
      identity_permission: 0,
      config_plugin: 0,
      review_sync: 0,
      execution: 0,
      total: scoped.length,
    };
    for (const e of scoped) counts[e.category ?? classifyAuditEvent(e.action).category]++;
    return counts;
  }, [remote, summary, scoped]);
  const filteredEvents = useMemo(() => {
    if (remote) return rows ?? [];
    return scoped
      .filter((e) => {
        const kind = classifyAuditEvent(e.action);
        if (
          (category && category !== (e.category ?? kind.category)) ||
          (resource && resource !== (e.resource ?? kind.resource))
        )
          return false;
        if (
          filters?.q &&
          ![
            e.id,
            e.action,
            auditActorLabel(e),
            e.actorId,
            e.requestId,
            auditActionLabel(e.action),
            teamLabel(e, choices),
            ...(e.businessCodes ?? []),
            ...Object.values(sanitizeAuditExportDetails(e.details)),
          ].some((v) => typeof v === 'string' && v.toLowerCase().includes(filters.q!.toLowerCase()))
        )
          return false;
        return matchesConditions(e, active);
      })
      .sort((a, b) => b.seq - a.seq);
  }, [scoped, category, resource, filters, choices, active, remote, rows]);
  const days = useMemo(() => groupDays(filteredEvents), [filteredEvents]);
  function checkBottom() {
    const node = list.current;
    if (filterAst || !node || !node.clientHeight || loading || failure) return;
    if (node.scrollHeight - node.scrollTop - node.clientHeight <= 120) loadMore.current?.();
  }
  useEffect(() => {
    checkBottom();
    // Also fill a short first page or a sparse result after the table resizes.
    if (!list.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(checkBottom);
    observer.observe(list.current);
    return () => observer.disconnect();
  }, [filteredEvents, loading, failure, filterAst]);

  const verifying = useRef<AbortController | null>(null);
  const [verifyStatus, status] = useState<'idle' | 'pending'>('idle');
  useEffect(() => {
    status('idle');
    return () => verifying.current?.abort();
  }, [orgId, chain]);
  const reportVerification = (result: AuditChainVerificationSummary) => {
    if (result.ok) notify?.(`哈希链校验通过，共核验 ${result.checkedCount} 条记录。`, 'success');
    else
      notify?.(
        result.brokenAtSeq == null
          ? '哈希链校验异常，请检查审计日志。'
          : `哈希链校验异常，第 ${result.brokenAtSeq} 条记录不连续。`,
        'error',
      );
  };
  const handleVerifyHashChain = () => {
    if (!remote) {
      reportVerification(verifyChainIntegrity(orgId, chainEvents));
      return;
    }
    // Filtered and paginated results can have gaps even when the full chain is intact.
    if (!verifyOrganizationAudit || verifyStatus === 'pending') return;
    const controller = new AbortController();
    verifying.current = controller;
    status('pending');
    void verifyOrganizationAudit(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        reportVerification(result);
        status('idle');
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        status('idle');
        notify?.('哈希链校验失败，请稍后重试。', 'error');
      });
  };

  const [downloading, setDownloading] = useState(false);
  const [receipt, setReceipt] = useState('');
  const [continuation, continueAt] = useState<{
    format: AuditExportFormat;
    filters: AuditPageFilters;
    cursor: number;
  }>();
  const handleExport = (format: AuditExportFormat, cursorSeq?: number) => {
    if (downloadOrganizationAudit) {
      if (downloading || !filters) return;
      setDownloading(true);
      setReceipt('');
      void downloadOrganizationAudit(format, cursorSeq ? { ...filters, cursorSeq } : filters)
        .then((result) => {
          if (currentFilters.current !== filters) return;
          const count = typeof result === 'number' ? result : result.count;
          continueAt(typeof result === 'number' ? undefined : { format, filters, cursor: result.nextCursorSeq });
          setReceipt(
            '已导出 ' +
              String(count) +
              (platformOnly ? ' 条平台审计日志' : lockedTeam ? ' 条团队审计日志' : ' 条组织审计日志') +
              (typeof result === 'number' ? '' : '，还有数据尚未扫描。'),
          );
        })
        .catch(() => {
          if (currentFilters.current === filters) setReceipt('导出失败，请检查权限后重试');
        })
        .finally(() => setDownloading(false));
      return;
    }
    const sanitizedRecords = filteredEvents.map((e) => ({
      seq: e.seq,
      action: e.action,
      actorDisplay: e.actorDisplay ?? e.actorId,
      requestId: e.requestId,
      eventHash: e.eventHash,
      createdAt: e.createdAt,
      details: sanitizeAuditExportDetails(e.details),
    }));

    const snippet =
      format === 'json'
        ? JSON.stringify(sanitizedRecords.slice(0, 2), null, 2)
        : [
            'seq,action,actorDisplay,requestId,eventHash,createdAt',
            ...sanitizedRecords
              .slice(0, 3)
              .map(
                (r) => `${r.seq},"${r.action}","${r.actorDisplay}","${r.requestId}","${r.eventHash}","${r.createdAt}"`,
              ),
          ].join('\n');

    setExportPreview({
      format,
      recordCount: sanitizedRecords.length,
      snippet,
    });

    // Exporting audit logs is itself recorded into the append-only audit chain (R-governance-003.S2)
    if (!initialEvents && chainEvents.length > 0) {
      const latest = [...chainEvents].sort((a, b) => b.seq - a.seq)[0]!;
      const nextEvent: GovernanceAuditEventView = {
        id: `aud_exp_${Date.now().toString(36)}`,
        orgId: latest.orgId,
        chain,
        seq: latest.seq + 1,
        action: 'governance.audit.exported',
        actorId: 'current_actor',
        actorDisplay: currentActorDisplay,
        requestId: `req_exp_${Date.now().toString(36)}`,
        summaryText: `导出 ${chain === 'organization' ? '组织审计链' : '平台审计链'} 脱敏合规报告（${format.toUpperCase()}，${sanitizedRecords.length} 条）`,
        details: { format, chain, recordCount: sanitizedRecords.length, sanitized: true },
        prevHash: latest.eventHash,
        eventHash: `sha256:${Math.random().toString(16).slice(2, 18).padEnd(32, 'a')}`,
        createdAt: new Date().toISOString(),
        createdBy: 'current_actor',
      };
      setLocalEvents((prev) => [nextEvent, ...prev]);
      if (dateText(new Date(nextEvent.createdAt)) > range[1]) dates(recent(2, new Date(nextEvent.createdAt)));
    }
    onExportAudit?.(format, chain, sanitizedRecords.length);
  };

  const cards: (AuditCategory | 'total')[] = platformOnly
    ? [...platformCategories, 'total']
    : ['user_action', 'execution', 'identity_permission', 'config_plugin'];
  const resources = platformOnly ? platformResources : orgResources;
  const kindLabel = (r: AuditResource) => (platformOnly && r === 'integration' ? '集成' : AUDIT_RESOURCE_LABELS[r]);
  async function copy(row: Row) {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify({ ...row, details: sanitizeAuditExportDetails(row.details) }, null, 2),
      );
      notify?.('已复制脱敏 JSON', 'success');
    } catch {
      notify?.('复制失败，请检查剪贴板权限。', 'error');
    }
  }
  const showQueue = eventRequest && !platformOnly && !lockedTeam;
  const tabs = showQueue && (
    <TabBar
      label="组织审计"
      activeKey={tab}
      onSelect={switchTab}
      tabs={[
        { key: 'events', label: '审计日志' },
        { key: 'queue', label: '域事件死信队列' },
      ]}
    />
  );
  if (showQueue && tab === 'queue')
    return (
      <section data-testid="page-admin-audit" className="fr-panel-stack">
        {tabs}
        <DomainEvents request={eventRequest} retry={!!canRetryEvents} />
      </section>
    );
  return (
    <div data-testid="page-admin-audit" className="org-settings audit-page">
      {tabs}{' '}
      <PageHeader
        level={2}
        density="compact"
        title={platformOnly ? '平台审计日志' : lockedTeam ? '团队审计日志' : '审计日志'}
        subtitle={
          <>
            {platformOnly
              ? '平台审计链 · 仅平台审计员只读查看、校验与脱敏导出。不包含租户业务内容。'
              : lockedTeam
                ? '仅展示当前团队在组织审计链中的记录，导出内容已脱敏。'
                : '记录组织内用户操作、执行事件、权限身份、配置插件与评审同步的不可篡改哈希链。'}
          </>
        }
        actions={
          <>
            <div className="audit-tools">
              <div className="audit-period">
                <Select
                  aria-label="时间范围"
                  value={windowSize}
                  onValueChange={(v) => {
                    windowChange(v);
                    if (v !== 'custom') dates(recent(Number(v)));
                  }}
                >
                  {['2', '7', '30'].map((n) => (
                    <option key={n} value={n}>
                      最近 {n} 天
                    </option>
                  ))}
                  <option value="custom">自定义日期</option>
                </Select>
              </div>
              {windowSize === 'custom' && <DateRangePicker value={range} onValueChange={dates} />}
              {!lockedTeam && (
                <Button
                  data-testid="c7-verify-chain-btn"
                  disabled={verifyStatus === 'pending' || (!!remote && !verifyOrganizationAudit)}
                  onClick={handleVerifyHashChain}
                >
                  {verifyStatus === 'pending' ? '正在校验…' : '校验哈希链'}
                </Button>
              )}
              <Button
                startIcon={<RefreshCw />}
                onClick={() => {
                  if (windowSize !== 'custom') dates(recent(Number(windowSize)));
                  refresh((n) => n + 1);
                }}
              >
                刷新
              </Button>
              <Dropdown
                description="按当前筛选条件导出，最多 1000 条。导出操作会写入审计链。"
                items={(['csv', 'json'] as const).map((format) => ({
                  key: format,
                  'data-testid': 'c7-export-' + format + '-btn',
                  label: '导出脱敏 ' + format.toUpperCase(),
                  disabled: !valid || downloading || conditions !== applied || search !== keyword,
                  onSelect: () => handleExport(format),
                }))}
              >
                导出
              </Dropdown>
            </div>
          </>
        }
      />
      <section className="audit-kpis" aria-label="审计统计">
        {cards.map((key) => {
          const Icon = key === 'total' ? Shield : icons[key];
          const title =
            key === 'total'
              ? '哈希链总量'
              : platformOnly && key === 'config_plugin'
                ? '租户管理 / 配置与插件'
                : AUDIT_CATEGORY_LABELS[key];
          return (
            <Button
              variant="rimless"
              embedded
              key={key}
              data-kind={key}
              aria-pressed={key === 'total' ? !category : category === key}
              onClick={() => setCategory(key === 'total' || category === key ? undefined : key)}
            >
              <span>
                <Icon size={16} />
                {title}
              </span>
              <strong>{totals?.[key].toLocaleString() ?? '—'}</strong>
              <small>
                {period} · {scope}
              </small>
            </Button>
          );
        })}
      </section>
      {!platformOnly && renderViews?.(teamId, setAst)}{' '}
      <section className="audit-filters" aria-label="快捷筛选">
        <div>
          <div className="audit-chips" role="group" aria-label="类型筛选">
            <Button variant="rimless" embedded aria-pressed={!category} onClick={() => setCategory(undefined)}>
              全部类型
            </Button>
            {(platformOnly ? platformCategories : AUDIT_CATEGORIES).map((k) => (
              <Button variant="rimless" embedded key={k} aria-pressed={category === k} onClick={() => setCategory(k)}>
                {AUDIT_CATEGORY_LABELS[k]}
              </Button>
            ))}
          </div>
          <div className="audit-search">
            <Input
              aria-label="搜索操作者、对象、编号"
              placeholder="搜索操作者、对象、编号"
              showCount={false}
              maxLength={200}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {!platformOnly && !lockedTeam && (
              <div className="audit-team">
                <Select
                  aria-label="所属团队"
                  value={teamId}
                  onValueChange={(value) => {
                    setAst('');
                    setTeam(value);
                  }}
                >
                  <option value="">全部团队</option>
                  {choices.map((team) => (
                    <option key={team.teamId} value={team.teamId}>
                      {team.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}
          </div>
        </div>
        <div>
          <div className="audit-chips" role="group" aria-label="资源筛选">
            <Button variant="rimless" embedded aria-pressed={!resource} onClick={() => setResource(undefined)}>
              全部资源
            </Button>
            {resources.map((k) => (
              <Button variant="rimless" embedded key={k} aria-pressed={resource === k} onClick={() => setResource(k)}>
                {kindLabel(k)}
              </Button>
            ))}
          </div>
          <Button
            variant="rimless"
            embedded
            className="audit-toggle"
            type="button"
            aria-expanded={filter}
            onClick={() => expand(!filter)}
          >
            高级条件{!filter && active.length > 0 ? ' (' + active.length + ')' : ''}
            <ChevronsDown size={15} />
          </Button>
        </div>
      </section>
      {filter && (
        <AuditConditions
          platformOnly={platformOnly}
          rows={remote ? (rows ?? []) : chainEvents}
          conditions={conditions}
          change={change}
        />
      )}
      {!valid && <Alert>请填写有效的起止日期。</Alert>}
      {continuation && continuation.filters === filters && !downloading && (
        <Button onClick={() => handleExport(continuation.format, continuation.cursor)}>继续导出下一批</Button>
      )}{' '}
      {(downloading || receipt) && <p role="status">{downloading ? '正在导出…' : receipt}</p>}
      {exportPreview && (
        <Card
          title={
            '合规脱敏导出已生成（' +
            exportPreview.format.toUpperCase() +
            ' · ' +
            exportPreview.recordCount +
            ' 条记录）'
          }
          testId="c7-export-preview"
        >
          <pre>{exportPreview.snippet}</pre>
        </Card>
      )}
      <div className="audit-list" ref={list} onScroll={checkBottom} aria-busy={loading}>
        {[...days].map(([day, group]) => (
          <section key={day}>
            <h3>
              {dayLabel(day)} <small>· {group.length} 条</small>
            </h3>
            {group.map((row) => {
              const kind = classifyAuditEvent(row.action);
              const cat = row.category ?? kind.category;
              const resourceKey = row.resource ?? kind.resource;
              const Icon = icons[cat];
              const actor = auditActorLabel(row);
              const team = platformOnly ? '' : teamLabel(row, choices);
              const title = formatAuditHeadline({
                action: row.action,
                actorLabel: actor,
                details: row.details,
                businessCodes: row.businessCodes ?? [],
                teamName: team,
              });
              const open = selected === row.id;
              const ip = row.clientIp || detail(row, 'clientIp', 'ip', 'ipAddress');
              const link = platformOnly ? null : row.targetLink;
              const object = [
                ...(row.businessCodes ?? []),
                detail(row, 'workCode', 'pluginName', 'policyName', 'name', 'organizationName', 'orgName'),
                kindLabel(resourceKey),
              ].filter(Boolean);
              return (
                <article key={row.id} data-testid={'c7-audit-row-' + row.seq} data-kind={cat}>
                  <Button
                    variant="rimless"
                    embedded
                    className="audit-line"
                    aria-expanded={open}
                    onClick={() => inspect(open ? undefined : row.id)}
                  >
                    <span className="audit-badge">
                      <Icon size={16} />
                    </span>
                    <span className="audit-title">{title}</span>
                    <time dateTime={row.createdAt}>{new Date(row.createdAt).toTimeString().slice(0, 8)}</time>
                    <span className="audit-tags">
                      <span>{AUDIT_CATEGORY_LABELS[cat]}</span>
                      <span>{kindLabel(resourceKey)}</span>
                      {team && <span>{team}</span>}
                    </span>
                    <span className="audit-more">
                      {open ? '收起' : '详情'}
                      <ChevronRight size={15} />
                    </span>
                  </Button>
                  {open && (
                    <section className="audit-detail" aria-label="操作详情">
                      <dl className="audit-meta">
                        <div>
                          <dt>操作者</dt>
                          <dd>
                            <Avatar.Member name={actor} memberId={row.actorId} size="option" decorative /> {actor}
                          </dd>
                        </div>
                        <div>
                          <dt>来源</dt>
                          <dd>
                            {[row.source || detail(row, 'source') || (ip ? 'Web' : '系统'), ip]
                              .filter(Boolean)
                              .join(' · ')}
                          </dd>
                        </div>
                        <div>
                          <dt>对象</dt>
                          <dd>{[...new Set(object)].join(' · ')}</dd>
                        </div>
                        <div>
                          <dt>审计编号</dt>
                          <dd>
                            {row.id} · #{row.seq}
                          </dd>
                        </div>
                      </dl>
                      <dl className="audit-data">
                        {describe(row, team).map(([label, value]) => (
                          <div key={label}>
                            <dt>{label}</dt>
                            <dd>{value}</dd>
                          </div>
                        ))}
                        <div>
                          <dt>请求号</dt>
                          <dd>{row.requestId}</dd>
                        </div>
                        <div>
                          <dt>前序哈希</dt>
                          <dd>{row.prevHash || '—'}</dd>
                        </div>
                        <div>
                          <dt>当前哈希</dt>
                          <dd>{row.eventHash}</dd>
                        </div>
                      </dl>
                      <footer>
                        {link &&
                          onNavigate &&
                          /^\/(works\?|admin\/(plugins|security-policies|budgets)$)/.test(link.path) &&
                          (canNavigate?.(link.path) ?? true) && (
                            <Button onClick={() => onNavigate(link.path)}>{link.label}</Button>
                          )}
                        <Button startIcon={<Copy />} onClick={() => void copy(row)}>
                          复制 JSON
                        </Button>
                      </footer>
                    </section>
                  )}
                </article>
              );
            })}
          </section>
        ))}
        {filterAst && !failure && !loading && loadMore.current && (
          <Button onClick={() => loadMore.current?.()}>已扫描一批数据，继续加载更多匹配</Button>
        )}{' '}
        {failure ? (
          <FormError className="audit-load" as="div">
            日志加载失败 <Button onClick={() => loadMore.current?.()}>重试</Button>
          </FormError>
        ) : loading ? (
          <ConfigSkeleton variant={rows?.length ? 'line' : 'list'} heading={false} />
        ) : (
          !filteredEvents.length &&
          valid &&
          !(filterAst && loadMore.current) && <p className="audit-load">该范围内暂无审计日志</p>
        )}
      </div>
    </div>
  );
}
function describe(row: Row, team: string) {
  const d = sanitizeAuditExportDetails(row.details);
  const labels: Record<string, string> = {
    reason: '原因',
    decision: '决定',
    status: '状态',
    fromStatus: '原状态',
    toStatus: '新状态',
    before: '变更前',
    after: '变更后',
    pluginName: '插件',
    version: '版本',
    pluginVersion: '插件版本',
    toVersion: '目标版本',
    scopeType: '策略范围',
    targetTeamName: '目标团队',
    roleCode: '角色',
    format: '导出格式',
    recordCount: '导出条数',
    pullNumber: '合并请求',
    category: '策略类型',
  };
  const words = new Map(
    Object.entries({
      team: '团队',
      organization: '组织',
      project: '项目',
      approve: '通过',
      reject: '驳回',
      approved: '已通过',
      rejected: '已驳回',
      pending: '待处理',
      completed: '已完成',
      running: '执行中',
      cancelled: '已取消',
      content_exclusion: '内容排除',
      model_provider: '模型供应商',
      network_egress: '外网出站',
      mcp_tool: 'MCP 工具',
    }),
  );
  const rows: [string, string][] = [['操作', auditActionLabel(row.action)]];
  if (team) rows.push(['所属团队', team]);
  for (const [key, label] of Object.entries(labels)) {
    const value = d[key];
    if (value == null || value === '') continue;
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    rows.push([label, words.get(text) ?? text.replace(/mem_[\w-]+/gi, '组织成员')]);
  }
  return rows;
}
