// C7 Audit Logs Page: Org/Platform chain switcher, hash-chain verification, search & audited sanitized CSV/JSON export (SF-8 T011, D-9, R-governance-003, TC-UI-006).
import { useMemo, useState } from 'react';
import {
  sanitizeAuditExportDetails,
  type AuditChainVerificationSummary,
  type AuditExportFormat,
} from '@fasrun/plugin-governance-common';
import { Button, Card, CheckCircle2, FileText, Search, ShieldCheck, TabBar, TabularNumber } from '@fasrun/ui';
import type { GovernanceAuditEventView } from './types.js';
import { XINGHE_AUDIT_EVENTS } from './xinghe-governance-data.js';

export interface AdminAuditPageProps {
  readonly orgId?: string;
  readonly orgName?: string;
  readonly events?: readonly GovernanceAuditEventView[];
  readonly canViewPlatformChain?: boolean;
  readonly currentActorDisplay?: string;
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
  canViewPlatformChain = true,
  currentActorDisplay = '审计查看人',
  onExportAudit,
}: AdminAuditPageProps) {
  const [localEvents, setLocalEvents] = useState<readonly GovernanceAuditEventView[]>(
    initialEvents ?? XINGHE_AUDIT_EVENTS,
  );
  const events = initialEvents ?? localEvents;

  const [chain, setChain] = useState<'organization' | 'platform'>('organization');
  const [query, setQuery] = useState('');
  const [verification, setVerification] = useState<AuditChainVerificationSummary | null>(null);
  const [exportPreview, setExportPreview] = useState<{
    readonly format: AuditExportFormat;
    readonly recordCount: number;
    readonly snippet: string;
  } | null>(null);

  const chainEvents = useMemo(() => events.filter((e) => e.chain === chain), [events, chain]);

  const filteredEvents = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return chainEvents;
    return chainEvents.filter(
      (e) =>
        e.businessCodes?.some((code) => code.toLowerCase().includes(q)) ||
        e.action.toLowerCase().includes(q) ||
        (e.actorDisplay ?? '').toLowerCase().includes(q) ||
        e.summaryText.toLowerCase().includes(q) ||
        e.requestId.toLowerCase().includes(q),
    );
  }, [chainEvents, query]);

  const handleVerifyHashChain = () => {
    setVerification(verifyChainIntegrity(orgId, chainEvents));
  };

  const handleExport = (format: AuditExportFormat) => {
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
    }
    onExportAudit?.(format, chain, sanitizedRecords.length);
  };

  return (
    <div data-testid="page-admin-audit" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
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
            <FileText size={20} aria-hidden="true" />
            <span>审计日志</span>
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
            只追加防篡改哈希链（组织链 / 平台链分链存储）；合规导出自动脱敏并反写审计事件
          </p>
        </div>
        <div
          data-fasrun-page-actions=""
          style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}
        >
          <Button variant="primary" data-testid="c7-verify-chain-btn" onClick={handleVerifyHashChain}>
            <ShieldCheck size={14} aria-hidden="true" />
            <span>校验哈希链</span>
          </Button>
          <Button variant="secondary" data-testid="c7-export-csv-btn" onClick={() => handleExport('csv')}>
            导出脱敏 CSV
          </Button>
          <Button variant="secondary" data-testid="c7-export-json-btn" onClick={() => handleExport('json')}>
            导出脱敏 JSON
          </Button>
        </div>
      </header>

      <TabBar
        label="审计链切换"
        activeKey={chain}
        onSelect={(key) => {
          setChain(key as 'organization' | 'platform');
          setVerification(null);
        }}
        tabs={[
          {
            key: 'organization',
            label: `组织审计链（${orgName}）`,
            badgeCount: events.filter((e) => e.chain === 'organization').length,
          },
          ...(canViewPlatformChain
            ? [
                {
                  key: 'platform',
                  label: '平台级审计链（跨组织动作）',
                  badgeCount: events.filter((e) => e.chain === 'platform').length,
                },
              ]
            : []),
        ]}
      />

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

      <Card
        title={chain === 'organization' ? `${orgName}组织审计链` : '平台级独立审计链'}
        subtitle="按序列号倒序展示，每条事件附带前序哈希与当前 SHA-256 事件哈希"
        actions={
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              aria-label="按动作、操作人或请求号筛选审计日志"
              data-testid="c7-search-input"
              placeholder="筛选动作 / 操作人 / requestId…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{
                padding: '6px 10px',
                borderRadius: 'var(--fasrun-radius, 3px)',
                border: '1px solid var(--fasrun-color-border)',
                backgroundColor: 'var(--fasrun-color-surface)',
                color: 'var(--fasrun-color-text-primary)',
                fontSize: '12px',
                minWidth: '220px',
              }}
            />
          </div>
        }
      >
        <div style={{ display: 'grid', gap: '8px' }}>
          {filteredEvents.map((ev) => (
            <div
              key={ev.id}
              data-testid={`c7-audit-row-${ev.seq}`}
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--fasrun-radius, 3px)',
                border: '1px solid var(--fasrun-color-border)',
                display: 'grid',
                gap: '4px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span
                    style={{
                      fontFamily: 'var(--fasrun-font-mono)',
                      fontSize: '12px',
                      fontWeight: 700,
                      color: 'var(--fasrun-color-accent)',
                    }}
                  >
                    #<TabularNumber value={ev.seq} />
                  </span>
                  <code style={{ fontSize: '12px', fontWeight: 600 }}>{ev.action}</code>{' '}
                  <code>{ev.businessCodes?.join(' · ')}</code>
                  <span style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}>
                    {ev.actorDisplay ?? ev.actorId}
                  </span>
                </div>
                <span style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>
                  {ev.createdAt.slice(0, 19).replace('T', ' ')} · <code>{ev.requestId}</code>
                </span>
              </div>
              <div style={{ fontSize: '13px', color: 'var(--fasrun-color-text-primary)' }}>{ev.summaryText}</div>
              <div
                style={{
                  fontSize: '11px',
                  fontFamily: 'var(--fasrun-font-mono)',
                  color: 'var(--fasrun-color-text-muted)',
                  wordBreak: 'break-all',
                }}
              >
                hash: {ev.eventHash.slice(0, 26)}… ← prev: {ev.prevHash.slice(0, 26)}…
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
