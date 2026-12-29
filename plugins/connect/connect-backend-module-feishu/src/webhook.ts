import { createHash, createDecipheriv } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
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
}
interface Hooks {
  credentials(orgId: string, integrationId: string): Promise<Credentials | undefined>;
  claim(orgId: string, integrationId: string, id: string, type: string): Promise<boolean>;
  action(input: Obj): Promise<unknown>;
  question(input: FeishuMentionQuestionEvent): Promise<unknown>;
}

function authenticate(rawBody: string, headers: Obj, credentials: Credentials) {
  const { encryptKey, verificationToken } = credentials;
  let payload = object(JSON.parse(rawBody));
  if (encryptKey) {
    const timestamp = str(headers['x-lark-request-timestamp']);
    const nonce = str(headers['x-lark-request-nonce']);
    const signatureHeader = str(headers['x-lark-signature']);
    if (
      !nonce ||
      !signatureHeader ||
      !/^\d{10}$/.test(timestamp) ||
      Math.abs(Date.now() - Number(timestamp) * 1000) > 300000 ||
      !verifyFeishuCallbackSignature({ rawBody, timestamp, nonce, signatureHeader, encryptKey })
    )
      return;
    if (payload.encrypt) {
      const bytes = Buffer.from(str(payload.encrypt), 'base64');
      const aes = createDecipheriv(
        'aes-256-cbc',
        createHash('sha256').update(encryptKey).digest(),
        bytes.subarray(0, 16),
      );
      payload = object(JSON.parse(Buffer.concat([aes.update(bytes.subarray(16)), aes.final()]).toString('utf8')));
    }
  }
  const header = object(payload.header);
  if (!verificationToken && !encryptKey) return;
  if (
    verificationToken &&
    !verifyFeishuCallbackSignature({ rawBody, verificationToken, payloadToken: str(header.token ?? payload.token) })
  )
    return;
  if (header.app_id && header.app_id !== credentials.appId) return;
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
      const header = object(body.header),
        event = object(body.event);
      const type = str(header.event_type),
        eventId = str(header.event_id);
      if (!eventId || eventId.length > 200) return reply.code(400).send();
      const allowed = (chat: string) =>
        !credentials.scope.some((id) => id.startsWith('oc_')) || credentials.scope.includes(chat);
      if (type === 'card.action.trigger') {
        const action = object(event.action),
          context = object(event.context);
        const openId = str(object(event.operator).open_id),
          messageId = str(context.open_message_id);
        if (!openId || !messageId) return reply.code(400).send();
        if (!(await hooks.claim(orgId, integrationId, eventId, type)))
          return { toast: { type: 'info', content: '此操作已接收' } };
        return hooks.action({
          orgId,
          integrationId,
          eventId,
          openId,
          messageId,
          value: object(action.value),
          answer: str(object(action.form_value).answer),
        });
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
        if (chatType === 'group' && !allowed(chatId)) return reply.code(403).send();
        let text: string;
        try {
          text = str(object(JSON.parse(str(msg.content))).text);
        } catch {
          return reply.code(400).send();
        }
        const mentions = Array.isArray(msg.mentions) ? msg.mentions.map(object) : [];
        for (const mention of mentions)
          if (mention.key) text = text.replaceAll(str(mention.key), '@' + str(mention.name));
        if (!(await hooks.claim(orgId, integrationId, eventId, type))) return {};
        await hooks.question({
          occurredAt: new Date().toISOString(),
          orgId,
          integrationId,
          eventId,
          chatId,
          chatType,
          senderOpenId,
          messageId: str(msg.message_id),
          text,
          mentions: mentions.map((m) => str(m.name)),
        });
      }
      return {};
    });
    done();
  });
}
