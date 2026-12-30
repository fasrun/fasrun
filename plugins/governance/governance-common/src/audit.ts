// Audit query, chain verification, and sanitized compliance export contracts (SF-8 T001, D-1, R-governance-003).
import { redactSecrets } from '@fasrun/contracts-core';
import { z } from 'zod';

/** Dedicated valid ULID org_id used exclusively for the platform-level append-only audit chain. */
export const PLATFORM_AUDIT_ORG_ID = 'org_00000000000000000000000000' as const;

export const AUDIT_EXPORT_FORMATS = ['csv', 'json'] as const;
export type AuditExportFormat = (typeof AUDIT_EXPORT_FORMATS)[number];

/** Raw untrusted content keys that must never appear in exported audit artifacts. */
export const FORBIDDEN_AUDIT_EXPORT_FIELDS: ReadonlySet<string> = new Set([
  'ticketBody',
  'rawTicketBody',
  'issueBody',
  'sourceCode',
  'rawPrompt',
  'rawCompletion',
  'diffContent',
]);

export function sanitizeAuditExportDetails(
  details: Readonly<Record<string, unknown>>,
  seen = new WeakSet<object>(),
): Record<string, unknown> {
  if (seen.has(details)) return {};
  seen.add(details);
  const stripped: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details)) {
    if (FORBIDDEN_AUDIT_EXPORT_FIELDS.has(key)) continue;
    if (value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)) {
      stripped[key] = sanitizeAuditExportDetails(value as Record<string, unknown>, seen);
    } else {
      stripped[key] = value;
    }
  }
  return redactSecrets(stripped);
}

const auditCondition = z
  .object({
    field: z.enum(['actor', 'action', 'team', 'requestId']),
    operator: z.enum(['contains', 'excludes', 'equals']),
    value: z.string().trim().min(1).max(200),
  })
  .strict();
export type AuditCondition = z.infer<typeof auditCondition>;
const conditions = z.array(auditCondition).max(3);
export const AuditQueryFilterSchema = z
  .object({
    chain: z.enum(['organization', 'platform']).default('organization'),
    targetOrgId: z.string().min(1).optional(),
    action: z.string().min(1).max(200).optional(),
    actorId: z.string().min(1).max(200).optional(),
    actorDisplayContains: z.string().min(1).max(200).optional(),
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
    conditions: z
      .preprocess((input) => {
        if (typeof input !== 'string') return input;
        try {
          return JSON.parse(input) as unknown;
        } catch {
          return input;
        }
      }, conditions)
      .optional(),
    order: z.enum(['asc', 'desc']).optional(),
    cursorSeq: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().min(1).max(500).default(50),
  })
  .strict();

export type AuditQueryFilter = z.infer<typeof AuditQueryFilterSchema>;

export const AuditExportInputSchema = z
  .object({
    chain: z.enum(['organization', 'platform']).default('organization'),
    targetOrgId: z.string().min(1).optional(),
    conditions: conditions.optional(),
    format: z.enum(AUDIT_EXPORT_FORMATS).default('csv'),
    action: z.string().min(1).max(200).optional(),
    actorId: z.string().min(1).max(200).optional(),
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
    limit: z.number().int().min(1).max(5000).default(1000),
  })
  .strict();

export type AuditExportInput = z.infer<typeof AuditExportInputSchema>;

export interface AuditEventView {
  readonly id: string;
  readonly orgId: string;
  readonly seq: number;
  readonly action: string;
  readonly actorId: string;
  readonly actorDisplay: string | null;
  /** Current directory name, returned only in the query projection. */
  readonly actorName?: string;
  readonly requestId: string;
  readonly details: Readonly<Record<string, unknown>>;
  readonly prevHash: string;
  readonly eventHash: string;
  readonly createdAt: string;
  readonly createdBy: string;
}

export interface AuditQueryResponse {
  readonly chainOrgId: string;
  readonly items: readonly AuditEventView[];
  readonly nextCursorSeq: number | null;
  readonly hasMore: boolean;
}

export interface AuditChainVerificationSummary {
  readonly chainOrgId: string;
  readonly ok: boolean;
  readonly checkedCount: number;
  readonly brokenAtSeq?: number;
  readonly reason?: string;
}

export interface AuditExportResult {
  readonly chainOrgId: string;
  readonly format: AuditExportFormat;
  readonly contentType: string;
  readonly recordCount: number;
  readonly content: string;
  readonly exportedAt: string;
}
