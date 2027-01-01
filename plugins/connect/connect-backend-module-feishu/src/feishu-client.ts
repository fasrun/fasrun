// Feishu interactive card builders, callback signature verifier, and HTTP client (SF-7 T003, D-3, R-connect-007).
// Strictly zero database access and zero Feishu contact/directory API calls; actor names always come from Fasrun member records.
import { serializeFeishuOpenPlatformCard } from './card-json.js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  formatFeishuResolvedBanner,
  type FeishuCardButtonAction,
  type FeishuCardPresentation,
  type FeishuDecisionCardInput,
  type FeishuInteractiveCard,
  type FeishuNotificationCardInput,
  type FeishuResolutionChannel,
  type FeishuSendCardResult,
  type FeishuUpdateCardResult,
} from '@fasrun/plugin-connect-common';

const FORBIDDEN_UNTRUSTED_KEYS = new Set([
  'ticketBody',
  'rawTicketBody',
  'issueBody',
  'sourceCode',
  'rawPrompt',
  'rawCompletion',
]);

function assertNoForbiddenUntrustedFields(input: unknown): void {
  if (!input || typeof input !== 'object') return;
  for (const [key, value] of Object.entries(input)) {
    if (FORBIDDEN_UNTRUSTED_KEYS.has(key)) {
      throw new FasrunError(
        ErrorCodes.VALIDATION_FAILED,
        `Feishu card payload must not embed untrusted raw field "${key}"`,
        { field: key, problemCode: 'connect.feishu_untrusted_content_forbidden' },
      );
    }
    assertNoForbiddenUntrustedFields(value);
  }
}

function presentation(input: FeishuCardPresentation): FeishuCardPresentation {
  return {
    ...(input.subtitle ? { subtitle: input.subtitle } : {}),
    ...(input.meta?.length ? { meta: input.meta.slice(0, 4) } : {}),
    ...(input.footerNote ? { footerNote: input.footerNote } : {}),
  };
}

/** Builds a structured Feishu decision card without raw untrusted ticket body text (R-connect-007.S1). */
export function buildFeishuDecisionCard(input: FeishuDecisionCardInput): FeishuInteractiveCard {
  assertNoForbiddenUntrustedFields(input);
  const actions: FeishuCardButtonAction[] = input.options.map((opt) => ({
    id: opt.id,
    label: opt.recommended ? `采纳推荐：${opt.label}` : opt.label,
    actionType: opt.recommended ? 'adopt_recommendation' : 'approve',
    primary: Boolean(opt.recommended),
    value: {
      todoId: input.todoId,
      workId: input.workId,
      gateId: input.gateId,
      optionId: opt.id,
      optionValue: opt.value,
    },
  }));

  if (input.allowFreeTextAnswer) {
    actions.push({
      id: 'submit_answer',
      label: '提交澄清回答',
      actionType: 'answer',
      value: {
        todoId: input.todoId,
        workId: input.workId,
        gateId: input.gateId,
      },
    });
  }

  return {
    schema: '2.0',
    ...presentation(input),
    tags: [{ text: '待你决策', color: 'orange' }, ...(input.tags?.slice(0, 1) ?? [])],
    header: {
      title: input.title,
      template: 'orange',
    },
    body: {
      summary: input.blockingReason,
      ...(input.actionFooterNote ? { actionFooterNote: input.actionFooterNote } : {}),
      ...(input.recommendation ? { recommendation: input.recommendation } : {}),
      ...(input.allowFreeTextAnswer ? { allowFreeTextAnswer: true } : {}),
      ...(input.actionLabel ? { actionLabel: input.actionLabel } : {}),
      ...(input.workbenchUrl ? { workbenchUrl: input.workbenchUrl } : {}),
      actions,
    },
    metadata: {
      todoId: input.todoId,
      workId: input.workId,
      gateId: input.gateId,
      resolved: false,
    },
  };
}

/** Builds a single or coalesced Feishu notification card. */
export function buildFeishuNotificationCard(input: FeishuNotificationCardInput): FeishuInteractiveCard {
  assertNoForbiddenUntrustedFields(input);
  const { items } = input;
  const count = items.length;
  const commonTitle = items[0]?.title;
  const sameTitle = commonTitle && items.every((item) => item.title === commonTitle);
  const color = items.some((item) => item.severity === 'error')
    ? 'red'
    : items.some((item) => item.severity === 'warning')
      ? 'orange'
      : 'blue';
  const tag = count > 1 ? `${count} 条` : { red: '严重告警', orange: '告警', blue: '通知' }[color];
  return {
    schema: '2.0',
    ...presentation(input),
    tags: input.tags?.length ? input.tags.slice(0, 2) : [{ text: tag, color }],
    header: {
      title:
        count > 1 && input.digestIntroduction === undefined
          ? sameTitle
            ? commonTitle
            : 'Fasrun 通知汇总'
          : input.heading,
      template: color,
    },
    body: {
      summary: count === 1 ? items[0]!.summary : (input.digestIntroduction ?? ''),
      ...(count > 5 && input.notificationsUrl ? { workbenchUrl: input.notificationsUrl } : {}),
      actions: [],
      items,
    },
    metadata: { resolved: false },
  };
}

/** Produces an in-place updated Feishu card showing who resolved the item and via which channel (R-connect-007.S1). */
export function buildResolvedFeishuCard(
  existingCard: FeishuInteractiveCard,
  input: {
    readonly actorName: string;
    readonly channel: FeishuResolutionChannel;
    readonly resolutionNote?: string;
  },
): { readonly card: FeishuInteractiveCard; readonly resolvedBanner: string } {
  assertNoForbiddenUntrustedFields(existingCard);
  assertNoForbiddenUntrustedFields(input);
  const resolvedBanner = formatFeishuResolvedBanner(input.actorName, input.channel);
  return {
    resolvedBanner,
    card: {
      schema: '2.0',
      ...presentation(existingCard),
      tags: [{ text: '已处理', color: 'green' }, ...(existingCard.tags?.slice(1, 2) ?? [])],
      header: {
        title: existingCard.header.title,
        template: 'green',
      },
      body: {
        summary: existingCard.body.summary,
        ...(existingCard.body.recommendation ? { recommendation: existingCard.body.recommendation } : {}),
        ...(existingCard.body.actionLabel ? { actionLabel: existingCard.body.actionLabel } : {}),
        ...(existingCard.body.workbenchUrl ? { workbenchUrl: existingCard.body.workbenchUrl } : {}),
        resolvedBanner: input.resolutionNote ? `${resolvedBanner}（${input.resolutionNote}）` : resolvedBanner,
        allowFreeTextAnswer: false,
        actions: [],
      },
      metadata: {
        ...existingCard.metadata,
        resolved: true,
      },
    },
  };
}

export { serializeFeishuOpenPlatformCard };

function constantTimeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/** Verifies a Feishu callback request signature or verification token in constant time. */
export function verifyFeishuCallbackSignature(input: {
  readonly rawBody: Buffer | string;
  readonly timestamp?: string;
  readonly nonce?: string;
  readonly signatureHeader?: string;
  readonly encryptKey?: string;
  readonly verificationToken?: string;
  readonly payloadToken?: string;
}): boolean {
  if (input.encryptKey && input.signatureHeader) {
    const rawText = typeof input.rawBody === 'string' ? input.rawBody : input.rawBody.toString('utf8');
    const expected = createHash('sha256')
      .update(`${input.timestamp ?? ''}${input.nonce ?? ''}${input.encryptKey}${rawText}`)
      .digest('hex');
    return constantTimeStringEqual(expected, input.signatureHeader.trim());
  }
  if (input.verificationToken && input.payloadToken) {
    return constantTimeStringEqual(input.verificationToken, input.payloadToken);
  }
  return false;
}

export interface FeishuConnectAdapterOptions {
  readonly apiBaseUrl: string;
  readonly appId: string;
  readonly appSecret: string;
  readonly fetchFn?: typeof fetch;
}

export interface FeishuConnectAdapter {
  readonly apiBaseUrl: string;
  listChatMembers?(chatId: string): Promise<string[]>;
  getTenantAccessToken(): Promise<string>;
  sendCard(input: {
    readonly receiveIdType: 'open_id' | 'chat_id';
    readonly receiveId: string;
    readonly idempotencyKey: string;
    readonly card: FeishuInteractiveCard;
  }): Promise<FeishuSendCardResult>;
  updateCardInPlace(input: {
    readonly messageId: string;
    readonly actorName: string;
    readonly channel: FeishuResolutionChannel;
    readonly existingCard: FeishuInteractiveCard;
    readonly resolutionNote?: string;
  }): Promise<FeishuUpdateCardResult>;
  replyInThread(input: {
    readonly messageId: string;
    readonly text: string;
    readonly uuid?: string;
  }): Promise<{ readonly replyId: string }>;
}

interface FeishuApiEnvelope<T> {
  readonly code: number;
  readonly msg: string;
  readonly tenant_access_token?: string;
  readonly expire?: number;
  readonly data?: T;
}

// Keep diagnostics numeric. Upstream bodies can contain recipient IDs and message content.
async function feishuFailure(response: Response) {
  const payload = (await response.json().catch(() => null)) as { code?: number } | null;
  return (
    'Feishu HTTP ' + String(response.status) + (Number.isInteger(payload?.code) ? ' code ' + String(payload?.code) : '')
  );
}

/** Creates an HTTP client talking to Feishu Open Platform (or local FeishuSimulator) without touching any DB or contact APIs. */
export function createFeishuConnectAdapter(options: FeishuConnectAdapterOptions): FeishuConnectAdapter {
  const apiBaseUrl = options.apiBaseUrl.replace(/\/+$/, '');
  const fetchImpl = options.fetchFn ?? fetch;
  let cachedToken: { readonly token: string; readonly expiresAtMs: number } | undefined;

  async function getTenantAccessToken(): Promise<string> {
    if (cachedToken && cachedToken.expiresAtMs > Date.now() + 60_000) {
      return cachedToken.token;
    }
    const response = await fetchImpl(`${apiBaseUrl}/open-apis/auth/v3/tenant_access_token/internal`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ app_id: options.appId, app_secret: options.appSecret }),
    });
    if (!response.ok) {
      throw new FasrunError(ErrorCodes.UNAUTHORIZED, await feishuFailure(response), {
        problemCode: 'connect.feishu_auth_failed',
        status: response.status,
      });
    }
    const payload = (await response.json()) as FeishuApiEnvelope<unknown>;
    if (payload.code !== 0 || !payload.tenant_access_token) {
      throw new FasrunError(
        ErrorCodes.UNAUTHORIZED,
        `Feishu HTTP ${String(response.status)} code ${String(payload.code)}`,
        {
          problemCode: 'connect.feishu_auth_failed',
        },
      );
    }
    cachedToken = {
      token: payload.tenant_access_token,
      expiresAtMs: Date.now() + (payload.expire ?? 7200) * 1000,
    };
    return cachedToken.token;
  }

  return {
    apiBaseUrl,
    getTenantAccessToken,
    async listChatMembers(chatId) {
      if (!chatId.startsWith('oc_')) throw Error('飞书群 ID 无效');
      const token = await getTenantAccessToken();
      const members = new Set<string>();
      const tenants = new Set<string>();
      let total = 0;
      const query = new URLSearchParams({ member_id_type: 'open_id', page_size: '100' });
      for (let page = 0; page < 20; page++) {
        const response = await fetchImpl(
          apiBaseUrl + '/open-apis/im/v1/chats/' + encodeURIComponent(chatId) + '/members?' + query.toString(),
          { headers: { authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(5000) },
        );
        if (!response.ok) throw Error('飞书群成员不可用');
        const { code, data } = (await response.json()) as FeishuApiEnvelope<{
          items: { member_id: string; tenant_key?: string }[];
          member_total?: number;
          has_more: boolean;
          page_token?: string;
        }>;
        if (code !== 0 || !data || !Array.isArray(data.items) || data.items.some((m) => !m.member_id))
          throw Error('无法核实飞书群成员');
        if (data.member_total !== undefined) {
          if (!Number.isSafeInteger(data.member_total) || data.member_total < 0) throw Error('飞书群人数无效');
          total = Math.max(total, data.member_total);
        }
        for (const item of data.items) {
          if (item.tenant_key) tenants.add(item.tenant_key);
          if (tenants.size > 1) throw Error('不支持跨租户飞书群问答');
          members.add(item.member_id);
        }
        if (data.has_more === false) {
          if (total > members.size) break;
          return [...members];
        }
        if (!data.page_token) break;
        query.set('page_token', data.page_token);
      }
      throw Error('飞书群成员列表不完整');
    },

    async sendCard(input): Promise<FeishuSendCardResult> {
      assertNoForbiddenUntrustedFields(input.card);
      const token = await getTenantAccessToken();
      const response = await fetchImpl(
        `${apiBaseUrl}/open-apis/im/v1/messages?receive_id_type=${encodeURIComponent(input.receiveIdType)}`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            receive_id: input.receiveId,
            msg_type: 'interactive',
            content: JSON.stringify(serializeFeishuOpenPlatformCard(input.card)),
            uuid: input.idempotencyKey,
          }),
        },
      );
      if (!response.ok) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, await feishuFailure(response), {
          problemCode: 'connect.feishu_send_failed',
          status: response.status,
        });
      }
      const payload = (await response.json()) as FeishuApiEnvelope<{ message_id: string; deduplicated?: boolean }>;
      if (payload.code !== 0 || !payload.data?.message_id) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Feishu HTTP ${String(response.status)} code ${String(payload.code)}`,
          {
            problemCode: 'connect.feishu_send_failed',
          },
        );
      }
      return {
        messageId: payload.data.message_id,
        deduplicated: Boolean(payload.data.deduplicated),
        sentAt: new Date().toISOString(),
      };
    },

    async updateCardInPlace(input): Promise<FeishuUpdateCardResult> {
      const token = await getTenantAccessToken();
      const { card, resolvedBanner } = buildResolvedFeishuCard(input.existingCard, {
        actorName: input.actorName,
        channel: input.channel,
        ...(input.resolutionNote ? { resolutionNote: input.resolutionNote } : {}),
      });
      const response = await fetchImpl(
        `${apiBaseUrl}/open-apis/im/v1/messages/${encodeURIComponent(input.messageId)}`,
        {
          method: 'PATCH',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            content: JSON.stringify(serializeFeishuOpenPlatformCard(card)),
          }),
        },
      );
      if (!response.ok) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, await feishuFailure(response), {
          problemCode: 'connect.feishu_update_failed',
          status: response.status,
        });
      }
      const payload = (await response.json()) as FeishuApiEnvelope<{ message_id: string; updated_at?: string }>;
      if (payload.code !== 0) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Feishu HTTP ${String(response.status)} code ${String(payload.code)}`,
          {
            problemCode: 'connect.feishu_update_failed',
          },
        );
      }
      return {
        messageId: input.messageId,
        updatedAt: payload.data?.updated_at ?? new Date().toISOString(),
        resolvedBanner,
      };
    },

    async replyInThread(input): Promise<{ readonly replyId: string }> {
      const token = await getTenantAccessToken();
      const response = await fetchImpl(
        `${apiBaseUrl}/open-apis/im/v1/messages/${encodeURIComponent(input.messageId)}/reply`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            ...(input.uuid ? { uuid: input.uuid } : {}),
            msg_type: 'text',
            content: JSON.stringify({ text: input.text }),
          }),
        },
      );
      if (!response.ok) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, await feishuFailure(response), {
          problemCode: 'connect.feishu_reply_failed',
          status: response.status,
        });
      }
      const payload = (await response.json()) as FeishuApiEnvelope<{ message_id: string }>;
      if (payload.code !== 0 || !payload.data?.message_id) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Feishu HTTP ${String(response.status)} code ${String(payload.code)}`,
          {
            problemCode: 'connect.feishu_reply_failed',
          },
        );
      }
      return { replyId: payload.data.message_id };
    },
  };
}
