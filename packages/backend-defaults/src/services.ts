// Default service factories: config, logger, database, HTTP router, auth, audit, fileStorage, dataRef, events (SF-1 D-4, SF-5 D-1).
// Remaining services (secrets, telemetry, outbound) stay unimplemented until their target milestones.
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  coreServices,
  createServiceFactory,
  createServiceRef,
  type HttpRouterService,
  type LogFields,
  type LoggerService,
  type RootConfigService,
  type ServiceFactory,
} from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { FastifyPluginAsync } from 'fastify';
import pg from 'pg';
import type { Logger } from 'pino';
import { createInMemoryAuditService, createPostgresAuditService } from './audit.js';
import { authProviderRegistryRef, createAuthProviderRegistry, createDefaultAuthService } from './auth.js';
import { createDatabaseService } from './database.js';
import { createDataRefService } from './data-ref.js';
import { createEventsService } from './events.js';
import { createLocalFileStorage } from './file-storage.js';

export function createRootConfig(
  component: string,
  env: Readonly<Record<string, string | undefined>>,
): RootConfigService {
  const segment = component.toUpperCase().replaceAll('-', '_');
  const prefix = `FASRUN_${segment}_`;
  const values = Object.fromEntries(
    Object.entries(env)
      .filter((entry): entry is [string, string] => entry[0].startsWith(prefix) && entry[1] !== undefined)
      .map(([key, value]) => [key.slice(prefix.length), value]),
  );
  return {
    component: segment,
    get: (name) => values[name],
    getRequired(name) {
      const value = values[name];
      if (!value) {
        throw new FasrunError(ErrorCodes.CONFIG_INVALID, `Missing configuration ${prefix}${name}`, {
          variable: `${prefix}${name}`,
        });
      }
      return value;
    },
    parse(schema) {
      try {
        return schema.parse(values);
      } catch (error) {
        throw new FasrunError(
          ErrorCodes.CONFIG_INVALID,
          `Invalid configuration for ${prefix}*`,
          { component: segment },
          {
            cause: error,
          },
        );
      }
    },
  };
}

/** Adapts pino to LoggerService (message first, structured fields second). */
export function wrapPino(logger: Logger): LoggerService {
  const write =
    (level: 'debug' | 'info' | 'warn' | 'error') =>
    (message: string, fields?: LogFields): void => {
      logger[level](fields ?? {}, message);
    };
  return {
    debug: write('debug'),
    info: write('info'),
    warn: write('warn'),
    error: write('error'),
    child: (fields) => wrapPino(logger.child(fields)),
  };
}

/** Optional connection pool: present when DATABASE_URL is configured, undefined on DB-less hosts like fasrun-connect-svc. */
export const optionalDatabasePoolRef = createServiceRef<pg.Pool | undefined>({
  id: 'defaults.optionalDatabasePool',
  scope: 'root',
});

/** One connection pool per backend; connections open on the first query. */
export const rootDatabasePoolRef = createServiceRef<pg.Pool>({ id: 'defaults.rootDatabasePool', scope: 'root' });

/** Routes collected per plugin, mounted by the backend once every plugin has initialised. */
export const httpRoutesRef = createServiceRef<{ pluginId: string; routes: FastifyPluginAsync[] }>({
  id: 'defaults.httpRoutes',
});

export function defaultServiceFactories(options: {
  rootConfig: RootConfigService;
  rootLogger: Logger;
}): ServiceFactory[] {
  return [
    createServiceFactory({ service: coreServices.rootConfig, deps: {}, factory: () => options.rootConfig }),
    createServiceFactory({ service: coreServices.rootLogger, deps: {}, factory: () => wrapPino(options.rootLogger) }),
    createServiceFactory({
      service: coreServices.logger,
      deps: { rootLogger: coreServices.rootLogger },
      factory: ({ rootLogger }, { pluginId }) => rootLogger.child({ plugin: pluginId }),
    }),
    createServiceFactory({
      service: optionalDatabasePoolRef,
      deps: { config: coreServices.rootConfig },
      factory: ({ config }) => {
        const url = config.get('DATABASE_URL');
        return url ? new pg.Pool({ connectionString: url }) : undefined;
      },
    }),
    createServiceFactory({
      service: rootDatabasePoolRef,
      deps: { config: coreServices.rootConfig, optionalPool: optionalDatabasePoolRef },
      factory: ({ config, optionalPool }) => {
        if (optionalPool) return optionalPool;
        return new pg.Pool({ connectionString: config.getRequired('DATABASE_URL') });
      },
    }),
    createServiceFactory({
      service: coreServices.database,
      deps: { pool: rootDatabasePoolRef },
      factory: ({ pool }, { pluginId = '' }) => createDatabaseService(pool, pluginId.replaceAll('-', '_')),
    }),
    createServiceFactory({
      service: httpRoutesRef,
      deps: {},
      factory: (_deps, { pluginId = '' }) => ({ pluginId, routes: [] }),
    }),
    createServiceFactory({
      service: coreServices.httpRouter,
      deps: { collected: httpRoutesRef },
      factory: ({ collected }): HttpRouterService => ({ use: (routes) => void collected.routes.push(routes) }),
    }),
    createServiceFactory({
      service: authProviderRegistryRef,
      deps: {},
      factory: () => createAuthProviderRegistry(),
    }),
    createServiceFactory({
      service: coreServices.auth,
      deps: { registry: authProviderRegistryRef },
      factory: ({ registry }) => createDefaultAuthService(registry),
    }),
    createServiceFactory({
      service: coreServices.audit,
      deps: { pool: optionalDatabasePoolRef },
      factory: ({ pool }) => (pool ? createPostgresAuditService(pool) : createInMemoryAuditService()),
    }),
    createServiceFactory({
      service: coreServices.fileStorage,
      deps: { config: coreServices.rootConfig },
      factory: ({ config }) => {
        const dir = config.get('STORAGE_DIR') ?? join(tmpdir(), 'fasrun-storage', config.component.toLowerCase());
        return createLocalFileStorage(dir);
      },
    }),
    createServiceFactory({
      service: coreServices.dataRef,
      deps: { fileStorage: coreServices.fileStorage, audit: coreServices.audit },
      factory: ({ fileStorage, audit }) => createDataRefService({ fileStorage, audit }),
    }),
    createServiceFactory({
      service: coreServices.events,
      deps: {},
      factory: () => createEventsService(),
    }),
  ] as ServiceFactory[];
}
