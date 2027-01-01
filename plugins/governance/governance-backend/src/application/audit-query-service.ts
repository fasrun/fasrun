import { evaluateFilterAst, parseViewFilter } from '@fasrun/contracts-core';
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
  type AuditQueryFilter,
  type AuditSummary,
  classifyAuditEvent,
} from '@fasrun/plugin-governance-common';
import type { GovernanceAuditQueryService } from '@fasrun/plugin-governance-node';
import type { GovernanceRepository } from '../infrastructure/governance-repository.js';

import type { AsyncTaskTracker } from './tasks.js';
export interface CreateGovernanceAuditQueryServiceOptions {
  readonly tracker?: AsyncTaskTracker;
  readonly teamNames?: (orgId: string) => Promise<ReadonlyMap<string, string>>;
  readonly businessIds?: (orgId: string, keyword: string) => Promise<readonly string[]>;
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
  if (
    !input.isPlatformAuditor &&
    (input.callerOrgId === PLATFORM_AUDIT_ORG_ID || input.targetOrgId === PLATFORM_AUDIT_ORG_ID)
  )
    throw new FasrunError(ErrorCodes.FORBIDDEN, 'Only platform_auditor may access the platform audit chain');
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

  async function fetchBatch(chainOrgId: string, filter: Omit<AuditQueryFilter, 'chain'>) {
    const tenant = chainOrgId !== PLATFORM_AUDIT_ORG_ID;
    const [actorNames, teamNames, businessIds] = await Promise.all([
      filter.q || filter.conditions?.some((c) => c.field === 'actor') ? options.memberNames?.(chainOrgId) : undefined,
      tenant ? options.teamNames?.(chainOrgId) : undefined,
      tenant && filter.q ? options.businessIds?.(chainOrgId, filter.q) : undefined,
    ]);
    const rows = await options.repository.queryAuditEvents(chainOrgId, {
      ...filter,
      ...(actorNames ? { actorNames } : {}),
      ...(teamNames ? { teamNames } : {}),
      ...(businessIds ? { businessIds } : {}),
    });
    const page = rows.slice(0, filter.limit);
    const ids = [...new Set(page.map((r) => r.actorId))];
    const names = actorNames ?? (ids.length ? await options.memberNames?.(chainOrgId, ids) : undefined);
    const items = page.map((row) => {
      const details = sanitizeAuditExportDetails(row.details);
      const field = (key: string) => (typeof details[key] === 'string' ? details[key] : null);
      const teamId = tenant ? (field('teamId') ?? (details.scopeType === 'team' ? field('scopeRefId') : null)) : null;
      const teamName = tenant ? ((teamId ? teamNames?.get(teamId) : null) ?? field('teamName')) : null;
      const clientIp = field('clientIp') ?? field('ip') ?? field('ipAddress');
      const source =
        field('source') ??
        (details.viaAssistant
          ? '助手'
          : /^(sys|system|worker|scheduler)(:|$)/.test(row.actorId)
            ? '系统'
            : clientIp
              ? 'Web'
              : '—');
      return {
        ...row,
        ...classifyAuditEvent(row.action),
        ...(names?.has(row.actorId) ? { actorName: names.get(row.actorId)! } : {}),
        teamId,
        teamName,
        clientIp,
        source,
        details,
      };
    });
    return {
      items: filter.teamId ? items.filter((item) => item.teamId === filter.teamId) : items,
      nextCursorSeq: page.at(-1)?.seq,
      hasMore: rows.length > filter.limit,
      ...(filter.includeSummary && teamNames
        ? { teams: [...teamNames].map(([teamId, name]) => ({ teamId, name })) }
        : {}),
    };
  }
  async function fetchPage(
    orgId: string,
    filter: Omit<AuditQueryFilter, 'chain'>,
    progress?: (percent: number) => Promise<void>,
  ) {
    if (filter.filterAst === undefined) return fetchBatch(orgId, filter);
    const ast = parseViewFilter(filter.filterAst, 'audit');
    let cursorSeq = filter.cursorSeq;
    const items: Awaited<ReturnType<typeof fetchBatch>>['items'] = [];
    let teams: Awaited<ReturnType<typeof fetchBatch>>['teams'];
    for (let scan = 0; scan < 10; scan++) {
      await progress?.(10 + scan * 7);
      const batch = await fetchBatch(orgId, {
        ...filter,
        limit: 200,
        ...(cursorSeq !== undefined ? { cursorSeq } : {}),
      });
      teams ??= batch.teams;
      for (const item of batch.items) {
        if (evaluateFilterAst(ast, { ...item, riskLevel: item.details.riskLevel })) items.push(item);
        if (items.length > filter.limit)
          return {
            items: items.slice(0, filter.limit),
            hasMore: true,
            nextCursorSeq: items[filter.limit - 1]?.seq,
            teams,
          };
      }
      const next = batch.nextCursorSeq;
      if (!batch.hasMore || next === undefined || next === cursorSeq)
        return { items, hasMore: false, nextCursorSeq: undefined, teams };
      cursorSeq = next;
    }
    return { items, hasMore: true, nextCursorSeq: cursorSeq, teams };
  }
  async function summarize(orgId: string, { from, to, teamId }: AuditQueryFilter) {
    const totals: AuditSummary = {
      total: 0,
      user_action: 0,
      execution: 0,
      identity_permission: 0,
      config_plugin: 0,
      review_sync: 0,
    };
    for (const { action, count } of await options.repository.summarizeAuditEvents(orgId, { from, to, teamId })) {
      totals[classifyAuditEvent(action).category] += count;
      totals.total += count;
    }
    return totals;
  }

  return {
    async queryEvents(input) {
      const parsed = AuditQueryFilterSchema.parse(input.filter);
      const chainOrgId = resolveTargetChainOrgId({
        callerOrgId: input.callerOrgId,
        isPlatformAuditor: input.isPlatformAuditor,
        chain: parsed.chain,
        ...(parsed.targetOrgId ? { targetOrgId: parsed.targetOrgId } : {}),
      });

      const [{ items, hasMore, nextCursorSeq, teams }, summary] = await Promise.all([
        fetchPage(chainOrgId, parsed),
        parsed.includeSummary ? summarize(chainOrgId, parsed) : undefined,
      ]);

      return {
        chainOrgId,
        items,
        ...(teams ? { teams } : {}),
        ...(summary ? { summary } : {}),
        nextCursorSeq: hasMore ? (nextCursorSeq ?? null) : null,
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

      const run = async (progress?: (percent: number) => Promise<void>) => {
        const { items: records, hasMore, nextCursorSeq } = await fetchPage(chainOrgId, parsed, progress);
        await progress?.(85);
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
            categoryFilter: parsed.category ?? null,
            resourceFilter: parsed.resource ?? null,
            ...(parsed.teamId ? { teamId: parsed.teamId } : {}),
            teamFilter: parsed.teamId ?? null,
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
          ...(parsed.filterAst !== undefined
            ? { hasMore, nextCursorSeq: hasMore ? (nextCursorSeq ?? null) : null }
            : {}),
          exportedAt,
        };
      };
      return options.tracker && input.callerOrgId !== PLATFORM_AUDIT_ORG_ID
        ? options.tracker.track(
            { orgId: input.callerOrgId, actorId: input.actorId, teamId: parsed.teamId },
            'audit_export',
            run,
          )
        : run();
    },
  };
}
