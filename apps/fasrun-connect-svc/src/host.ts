// FASRUN-CONNECT-SVC host (SF-1 D-5): no database; /readyz checks that fasrun-core-svc answers /healthz.
import type { BackendFeature } from '@fasrun/backend-plugin-api';
import { createBackend, createRootConfig, type Backend } from '@fasrun/backend-defaults';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  createConnectGatewayService,
  registerGithubOnboarding,
  createEphemeralTestAccountService,
  createExternalCheckService,
  createHttpConnectStoreClient,
  decryptSecretEnvelope,
  parseMasterKeyring,
  registerExternalCheckInternalRoutes,
  registerTestAccountInternalRoutes,
  registerWebhookGatewayInternalRoutes,
  type EphemeralTestAccountService,
  type ExternalCheckAdapter,
  type ExternalCheckService,
} from '@fasrun/plugin-connect-backend';
import {
  createFeishuConnectAdapter,
  createFeishuQaHandler,
  FEISHU_INTERNAL_TOKEN_HEADER,
  registerFeishuInternalRoutes,
  type FeishuQaAnswerPayload,
} from '@fasrun/plugin-connect-backend-module-feishu';
import { GITHUB_PROVIDER_ADAPTER } from '@fasrun/plugin-connect-backend-module-github';
import { JIRA_PROVIDER_ADAPTER, registerJiraInternalRoutes } from '@fasrun/plugin-connect-backend-module-jira';
import { pino, type Logger } from 'pino';
import { registerHostRoutes } from './http.js';
import { plugins as defaultPlugins } from './plugins.js';

export const COMPONENT = 'connect';
/** Loopback by default; container images and the Helm chart set 0.0.0.0 (SF-1 T018, T019). */
export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_PORT = 7011;

export interface ConnectHostOptions {
  githubFetch?: typeof fetch;
  env?: Readonly<Record<string, string | undefined>>;
  logger?: Logger;
  plugins?: readonly BackendFeature[];
  testAccountService?: EphemeralTestAccountService;
  externalCheckAdapters?: readonly ExternalCheckAdapter[];
  resolveFeishuMemberByOpenId?: (
    orgId: string,
    openId: string,
  ) => Promise<{ readonly memberId: string; readonly displayName: string } | undefined>;
}

export interface ConnectHost {
  readonly backend: Backend;
  readonly logger: Logger;
  readonly port: number;
  /** Listen address from FASRUN_CONNECT_HOST. */
  readonly hostname: string;
  /** Optional M2 TokenHub / model gateway base URL from FASRUN_CONNECT_MODEL_GATEWAY_URL. */
  readonly modelGatewayUrl?: string;
  readonly testAccountService?: EphemeralTestAccountService;
  readonly externalCheckService?: ExternalCheckService;
  stop(): Promise<void>;
}

export function createConnectHost(options: ConnectHostOptions = {}): ConnectHost {
  const env = options.env ?? process.env;
  const logger = options.logger ?? pino({ base: { component: 'fasrun-connect-svc' } });
  const config = createRootConfig(COMPONENT, env);
  const coreHealth = new URL('/healthz', config.getRequired('CORE_URL'));
  const backend = createBackend({ component: COMPONENT, env, logger });
  for (const plugin of options.plugins ?? defaultPlugins) backend.add(plugin);
  registerHostRoutes(backend.server, logger, {
    ready: async () => {
      const response = await fetch(coreHealth, { signal: AbortSignal.timeout(2000) });
      if (!response.ok) throw new Error(`fasrun-core-svc /healthz returned ${response.status}`);
    },
  });

  const internalToken = config.get('INTERNAL_TOKEN');
  const rawMasterKey = config.get('MASTER_KEY');
  const keyring = rawMasterKey ? parseMasterKeyring(rawMasterKey) : undefined;
  const testAccountService =
    options.testAccountService ?? (keyring ? createEphemeralTestAccountService({ keyring }) : undefined);
  if (internalToken && testAccountService) {
    registerTestAccountInternalRoutes(backend.server, {
      service: testAccountService,
      internalToken,
    });
  }
  let externalCheckService: ExternalCheckService | undefined;
  if (internalToken && keyring) {
    const coreUrl = config.getRequired('CORE_URL').replace(/\/$/, '');
    const coreStore = createHttpConnectStoreClient({
      coreUrl,
      internalToken,
    });
    externalCheckService = createExternalCheckService({
      adapters: options.externalCheckAdapters,
      resolveCredential: async (orgId, integrationId) => {
        const envelopes = await coreStore.listEnvelopes(orgId, integrationId);
        const tokenEnvelope = envelopes.find((e) => e.secretKind === 'access_token') ?? envelopes[0];
        return tokenEnvelope ? decryptSecretEnvelope(keyring, tokenEnvelope) : undefined;
      },
    });
    registerExternalCheckInternalRoutes(backend.server, {
      internalToken,
      externalCheckService,
    });
    registerWebhookGatewayInternalRoutes(backend.server, {
      internalToken,
      keyring,
    });
    const resolveFeishuAdapter = async (orgId: string, integrationId: string) => {
      const [integration, envelopes] = await Promise.all([
        coreStore.getIntegration(orgId, integrationId),
        coreStore.listEnvelopes(orgId, integrationId),
      ]);
      if (!integration || integration.provider !== 'feishu' || integration.disabledAt !== null) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Active Feishu integration "${integrationId}" not found`, {
          integrationId,
          problemCode: 'connect.feishu_integration_not_found',
        });
      }
      const secretEnvelope = envelopes.find((e) => e.secretKind === 'app_secret');
      if (!secretEnvelope) {
        throw new FasrunError(ErrorCodes.CONFIG_INVALID, `Feishu integration "${integrationId}" lacks app_secret`, {
          integrationId,
          problemCode: 'connect.feishu_secret_missing',
        });
      }
      const appSecret = decryptSecretEnvelope(keyring, secretEnvelope);
      const appId = typeof integration.config.appId === 'string' ? integration.config.appId : '';
      const apiBaseUrl =
        typeof integration.config.apiBaseUrl === 'string' ? integration.config.apiBaseUrl : 'https://open.feishu.cn';
      return createFeishuConnectAdapter({ apiBaseUrl, appId, appSecret });
    };

    const feishuQaHandler = createFeishuQaHandler({
      resolveAdapter: resolveFeishuAdapter,
      resolveMemberByOpenId:
        options.resolveFeishuMemberByOpenId ??
        (async (orgId, openId) => {
          const params = new URLSearchParams({ orgId, openId });
          const response = await fetch(`${coreUrl}/internal/entry/v1/assistant/feishu-member?${params.toString()}`, {
            headers: { [FEISHU_INTERNAL_TOKEN_HEADER]: internalToken },
            signal: AbortSignal.timeout(5000),
          });
          if (response.status === 404) return undefined;
          if (!response.ok) {
            throw new Error(`Core Feishu member lookup failed with HTTP ${String(response.status)}`);
          }
          return (await response.json()) as { readonly memberId: string; readonly displayName: string };
        }),
      askCoreAssistant: async (qaInput) => {
        const response = await fetch(`${coreUrl}/internal/entry/v1/assistant/feishu-qa`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            [FEISHU_INTERNAL_TOKEN_HEADER]: internalToken,
          },
          body: JSON.stringify(qaInput),
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) {
          throw new Error(`Core assistant Feishu Q&A failed with HTTP ${String(response.status)}`);
        }
        return (await response.json()) as FeishuQaAnswerPayload;
      },
    });

    registerFeishuInternalRoutes(backend.server, {
      internalToken,
      resolveAdapter: resolveFeishuAdapter,
      handleQaEvent: (event) => feishuQaHandler.handleMentionQuestion(event),
    });

    const providerGateway = createConnectGatewayService({
      keyring,
      storeClient: coreStore,
      providers: new Map([
        ['jira', JIRA_PROVIDER_ADAPTER],
        ['github', GITHUB_PROVIDER_ADAPTER],
      ]),
    });
    registerGithubOnboarding(backend.server, {
      gateway: providerGateway,
      store: coreStore,
      adapter: GITHUB_PROVIDER_ADAPTER,
      internalToken,
      ...(options.githubFetch ? { fetchFn: options.githubFetch } : {}),
    });
    registerJiraInternalRoutes(backend.server, {
      internalToken,
      executeWriteback: (req) => providerGateway.executeWriteback(req),
      reconcileRepository: (req) => providerGateway.reconcileRepository(req),
    });
  }

  const modelGatewayUrl = config.get('MODEL_GATEWAY_URL');

  return {
    backend,
    logger,
    port: Number(config.get('PORT') ?? DEFAULT_PORT),
    hostname: config.get('HOST') ?? DEFAULT_HOST,
    ...(modelGatewayUrl ? { modelGatewayUrl } : {}),
    ...(testAccountService ? { testAccountService } : {}),
    ...(externalCheckService ? { externalCheckService } : {}),
    stop: () => backend.stop(),
  };
}
