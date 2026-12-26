// Feishu interactive card builders, callback signature verifier, and HTTP client (SF-7 T003, D-3, R-connect-007).
// Strictly zero database access and zero Feishu contact/directory API calls; actor names always come from Fasrun member records.
import { createHash, timingSafeEqual } from 'node:crypto';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  formatFeishuResolvedBanner,
  type FeishuCardButtonAction,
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
  for (const key of Object.keys(input)) {
    if (FORBIDDEN_UNTRUSTED_KEYS.has(key)) {
      throw new FasrunError(
        ErrorCodes.VALIDATION_FAILED,
        `Feishu card payload must not embed untrusted raw field "${key}"`,
        { field: key, problemCode: 'connect.feishu_untrusted_content_forbidden' },
      );
    }
  }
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
    header: {
      title: input.title,
      template: 'orange',
    },
    body: {
      summary: input.blockingReason,
      ...(input.recommendation ? { recommendation: input.recommendation } : {}),
      ...(input.allowFreeTextAnswer ? { allowFreeTextAnswer: true } : {}),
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
  for (const item of input.items) assertNoForbiddenUntrustedFields(item);
  const hasError = input.items.some((item) => item.severity === 'error');
  const hasWarning = input.items.some((item) => item.severity === 'warning');
  return {
    schema: '2.0',
    header: {
      title: input.heading,
      template: hasError ? 'red' : hasWarning ? 'orange' : 'blue',
    },
    body: {
      summary: input.items.map((item) => `• ${item.title}: ${item.summary}`).join('\n'),
      actions: [],
      items: input.items,
    },
    metadata: {
      resolved: false,
    },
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
  const resolvedBanner = formatFeishuResolvedBanner(input.actorName, input.channel);
  const summary = input.resolutionNote
    ? `${existingCard.body.summary}\n${resolvedBanner}（${input.resolutionNote}）`
    : `${existingCard.body.summary}\n${resolvedBanner}`;
  return {
    resolvedBanner,
    card: {
      schema: '2.0',
      header: {
        title: existingCard.header.title,
        template: 'green',
      },
      body: {
        summary,
        ...(existingCard.body.recommendation ? { recommendation: existingCard.body.recommendation } : {}),
        ...(existingCard.body.workbenchUrl ? { workbenchUrl: existingCard.body.workbenchUrl } : {}),
        resolvedBanner,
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
      throw new FasrunError(
        ErrorCodes.UNAUTHORIZED,
        `Feishu tenant_access_token request failed with HTTP ${String(response.status)}`,
        { problemCode: 'connect.feishu_auth_failed', status: response.status },
      );
    }
    const payload = (await response.json()) as FeishuApiEnvelope<unknown>;
    if (payload.code !== 0 || !payload.tenant_access_token) {
      throw new FasrunError(ErrorCodes.UNAUTHORIZED, `Feishu auth error: ${payload.msg}`, {
        problemCode: 'connect.feishu_auth_failed',
      });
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

    async sendCard(input): Promise<FeishuSendCardResult> {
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
            content: JSON.stringify(input.card),
            uuid: input.idempotencyKey,
          }),
        },
      );
      if (!response.ok) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Feishu sendCard failed with HTTP ${String(response.status)}`,
          { problemCode: 'connect.feishu_send_failed', status: response.status },
        );
      }
      const payload = (await response.json()) as FeishuApiEnvelope<{ message_id: string; deduplicated?: boolean }>;
      if (payload.code !== 0 || !payload.data?.message_id) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Feishu sendCard error: ${payload.msg}`, {
          problemCode: 'connect.feishu_send_failed',
        });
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
            content: JSON.stringify(card),
          }),
        },
      );
      if (!response.ok) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Feishu updateCardInPlace failed with HTTP ${String(response.status)}`,
          { problemCode: 'connect.feishu_update_failed', status: response.status },
        );
      }
      const payload = (await response.json()) as FeishuApiEnvelope<{ message_id: string; updated_at?: string }>;
      if (payload.code !== 0) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Feishu updateCardInPlace error: ${payload.msg}`, {
          problemCode: 'connect.feishu_update_failed',
        });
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
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Feishu replyInThread failed with HTTP ${String(response.status)}`,
          { problemCode: 'connect.feishu_reply_failed', status: response.status },
        );
      }
      const payload = (await response.json()) as FeishuApiEnvelope<{ message_id: string }>;
      if (payload.code !== 0 || !payload.data?.message_id) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Feishu replyInThread error: ${payload.msg}`, {
          problemCode: 'connect.feishu_reply_failed',
        });
      }
      return { replyId: payload.data.message_id };
    },
  };
}
