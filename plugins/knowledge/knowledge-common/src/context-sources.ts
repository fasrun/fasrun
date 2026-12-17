// Read-only external context sources (service catalog & online diagnostics) and read-only triage contracts (SF-9 T006, D-6, R-knowledge-002.S2, TC-EXT-003).
import { z } from 'zod';

export const CONTEXT_SOURCE_KINDS = [
  'service_catalog',
  'diagnostic_logs',
  'diagnostic_config',
  'diagnostic_errors',
] as const;

export type ContextSourceKind = (typeof CONTEXT_SOURCE_KINDS)[number];

export const DIAGNOSTIC_SOURCE_KINDS: ReadonlySet<ContextSourceKind> = new Set([
  'diagnostic_logs',
  'diagnostic_config',
  'diagnostic_errors',
]);

export function isDiagnosticSourceKind(kind: ContextSourceKind): boolean {
  return DIAGNOSTIC_SOURCE_KINDS.has(kind);
}

export interface ContextSourceRecord {
  readonly id: string;
  readonly orgId: string;
  readonly name: string;
  readonly sourceKind: ContextSourceKind;
  readonly adapterKey: string;
  readonly endpointUrl: string;
  readonly integrationId: string | null;
  /** Always `true` for diagnostic sources; write operations are unconditionally blocked (403). */
  readonly readOnly: boolean;
  readonly cacheTtlSeconds: number;
  readonly enabled: boolean;
  readonly config: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface ContextCacheRecord {
  readonly id: string;
  readonly orgId: string;
  readonly sourceId: string;
  readonly queryKey: string;
  readonly dataRef: string;
  readonly sourceLabel: string;
  readonly trust: 'untrusted';
  readonly fetchedAt: string;
  readonly expiresAt: string;
  readonly payloadSummary: Readonly<Record<string, unknown>>;
  readonly excludedCount: number;
  readonly createdAt: string;
  readonly createdBy: string;
}

export interface ExternalContextItem {
  readonly id: string;
  readonly kind: string;
  readonly title: string;
  readonly path?: string | undefined;
  readonly repo?: string | undefined;
  readonly data: Readonly<Record<string, unknown>>;
}

export interface ExternalContextQueryResult {
  readonly sourceId: string;
  readonly sourceName: string;
  readonly sourceKind: ContextSourceKind;
  readonly dataRef: string;
  readonly trust: 'untrusted';
  readonly readOnly: true;
  readonly sourceLabel: string;
  readonly fetchedAt: string;
  readonly cached: boolean;
  readonly excludedCount: number;
  readonly items: readonly ExternalContextItem[];
}

export const RegisterContextSourceInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  sourceKind: z.enum(CONTEXT_SOURCE_KINDS),
  adapterKey: z.string().trim().min(1).max(80).default('http-readonly'),
  endpointUrl: z
    .string()
    .trim()
    .url()
    .refine((v) => v.startsWith('https://') || v.startsWith('http://127.0.0.1') || v.startsWith('http://localhost'), {
      message: 'endpointUrl must use https:// (or loopback http://127.0.0.1 / http://localhost for local testing)',
    }),
  integrationId: z.string().trim().min(1).max(128).nullable().optional(),
  readOnly: z.boolean().optional().default(true),
  cacheTtlSeconds: z.number().int().min(5).max(86_400).optional().default(300),
  config: z.record(z.string(), z.unknown()).optional().default({}),
});

export type RegisterContextSourceInput = z.infer<typeof RegisterContextSourceInputSchema>;

export const QueryExternalContextInputSchema = z.object({
  sourceId: z.string().trim().min(1).max(128),
  operation: z.enum(['read', 'write', 'mutate', 'delete', 'update']).optional().default('read'),
  query: z.string().trim().min(1).max(500),
  serviceName: z.string().trim().min(1).max(128).optional(),
  workId: z.string().trim().min(1).max(128).optional(),
  bypassCache: z.boolean().optional().default(false),
});

export type QueryExternalContextInput = z.infer<typeof QueryExternalContextInputSchema>;

/** Read-only triage investigation report contract: NEVER modifies repository code (R-knowledge-002.S2). */
export interface TriageInvestigationReport {
  readonly workId: string;
  readonly repo: string;
  readonly confidence: 'high' | 'medium' | 'low';
  readonly confidenceReason: string;
  readonly summary: string;
  readonly findings: readonly string[];
  readonly contextDataRefs: readonly string[];
  readonly readOnly: true;
  readonly codeModified: false;
  readonly generatedAt: string;
}
