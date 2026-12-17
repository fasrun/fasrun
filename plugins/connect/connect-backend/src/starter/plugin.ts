// Assembly only (tech plan 2.1): dual-host split preserving R-platform-004.S5 (SF-5 T007, D-7).
// - connectPlugin (default): mounted on fasrun-connect-svc with ZERO database dependency; holds FASRUN_CONNECT_MASTER_KEY locally.
// - connectStorePlugin (named): mounted on fasrun-core-svc; persists connect.* tables and opaque ciphertext envelopes only.
import { optionalDatabasePoolRef } from '@fasrun/backend-defaults';
import { coreServices, createBackendPlugin } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { IntegrationProvider } from '@fasrun/plugin-connect-common';
import {
  connectProviderExtensionPoint,
  externalCheckExtensionPoint,
  type ConnectProviderAdapter,
  type ExternalCheckAdapter,
} from '@fasrun/plugin-connect-node';
import {
  createConnectGatewayService,
  createHttpConnectStoreClient,
  registerConnectGatewayRoutes,
  type ConnectGatewayService,
} from '../application/connect-gateway-service.js';
import { parseMasterKeyring } from '../application/envelope-crypto.js';
import { getStatus } from '../application/status.js';

/** Edge-gateway connect plugin mounted on `fasrun-connect-svc` (STRICTLY NO `coreServices.database` dependency). */
export const connectPlugin = createBackendPlugin({
  pluginId: 'connect',
  register(env) {
    const providers = new Map<IntegrationProvider, ConnectProviderAdapter>();
    env.registerExtensionPoint(connectProviderExtensionPoint, {
      registerProvider(adapter) {
        if (providers.has(adapter.provider)) {
          throw new FasrunError(
            ErrorCodes.FEATURE_CONFLICT,
            `Connect provider adapter "${adapter.provider}" is already registered`,
            { provider: adapter.provider },
          );
        }
        providers.set(adapter.provider, adapter);
      },
    });

    const externalChecks = new Map<string, ExternalCheckAdapter>();
    env.registerExtensionPoint(externalCheckExtensionPoint, {
      registerExternalCheck(adapter) {
        if (externalChecks.has(adapter.key)) {
          throw new FasrunError(
            ErrorCodes.FEATURE_CONFLICT,
            `External check adapter "${adapter.key}" is already registered`,
            { adapterKey: adapter.key },
          );
        }
        externalChecks.set(adapter.key, adapter);
      },
    });

    env.registerInit({
      deps: {
        logger: coreServices.logger,
        router: coreServices.httpRouter,
        config: coreServices.rootConfig,
      },
      init({ logger, router, config }) {
        let gateway: ConnectGatewayService | undefined;
        const resolveGateway = (): ConnectGatewayService => {
          if (gateway) return gateway;
          const rawMasterKey = config.get('MASTER_KEY');
          if (!rawMasterKey) {
            throw new FasrunError(
              ErrorCodes.CONFIG_INVALID,
              'FASRUN_CONNECT_MASTER_KEY is required to manage external integration credentials',
              { problemCode: 'connect.master_key_missing' },
            );
          }
          const coreUrl = config.getRequired('CORE_URL');
          const internalToken = config.getRequired('INTERNAL_TOKEN');
          const keyring = parseMasterKeyring(rawMasterKey);
          const storeClient = createHttpConnectStoreClient({ coreUrl, internalToken });
          gateway = createConnectGatewayService({ keyring, storeClient, providers });
          return gateway;
        };

        router.use((app) => {
          app.get('/status', (_request, reply) => reply.send(getStatus()));
          registerConnectGatewayRoutes(app, resolveGateway);
          return Promise.resolve();
        });
        logger.info('connect gateway plugin initialised', {
          providers: [...providers.keys()],
          externalChecks: [...externalChecks.keys()],
        });
      },
    });
  },
});

/** Control-plane storage plugin mounted on `fasrun-core-svc`; never accesses master keys or plaintext credentials (D-7). */
export const connectStorePlugin = createBackendPlugin({
  pluginId: 'connect-store',
  register(env) {
    const externalChecks = new Map<string, ExternalCheckAdapter>();
    env.registerExtensionPoint(externalCheckExtensionPoint, {
      registerExternalCheck(adapter) {
        if (externalChecks.has(adapter.key)) {
          throw new FasrunError(
            ErrorCodes.FEATURE_CONFLICT,
            `External check adapter "${adapter.key}" is already registered`,
            { adapterKey: adapter.key },
          );
        }
        externalChecks.set(adapter.key, adapter);
      },
    });

    env.registerInit({
      deps: {
        logger: coreServices.logger,
        router: coreServices.httpRouter,
        pool: optionalDatabasePoolRef,
      },
      init({ logger, router, pool }) {
        router.use((app) => {
          app.get('/status', (_request, reply) =>
            reply.send({ plugin: 'connect-store', status: 'ok', databaseAttached: pool !== undefined }),
          );
          return Promise.resolve();
        });
        logger.info('connect store plugin initialised', { databaseAttached: pool !== undefined });
      },
    });
  },
});
