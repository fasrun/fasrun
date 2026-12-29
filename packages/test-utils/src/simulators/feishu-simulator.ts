// Local in-memory Feishu Open Platform simulator strictly bound to 127.0.0.1 (SF-7 T003, D-3, R-connect-007, TC-NTF-001, TC-REL-003).
// Simulates tenant auth, interactive card send/update, thread replies, and cursor-resumable SSE long-connection events.
// Never touches real Feishu APIs and intentionally provides zero contact/directory endpoints (verifying no contact permission dependency).
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface FeishuSimulatorOptions {
  readonly expectedAppId?: string;
  readonly expectedAppSecret?: string;
  readonly verificationToken?: string;
}

export interface SimulatedFeishuReply {
  readonly replyId: string;
  readonly parentMessageId: string;
  readonly content: unknown;
  readonly createdAt: string;
}

export interface SimulatedFeishuMessage {
  readonly messageId: string;
  readonly receiveIdType: string;
  readonly receiveId: string;
  readonly msgType: string;
  readonly idempotencyKey: string | null;
  card: unknown;
  readonly createdAt: string;
  updatedAt: string;
  readonly updateHistory: Array<{ readonly updatedAt: string; readonly card: unknown }>;
  readonly replies: SimulatedFeishuReply[];
}

export interface SimulatedFeishuCardActionInput {
  readonly eventId?: string;
  readonly occurredAt?: string;
  readonly integrationId?: string;
  readonly messageId: string;
  readonly openId: string;
  readonly actionType: 'approve' | 'reject' | 'adopt_recommendation' | 'answer';
  readonly todoId: string;
  readonly workId: string;
  readonly gateId: string;
  readonly selectedOptionId?: string;
  readonly answerText?: string;
}

export interface SimulatedFeishuStreamEvent {
  readonly seq: number;
  readonly eventId: string;
  readonly occurredAt: string;
  readonly integrationId?: string;
  readonly messageId: string;
  readonly openId: string;
  readonly actionType: 'approve' | 'reject' | 'adopt_recommendation' | 'answer';
  readonly todoId: string;
  readonly workId: string;
  readonly gateId: string;
  readonly selectedOptionId?: string;
  readonly answerText?: string;
}

export interface FeishuRecordedRequest {
  readonly method: string;
  readonly path: string;
  readonly idempotencyKey?: string;
  readonly statusCode: number;
  readonly timestamp: string;
}

export interface FeishuSimulator {
  readonly baseUrl: string;
  readonly port: number;
  emitCardAction(input: SimulatedFeishuCardActionInput): SimulatedFeishuStreamEvent;
  disconnectAllStreams(): number;
  getMessage(messageId: string): SimulatedFeishuMessage | undefined;
  listMessages(): readonly SimulatedFeishuMessage[];
  listRecordedRequests(): readonly FeishuRecordedRequest[];
  getConnectionCount(): number;
  getActiveStreamCount(): number;
  close(): Promise<void>;
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : (chunk as Buffer));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
  });
  res.end(text);
}

/**
 * Starts a local Feishu Open Platform simulator bound strictly to `127.0.0.1` on an ephemeral port.
 */
export async function createFeishuSimulator(options: FeishuSimulatorOptions = {}): Promise<FeishuSimulator> {
  const messages = new Map<string, SimulatedFeishuMessage>();
  const idempotencyToMessageId = new Map<string, string>();
  const recordedRequests: FeishuRecordedRequest[] = [];
  const issuedTokens = new Set<string>();
  const eventLog: SimulatedFeishuStreamEvent[] = [];
  const activeStreams = new Set<ServerResponse>();
  let messageSeq = 0;
  let replySeq = 0;
  let eventSeq = 0;
  let connectionCount = 0;

  function record(method: string, path: string, statusCode: number, idempotencyKey?: string): void {
    recordedRequests.push({
      method,
      path,
      ...(idempotencyKey ? { idempotencyKey } : {}),
      statusCode,
      timestamp: new Date().toISOString(),
    });
  }

  function verifyAuth(req: IncomingMessage): boolean {
    const auth = req.headers.authorization;
    if (!auth) return false;
    const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
    const token = match?.[1]?.trim();
    return Boolean(token && issuedTokens.has(token));
  }

  function writeSseEvent(res: ServerResponse, event: SimulatedFeishuStreamEvent): void {
    if (res.writableEnded || res.destroyed) return;
    res.write(`id: ${String(event.seq)}\nevent: card.action.trigger\ndata: ${JSON.stringify(event)}\n\n`);
  }

  const server: Server = createServer((req, res) => {
    void (async () => {
      const method = req.method ?? 'GET';
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const path = url.pathname;

      // Reject any attempt to call Feishu contact/directory APIs (R-connect-007 forbids contact permission dependency).
      if (path.startsWith('/open-apis/contact/')) {
        record(method, path, 403);
        sendJson(res, 403, { code: 99991672, msg: 'Contact directory API is forbidden; use Fasrun member records' });
        return;
      }

      // 1. Tenant access token exchange
      if (method === 'POST' && path === '/open-apis/auth/v3/tenant_access_token/internal') {
        const body = await readJsonBody(req);
        const appId = typeof body.app_id === 'string' ? body.app_id : '';
        const appSecret = typeof body.app_secret === 'string' ? body.app_secret : '';
        if (
          !appId ||
          !appSecret ||
          (options.expectedAppId && appId !== options.expectedAppId) ||
          (options.expectedAppSecret && appSecret !== options.expectedAppSecret)
        ) {
          record(method, path, 401);
          sendJson(res, 401, { code: 10003, msg: 'invalid app credentials' });
          return;
        }
        const token = `t-sim-${appId}-${String(issuedTokens.size + 1)}`;
        issuedTokens.add(token);
        record(method, path, 200);
        sendJson(res, 200, { code: 0, msg: 'ok', tenant_access_token: token, expire: 7200 });
        return;
      }

      // 2. Cursor-resumable SSE long-connection stream
      if (method === 'GET' && path === '/open-apis/ws/events') {
        if (!verifyAuth(req)) {
          record(method, path, 401);
          sendJson(res, 401, { code: 99991663, msg: 'invalid tenant_access_token' });
          return;
        }
        const cursorParam = Number(url.searchParams.get('cursor') ?? '0');
        const cursor = Number.isFinite(cursorParam) && cursorParam >= 0 ? cursorParam : 0;
        connectionCount += 1;
        record(method, path, 200);

        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
        });
        res.write(': connected\n\n');
        activeStreams.add(res);

        // Replay any buffered events strictly newer than `cursor`.
        for (const buffered of eventLog) {
          if (buffered.seq > cursor) {
            writeSseEvent(res, buffered);
          }
        }

        req.on('close', () => {
          activeStreams.delete(res);
        });
        return;
      }

      // 3. Send message / interactive card
      if (method === 'POST' && path === '/open-apis/im/v1/messages') {
        if (!verifyAuth(req)) {
          record(method, path, 401);
          sendJson(res, 401, { code: 99991663, msg: 'invalid tenant_access_token' });
          return;
        }
        const body = await readJsonBody(req);
        const receiveIdType = url.searchParams.get('receive_id_type') ?? 'open_id';
        const receiveId = typeof body.receive_id === 'string' ? body.receive_id : '';
        const msgType = typeof body.msg_type === 'string' ? body.msg_type : 'interactive';
        const idempotencyKey = typeof body.uuid === 'string' && body.uuid.trim() ? body.uuid.trim() : null;
        const parsedContent =
          typeof body.content === 'string' ? (JSON.parse(body.content) as unknown) : (body.content ?? {});
        const wire = parsedContent as {
          schema?: string;
          header?: { title?: { tag?: string } };
          body?: { elements?: unknown[] };
        };
        if (wire?.schema !== '2.0' || wire.header?.title?.tag !== 'plain_text' || !Array.isArray(wire.body?.elements)) {
          record(method, path, 400);
          sendJson(res, 400, { code: 230099, msg: 'Expected Card JSON 2.0' });
          return;
        }

        if (idempotencyKey && idempotencyToMessageId.has(idempotencyKey)) {
          const existingId = idempotencyToMessageId.get(idempotencyKey)!;
          record(method, path, 200, idempotencyKey);
          sendJson(res, 200, {
            code: 0,
            msg: 'ok',
            data: { message_id: existingId, deduplicated: true },
          });
          return;
        }

        messageSeq += 1;
        const messageId = `om_sim_${String(messageSeq).padStart(6, '0')}`;
        const now = new Date().toISOString();
        const stored: SimulatedFeishuMessage = {
          messageId,
          receiveIdType,
          receiveId,
          msgType,
          idempotencyKey,
          card: parsedContent,
          createdAt: now,
          updatedAt: now,
          updateHistory: [],
          replies: [],
        };
        messages.set(messageId, stored);
        if (idempotencyKey) idempotencyToMessageId.set(idempotencyKey, messageId);
        record(method, path, 200, idempotencyKey ?? undefined);
        sendJson(res, 200, { code: 0, msg: 'ok', data: { message_id: messageId, deduplicated: false } });
        return;
      }

      // 4. Reply in topic/thread
      const replyMatch = /^\/open-apis\/im\/v1\/messages\/([^/]+)\/reply$/.exec(path);
      if (method === 'POST' && replyMatch) {
        if (!verifyAuth(req)) {
          record(method, path, 401);
          sendJson(res, 401, { code: 99991663, msg: 'invalid tenant_access_token' });
          return;
        }
        const parentId = decodeURIComponent(replyMatch[1]!);
        const target = messages.get(parentId);
        if (!target) {
          record(method, path, 404);
          sendJson(res, 404, { code: 230001, msg: 'message not found' });
          return;
        }
        const body = await readJsonBody(req);
        replySeq += 1;
        const replyId = `om_rep_${String(replySeq).padStart(6, '0')}`;
        const reply: SimulatedFeishuReply = {
          replyId,
          parentMessageId: parentId,
          content: typeof body.content === 'string' ? JSON.parse(body.content) : body.content,
          createdAt: new Date().toISOString(),
        };
        target.replies.push(reply);
        record(method, path, 200);
        sendJson(res, 200, { code: 0, msg: 'ok', data: { message_id: replyId } });
        return;
      }

      // 5. In-place card update (PATCH /open-apis/im/v1/messages/:messageId)
      const patchMatch = /^\/open-apis\/im\/v1\/messages\/([^/]+)$/.exec(path);
      if (method === 'PATCH' && patchMatch) {
        if (!verifyAuth(req)) {
          record(method, path, 401);
          sendJson(res, 401, { code: 99991663, msg: 'invalid tenant_access_token' });
          return;
        }
        const messageId = decodeURIComponent(patchMatch[1]!);
        const target = messages.get(messageId);
        if (!target) {
          record(method, path, 404);
          sendJson(res, 404, { code: 230001, msg: 'message not found' });
          return;
        }
        const body = await readJsonBody(req);
        const parsedContent =
          typeof body.content === 'string' ? (JSON.parse(body.content) as unknown) : (body.content ?? {});
        const wire = parsedContent as {
          schema?: string;
          header?: { title?: { tag?: string } };
          body?: { elements?: unknown[] };
        };
        if (wire?.schema !== '2.0' || wire.header?.title?.tag !== 'plain_text' || !Array.isArray(wire.body?.elements)) {
          record(method, path, 400);
          sendJson(res, 400, { code: 230099, msg: 'Expected Card JSON 2.0' });
          return;
        }

        const now = new Date().toISOString();
        target.card = parsedContent;
        target.updatedAt = now;
        target.updateHistory.push({ updatedAt: now, card: parsedContent });
        record(method, path, 200);
        sendJson(res, 200, { code: 0, msg: 'ok', data: { message_id: messageId, updated_at: now } });
        return;
      }

      record(method, path, 404);
      sendJson(res, 404, { code: 404, msg: `Unhandled simulator path ${method} ${path}` });
    })();
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', rejectListen);
      resolveListen();
    });
  });

  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${String(addr.port)}`;

  return {
    baseUrl,
    port: addr.port,

    emitCardAction(input: SimulatedFeishuCardActionInput): SimulatedFeishuStreamEvent {
      eventSeq += 1;
      const event: SimulatedFeishuStreamEvent = {
        seq: eventSeq,
        eventId: input.eventId ?? `fev_sim_${String(eventSeq).padStart(6, '0')}`,
        occurredAt: input.occurredAt ?? new Date().toISOString(),
        ...(input.integrationId ? { integrationId: input.integrationId } : {}),
        messageId: input.messageId,
        openId: input.openId,
        actionType: input.actionType,
        todoId: input.todoId,
        workId: input.workId,
        gateId: input.gateId,
        ...(input.selectedOptionId ? { selectedOptionId: input.selectedOptionId } : {}),
        ...(input.answerText !== undefined ? { answerText: input.answerText } : {}),
      };
      eventLog.push(event);
      for (const stream of activeStreams) {
        writeSseEvent(stream, event);
      }
      return event;
    },

    disconnectAllStreams(): number {
      const count = activeStreams.size;
      for (const stream of activeStreams) {
        stream.end();
      }
      activeStreams.clear();
      return count;
    },

    getMessage(messageId: string): SimulatedFeishuMessage | undefined {
      return messages.get(messageId);
    },

    listMessages(): readonly SimulatedFeishuMessage[] {
      return [...messages.values()];
    },

    listRecordedRequests(): readonly FeishuRecordedRequest[] {
      return [...recordedRequests];
    },

    getConnectionCount(): number {
      return connectionCount;
    },

    getActiveStreamCount(): number {
      return activeStreams.size;
    },

    async close(): Promise<void> {
      for (const stream of activeStreams) {
        stream.end();
      }
      activeStreams.clear();
      await new Promise<void>((resolveClose) => {
        server.close(() => resolveClose());
      });
    },
  };
}
