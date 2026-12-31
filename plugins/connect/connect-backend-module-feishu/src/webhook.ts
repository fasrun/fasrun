import { createHash, createDecipheriv } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { extractFeishuMentionQuestion } from './feishu-qa.js';
import { verifyFeishuCallbackSignature } from './feishu-client.js';
import type { FeishuMentionQuestionEvent } from '@fasrun/plugin-connect-common';

type Obj = Record<string, unknown>;
function object(value: unknown): Obj {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Obj) : {};
}
function str(value: unknown) {
  return typeof value === 'string' ? value : '';
}
interface Credentials {
  appId: string;
  verificationToken: string;
  encryptKey: string;
  scope: readonly string[];
  proactiveChatIds?: readonly string[];
}
interface Hooks extends FeishuEventHooks {
  credentials(orgId: string, integrationId: string): Promise<Credentials | undefined>;
}
export interface FeishuEventHooks {
  claim(orgId: string, integrationId: string, id: string, type: string): Promise<string | undefined>;
  release(orgId: string, integrationId: string, inboxId: string): Promise<void>;
  action(input: Obj): Promise<unknown>;
  groupMessage?(input: {
    orgId: string;
    integrationId: string;
    eventId: string;
    chatId: string;
    messageId: string;
    senderOpenId: string;
    text: string;
    mentions: readonly string[];
    mentionedBot: boolean;
    occurredAt: string;
  }): Promise<void>;
  question(input: FeishuMentionQuestionEvent): Promise<unknown>;
}

function authenticate(rawBody: string, headers: Obj, credentials: Credentials) {
  const { encryptKey, verificationToken } = credentials;
  let payload = object(JSON.parse(rawBody));
  const timestamp = str(headers['x-lark-request-timestamp']);
  const nonce = str(headers['x-lark-request-nonce']);
  const signatureHeader = str(headers['x-lark-signature']);
  const signed = !!(timestamp && nonce && signatureHeader);
  if (signed) {
    if (
      !encryptKey ||
      !/^\d{10}$/.test(timestamp) ||
      Math.abs(Date.now() - Number(timestamp) * 1000) > 300000 ||
      !verifyFeishuCallbackSignature({ rawBody, timestamp, nonce, signatureHeader, encryptKey })
    )
      return;
  } else if (!verificationToken || (encryptKey && !payload.encrypt)) return;
  if (encryptKey && payload.encrypt) {
    const bytes = Buffer.from(str(payload.encrypt), 'base64');
    const aes = createDecipheriv(
      'aes-256-cbc',
      createHash('sha256').update(encryptKey).digest(),
      bytes.subarray(0, 16),
    );
    payload = object(JSON.parse(Buffer.concat([aes.update(bytes.subarray(16)), aes.final()]).toString('utf8')));
  }
  const header = object(payload.header);
  const challenge = payload.type === 'url_verification';
  if (challenge) {
    if (typeof payload.challenge !== 'string') return;
  } else if (!signed || header.app_id !== credentials.appId) return;
  if (
    verificationToken &&
    !verifyFeishuCallbackSignature({
      rawBody,
      verificationToken,
      payloadToken: str(challenge ? payload.token : header.token),
    })
  )
    return;
  return payload;
}

export function registerFeishuWebhook(server: FastifyInstance, hooks: Hooks) {
  // Scope the raw parser to this endpoint so whitespace and key order are preserved.
  void server.register((app, _opts, done) => {
    app.removeContentTypeParser('application/json');
    app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => done(null, body));
    app.post('/webhooks/feishu/:orgId/:integrationId', async (request, reply) => {
      const { orgId, integrationId } = request.params as { orgId: string; integrationId: string };
      const credentials = await hooks.credentials(orgId, integrationId);
      let body: Obj | undefined;
      try {
        if (credentials) body = authenticate(str(request.body), request.headers, credentials);
      } catch {
        return reply.code(401).send();
      }
      if (!credentials || !body) return reply.code(401).send();
      if (body.type === 'url_verification' && typeof body.challenge === 'string') return { challenge: body.challenge };
      try {
        return await dispatchFeishuEvent(
          hooks,
          orgId,
          integrationId,
          credentials.scope,
          body,
          credentials.proactiveChatIds,
        );
      } catch (error) {
        if (!(error instanceof EventError)) throw error;
        return reply.code(error.status).send(error.message ? { error: error.message } : undefined);
      }
    });
    done();
  });
}

class EventError extends Error {
  constructor(
    readonly status: number,
    message?: string,
  ) {
    super(message);
  }
}

// Both transports authenticate before entering this shared, durable inbox.
export async function dispatchFeishuEvent(
  hooks: FeishuEventHooks,
  orgId: string,
  integrationId: string,
  scope: readonly string[],
  body: Obj,
  proactiveChatIds: readonly string[] = [],
) {
  const header = object(body.header),
    event = object(body.event);
  const type = str(header.event_type),
    eventId = str(header.event_id);
  if (!eventId || eventId.length > 200) throw new EventError(400);
  const allowed = (chat: string) => !scope.some((id) => id.startsWith('oc_')) || scope.includes(chat);
  if (type === 'card.action.trigger') {
    const action = object(event.action),
      context = object(event.context);
    const openId = str(object(event.operator).open_id),
      messageId = str(context.open_message_id);
    if (!openId || !messageId) throw new EventError(400);
    const claim = await hooks.claim(orgId, integrationId, eventId, type);
    if (!claim) return { toast: { type: 'info', content: '此操作已接收' } };
    try {
      return await hooks.action({
        orgId,
        integrationId,
        eventId,
        openId,
        messageId,
        value: object(action.value),
        answer: str(object(action.form_value).answer),
      });
    } catch {
      // Release only this attempt. A delayed failure must not remove a newer receipt.
      await hooks.release(orgId, integrationId, claim);
      throw new EventError(503, '审批服务暂不可用');
    }
  }
  if (type === 'im.message.receive_v1') {
    const msg = object(event.message),
      sender = object(event.sender),
      chatType = msg.chat_type,
      chatId = str(msg.chat_id);
    const senderOpenId = str(object(sender.sender_id).open_id);
    if (
      msg.message_type !== 'text' ||
      sender.sender_type === 'app' ||
      !chatId ||
      !senderOpenId ||
      (chatType !== 'p2p' && chatType !== 'group')
    )
      return {};
    let text: string;
    try {
      text = str(object(JSON.parse(str(msg.content))).text);
    } catch {
      throw new EventError(400);
    }
    const mentions = Array.isArray(msg.mentions) ? msg.mentions.map(object) : [];
    for (const mention of mentions) if (mention.key) text = text.replaceAll(str(mention.key), '@' + str(mention.name));
    const names = mentions.map((m) => str(m.name));
    const question = extractFeishuMentionQuestion({ text, mentions: names, chatType }).addressed;
    // The listening allowlist grants no permission to answer questions or send cards.
    if (
      !question &&
      (chatType !== 'group' ||
        !hooks.groupMessage ||
        !proactiveChatIds.includes(chatId) ||
        !msg.message_id ||
        !text.trim())
    )
      return {};
    if (question && chatType === 'group' && (!chatId.startsWith('oc_') || !allowed(chatId))) throw new EventError(403);
    const claim = await hooks.claim(orgId, integrationId, eventId, type);
    if (!claim) return {};
    try {
      const occurred = new Date(Number(msg.create_time));
      const input = {
        occurredAt:
          msg.create_time && Number.isFinite(occurred.getTime()) && !question
            ? occurred.toISOString()
            : new Date().toISOString(),
        orgId,
        integrationId,
        eventId,
        chatId,
        senderOpenId,
        messageId: str(msg.message_id),
        text,
        mentions: names,
      };
      if (question) await hooks.question({ ...input, chatType });
      else await hooks.groupMessage!({ ...input, mentionedBot: false });
    } catch {
      await hooks.release(orgId, integrationId, claim);
      throw new EventError(503, question ? '问答服务暂不可用' : '群消息接收暂不可用');
    }
  }
  return {};
}
