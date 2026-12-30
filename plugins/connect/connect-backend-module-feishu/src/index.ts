// Feishu provider module for connectPlugin on fasrun-connect-svc (SF-7 T003, D-3, R-connect-007).
// Runs strictly on fasrun-connect-svc with ZERO database access and envelope-encrypted app credentials.
import { coreServices, createBackendModule } from '@fasrun/backend-plugin-api';
import { connectProviderExtensionPoint, type ConnectProviderAdapter } from '@fasrun/plugin-connect-node';
import { createHash } from 'node:crypto';
import { createFeishuConnectAdapter, verifyFeishuCallbackSignature } from './feishu-client.js';

export {
  serializeFeishuOpenPlatformCard,
  buildFeishuDecisionCard,
  buildFeishuNotificationCard,
  buildResolvedFeishuCard,
  createFeishuConnectAdapter,
  verifyFeishuCallbackSignature,
  type FeishuConnectAdapter,
  type FeishuConnectAdapterOptions,
} from './feishu-client.js';
export type {
  FeishuMentionQuestionEvent,
  FeishuQaAnswerPayload,
  FeishuQaHandlingResult,
} from '@fasrun/plugin-connect-common';
export {
  buildFeishuQaReplyCard,
  createFeishuQaHandler,
  extractFeishuMentionQuestion,
  type FeishuQaHandler,
  type FeishuQaHandlerOptions,
} from './feishu-qa.js';
export {
  FEISHU_INTERNAL_TOKEN_HEADER,
  registerFeishuInternalRoutes,
  type RegisterFeishuInternalRoutesOptions,
} from './internal-routes.js';
// Legacy simulator API used by replay tests. Production uses WSClient below.
export {
  createFeishuLongConnectionClient,
  DEFAULT_FEISHU_CALLBACK_MAX_AGE_MS,
  DEFAULT_RECONNECT_BASE_DELAY_MS,
  DEFAULT_RECONNECT_MAX_DELAY_MS,
  type FeishuLongConnectionClient,
  type FeishuLongConnectionClientOptions,
  type FeishuLongConnectionState,
} from './simulated-connection.js';
export {
  createFeishuConnectionManager,
  type FeishuSocketFactory,
  type FeishuConnectionRef,
} from './long-connection.js';
export type { FeishuEventHooks } from './webhook.js';

export const FEISHU_PROVIDER_ADAPTER: ConnectProviderAdapter = {
  provider: 'feishu',

  validateConfig({ scope, config, providedSecretKinds }) {
    const errors: string[] = [];
    if (config.connectionMode !== 'websocket' && config.connectionMode !== 'webhook' && scope.length === 0) {
      errors.push('Feishu integration scope must include at least one tenant or chat target');
    }
    const appId = config.appId;
    if (typeof appId !== 'string' || appId.trim().length === 0) {
      errors.push('Feishu configuration requires a non-empty appId');
    }
    if (config.apiBaseUrl !== undefined) {
      if (typeof config.apiBaseUrl !== 'string' || !/^https?:\/\/.+/.test(config.apiBaseUrl)) {
        errors.push('Feishu apiBaseUrl must be a valid http(s) URL');
      }
    }
    if (!providedSecretKinds.includes('app_secret')) {
      errors.push('Feishu integration requires an app_secret secret');
    }
    if (config.connectionMode === 'webhook' && !providedSecretKinds.includes('encrypt_key'))
      errors.push('Webhook requires an encrypt_key secret');
    if (config.connectionMode !== 'websocket' && !providedSecretKinds.includes('verification_token')) {
      errors.push('Feishu integration requires a verification_token secret');
    }
    return errors.length === 0 ? { valid: true } : { valid: false, errors };
  },

  async executeWriteback({ config, payload, credential, idempotencyKey, fetchFn }) {
    if (
      payload.actionKind !== 'issue_comment' ||
      !payload.issueKey ||
      !/^om_[\w-]{1,120}$/.test(payload.issueKey) ||
      typeof config.appId !== 'string' ||
      !credential ||
      (config.apiBaseUrl && config.apiBaseUrl !== 'https://open.feishu.cn')
    )
      throw Error('Invalid Feishu reply target');
    const adapter = createFeishuConnectAdapter({
      apiBaseUrl: 'https://open.feishu.cn',
      appId: config.appId,
      appSecret: credential,
      ...(fetchFn ? { fetchFn } : {}),
    });
    const uuid = createHash('sha256').update(idempotencyKey).digest('hex').slice(0, 32);
    const { replyId } = await adapter.replyInThread({ messageId: payload.issueKey, text: payload.body, uuid });
    return { externalObjectId: replyId, recoveredViaFallbackQuery: false, responseSummary: { status: 'sent' } };
  },
  initialHealthStatus() {
    return 'healthy';
  },

  verifyWebhookSignature(rawBody, signatureHeader, secret) {
    return verifyFeishuCallbackSignature({
      rawBody,
      ...(signatureHeader ? { signatureHeader } : {}),
      encryptKey: secret,
    });
  },
};

export const connectFeishuModule = createBackendModule({
  pluginId: 'connect',
  moduleId: 'feishu',
  register(env) {
    env.registerInit({
      deps: {
        logger: coreServices.logger,
        providers: connectProviderExtensionPoint,
      },
      init({ logger, providers }) {
        providers.registerProvider(FEISHU_PROVIDER_ADAPTER);
        logger.info('connect feishu provider module registered');
      },
    });
  },
});

export default connectFeishuModule;
export { registerFeishuWebhook } from './webhook.js';
