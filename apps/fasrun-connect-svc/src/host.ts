// FASRUN-CONNECT-SVC host (SF-1 D-5): no database; /readyz checks that fasrun-core-svc answers /healthz.
import type { BackendFeature } from '@fasrun/backend-plugin-api';
import { createBackend, createRootConfig, type Backend } from '@fasrun/backend-defaults';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  createConnectGatewayService,
  createEphemeralTestAccountService,
  createHttpConnectStoreClient,
  decryptSecretEnvelope,
  parseMasterKeyring,
  registerTestAccountInternalRoutes,
  type EphemeralTestAccountService,
} from '@fasrun/plugin-connect-backend';
import { createFeishuConnectAdapter, registerFeishuInternalRoutes } from '@fasrun/plugin-connect-backend-module-feishu';
import { JIRA_PROVIDER_ADAPTER, registerJiraInternalRoutes } from '@fasrun/plugin-connect-backend-module-jira';
import { pino, type Logger } from 'pino';
import { registerHostRoutes } from './http.js';
import { plugins as defaultPlugins } from './plugins.js';

export const COMPONENT = 'connect';
/** Loopback by default; container images and the Helm chart set 0.0.0.0 (SF-1 T018, T019). */
export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_PORT = 7011;

export interface ConnectHostOptions {
  env?: Readonly<Record<string, string | undefined>>;
  logger?: Logger;
  plugins?: readonly BackendFeature[];
  testAccountService?: EphemeralTestAccountService;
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
  if (internalToken && keyring) {
    const coreStore = createHttpConnectStoreClient({
      coreUrl: config.getRequired('CORE_URL'),
      internalToken,
    });
    registerFeishuInternalRoutes(backend.server, {
      internalToken,
      resolveAdapter: async (orgId, integrationId) => {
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
      },
    });

    const jiraGateway = createConnectGatewayService({
      keyring,
      storeClient: coreStore,
      providers: new Map([['jira', JIRA_PROVIDER_ADAPTER]]),
    });
    registerJiraInternalRoutes(backend.server, {
      internalToken,
      executeWriteback: (req) => jiraGateway.executeWriteback(req),
      reconcileRepository: (req) => jiraGateway.reconcileRepository(req),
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
    stop: () => backend.stop(),
  };
}
