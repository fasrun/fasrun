// Shared HTTP resource contract, MCP tool contract, cursor pagination, and OpenAPI 3.1 types (SF-5 T016, D-15, R-entry-001, R-entry-002).
import { z } from 'zod';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RiskAttributes {
  readonly readOnly: boolean;
  readonly destructive: boolean;
  readonly idempotent: boolean;
}

export const RiskAttributesSchema = z
  .object({
    readOnly: z.boolean(),
    destructive: z.boolean(),
    idempotent: z.boolean(),
  })
  .strict();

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

export type McpToolGroup = 'work' | 'spec' | 'data' | 'admin';

export interface McpToolExecutionContext {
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
