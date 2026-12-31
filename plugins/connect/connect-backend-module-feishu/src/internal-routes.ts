// Internal HTTP routes on FASRUN-CONNECT-SVC for sending and updating Feishu interactive cards (SF-7 T003, D-3, R-connect-007).
// Strictly protected by X-Fasrun-Internal-Token; Feishu credentials stay decrypted only inside connect-svc memory.
import { timingSafeEqual } from 'node:crypto';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type {
  FeishuMentionQuestionEvent,
  FeishuQaHandlingResult,
  FeishuSendCardRequest,
  FeishuUpdateCardRequest,
} from '@fasrun/plugin-connect-common';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { FeishuConnectionRef } from './long-connection.js';
import type { FeishuConnectAdapter } from './feishu-client.js';

export const FEISHU_INTERNAL_TOKEN_HEADER = 'x-fasrun-internal-token';

function verifyToken(request: FastifyRequest, expectedToken: string): void {
  const raw = request.headers[FEISHU_INTERNAL_TOKEN_HEADER];
  const provided = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw[0] : undefined;
  if (!provided) {
    throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Missing internal authentication token', {
      problemCode: 'connect.internal_unauthorized',
    });
  }
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expectedToken, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Invalid internal authentication token', {
      problemCode: 'connect.internal_unauthorized',
    });
  }
}

function cardFailure(error: unknown) {
  const matches = error instanceof Error ? /HTTP (\d{3})(?: code (-?\d+))?$/.exec(error.message) : null;
  return {
    ok: false,
    error: 'connect.feishu_upstream_failed',
    upstreamStatus: Number(matches?.[1] ?? 502),
    feishuCode: matches?.[2] ? Number(matches[2]) : null,
  };
}

export interface RegisterFeishuInternalRoutesOptions {
  readonly internalToken: string;
  readonly connectionStatus?: (ref: FeishuConnectionRef) => { state: string; reason?: string };
  readonly resolveAdapter: (
    orgId: string,
    integrationId: string,
    verifyGroup?: boolean,
  ) => Promise<FeishuConnectAdapter>;
  readonly handleQaEvent?: (event: FeishuMentionQuestionEvent) => Promise<FeishuQaHandlingResult>;
}

/** Mounts `/internal/connect/v1/feishu/{send-card,update-card,qa-event}` on `FASRUN-CONNECT-SVC`. */
export function registerFeishuInternalRoutes(
  server: FastifyInstance,
  options: RegisterFeishuInternalRoutesOptions,
): void {
  server.post('/internal/connect/v1/feishu/connection-status', (request) => {
    verifyToken(request, options.internalToken);
    const ref = request.body as FeishuConnectionRef;
    if (!ref?.orgId || !ref.integrationId || !Number.isInteger(ref.version))
      throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Invalid Feishu binding');
    return options.connectionStatus?.(ref) ?? { state: 'unavailable' };
  });
  server.post('/internal/connect/v1/feishu/group-members', async (request, reply) => {
    verifyToken(request, options.internalToken);
    const body = request.body as { orgId: string; integrationId: string; chatId: string };
    if (!body?.orgId || !body.integrationId || !/^oc_[A-Za-z0-9_-]{4,128}$/.test(body.chatId))
      return reply.code(400).send();
    const adapter = await options.resolveAdapter(body.orgId, body.integrationId, true);
    try {
      const members = await adapter.listChatMembers?.(body.chatId);
      if (!members?.length) return reply.code(403).send();
      return { members };
    } catch (error) {
      if (error instanceof Error && error.message.includes('跨租户')) return reply.code(403).send();
      return reply.code(502).send({ error: '无法核实飞书群成员' });
    }
  });
  server.post('/internal/connect/v1/feishu/send-card', async (request, reply) => {
    verifyToken(request, options.internalToken);
    const body = request.body as FeishuSendCardRequest;
    const adapter = await options.resolveAdapter(body.orgId, body.integrationId);
    try {
      const result = await adapter.sendCard({
        receiveIdType: body.receiveIdType,
        receiveId: body.receiveId,
        idempotencyKey: body.idempotencyKey,
        card: body.card,
      });
      return reply.send(result);
    } catch (error) {
      const { upstreamStatus, feishuCode } = cardFailure(error);
      return reply.code(502).send({ upstreamStatus, ...(feishuCode !== null ? { feishuCode } : {}) });
    }
  });

  server.post('/internal/connect/v1/feishu/update-card', async (request, reply) => {
    verifyToken(request, options.internalToken);
    const body = request.body as FeishuUpdateCardRequest;
    try {
      const adapter = await options.resolveAdapter(body.orgId, body.integrationId);
      const result = await adapter.updateCardInPlace({
        messageId: body.messageId,
        actorName: body.actorName,
        channel: body.channel,
        existingCard: body.existingCard,
        ...(body.resolutionNote ? { resolutionNote: body.resolutionNote } : {}),
      });
      return reply.status(200).send(result);
    } catch (error) {
      return reply.code(502).send(cardFailure(error));
    }
  });

  if (options.handleQaEvent) {
    const handleQa = options.handleQaEvent;
    server.post('/internal/connect/v1/feishu/qa-event', async (request, reply) => {
      verifyToken(request, options.internalToken);
      const event = request.body as FeishuMentionQuestionEvent;
      if (event.chatType === 'group' && (typeof event.chatId !== 'string' || !event.chatId.startsWith('oc_')))
        return reply.code(400).send({ error: '飞书群 ID 无效' });
      const result = await handleQa(event);
      return reply.status(200).send(result);
    });
  }
}
