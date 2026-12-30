// Audit query, SHA-256 hash-chain verification, and sanitized CSV/JSON compliance export service (SF-8 T001, D-1, R-governance-003, TC-SEC-014).
import { verifyAuditRecords } from '@fasrun/backend-defaults';
import type { AuditRecord, AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, isId } from '@fasrun/contracts-core';
import {
  AuditExportInputSchema,
  AuditQueryFilterSchema,
  PLATFORM_AUDIT_ORG_ID,
  sanitizeAuditExportDetails,
  type AuditEventView,
} from '@fasrun/plugin-governance-common';
import type { GovernanceAuditQueryService } from '@fasrun/plugin-governance-node';
import type { GovernanceRepository } from '../infrastructure/governance-repository.js';

export interface CreateGovernanceAuditQueryServiceOptions {
  readonly repository: GovernanceRepository;
  readonly memberNames?: (orgId: string, ids?: readonly string[]) => Promise<ReadonlyMap<string, string>>;
  readonly audit: AuditService;
  readonly clock?: () => Date;
}

function resolveTargetChainOrgId(input: {
  readonly callerOrgId: string;
  readonly isPlatformAuditor: boolean;
  readonly chain: 'organization' | 'platform';
  readonly targetOrgId?: string;
}): string {
  if (input.chain === 'platform') {
    if (!input.isPlatformAuditor) {
      throw new FasrunError(ErrorCodes.FORBIDDEN, 'Only platform_auditor may access the platform audit chain', {
        problemCode: 'governance.platform_audit_forbidden',
      });
    }
    return PLATFORM_AUDIT_ORG_ID;
  }

  if (input.targetOrgId && input.targetOrgId !== input.callerOrgId) {
    if (!input.isPlatformAuditor) {
      throw new FasrunError(ErrorCodes.FORBIDDEN, 'Cross-organization audit access is forbidden', {
        targetOrgId: input.targetOrgId,
        problemCode: 'governance.cross_org_audit_forbidden',
      });
    }
    if (!isId('org', input.targetOrgId)) {
      throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Invalid targetOrgId "${input.targetOrgId}"`, {
        targetOrgId: input.targetOrgId,
      });
    }
    return input.targetOrgId;
  }

  return input.callerOrgId;
}

function escapeCsvCell(value: string): string {
  const needsQuote = /[",\n\r]/.test(value);
  if (!needsQuote) return value;
  return `"${value.replaceAll('"', '""')}"`;
}

function formatAuditCsv(records: readonly AuditEventView[]): string {
  const header = 'seq,id,org_id,created_at,action,actor_id,actor_display,request_id,details,prev_hash,event_hash';
  const rows = records.map((rec) => {
    const safeDetails = JSON.stringify(sanitizeAuditExportDetails(rec.details));
    return [
      String(rec.seq),
      rec.id,
      rec.orgId,
      rec.createdAt,
      rec.action,
      rec.actorId,
      rec.actorDisplay ?? '',
      rec.requestId,
      safeDetails,
      rec.prevHash,
      rec.eventHash,
    ]
      .map(escapeCsvCell)
      .join(',');
  });
  return [header, ...rows].join('\n');
}

function toAuditRecord(view: AuditEventView): AuditRecord {
  return {
    id: view.id,
    orgId: view.orgId,
    seq: view.seq,
    action: view.action,
    actorId: view.actorId,
    ...(view.actorDisplay !== null ? { actorDisplay: view.actorDisplay } : {}),
    requestId: view.requestId,
    details: view.details,
    prevHash: view.prevHash,
    eventHash: view.eventHash,
    createdAt: view.createdAt,
    createdBy: view.createdBy,
  };
}

export function createGovernanceAuditQueryService(
  options: CreateGovernanceAuditQueryServiceOptions,
): GovernanceAuditQueryService {
  const clock = options.clock ?? (() => new Date());

  return {
    async queryEvents(input) {
      const parsed = AuditQueryFilterSchema.parse(input.filter);
      const chainOrgId = resolveTargetChainOrgId({
        callerOrgId: input.callerOrgId,
        isPlatformAuditor: input.isPlatformAuditor,
        chain: parsed.chain,
        ...(parsed.targetOrgId ? { targetOrgId: parsed.targetOrgId } : {}),
      });

      const actorNames =
        chainOrgId === input.callerOrgId && parsed.conditions?.some((c) => c.field === 'actor')
          ? await options.memberNames?.(chainOrgId)
          : undefined;
      const fetched = await options.repository.queryAuditEvents(chainOrgId, {
        ...(actorNames ? { actorNames } : {}),
        ...(parsed.conditions ? { conditions: parsed.conditions } : {}),
        ...(parsed.action ? { action: parsed.action } : {}),
        ...(parsed.actorId ? { actorId: parsed.actorId } : {}),
        ...(parsed.actorDisplayContains ? { actorDisplayContains: parsed.actorDisplayContains } : {}),
        ...(parsed.from ? { from: parsed.from } : {}),
        ...(parsed.to ? { to: parsed.to } : {}),
        ...(parsed.order ? { order: parsed.order } : {}),
        ...(parsed.cursorSeq !== undefined ? { cursorSeq: parsed.cursorSeq } : {}),
        limit: parsed.limit,
      });

      const hasMore = fetched.length > parsed.limit;
      const page = hasMore ? fetched.slice(0, parsed.limit) : fetched;
      const ids = [...new Set(page.map((item) => item.actorId))];
      const names =
        actorNames ??
        (chainOrgId === input.callerOrgId && ids.length ? await options.memberNames?.(chainOrgId, ids) : undefined);
      const items = page.map((item) => ({
        ...item,
        ...(names?.has(item.actorId) ? { actorName: names.get(item.actorId)! } : {}),
        details: sanitizeAuditExportDetails(item.details),
      }));
      const lastItem = items[items.length - 1];

      return {
        chainOrgId,
        items,
        nextCursorSeq: hasMore && lastItem ? lastItem.seq : null,
        hasMore,
      };
    },

    async verifyChain(input) {
      const chainOrgId = resolveTargetChainOrgId({
        callerOrgId: input.callerOrgId,
        isPlatformAuditor: input.isPlatformAuditor,
        chain: input.chain,
        ...(input.targetOrgId ? { targetOrgId: input.targetOrgId } : {}),
      });

      const allEvents = await options.repository.listAllAuditEventsOrdered(chainOrgId);
      const verified = verifyAuditRecords(allEvents.map(toAuditRecord));
      return {
        chainOrgId,
        ok: verified.ok,
        checkedCount: verified.checkedCount,
        ...(verified.brokenAtSeq !== undefined ? { brokenAtSeq: verified.brokenAtSeq } : {}),
        ...(verified.reason ? { reason: verified.reason } : {}),
      };
    },

    async exportEvents(input) {
      const parsed = AuditExportInputSchema.parse(input.payload);
      const chainOrgId = resolveTargetChainOrgId({
        callerOrgId: input.callerOrgId,
        isPlatformAuditor: input.isPlatformAuditor,
        chain: parsed.chain,
        ...(parsed.targetOrgId ? { targetOrgId: parsed.targetOrgId } : {}),
      });

      const actorNames =
        chainOrgId === input.callerOrgId && parsed.conditions?.some((c) => c.field === 'actor')
          ? await options.memberNames?.(chainOrgId)
          : undefined;
      const fetched = await options.repository.queryAuditEvents(chainOrgId, {
        ...(actorNames ? { actorNames } : {}),
        ...(parsed.conditions ? { conditions: parsed.conditions } : {}),
        ...(parsed.action ? { action: parsed.action } : {}),
        ...(parsed.actorId ? { actorId: parsed.actorId } : {}),
        ...(parsed.from ? { from: parsed.from } : {}),
        ...(parsed.to ? { to: parsed.to } : {}),
        limit: parsed.limit,
      });
      const records = fetched.slice(0, parsed.limit).map((rec) => ({
        ...rec,
        details: sanitizeAuditExportDetails(rec.details),
      }));

      const content =
        parsed.format === 'csv' ? formatAuditCsv(records) : JSON.stringify({ chainOrgId, items: records }, null, 2);
      const exportedAt = clock().toISOString();

      // Mandatory: every compliance export MUST itself be appended to the audit chain (R-governance-003.S1).
      await options.audit.record(
        {
          orgId: chainOrgId,
          actorId: input.actorId,
          ...(input.actorDisplay ? { actorDisplay: input.actorDisplay } : {}),
          requestId: input.requestId,
        },
        'governance.audit.exported',
        {
          chain: parsed.chain,
          chainOrgId,
          format: parsed.format,
          recordCount: records.length,
          actionFilter: parsed.action ?? null,
          actorFilter: parsed.actorId ?? null,
        },
      );

      return {
        chainOrgId,
        format: parsed.format,
        contentType: parsed.format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8',
        recordCount: records.length,
        content,
        exportedAt,
      };
    },
  };
}
