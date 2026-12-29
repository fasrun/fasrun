// C7 Audit Logs Page: Org/Platform chain switcher, hash-chain verification, search & audited sanitized CSV/JSON export (SF-8 T011, D-9, R-governance-003, TC-UI-006).
import { useMemo, useState, useEffect, useRef } from 'react';
import {
  sanitizeAuditExportDetails,
  type AuditChainVerificationSummary,
  type AuditExportFormat,
  type AuditCondition,
} from '@fasrun/plugin-governance-common';
import { ChevronsDown, Button, Card, CheckCircle2, Info, DateRangePicker, UserAvatar, Dialog } from '@fasrun/ui';
import type { GovernanceAuditEventView } from './types.js';
import { XINGHE_AUDIT_EVENTS } from './xinghe-governance-data.js';

import { AuditConditions, defaultConditions, matchesConditions } from './AuditConditions.js';

export type AuditPageFilters = { from: string; to: string; conditions?: AuditCondition[] };
function dateText(d: Date) {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}
function weekOf(date: Date) {
  const start = new Date(date);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return [dateText(start), dateText(end)] as const;
}
function detail(row: GovernanceAuditEventView, ...keys: string[]) {
  for (const k of keys) {
    const v = row.details[k];
    if (typeof v === 'string' && v) return v;
  }
  return '';
}
export interface AdminAuditPageProps {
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
  ) => Promise<{ items: GovernanceAuditEventView[]; nextCursorSeq: number | null }>;
  readonly downloadOrganizationAudit?: (format: AuditExportFormat, filters: AuditPageFilters) => Promise<number>;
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

export function AdminAuditPage({
  orgId = '',
  orgName = '星河科技',
  events: initialEvents,
  platformOnly = false,
  canViewPlatformChain = true,
  currentActorDisplay = '审计查看人',
  onExportAudit,
  downloadOrganizationAudit,
  queryOrganizationAudit,
  verifyOrganizationAudit,
}: AdminAuditPageProps) {
  const [localEvents, setLocalEvents] = useState<readonly GovernanceAuditEventView[]>(
    initialEvents ?? XINGHE_AUDIT_EVENTS,
  );
  const events = initialEvents ?? localEvents;

  const [chain, setChain] = useState<'organization' | 'platform'>(platformOnly ? 'platform' : 'organization');

  const [range, dates] = useState(() =>
    weekOf(!queryOrganizationAudit && !initialEvents && events[0] ? new Date(events[0].createdAt) : new Date()),
  );
  const [conditions, change] = useState(defaultConditions);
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
    [selected, inspect] = useState<GovernanceAuditEventView>();
  const [rows, show] = useState<GovernanceAuditEventView[]>(),
    [failure, fail] = useState(false),
    [loading, setLoading] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const loadMore = useRef<(() => void) | undefined>(undefined);
  const remote =
    queryOrganizationAudit && (platformOnly || chain === 'organization') ? queryOrganizationAudit : undefined;
  const valid = !!range[0] && !!range[1] && range[0] <= range[1] && range[0].length === 10 && range[1].length === 10;
  const filters = useMemo(
    () =>
      valid
        ? {
            from: new Date(range[0] + 'T00:00:00').toISOString(),
            to: new Date(range[1] + 'T23:59:59.999').toISOString(),
            ...(active.length ? { conditions: active } : {}),
          }
        : undefined,
    [range, valid, active],
  );
  const [verification, setVerification] = useState<AuditChainVerificationSummary | null>(null);
  useEffect(() => {
    show(undefined);
    fail(false);
    setLoading(false);
    setVerification(null);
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
        const { items, nextCursorSeq } = await remote(filters, signal, cursor);
        if (signal.aborted) return;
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
  }, [filters, remote, orgId, chain]);

  const [exportPreview, setExportPreview] = useState<{
    readonly format: AuditExportFormat;
    readonly recordCount: number;
    readonly snippet: string;
  } | null>(null);

  const chainEvents = useMemo(() => events.filter((e) => e.chain === chain), [events, chain]);

  const filteredEvents = useMemo(() => {
    if (!filters) return [];
    if (remote) return rows ?? [];
    return chainEvents.filter(
      (e) =>
        Date.parse(e.createdAt) >= Date.parse(filters.from) &&
        Date.parse(e.createdAt) <= Date.parse(filters.to) &&
        matchesConditions(e, active),
    );
  }, [chainEvents, filters, active, remote, rows]);

  function checkBottom() {
    const node = list.current;
    if (!node || !node.clientHeight || loading || failure) return;
    if (node.scrollHeight - node.scrollTop - node.clientHeight <= 120) loadMore.current?.();
  }
  useEffect(() => {
    checkBottom();
    // Also fill a short first page or a sparse result after the table resizes.
    if (!list.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(checkBottom);
    observer.observe(list.current);
    return () => observer.disconnect();
  }, [filteredEvents, loading, failure]);

  const verifying = useRef<AbortController | null>(null);
  const [verifyStatus, status] = useState<'idle' | 'pending' | 'failed'>('idle');
  useEffect(() => {
    status('idle');
    return () => verifying.current?.abort();
  }, [orgId, chain]);
  const handleVerifyHashChain = () => {
    if (!remote) {
      setVerification(verifyChainIntegrity(orgId, chainEvents));
      return;
    }
    // Filtered and paginated results can have gaps even when the full chain is intact.
    if (!verifyOrganizationAudit || verifyStatus === 'pending') return;
    const controller = new AbortController();
    verifying.current = controller;
    setVerification(null);
    status('pending');
    void verifyOrganizationAudit(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setVerification(result);
        status('idle');
      })
      .catch(() => {
        if (!controller.signal.aborted) status('failed');
      });
  };

  const [downloading, setDownloading] = useState(false);
  const [receipt, setReceipt] = useState('');
  const handleExport = (format: AuditExportFormat) => {
    if (downloadOrganizationAudit && (platformOnly || chain === 'organization')) {
      if (downloading || !filters) return;
      setDownloading(true);
      setReceipt('');
      void downloadOrganizationAudit(format, filters)
        .then((count) => setReceipt('已导出 ' + String(count) + ' 条组织审计日志'))
        .catch(() => setReceipt('导出失败，请检查权限后重试'))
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
      if (dateText(new Date(nextEvent.createdAt)) > range[1]) dates(weekOf(new Date(nextEvent.createdAt)));
    }
    onExportAudit?.(format, chain, sanitizedRecords.length);
  };

  return (
    <div data-testid="page-admin-audit" className="org-settings audit-page">
      <h2>系统日志</h2>
      <div className="org-hint">
        <Info size={17} />
        <div>
          日志按操作时间倒序展示，建议定期归档。导出时会脱敏并记录导出操作。
          <br />
          {chain === 'organization' ? orgName + ' · 组织审计链' : '平台审计链'}
          <button
            data-testid="c7-verify-chain-btn"
            disabled={verifyStatus === 'pending' || (!!remote && !verifyOrganizationAudit)}
            onClick={handleVerifyHashChain}
          >
            {verifyStatus === 'pending' ? '正在校验…' : '校验哈希链'}
          </button>
          {canViewPlatformChain && (
            <button
              onClick={() => {
                setChain(chain === 'organization' ? 'platform' : 'organization');
                const empty = defaultConditions();
                change(empty);
                apply(empty);
                setVerification(null);
                setExportPreview(null);
              }}
            >
              {chain === 'organization' ? '查看平台审计链' : '查看组织审计链'}
            </button>
          )}
        </div>
      </div>
      <div className="audit-tools">
        <DateRangePicker value={range} onValueChange={dates} />
        <button className="audit-toggle" type="button" aria-expanded={filter} onClick={() => expand(!filter)}>
          筛选{!filter && active.length > 0 ? ' (' + active.length + ')' : ''}
          <ChevronsDown size={16} strokeWidth={2.5} />
        </button>
        <details>
          <summary>导出日志</summary>
          <div>
            <button
              disabled={!valid || downloading || conditions !== applied}
              data-testid="c7-export-csv-btn"
              onClick={() => handleExport('csv')}
            >
              导出脱敏 CSV
            </button>
            <button
              disabled={!valid || downloading || conditions !== applied}
              data-testid="c7-export-json-btn"
              onClick={() => handleExport('json')}
            >
              导出脱敏 JSON
            </button>
            {downloadOrganizationAudit && <small>按当前筛选条件导出，最多 1000 条。</small>}
          </div>
        </details>
      </div>
      {filter && <AuditConditions rows={remote ? (rows ?? []) : chainEvents} conditions={conditions} change={change} />}
      {!valid && <p role="alert">请填写有效的起止日期。</p>}
      {(downloading || receipt) && <p role="status">{downloading ? '正在导出…' : receipt}</p>}
      {verifyStatus === 'failed' && <p role="alert">校验失败，请稍后重试。</p>}
      {verification ? (
        <div
          role="status"
          data-testid="c7-verification-result"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 14px',
            borderRadius: 'var(--fasrun-radius, 3px)',
            backgroundColor: verification.ok ? 'var(--fasrun-color-success-bg)' : 'var(--fasrun-color-danger-bg)',
            color: verification.ok ? 'var(--fasrun-color-success)' : 'var(--fasrun-color-danger)',
            fontSize: '13px',
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={16} aria-hidden="true" />
          <span>
            {verification.ok
              ? `哈希链校验通过：共核验 ${verification.checkedCount} 条连续记录，prevHash → eventHash 零篡改。`
              : `哈希链校验异常：第 #${verification.brokenAtSeq} 条记录断裂（${verification.reason}）。`}
          </span>
        </div>
      ) : null}

      {exportPreview ? (
        <Card
          title={`合规脱敏导出已生成（${exportPreview.format.toUpperCase()} · ${exportPreview.recordCount} 条记录）`}
          subtitle="已剥离工单原文/源码/密钥敏感字段，并已向审计链追加本次导出事件"
          testId="c7-export-preview"
        >
          <pre
            style={{
              margin: 0,
              padding: '10px 12px',
              borderRadius: 'var(--fasrun-radius, 3px)',
              backgroundColor: 'var(--fasrun-color-surface-elevated)',
              fontFamily: 'var(--fasrun-font-mono)',
              fontSize: '12px',
              overflowX: 'auto',
            }}
          >
            {exportPreview.snippet}
          </pre>
        </Card>
      ) : null}

      <div className="audit-list" ref={list} onScroll={checkBottom} aria-busy={loading}>
        <table>
          <thead>
            <tr>
              {['操作时间', '操作人', '操作类型', '具体描述', 'IP', '所属团队'].map((key) => (
                <th key={key}>{key}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredEvents.map((row) => {
              const user = row.actorDisplay || row.actorId;
              const when = new Date(row.createdAt);
              const summary =
                [
                  row.summaryText !== row.action ? row.summaryText : detail(row, 'description', 'summary', 'reason'),
                  ...(row.businessCodes ?? []),
                ]
                  .filter(Boolean)
                  .join(' · ') || '—';
              const ip = detail(row, 'ip', 'clientIp', 'ipAddress') || '—';
              const team = detail(row, 'teamName', 'teamId') || (chain === 'organization' ? '组织' : '平台');
              return (
                <tr key={row.id} data-testid={'c7-audit-row-' + row.seq}>
                  <td>
                    {dateText(when)} {when.toTimeString().slice(0, 8)}
                  </td>
                  <td title={user}>
                    <UserAvatar name={user} memberId={row.actorId} size="option" decorative /> {user}
                  </td>
                  <td title={row.action}>
                    <button onClick={() => inspect(row)}>{row.action}</button>
                  </td>
                  <td title={summary}>{summary}</td>
                  <td title={ip}>{ip}</td>
                  <td title={team}>{team}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {failure ? (
          <p role="alert" className="audit-load">
            日志加载失败 <Button onClick={() => loadMore.current?.()}>重试</Button>
          </p>
        ) : loading ? (
          <p role="status" className="audit-load">
            正在加载…
          </p>
        ) : (
          !filteredEvents.length && valid && <p className="audit-load">该范围内暂无系统日志</p>
        )}
      </div>
      {selected && (
        <Dialog title="操作详情" onClose={() => inspect(undefined)}>
          <p>
            {selected.action} · #{selected.seq}
          </p>
          <p>请求号 {selected.requestId}</p>
          <p style={{ overflowWrap: 'anywhere' }}>
            前序哈希 {selected.prevHash}
            <br />
            当前哈希 {selected.eventHash}
          </p>
        </Dialog>
      )}
    </div>
  );
}
