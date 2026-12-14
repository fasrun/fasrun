// FASRUN-CONNECT-SVC host (SF-1 D-5): no database; /readyz checks that fasrun-core-svc answers /healthz.
import type { BackendFeature } from '@fasrun/backend-plugin-api';
import { createBackend, createRootConfig, type Backend } from '@fasrun/backend-defaults';
import {
  createEphemeralTestAccountService,
  parseMasterKeyring,
  registerTestAccountInternalRoutes,
  type EphemeralTestAccountService,
} from '@fasrun/plugin-connect-backend';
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
  const testAccountService =
    options.testAccountService ??
    (rawMasterKey ? createEphemeralTestAccountService({ keyring: parseMasterKeyring(rawMasterKey) }) : undefined);
  if (internalToken && testAccountService) {
    registerTestAccountInternalRoutes(backend.server, {
      service: testAccountService,
      internalToken,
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
