// Real loopback HTTP TokenHub-compatible Model Gateway stub for M2 integration & E2E tests (SF-6 T006, D-7, TC-CONNECT-010, TC-CONNECT-011).
import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface ModelGatewayHttpStubOptions {
  readonly adminToken?: string;
  readonly host?: string;
  readonly port?: number;
  readonly clock?: () => Date;
}

export interface IssuedStubKeyState {
  readonly keyId: string;
  readonly apiKey: string;
  readonly provider: string;
  readonly allowedModels: readonly string[];
  readonly workId?: string;
  readonly executionRunId?: string;
  readonly expiresAt: string;
  readonly createdAt: string;
  revoked: boolean;
  revokedAt: string | null;
  promptTokens: number;
  completionTokens: number;
  estimatedCostCents: number;
  requestCount: number;
}

export interface ModelGatewayHttpStub {
  readonly adminToken: string;
  start(): Promise<{ readonly baseUrl: string; readonly port: number }>;
  stop(): Promise<void>;
  getBaseUrl(): string;
  getKey(keyId: string): IssuedStubKeyState | undefined;
  listKeys(): readonly IssuedStubKeyState[];
  getInferenceRequestCount(): number;
  reset(): void;
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string, 'utf8'));
  }
  if (chunks.length === 0) return {};
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  return JSON.parse(text) as Record<string, unknown>;
}

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

function parseBearer(req: IncomingMessage): string | undefined {
  const header = req.headers['authorization'];
  if (typeof header !== 'string') return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1];
}

export function createModelGatewayHttpStub(options: ModelGatewayHttpStubOptions = {}): ModelGatewayHttpStub {
  const adminToken = options.adminToken ?? `th_admin_${randomBytes(16).toString('hex')}`;
  const host = options.host ?? '127.0.0.1';
  const requestedPort = options.port ?? 0;
  const clock = options.clock ?? (() => new Date());

  const keysById = new Map<string, IssuedStubKeyState>();
  const keysBySecret = new Map<string, IssuedStubKeyState>();
  let inferenceRequestCount = 0;
  let server: Server | undefined;
  let baseUrl = '';

  const handleRequest = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const method = req.method ?? 'GET';
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const path = url.pathname;
    const bearer = parseBearer(req);

    // POST /admin/v1/keys — issue short-lived model-scoped project key
    if (method === 'POST' && path === '/admin/v1/keys') {
      if (bearer !== adminToken) {
        sendJson(res, 401, { error: 'unauthorized_admin_token' });
        return;
      }
      const body = await readJsonBody(req);
      const allowedModels = Array.isArray(body['allowedModels'])
        ? body['allowedModels'].filter((m): m is string => typeof m === 'string' && m.length > 0)
        : [];
      const provider = typeof body['provider'] === 'string' ? body['provider'] : 'anthropic';
      const expiresAt =
        typeof body['expiresAt'] === 'string'
          ? body['expiresAt']
          : new Date(clock().getTime() + 3600_000).toISOString();

      if (allowedModels.length === 0) {
        sendJson(res, 400, { error: 'allowedModels must be non-empty' });
        return;
      }

      const keyId = `thk_${randomBytes(8).toString('hex')}`;
      const apiKey = `sk-th-${randomBytes(18).toString('hex')}`;
      const state: IssuedStubKeyState = {
        keyId,
        apiKey,
        provider,
        allowedModels,
        ...(typeof body['workId'] === 'string' ? { workId: body['workId'] } : {}),
        ...(typeof body['executionRunId'] === 'string' ? { executionRunId: body['executionRunId'] } : {}),
        expiresAt,
        createdAt: clock().toISOString(),
        revoked: false,
        revokedAt: null,
        promptTokens: 0,
        completionTokens: 0,
        estimatedCostCents: 0,
        requestCount: 0,
      };
      keysById.set(keyId, state);
      keysBySecret.set(apiKey, state);

      sendJson(res, 201, {
        keyId: state.keyId,
        apiKey: state.apiKey,
        provider: state.provider,
        allowedModels: state.allowedModels,
        expiresAt: state.expiresAt,
      });
      return;
    }

    // POST /admin/v1/keys/:keyId/revoke — revoke scoped key immediately and return usage summary
    const revokeMatch = /^\/admin\/v1\/keys\/([^/]+)\/revoke$/.exec(path);
    if (method === 'POST' && revokeMatch) {
      if (bearer !== adminToken) {
        sendJson(res, 401, { error: 'unauthorized_admin_token' });
        return;
      }
      const keyId = revokeMatch[1]!;
      const state = keysById.get(keyId);
      if (!state) {
        sendJson(res, 404, { error: 'key_not_found' });
        return;
      }
      if (!state.revoked) {
        state.revoked = true;
        state.revokedAt = clock().toISOString();
      }
      sendJson(res, 200, {
        keyId: state.keyId,
        revoked: true,
        revokedAt: state.revokedAt,
        usage: {
          promptTokens: state.promptTokens,
          completionTokens: state.completionTokens,
          totalTokens: state.promptTokens + state.completionTokens,
          estimatedCostCents: state.estimatedCostCents,
        },
      });
      return;
    }

    // GET /admin/v1/keys/:keyId/usage — query usage summary
    const usageMatch = /^\/admin\/v1\/keys\/([^/]+)\/usage$/.exec(path);
    if (method === 'GET' && usageMatch) {
      if (bearer !== adminToken) {
        sendJson(res, 401, { error: 'unauthorized_admin_token' });
        return;
      }
      const keyId = usageMatch[1]!;
      const state = keysById.get(keyId);
      if (!state) {
        sendJson(res, 404, { error: 'key_not_found' });
        return;
      }
      sendJson(res, 200, {
        keyId: state.keyId,
        revoked: state.revoked,
        revokedAt: state.revokedAt,
        usage: {
          promptTokens: state.promptTokens,
          completionTokens: state.completionTokens,
          totalTokens: state.promptTokens + state.completionTokens,
          estimatedCostCents: state.estimatedCostCents,
        },
      });
      return;
    }

    // POST /v1/chat/completions — OpenAI-compatible inference using scoped project key
    if (method === 'POST' && path === '/v1/chat/completions') {
      const state = bearer ? keysBySecret.get(bearer) : undefined;
      if (!state) {
        sendJson(res, 401, { error: { code: 'invalid_api_key', message: 'Unknown scoped key' } });
        return;
      }
      if (state.revoked) {
        sendJson(res, 401, { error: { code: 'key_revoked', message: 'Scoped key has been revoked' } });
        return;
      }
      if (new Date(state.expiresAt).getTime() <= clock().getTime()) {
        sendJson(res, 401, { error: { code: 'key_expired', message: 'Scoped key has expired' } });
        return;
      }

      const body = await readJsonBody(req);
      const model = typeof body['model'] === 'string' ? body['model'] : '';
      if (!state.allowedModels.includes(model)) {
        sendJson(res, 403, {
          error: {
            code: 'model_not_allowed',
            message: `Model "${model}" is not permitted for scoped key "${state.keyId}"`,
          },
        });
        return;
      }

      const messages = Array.isArray(body['messages']) ? body['messages'] : [];
      const promptChars = JSON.stringify(messages).length;
      const promptTokens = Math.max(10, Math.ceil(promptChars / 4));
      const completionTokens = 32;
      const estimatedCostCents = Math.max(1, Math.ceil((promptTokens + completionTokens) / 100));

      state.promptTokens += promptTokens;
      state.completionTokens += completionTokens;
      state.estimatedCostCents += estimatedCostCents;
      state.requestCount += 1;
      inferenceRequestCount += 1;

      sendJson(res, 200, {
        id: `chatcmpl_${state.keyId}_${state.requestCount}`,
        object: 'chat.completion',
        model,
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content: `tokenhub-stub-ok:${model}` },
            finish_reason: 'stop',
          },
        ],
        usage: {
          prompt_tokens: promptTokens,
          completion_tokens: completionTokens,
          total_tokens: promptTokens + completionTokens,
        },
      });
      return;
    }

    sendJson(res, 404, { error: 'not_found', path });
  };

  return {
    adminToken,

    start() {
      return new Promise((resolve, reject) => {
        const httpServer = createServer((req, res) => {
          void handleRequest(req, res).catch((err: unknown) => {
            sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
          });
        });
        httpServer.once('error', reject);
        httpServer.listen(requestedPort, host, () => {
          server = httpServer;
          const addr = httpServer.address() as AddressInfo;
          baseUrl = `http://${host}:${addr.port}`;
          resolve({ baseUrl, port: addr.port });
        });
      });
    },

    stop() {
      return new Promise((resolve, reject) => {
        if (!server) {
          resolve();
          return;
        }
        const closing = server;
        server = undefined;
        closing.close((err) => (err ? reject(err) : resolve()));
      });
    },

    getBaseUrl() {
      return baseUrl;
    },

    getKey(keyId) {
      return keysById.get(keyId);
    },

    listKeys() {
      return [...keysById.values()];
    },

    getInferenceRequestCount() {
      return inferenceRequestCount;
    },

    reset() {
      keysById.clear();
      keysBySecret.clear();
      inferenceRequestCount = 0;
    },
  };
}
