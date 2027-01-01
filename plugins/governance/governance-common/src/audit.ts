// Audit query, chain verification, and sanitized compliance export contracts (SF-8 T001, D-1, R-governance-003).
import { redactSecrets } from '@fasrun/contracts-core';
import { AUDIT_CATEGORIES, AUDIT_RESOURCES, type AuditCategory, type AuditResource } from './audit-labels.js';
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

export function sanitizeAuditExportDetails(details: Readonly<Record<string, unknown>>): Record<string, unknown> {
  // redactSecrets creates an independent copy, including nested arrays, and handles cycles.
  const sanitized = redactSecrets(details);
  function removeRawContent(value: unknown): void {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (FORBIDDEN_AUDIT_EXPORT_FIELDS.has(key)) Reflect.deleteProperty(value, key);
      else removeRawContent(child);
    }
  }
  removeRawContent(sanitized);
  return sanitized;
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
const dimensions = {
  filterAst: z.string().optional(),
  category: z.enum(AUDIT_CATEGORIES).optional(),
  resource: z.enum(AUDIT_RESOURCES).optional(),
  teamId: z.string().trim().min(1).max(200).optional(),
  q: z.string().trim().min(1).max(200).optional(),
  includeSummary: z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean()).optional(),
};
export const AuditQueryFilterSchema = z
  .object({
    ...dimensions,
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
    ...dimensions,
    filterAst: z
      .union([z.string(), z.record(z.string(), z.unknown())])
      .transform((v) => (typeof v === 'string' ? v : JSON.stringify(v)))
      .optional(),
    chain: z.enum(['organization', 'platform']).default('organization'),
    targetOrgId: z.string().min(1).optional(),
    conditions: conditions.optional(),
    actorDisplayContains: z.string().min(1).max(200).optional(),
    order: z.enum(['asc', 'desc']).optional(),
    format: z.enum(AUDIT_EXPORT_FORMATS).default('csv'),
    action: z.string().min(1).max(200).optional(),
    actorId: z.string().min(1).max(200).optional(),
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
    cursorSeq: z.number().int().positive().optional(),
    limit: z.number().int().min(1).max(5000).default(1000),
  })
  .strict();

export type AuditExportInput = z.infer<typeof AuditExportInputSchema>;

export interface AuditEventView {
  readonly teamId?: string | null;
  readonly teamName?: string | null;
  readonly category?: AuditCategory;
  readonly resource?: AuditResource;
  readonly source?: string;
  readonly clientIp?: string | null;
  readonly targetLink?: { label: string; path: string } | null;
  readonly businessCodes?: readonly string[];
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

export type AuditSummary = Record<AuditCategory, number> & { total: number };
export interface AuditQueryResponse {
  readonly summary?: AuditSummary;
  readonly teams?: readonly { teamId: string; name: string }[];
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
  readonly hasMore?: boolean;
  readonly nextCursorSeq?: number | null;
  readonly recordCount: number;
  readonly content: string;
  readonly exportedAt: string;
}
