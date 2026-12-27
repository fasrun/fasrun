// M5 MCP tools: `knowledge.query_code_map`, `knowledge.query_external_context`, and `spec.query_archived_designs` (SF-9 T006, D-6, R-knowledge-002, R-spec-010, TC-KNW-001, TC-KNW-003, TC-EXT-003).
import type { McpToolDefinition, McpToolExecutionContext } from '@fasrun/plugin-entry-common';
import { z } from 'zod';

export interface M5McpToolDependencies {
  readonly queryCodeMap?: (
    orgId: string,
    query: {
      readonly repo: string;
      readonly branch?: string | undefined;
      readonly modulePath?: string | undefined;
      readonly symbolName?: string | undefined;
      readonly specRef?: string | undefined;
    },
    ctx: McpToolExecutionContext,
  ) => Promise<{
    readonly repo: string;
    readonly branch: string;
    readonly commitSha: string;
    readonly dataRef: string;
    readonly buildCommands: readonly string[];
    readonly testCommands: readonly string[];
    readonly modules: readonly {
      readonly modulePath: string;
      readonly directory: string;
      readonly files: readonly string[];
      readonly exportedSymbols: readonly {
        readonly name: string;
        readonly kind: string;
        readonly signature: string;
        readonly filePath: string;
        readonly line: number;
      }[];
      readonly imports: readonly string[];
      readonly testFiles: readonly string[];
      readonly specReferences: readonly string[];
    }[];
    readonly totalSymbols: number;
  }>;

  readonly queryExternalContext?: (input: {
    readonly context: McpToolExecutionContext;
    readonly orgId: string;
    readonly sourceId: string;
    readonly operation: 'read' | 'write' | 'mutate' | 'delete' | 'update';
    readonly query: string;
    readonly serviceName?: string | undefined;
    readonly workId?: string | undefined;
    readonly actorId: string;
    readonly requestId: string;
  }) => Promise<{
    readonly sourceId: string;
    readonly sourceName: string;
    readonly sourceKind: string;
    readonly dataRef: string;
    readonly trust: 'untrusted';
    readonly readOnly: true;
    readonly sourceLabel: string;
    readonly fetchedAt: string;
    readonly cached: boolean;
    readonly excludedCount: number;
    readonly items: readonly {
      readonly id: string;
      readonly kind: string;
      readonly title: string;
      readonly path?: string | undefined;
      readonly repo?: string | undefined;
      readonly data: Readonly<Record<string, unknown>>;
    }[];
  }>;

  readonly queryArchivedDesigns?: (
    orgId: string,
    capability: string,
    repo: string | undefined,
    ctx: McpToolExecutionContext,
  ) => Promise<
    readonly {
      readonly id: string;
      readonly repo: string;
      readonly changeId: string;
      readonly changeName: string;
      readonly archivedDate: string;
      readonly archivePath: string;
      readonly capabilities: readonly string[];
      readonly summary: string;
      readonly dataRef: string;
      readonly trust: 'trusted_reference';
      readonly readOnly: true;
      readonly mandatoryConstraint: false;
      readonly designItems: readonly {
        readonly designId: string;
        readonly title: string;
        readonly summary: string;
      }[];
    }[]
  >;
}

/** Creates M5 read-only MCP tools for trunk code map, external context/diagnostic sources, and archived design capability lookup. */
export function createM5McpTools(deps: M5McpToolDependencies): readonly McpToolDefinition[] {
  const tools: McpToolDefinition[] = [];

  if (deps.queryCodeMap) {
    const queryFn = deps.queryCodeMap;
    tools.push({
      name: 'knowledge.query_code_map',
      group: 'knowledge',
      title: 'Query Trunk Code Map',
      description:
        'Query the deterministic trunk repository code map by module path, exported symbol, or spec/test reference (strictly excludes content-excluded paths).',
      permission: 'work.view',
      risk: { readOnly: true, destructive: false, idempotent: true },
      inputSchema: z
        .object({
          repo: z.string().min(1),
          branch: z.string().min(1).optional(),
          modulePath: z.string().min(1).optional(),
          symbolName: z.string().min(1).optional(),
          specRef: z.string().min(1).optional(),
        })
        .strict(),
      outputSchema: z.object({
        repo: z.string(),
        branch: z.string(),
        commitSha: z.string(),
        dataRef: z.string(),
        buildCommands: z.array(z.string()),
        testCommands: z.array(z.string()),
        totalSymbols: z.number().int(),
        modules: z.array(
          z.object({
            modulePath: z.string(),
            directory: z.string(),
            files: z.array(z.string()),
            exportedSymbols: z.array(
              z.object({
                name: z.string(),
                kind: z.string(),
                signature: z.string(),
                filePath: z.string(),
                line: z.number().int(),
              }),
            ),
            imports: z.array(z.string()),
            testFiles: z.array(z.string()),
            specReferences: z.array(z.string()),
          }),
        ),
      }),
      execute(input, ctx) {
        return queryFn(
          ctx.orgId,
          {
            repo: String(input['repo']),
            ...(typeof input['branch'] === 'string' ? { branch: input['branch'] } : {}),
            ...(typeof input['modulePath'] === 'string' ? { modulePath: input['modulePath'] } : {}),
            ...(typeof input['symbolName'] === 'string' ? { symbolName: input['symbolName'] } : {}),
            ...(typeof input['specRef'] === 'string' ? { specRef: input['specRef'] } : {}),
          },
          ctx,
        );
      },
    });
  }

  if (deps.queryExternalContext) {
    const queryCtxFn = deps.queryExternalContext;
    tools.push({
      name: 'knowledge.query_external_context',
      group: 'knowledge',
      title: 'Query External Context / Diagnostic Source (Read-Only)',
      description:
        'Query a registered read-only external service catalog or online diagnostic source; returns untrusted cached DataRef filtered by content exclusions and audited.',
      permission: 'work.view',
      risk: { readOnly: true, destructive: false, idempotent: true },
      inputSchema: z
        .object({
          sourceId: z.string().min(1),
          operation: z.enum(['read', 'write', 'mutate', 'delete', 'update']).optional().default('read'),
          query: z.string().min(1),
          serviceName: z.string().min(1).optional(),
          workId: z.string().min(1).optional(),
        })
        .strict(),
      outputSchema: z.object({
        sourceId: z.string(),
        sourceName: z.string(),
        sourceKind: z.string(),
        dataRef: z.string(),
        trust: z.literal('untrusted'),
        readOnly: z.literal(true),
        sourceLabel: z.string(),
        fetchedAt: z.string(),
        cached: z.boolean(),
        excludedCount: z.number().int(),
        items: z.array(
          z.object({
            id: z.string(),
            kind: z.string(),
            title: z.string(),
            path: z.string().optional(),
            repo: z.string().optional(),
            data: z.record(z.string(), z.unknown()),
          }),
        ),
      }),
      execute(input, ctx) {
        const op =
          input['operation'] === 'write' ||
          input['operation'] === 'mutate' ||
          input['operation'] === 'delete' ||
          input['operation'] === 'update'
            ? input['operation']
            : 'read';
        return queryCtxFn({
          context: ctx,
          orgId: ctx.orgId,
          sourceId: String(input['sourceId']),
          operation: op,
          query: String(input['query']),
          ...(typeof input['serviceName'] === 'string' ? { serviceName: input['serviceName'] } : {}),
          ...(typeof input['workId'] === 'string' ? { workId: input['workId'] } : {}),
          actorId: ctx.principalId,
          requestId: ctx.requestId,
        });
      },
    });
  }

  if (deps.queryArchivedDesigns) {
    const queryDesignsFn = deps.queryArchivedDesigns;
    tools.push({
      name: 'spec.query_archived_designs',
      group: 'spec',
      title: 'Query Archived Historical Designs by Capability',
      description:
        'Retrieve archived design.md decisions indexed by capability domain as trusted read-only reference inputs for planning.',
      permission: 'work.view',
      risk: { readOnly: true, destructive: false, idempotent: true },
      inputSchema: z
        .object({
          capability: z.string().min(1),
          repo: z.string().min(1).optional(),
        })
        .strict(),
      outputSchema: z.object({
        capability: z.string(),
        count: z.number().int(),
        items: z.array(
          z.object({
            id: z.string(),
            repo: z.string(),
            changeId: z.string(),
            changeName: z.string(),
            archivedDate: z.string(),
            archivePath: z.string(),
            capabilities: z.array(z.string()),
            summary: z.string(),
            dataRef: z.string(),
            trust: z.literal('trusted_reference'),
            readOnly: z.literal(true),
            mandatoryConstraint: z.literal(false),
            designItems: z.array(
              z.object({
                designId: z.string(),
                title: z.string(),
                summary: z.string(),
              }),
            ),
          }),
        ),
      }),
      async execute(input, ctx) {
        const capability = String(input['capability']);
        const repo = typeof input['repo'] === 'string' ? input['repo'] : undefined;
        const items = await queryDesignsFn(ctx.orgId, capability, repo, ctx);
        return {
          capability,
          count: items.length,
          items,
        };
      },
    });
  }

  return tools;
}
