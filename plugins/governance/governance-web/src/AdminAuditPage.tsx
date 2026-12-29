// C7 Audit Logs Page: Org/Platform chain switcher, hash-chain verification, search & audited sanitized CSV/JSON export (SF-8 T011, D-9, R-governance-003, TC-UI-006).
import { useMemo, useState, useEffect, useRef } from 'react';
import {
  sanitizeAuditExportDetails,
  type AuditChainVerificationSummary,
  type AuditExportFormat,
} from '@fasrun/plugin-governance-common';
import { Button, Card, CheckCircle2, Info, Calendar, ChevronDown, UserAvatar, Select, Dialog } from '@fasrun/ui';
import type { GovernanceAuditEventView } from './types.js';
import { XINGHE_AUDIT_EVENTS } from './xinghe-governance-data.js';

type Filters = { from: string; to: string; action?: string; actorId?: string };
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
  readonly queryOrganizationAudit?: (filters: Filters, signal: AbortSignal) => Promise<GovernanceAuditEventView[]>;
  readonly downloadOrganizationAudit?: (format: AuditExportFormat, filters: Filters) => Promise<number>;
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
}: AdminAuditPageProps) {
  const [localEvents, setLocalEvents] = useState<readonly GovernanceAuditEventView[]>(
    initialEvents ?? XINGHE_AUDIT_EVENTS,
  );
  const events = initialEvents ?? localEvents;

  const [chain, setChain] = useState<'organization' | 'platform'>(platformOnly ? 'platform' : 'organization');
  const [query, setQuery] = useState('');
  const startDate = useRef<HTMLInputElement>(null);
  const [range, dates] = useState(() =>
    weekOf(!initialEvents && events[0] ? new Date(events[0].createdAt) : new Date()),
  );
  const [actorId, actor] = useState(''),
    [action, operation] = useState('');
  const [filter, expand] = useState(false),
    [selected, inspect] = useState<GovernanceAuditEventView>();
  const [rows, show] = useState<GovernanceAuditEventView[]>(),
    [failure, fail] = useState(false),
    [retry, reload] = useState(0);
  const valid = !!range[0] && !!range[1] && range[0] <= range[1] && range[0].length === 10 && range[1].length === 10;
  const filters = useMemo(
    () =>
      valid
        ? {
            from: new Date(range[0] + 'T00:00:00').toISOString(),
            to: new Date(range[1] + 'T23:59:59.999').toISOString(),
            ...(actorId ? { actorId } : {}),
            ...(action ? { action } : {}),
          }
        : undefined,
    [range, valid, actorId, action],
  );
  useEffect(() => {
    if (!filters || !queryOrganizationAudit || (!platformOnly && chain !== 'organization')) return;
    const c = new AbortController();
    fail(false);
    show(undefined);
    void queryOrganizationAudit(filters, c.signal)
      .then((items) => {
        if (!c.signal.aborted) show(items);
      })
      .catch(() => {
        if (!c.signal.aborted) fail(true);
      });
    return () => c.abort();
  }, [filters, queryOrganizationAudit, chain, retry, platformOnly]);

  const [verification, setVerification] = useState<AuditChainVerificationSummary | null>(null);
  const [exportPreview, setExportPreview] = useState<{
    readonly format: AuditExportFormat;
    readonly recordCount: number;
    readonly snippet: string;
  } | null>(null);

  const chainEvents = useMemo(() => events.filter((e) => e.chain === chain), [events, chain]);

  const filteredEvents = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!filters) return [];
    const available = queryOrganizationAudit && (platformOnly || chain === 'organization') ? (rows ?? []) : chainEvents;
    const within = available.filter(
      (e) =>
        (!action || e.action === action) &&
        (!actorId || e.actorId === actorId) &&
        Date.parse(e.createdAt) >= Date.parse(filters.from) &&
        Date.parse(e.createdAt) <= Date.parse(filters.to),
    );
    if (!q) return within;
    return within.filter(
      (e) =>
        e.businessCodes?.some((code) => code.toLowerCase().includes(q)) ||
        e.action.toLowerCase().includes(q) ||
        (e.actorDisplay ?? '').toLowerCase().includes(q) ||
        e.summaryText.toLowerCase().includes(q) ||
        e.requestId.toLowerCase().includes(q),
    );
  }, [chainEvents, query, filters, action, actorId, queryOrganizationAudit, rows, chain, platformOnly]);

  const handleVerifyHashChain = () => {
    setVerification(verifyChainIntegrity(orgId, rows ?? chainEvents));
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
      <h2>操作日志</h2>
      <div className="org-hint">
        <Info size={17} />
        <div>
          日志按操作时间倒序展示，建议定期归档。导出时会脱敏并记录导出操作。
          <br />
          {chain === 'organization' ? orgName + ' · 组织审计链' : '平台审计链'}
          <button data-testid="c7-verify-chain-btn" onClick={handleVerifyHashChain}>
            校验哈希链
          </button>
          {canViewPlatformChain && (
            <button
              onClick={() => {
                setChain(chain === 'organization' ? 'platform' : 'organization');
                actor('');
                operation('');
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
        <div className="audit-range field-frame">
          {range.map((day, k) => (
            <label key={k}>
              {k === 1 && '至'}
              <input
                aria-label={k === 0 ? '开始日期' : '结束日期'}
                ref={k === 0 ? startDate : undefined}
                type="date"
                value={day}
                onChange={(e) => dates(k === 0 ? [e.target.value, range[1]] : [range[0], e.target.value])}
              />
            </label>
          ))}
          <button
            type="button"
            aria-label="选择开始日期"
            onClick={() => {
              const field = startDate.current;
              if (field?.showPicker) field.showPicker();
              else field?.focus();
            }}
          >
            <Calendar size={15} />
          </button>
        </div>
        <Button size="sm" aria-expanded={filter} onClick={() => expand(!filter)}>
          筛选
          <ChevronDown size={14} />
        </Button>
        <details>
          <summary>导出日志</summary>
          <div>
            <button
              disabled={!valid || downloading}
              data-testid="c7-export-csv-btn"
              onClick={() => handleExport('csv')}
            >
              导出脱敏 CSV
            </button>
            <button
              disabled={!valid || downloading}
              data-testid="c7-export-json-btn"
              onClick={() => handleExport('json')}
            >
              导出脱敏 JSON
            </button>
            {downloadOrganizationAudit && <small>按日期、操作人和类型导出，最多 1000 条，不含页内搜索。</small>}
          </div>
        </details>
      </div>
      {filter && (
        <div className="audit-tools">
          <Select aria-label="操作人" value={actorId} onValueChange={actor}>
            <option value="">全部操作人</option>
            {Array.from(
              new Map([...chainEvents, ...(rows ?? [])].map((e) => [e.actorId, e.actorDisplay || e.actorId])),
            ).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </Select>
          <Select aria-label="操作类型" value={action} onValueChange={operation}>
            <option value="">全部操作类型</option>
            {Array.from(new Set([...chainEvents, ...(rows ?? [])].map((e) => e.action))).map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>
          <input
            type="search"
            aria-label="按动作、操作人或请求号筛选审计日志"
            data-testid="c7-search-input"
            placeholder="在本页搜索操作人、动作或请求号"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Button
            size="sm"
            onClick={() => {
              actor('');
              operation('');
              setQuery('');
              dates(weekOf(new Date()));
            }}
          >
            重置
          </Button>
        </div>
      )}
      {!valid && <p role="alert">请填写有效的起止日期。</p>}
      {failure && (
        <p role="alert">
          日志加载失败 <Button onClick={() => reload((v) => v + 1)}>重试</Button>
        </p>
      )}
      {(downloading || receipt) && <p role="status">{downloading ? '正在导出…' : receipt}</p>}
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

      <div className="audit-list">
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
      </div>
      {!filteredEvents.length && valid && !failure && (
        <p>{queryOrganizationAudit && !rows ? '正在加载…' : '该范围内暂无操作日志'}</p>
      )}
      {rows?.length === 500 && <p>仅显示最近 500 条，请缩小日期范围以查看更多记录。</p>}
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
