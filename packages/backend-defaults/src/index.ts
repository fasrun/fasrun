export { createInMemoryAuditService, createPostgresAuditService, verifyAuditRecords } from './audit.js';
export {
  authProviderRegistryRef,
  createAuthProviderRegistry,
  createDefaultAuthService,
  type AuthProviderRegistry,
} from './auth.js';
export { createBackend, type Backend, type CreateBackendOptions } from './backend.js';
export {
  nextDisplaySequence,
  nextProposalSequence,
  createDatabaseService,
  idCheck,
  ORG_SETTING_NAME,
  withOrg,
  type DatabaseTransaction,
  type OrgScopedDatabaseService,
} from './database.js';
export { createDataRefService, type CreateDataRefServiceOptions } from './data-ref.js';
export { createEventsService, type CreateEventsServiceOptions, type DefaultEventsService } from './events.js';
export { createLocalFileStorage } from './file-storage.js';
export {
  assertIfMatch,
  assertRoutesDeclarePermissions,
  computeEtag,
  installIdempotencyHook,
  installProblemErrorHandler,
  requirePlatformScope,
  installRouteAuthGuard,
  type RecordedRouteMetadata,
} from './http-protection.js';
export {
  DEFAULT_PLUGIN_ORDER,
  discoverPluginMigrations,
  MIGRATE_LOCK_KEY_1,
  MIGRATE_LOCK_KEY_2,
  NO_PENDING_MIGRATIONS_MESSAGE,
  runMigrations,
  type BaseDataDefinition,
  type BaseDataSyncReport,
  type MigrateResult,
  type MigrationScript,
  type PluginMigrateReport,
  type PluginMigrationSource,
  type RunMigrationsOptions,
} from './migrate.js';
export { runBackend } from './run.js';
export { createRootConfig, optionalDatabasePoolRef, rootDatabasePoolRef, wrapPino } from './services.js';
export {
  createSanitizedLogger,
  FORBIDDEN_LOG_RAW_FIELDS,
  type CreateSanitizedLoggerOptions,
  type SanitizedLogContext,
  type SanitizedLogger,
} from './telemetry-logger.js';
