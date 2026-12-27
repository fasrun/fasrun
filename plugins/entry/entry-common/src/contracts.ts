// Shared HTTP resource contract, MCP tool contract, cursor pagination, and OpenAPI 3.1 types (SF-5 T016, D-15, R-entry-001, R-entry-002).
import { z } from 'zod';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RiskAttributes {
  readonly readOnly: boolean;
  readonly destructive: boolean;
  readonly idempotent: boolean;
}

/** Conservative default risk attributes when omitted: non-readOnly, non-destructive, non-idempotent (SF-8 D-8, R-entry-007). */
export const DEFAULT_RISK_ATTRIBUTES: RiskAttributes = Object.freeze({
  readOnly: false,
  destructive: false,
  idempotent: false,
});

export const RiskAttributesSchema = z
  .object({
    readOnly: z.boolean(),
    destructive: z.boolean(),
    idempotent: z.boolean(),
  })
  .strict();

export const PartialRiskAttributesSchema = z
  .object({
    readOnly: z.boolean().optional(),
    destructive: z.boolean().optional(),
    idempotent: z.boolean().optional(),
  })
  .strict();

/** Normalizes partial or omitted risk attributes to full RiskAttributes using conservative defaults (R-entry-007). */
export function normalizeRiskAttributes(risk?: Partial<RiskAttributes>): RiskAttributes {
  if (risk === undefined) {
    return { ...DEFAULT_RISK_ATTRIBUTES };
  }
  const parsed = PartialRiskAttributesSchema.parse(risk);
  return {
    readOnly: parsed.readOnly ?? DEFAULT_RISK_ATTRIBUTES.readOnly,
    destructive: parsed.destructive ?? DEFAULT_RISK_ATTRIBUTES.destructive,
    idempotent: parsed.idempotent ?? DEFAULT_RISK_ATTRIBUTES.idempotent,
  };
}

export const CursorPaginationQuerySchema = z
  .object({
    cursor: z.string().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export function createCursorPageSchema<T extends z.ZodType>(itemSchema: T) {
  return z.object({
    items: z.array(itemSchema),
    nextCursor: z.string().nullable(),
    hasMore: z.boolean(),
  });
}

export interface HttpContractDefinition {
  /** Unique operation ID in `<plugin>.<verb>_<noun>` form. */
  readonly id: string;
  readonly plugin: string;
  readonly method: HttpMethod;
  /** Resource path starting with `/api/<plugin>/v1/...` (e.g. `/api/orchestration/v1/works/:id`). */
  readonly path: string;
  readonly summary: string;
  readonly description?: string;
  /** Mandatory permission point required by this route (or `'public'` only for explicitly public discovery endpoints). */
  readonly permission: string;
  readonly risk: RiskAttributes;
  readonly requestSchema?: z.ZodType;
  readonly querySchema?: z.ZodType;
  readonly responseSchema: z.ZodType;
  readonly successStatus?: number;
  readonly supportsIdempotency?: boolean;
  readonly supportsEtag?: boolean;
  readonly paginated?: boolean;
}

export type McpToolGroup = 'work' | 'spec' | 'todo' | 'knowledge' | 'data' | 'admin';

export interface McpToolExecutionContext {
  readonly teamId?: string | null;
  readonly visibleTeamIds?: readonly string[] | undefined;

  readonly orgId: string;
  readonly principalId: string;
  readonly actorDisplay: string;
  readonly oauthClientName?: string;
  readonly permissions: readonly string[];
  readonly readOnlyMode: boolean;
  readonly requestId: string;
}

export interface McpToolDefinition {
  /** Tool name following `<plugin>.<verb>_<noun>` convention (R-entry-002). */
  readonly name: string;
  readonly group: McpToolGroup;
  readonly title?: string;
  readonly description: string;
  /** Mandatory permission point checked on every invocation (never empty or `'public'`). */
  readonly permission: string;
  readonly risk: RiskAttributes;
  /** When true, MCP never approves directly — returns `status: 'input_required'` + workbench approval link (R-entry-003). */
  readonly requiresHumanConfirmation?: boolean;
  readonly inputSchema: z.ZodType;
  readonly outputSchema: z.ZodType;
  execute(input: Readonly<Record<string, unknown>>, ctx: McpToolExecutionContext): Promise<unknown>;
}

/** Input accepted by `registerMcpTool`; omitted risk fields default conservatively to non-readOnly/non-idempotent (R-entry-007). */
export type McpToolRegistration = Omit<McpToolDefinition, 'risk'> & {
  readonly risk?: Partial<RiskAttributes>;
};

export interface OpenApi31Document {
  readonly openapi: '3.1.0';
  readonly info: {
    readonly title: string;
    readonly version: string;
    readonly description?: string;
  };
  readonly paths: Record<string, Record<string, unknown>>;
  readonly components: {
    readonly securitySchemes: Record<string, unknown>;
    readonly schemas: Record<string, unknown>;
  };
}
