// Stateless Streamable HTTP MCP server adapter (MCP 2026-07-28, SF-5 T017, D-15, R-entry-002, R-entry-003, TC-ENTRY-003..006, TC-MCP-001).
import { installProblemErrorHandler } from '@fasrun/backend-defaults';
import type { AuditService, AuthenticatedPrincipal, AuthService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  formatDelegatedActorDisplay,
  MCP_PROTOCOL_VERSION_TARGET,
  MCP_TOOL_GROUPS,
  type McpToolDefinition,
  type McpToolExecutionContext,
  type McpToolGroup,
} from '@fasrun/plugin-entry-common';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import {
  CallToolRequestSchema,
  LATEST_PROTOCOL_VERSION,
  ListToolsRequestSchema,
  SUPPORTED_PROTOCOL_VERSIONS,
} from '@modelcontextprotocol/sdk/types.js';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { McpToolRegistry } from './contract-registry.js';

const VALID_GROUPS = new Set<string>(MCP_TOOL_GROUPS);

export interface McpTimelineEvent {
  readonly orgId: string;
  readonly workId?: string;
  readonly actorPrincipalId: string;
  readonly actorDisplay: string;
  readonly oauthClientName?: string;
  readonly toolName: string;
  readonly group: McpToolGroup;
  readonly outcome: 'succeeded' | 'input_required' | 'denied';
  readonly recordedAt: string;
}

export interface MountStatelessMcpOptions {
  readonly toolRegistry: McpToolRegistry;
  readonly auth: AuthService;
  readonly audit?: AuditService;
  readonly onTimelineEvent?: (event: McpTimelineEvent) => Promise<void> | void;
  readonly workbenchBaseUrl?: string;
  readonly serverName?: string;
  readonly serverVersion?: string;
  /** Optional base path prefix (defaults to `/api/entry/v1/mcp`). */
  readonly basePath?: string;
}

function extractBearerToken(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization;
  if (!header) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim();
}

function isReadOnlyMode(request: FastifyRequest): boolean {
  const modeHeader = request.headers['x-fasrun-mcp-mode'];
  const headerVal = Array.isArray(modeHeader) ? modeHeader[0] : modeHeader;
  if (typeof headerVal === 'string' && headerVal.trim().toLowerCase() === 'readonly') {
    return true;
  }
  const query = request.query as Record<string, unknown> | undefined;
  const queryVal = query?.['mode'];
  return typeof queryVal === 'string' && queryVal.trim().toLowerCase() === 'readonly';
}

function toJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const raw = { ...(z.toJSONSchema(schema, { unrepresentable: 'any' }) as Record<string, unknown>) };
  delete raw['$schema'];
  return {
    type: 'object',
    properties: {},
    ...raw,
  };
}

function extractResourceId(args: Readonly<Record<string, unknown>>, result: unknown): string | undefined {
  const candidates = ['workId', 'taskId', 'specLayerId', 'authorizationRecordId', 'dataRef', 'id'];
  for (const key of candidates) {
    const fromArg = args[key];
    if (typeof fromArg === 'string' && fromArg.length > 0) return fromArg;
  }
  if (result && typeof result === 'object') {
    const obj = result as Record<string, unknown>;
    for (const key of ['taskId', 'workId', 'id', 'resourceId']) {
      const fromRes = obj[key];
      if (typeof fromRes === 'string' && fromRes.length > 0) return fromRes;
    }
    const nestedTask = obj['task'];
    if (nestedTask && typeof nestedTask === 'object') {
      const nestedTaskId = (nestedTask as Record<string, unknown>)['taskId'];
      if (typeof nestedTaskId === 'string' && nestedTaskId.length > 0) return nestedTaskId;
    }
  }
  return undefined;
}

function buildToolErrorResult(code: string, message: string, details?: Record<string, unknown>) {
  const payload = { error: { code, message, ...(details ?? {}) } };
  return {
    isError: true as const,
    content: [{ type: 'text' as const, text: JSON.stringify(payload) }],
    structuredContent: payload,
  };
}

function buildToolSuccessResult(result: unknown) {
  const structured =
    result && typeof result === 'object' && !Array.isArray(result)
      ? (result as Record<string, unknown>)
      : { value: result };
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(structured) }],
    structuredContent: structured,
  };
}

function buildWebRequest(
  request: FastifyRequest,
  normalizedProtocolVersion: string | undefined,
  parsedBody: unknown,
): { readonly webRequest: Request; readonly bodyForTransport: unknown } {
  const headers = new Headers();
  for (const [key, value] of Object.entries(request.headers)) {
    if (value === undefined) continue;
    const lower = key.toLowerCase();
    if (lower === 'content-length' || lower === 'host') continue;
    if (lower === 'mcp-protocol-version' && normalizedProtocolVersion) {
      headers.set(key, normalizedProtocolVersion);
      continue;
    }
    if (Array.isArray(value)) {
      headers.set(key, value.join(', '));
    } else {
      headers.set(key, value);
    }
  }
  // Ensure StreamableHTTP transport always sees both JSON & SSE acceptance even for compact JSON-only clients.
  const accept = headers.get('accept') ?? '';
  if (!accept.includes('application/json') || !accept.includes('text/event-stream')) {
    headers.set('accept', 'application/json, text/event-stream');
  }
  if (!headers.get('content-type')) {
    headers.set('content-type', 'application/json');
  }

  let bodyForTransport = parsedBody;
  // Normalize initialize protocolVersion 2026-07-28 -> SDK latest so the SDK handshake succeeds, then restore on response.
  if (
    parsedBody &&
    typeof parsedBody === 'object' &&
    !Array.isArray(parsedBody) &&
    (parsedBody as Record<string, unknown>)['method'] === 'initialize'
  ) {
    const obj = parsedBody as Record<string, unknown>;
    const params = obj['params'] && typeof obj['params'] === 'object' ? (obj['params'] as Record<string, unknown>) : {};
    if (params['protocolVersion'] === MCP_PROTOCOL_VERSION_TARGET) {
      bodyForTransport = {
        ...obj,
        params: {
          ...params,
          protocolVersion: LATEST_PROTOCOL_VERSION,
        },
      };
    }
  }

  const url = `http://127.0.0.1${request.url}`;
  const webRequest = new Request(url, {
    method: request.method,
    headers,
    body: request.method === 'POST' ? JSON.stringify(bodyForTransport ?? {}) : null,
  });
  return { webRequest, bodyForTransport };
}

function createPerRequestMcpServer(params: {
  readonly serverName: string;
  readonly serverVersion: string;
  readonly allowedTools: readonly McpToolDefinition[];
  readonly principal: AuthenticatedPrincipal;
  readonly readOnlyMode: boolean;
  readonly requestId: string;
  readonly auth: AuthService;
  readonly audit: AuditService | undefined;
  readonly onTimelineEvent: MountStatelessMcpOptions['onTimelineEvent'];
  readonly workbenchBaseUrl: string;
}): Server {
  const toolByName = new Map<string, McpToolDefinition>(params.allowedTools.map((t) => [t.name, t]));
  const memberDisplay = params.principal.actorDisplay ?? params.principal.memberId ?? params.principal.principalId;
  const actorDisplay = formatDelegatedActorDisplay(memberDisplay, params.principal.clientName);

  const mcpServer = new Server(
    { name: params.serverName, version: params.serverVersion },
    {
      capabilities: {
        tools: { listChanged: false },
      },
    },
  );

  mcpServer.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: params.allowedTools.map((tool) => ({
      name: tool.name,
      ...(tool.title ? { title: tool.title } : {}),
      description: tool.description,
      inputSchema: toJsonSchema(tool.inputSchema) as {
        type: 'object';
        properties?: Record<string, object>;
        required?: string[];
      },
      annotations: {
        readOnlyHint: tool.risk.readOnly,
        destructiveHint: tool.risk.destructive,
        idempotentHint: tool.risk.idempotent,
        openWorldHint: false,
      },
      _meta: {
        permission: tool.permission,
        group: tool.group,
        risk: tool.risk,
        requiresHumanConfirmation: Boolean(tool.requiresHumanConfirmation),
      },
    })),
  }));

  mcpServer.setRequestHandler(CallToolRequestSchema, async (req) => {
    const toolName = req.params.name;
    const rawArgs = req.params.arguments ?? {};
    const tool = toolByName.get(toolName);
    if (!tool) {
      return buildToolErrorResult(
        'entry.tool_not_available',
        `MCP tool "${toolName}" is not registered or not exposed on this endpoint group`,
        { toolName },
      );
    }

    // 1) Readonly mode blocks EVERY non-readOnly tool immediately (R-entry-002.S1).
    if (params.readOnlyMode && !tool.risk.readOnly) {
      await recordMcpAuditAndTimeline(params, {
        tool,
        actorDisplay,
        outcome: 'denied',
        resourceId: extractResourceId(rawArgs, undefined),
        reason: 'readonly_mode_denied',
      });
      return buildToolErrorResult(
        'entry.readonly_mode_denied',
        `MCP endpoint is in readonly mode; mutating tool "${tool.name}" is forbidden`,
        { toolName: tool.name, risk: tool.risk },
      );
    }

    // 2) RBAC authorization check shared with HTTP (R-entry-002).
    if (params.auth.authorize) {
      const decision = await params.auth.authorize({
        principal: params.principal,
        permission: tool.permission,
        scopeType: 'organization',
        scopeId: params.principal.orgId,
      });
      if (!decision.allowed) {
        await recordMcpAuditAndTimeline(params, {
          tool,
          actorDisplay,
          outcome: 'denied',
          resourceId: extractResourceId(rawArgs, undefined),
          reason: decision.reason ?? 'forbidden',
        });
        return buildToolErrorResult(
          'entry.forbidden',
          decision.reason ?? `Missing required permission "${tool.permission}" for MCP tool "${tool.name}"`,
          { toolName: tool.name, permission: tool.permission },
        );
      }
    }

    // 3) Zod input validation.
    const parsedInput = tool.inputSchema.safeParse(rawArgs);
    if (!parsedInput.success) {
      return buildToolErrorResult(
        'entry.invalid_tool_input',
        parsedInput.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; '),
        { toolName: tool.name },
      );
    }
    const validatedArgs = (parsedInput.data ?? {}) as Readonly<Record<string, unknown>>;

    // 4) Human confirmation boundary: NEVER execute direct approval via MCP — always return input_required + workbench link (R-entry-003.S2).
    if (tool.requiresHumanConfirmation) {
      const resourceId = extractResourceId(validatedArgs, undefined) ?? tool.name;
      const confirmationResult = {
        status: 'input_required' as const,
        requiresHumanConfirmation: true as const,
        action: tool.name,
        resourceId,
        workbenchUrl: `${params.workbenchBaseUrl.replace(/\/$/, '')}/workbench/confirm/${encodeURIComponent(tool.name)}/${encodeURIComponent(resourceId)}`,
        message: `Action "${tool.name}" requires explicit human confirmation in the Fasrun workbench; MCP agents cannot grant approval directly.`,
      };
      await recordMcpAuditAndTimeline(params, {
        tool,
        actorDisplay,
        outcome: 'input_required',
        resourceId,
      });
      return buildToolSuccessResult(confirmationResult);
    }

    // 5) Execute tool handler with full delegated execution context.
    const ctx: McpToolExecutionContext = {
      orgId: params.principal.orgId,
      principalId: params.principal.principalId,
      actorDisplay,
      ...(params.principal.clientName ? { oauthClientName: params.principal.clientName } : {}),
      permissions: [tool.permission],
      readOnlyMode: params.readOnlyMode,
      requestId: params.requestId,
    };

    try {
      const result = await tool.execute(validatedArgs, ctx);
      const resourceId = extractResourceId(validatedArgs, result);
      await recordMcpAuditAndTimeline(params, {
        tool,
        actorDisplay,
        outcome: 'succeeded',
        resourceId,
      });
      return buildToolSuccessResult(result);
    } catch (err) {
      const code = err instanceof FasrunError ? err.code : 'entry.tool_execution_failed';
      const message = err instanceof Error ? err.message : String(err);
      return buildToolErrorResult(code, message, { toolName: tool.name });
    }
  });

  return mcpServer;
}

async function recordMcpAuditAndTimeline(
  params: {
    readonly principal: AuthenticatedPrincipal;
    readonly audit: AuditService | undefined;
    readonly onTimelineEvent: MountStatelessMcpOptions['onTimelineEvent'];
    readonly requestId: string;
  },
  entry: {
    readonly tool: McpToolDefinition;
    readonly actorDisplay: string;
    readonly outcome: 'succeeded' | 'input_required' | 'denied';
    readonly resourceId: string | undefined;
    readonly reason?: string;
  },
): Promise<void> {
  const nowIso = new Date().toISOString();
  const resourceId = entry.resourceId ?? entry.tool.name;
  const workId = resourceId.startsWith('wrk_') ? resourceId : undefined;

  if (params.audit) {
    await params.audit.record(
      {
        orgId: params.principal.orgId,
        actorId: params.principal.principalId,
        actorDisplay: entry.actorDisplay,
        requestId: params.requestId,
      },
      `mcp.${entry.tool.name}`,
      {
        toolName: entry.tool.name,
        group: entry.tool.group,
        resourceId,
        actorDisplay: entry.actorDisplay,
        oauthClientName: params.principal.clientName ?? null,
        readOnly: entry.tool.risk.readOnly,
        requiresHumanConfirmation: Boolean(entry.tool.requiresHumanConfirmation),
        outcome: entry.outcome,
        ...(entry.reason ? { reason: entry.reason } : {}),
      },
    );
  }

  if (params.onTimelineEvent) {
    await params.onTimelineEvent({
      orgId: params.principal.orgId,
      ...(workId ? { workId } : {}),
      actorPrincipalId: params.principal.principalId,
      actorDisplay: entry.actorDisplay,
      ...(params.principal.clientName ? { oauthClientName: params.principal.clientName } : {}),
      toolName: entry.tool.name,
      group: entry.tool.group,
      outcome: entry.outcome,
      recordedAt: nowIso,
    });
  }
}

/**
 * Mounts stateless Streamable HTTP MCP routes (MCP 2026-07-28, zero sticky sessions):
 * - `POST /api/entry/v1/mcp` (default endpoint — excludes `admin` group)
 * - `POST /api/entry/v1/mcp/:group` (`work` | `spec` | `data` | `admin`)
 */
export function mountStatelessMcpRoutes(server: FastifyInstance, options: MountStatelessMcpOptions): void {
  // Startup check: fail fast if ANY registered MCP tool omitted permission or risk attributes (R-entry-002.S2).
  options.toolRegistry.assertAllToolsValid();

  installProblemErrorHandler(server);

  const basePath = (options.basePath ?? '/api/entry/v1/mcp').replace(/\/$/, '');
  const serverName = options.serverName ?? 'fasrun-control-plane-mcp';
  const serverVersion = options.serverVersion ?? '1.0.0';
  const workbenchBaseUrl = options.workbenchBaseUrl ?? 'https://workbench.fasrun.local';

  const handleMcpPost = async (request: FastifyRequest, reply: FastifyReply, groupParam?: string) => {
    // 1) Validate group parameter when provided.
    let group: McpToolGroup | undefined;
    if (groupParam !== undefined) {
      if (!VALID_GROUPS.has(groupParam)) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Unknown MCP tool group "${groupParam}"`, {
          problemCode: 'entry.invalid_mcp_group',
          group: groupParam,
        });
      }
      group = groupParam as McpToolGroup;
    }

    // 2) Authenticate Bearer token.
    const token = extractBearerToken(request);
    if (!token) {
      throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Missing Bearer authentication token for MCP endpoint', {
        problemCode: 'identity.missing_token',
      });
    }
    const principal = await options.auth.authenticate(token);
    request.fasrunPrincipal = principal;

    // 3) Enforce cross-organization isolation before processing JSON-RPC.
    const headerOrgRaw = request.headers['x-fasrun-org-id'];
    const headerOrg = typeof headerOrgRaw === 'string' && headerOrgRaw.length > 0 ? headerOrgRaw : undefined;
    if (headerOrg && headerOrg !== principal.orgId) {
      throw new FasrunError(
        ErrorCodes.FORBIDDEN,
        `Cross-organization MCP access denied: principal belongs to "${principal.orgId}", target org is "${headerOrg}"`,
        { problemCode: 'entry.cross_org_forbidden', targetOrg: headerOrg },
      );
    }

    // 4) Determine requested protocol version (accepting MCP 2026-07-28 + SDK versions).
    const rawHeaderVer = request.headers['mcp-protocol-version'];
    const requestedHeaderVer = Array.isArray(rawHeaderVer) ? rawHeaderVer[0] : rawHeaderVer;
    const bodyObj =
      request.body && typeof request.body === 'object' && !Array.isArray(request.body)
        ? (request.body as Record<string, unknown>)
        : null;
    const initParams =
      bodyObj?.['method'] === 'initialize' && bodyObj['params'] && typeof bodyObj['params'] === 'object'
        ? (bodyObj['params'] as Record<string, unknown>)
        : null;
    const requestedInitVer =
      typeof initParams?.['protocolVersion'] === 'string' ? initParams['protocolVersion'] : undefined;

    const wants2026 =
      requestedHeaderVer === MCP_PROTOCOL_VERSION_TARGET || requestedInitVer === MCP_PROTOCOL_VERSION_TARGET;
    const normalizedHeaderVer =
      requestedHeaderVer === MCP_PROTOCOL_VERSION_TARGET ? LATEST_PROTOCOL_VERSION : requestedHeaderVer;

    if (
      requestedHeaderVer &&
      requestedHeaderVer !== MCP_PROTOCOL_VERSION_TARGET &&
      !SUPPORTED_PROTOCOL_VERSIONS.includes(requestedHeaderVer)
    ) {
      return reply.status(400).send({
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message: `Unsupported MCP-Protocol-Version: ${requestedHeaderVer}`,
        },
        id: null,
      });
    }

    // 5) Filter tools by endpoint group (default endpoint NEVER includes `admin`).
    const allowedTools = group
      ? options.toolRegistry.listMcpTools({ group })
      : options.toolRegistry.listMcpTools({ includeAdmin: false });

    const readOnlyMode = isReadOnlyMode(request);

    // 6) Create a completely stateless per-request Server + WebStandardStreamableHTTPServerTransport (omitting sessionIdGenerator disables sessions).
    const transport = new WebStandardStreamableHTTPServerTransport({
      enableJsonResponse: true,
    });
    const mcpServer = createPerRequestMcpServer({
      serverName,
      serverVersion,
      allowedTools,
      principal,
      readOnlyMode,
      requestId: request.id,
      auth: options.auth,
      audit: options.audit,
      onTimelineEvent: options.onTimelineEvent,
      workbenchBaseUrl,
    });

    await mcpServer.connect(transport);
    try {
      const { webRequest, bodyForTransport } = buildWebRequest(request, normalizedHeaderVer, request.body);
      const webResponse = await transport.handleRequest(webRequest, { parsedBody: bodyForTransport });

      const responseHeaders: Record<string, string> = {};
      webResponse.headers.forEach((value, key) => {
        // Stateless guarantee: never emit Mcp-Session-Id.
        if (key.toLowerCase() === 'mcp-session-id') return;
        responseHeaders[key] = value;
      });
      responseHeaders['mcp-protocol-version'] = wants2026
        ? MCP_PROTOCOL_VERSION_TARGET
        : (requestedHeaderVer ?? MCP_PROTOCOL_VERSION_TARGET);

      const responseText = await webResponse.text();
      let payload: unknown = responseText;
      if (responseHeaders['content-type']?.includes('application/json') && responseText.length > 0) {
        const parsed = JSON.parse(responseText) as Record<string, unknown>;
        // For initialize requests targeting 2026-07-28, report negotiated protocolVersion & MCP Tasks capability.
        if (bodyObj?.['method'] === 'initialize' && parsed['result'] && typeof parsed['result'] === 'object') {
          const resObj = parsed['result'] as Record<string, unknown>;
          const caps =
            resObj['capabilities'] && typeof resObj['capabilities'] === 'object'
              ? (resObj['capabilities'] as Record<string, unknown>)
              : {};
          parsed['result'] = {
            ...resObj,
            protocolVersion: wants2026 ? MCP_PROTOCOL_VERSION_TARGET : resObj['protocolVersion'],
            capabilities: {
              ...caps,
              tasks: {
                list: {},
                cancel: {},
                requests: { tools: { call: {} } },
              },
            },
          };
        }
        payload = parsed;
      }

      for (const [key, value] of Object.entries(responseHeaders)) {
        reply.header(key, value);
      }
      return reply.status(webResponse.status).send(payload);
    } finally {
      await transport.close();
      await mcpServer.close();
    }
  };

  server.post(basePath, async (request, reply) => handleMcpPost(request, reply, undefined));
  server.post(`${basePath}/:group`, async (request, reply) => {
    const params = request.params as { readonly group?: string };
    return handleMcpPost(request, reply, params.group);
  });

  // Stateless mode explicitly rejects GET SSE / DELETE session teardown with 405 Method Not Allowed.
  const rejectStatelessMethod = (_request: FastifyRequest, reply: FastifyReply) =>
    reply.status(405).send({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Method not allowed in stateless Streamable HTTP MCP mode' },
      id: null,
    });
  server.get(basePath, rejectStatelessMethod);
  server.delete(basePath, rejectStatelessMethod);
  server.get(`${basePath}/:group`, rejectStatelessMethod);
  server.delete(`${basePath}/:group`, rejectStatelessMethod);
}
