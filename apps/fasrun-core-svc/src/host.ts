// FASRUN-CORE-SVC host (SF-1 D-5, SF-6 D-2): the only backend host with a database; /readyz runs `select 1`; hosts optional mTLS gRPC server for FASRUN-NODE-SVC.
import { AsyncLocalStorage } from 'node:async_hooks';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  coreServices,
  createServiceFactory,
  type AuthenticatedPrincipal,
  type AuthService,
  type BackendFeature,
  type DataRefService,
  type EventsService,
} from '@fasrun/backend-plugin-api';
import {
  createBackend,
  createDatabaseService,
  createDataRefService,
  createEventsService,
  createLocalFileStorage,
  createPostgresAuditService,
  createRootConfig,
  type Backend,
} from '@fasrun/backend-defaults';
import {
  createConnectInboxRepository,
  createConnectRepoSearchProvider,
  createConnectStoreRepository,
  createConnectWritebackRepository,
  createMcpClientRegistryService,
  createMcpClientRepository,
  createModelCallRepository,
  registerConnectAdminRoutes,
  registerConnectStoreInternalRoutes,
} from '@fasrun/plugin-connect-backend';
import type { McpClientRegistryService } from '@fasrun/plugin-connect-node';
import {
  createEntryEventStreamHub,
  createEntrySearchRepository,
  createEntryTodoNotificationRepository,
  createTodoNotificationService,
  createUnifiedSearchService,
  registerEntrySearchRoutes,
  registerEntryTodoNotificationRoutes,
  type EntryEventStreamHub,
  type ExternalChannelSyncAdapter,
  type OutboxChannelDeliveryAdapter,
  type SearchAuthzCheckFn,
  type SearchProvider,
  type TodoNotificationService,
  type UnifiedSearchService,
} from '@fasrun/plugin-entry-backend';
import {
  createEnvironmentRepository,
  createExecutionScheduler,
  createNodeGrpcServer,
  createNodeRegistryService,
  createSchedulerRepository,
  DEFAULT_CONCURRENCY_LIMITS,
  resolveNodeVersionPolicy,
  type EnvironmentRepository,
  type ExecutionSchedulerService,
  type NodeGrpcServer,
  type NodeGrpcServerOptions,
  type NodeGrpcServerTlsConfig,
} from '@fasrun/plugin-environment-backend';
import {
  createGovernanceAuditQueryService,
  createGovernanceBudgetService,
  createGovernanceRepository,
  createSecurityPolicyService,
  registerGovernanceRoutes,
  type GovernanceCostSourceFn,
} from '@fasrun/plugin-governance-backend';
import type {
  BudgetEvaluator,
  GovernanceAuditQueryService,
  SecurityPolicyEvaluator,
} from '@fasrun/plugin-governance-node';
import {
  createAboutService,
  createAuthorizationRepository,
  createAuthorizationService,
  createAuthzService,
  createDeviceAuthService,
  createDirectorySyncService,
  createIdentityDirectoryRepository,
  createIdentityMemberSearchProvider,
  createMemberOffboardingService,
  createPersonalSettingsRepository,
  createPersonalSettingsService,
  createPlatformAdminRepository,
  createPlatformAdminService,
  createRbacRepository,
  createScopeService,
  createServiceAccountRepository,
  createServiceAccountService,
  installScopeAwareAuthGuard,
  PAT_TOKEN_PREFIX,
  registerAboutRoute,
  registerDeviceAuthRoutes,
  registerIdentityAdminRoutes,
  registerOAuthWellKnownRoute,
  registerPersonalAndPlatformRoutes,
  registerScopesRoute,
  type AboutService,
  type DeviceAuthService,
  type DirectorySyncService,
  type MemberOffboardingService,
  type OffboardingSessionRevocationHook,
  type PersonalSettingsService,
  type PlatformAdminService,
  type ScopeService,
  type ServiceAccountService,
} from '@fasrun/plugin-identity-backend';
import {
  createKnowledgeGovernanceService,
  createKnowledgeRepository,
  registerKnowledgeRoutes,
  type KnowledgeGovernanceService,
} from '@fasrun/plugin-knowledge-backend';
import type { KnowledgeAutonomyLevel } from '@fasrun/plugin-knowledge-common';
import {
  createDriftFindingRepository,
  createSpecDriftDetectionService,
  registerSpecRoutes,
  type PeriodicDriftAuditRunner,
  type ResolveRepoSpecSnapshotFn,
} from '@fasrun/plugin-spec-backend';
import type { SpecDriftDetectionService } from '@fasrun/plugin-spec-node';
import {
  createOrchestrationRepository,
  createScheduleRuleService,
  createTeamOrchestrationService,
  registerOrchestrationRoutes,
  type OrchestrationRepository,
  type ScheduleRuleService,
  type TeamOrchestrationService,
} from '@fasrun/plugin-orchestration-backend';
import { TelemetryEnvelopeSchema, type TelemetryEnvelope } from '@fasrun/plugin-insight-common';
import {
  attachProductEventSubscriber,
  createInsightQueryService,
  createJaegerV3HttpAdapter,
  createPostgresInsightTelemetryStore,
  createProductTelemetryRepository,
  createProductTelemetryService,
  createUsageInsightRepository,
  createUsageInsightService,
  registerInsightRoutes,
  type InsightQueryService,
  type PostgresInsightTelemetryStore,
  type ProductTelemetryService,
  type TelemetryHttpTransport,
  type UsageInsightService,
} from '@fasrun/plugin-insight-backend';
import {
  createFasrunTelemetryRecorder,
  type FasrunTelemetryRecorder,
  type TelemetrySink,
} from '@fasrun/plugin-insight-node';
import pg from 'pg';
import { pino, type Logger } from 'pino';
import { registerHostRoutes, withTimeout } from './http.js';
import { plugins as defaultPlugins } from './plugins.js';

export const COMPONENT = 'core';
/** Loopback by default; container images and the Helm chart set 0.0.0.0 (SF-1 T018, T019). */
export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_PORT = 7010;
export const DEFAULT_GRPC_PORT = 7015;

export interface CoreHostNodeGrpcConfig {
  readonly host?: string;
  readonly port?: number;
  readonly tls: NodeGrpcServerTlsConfig;
  readonly heartbeatTimeoutMs?: number;
  readonly heartbeatScanIntervalMs?: number;
  readonly maxInfraRetries?: number;
  readonly clock?: () => Date;
  readonly onFrameReceived?: NodeGrpcServerOptions['onFrameReceived'];
  readonly onNodeConnected?: NodeGrpcServerOptions['onNodeConnected'];
  readonly onNodeDisconnected?: NodeGrpcServerOptions['onNodeDisconnected'];
  readonly onInfraRetryScheduled?: NodeGrpcServerOptions['onInfraRetryScheduled'];
}

export interface CoreHostOptions {
  env?: Readonly<Record<string, string | undefined>>;
  logger?: Logger;
  plugins?: readonly BackendFeature[];
  connectDataRef?: DataRefService;
  connectEvents?: EventsService;
  nodeGrpc?: CoreHostNodeGrpcConfig;
  auth?: AuthService;
  listCandidateOrgIds?: () => Promise<readonly string[]> | readonly string[];
  entryChannelSync?: ExternalChannelSyncAdapter;
  entryOutboxDelivery?: OutboxChannelDeliveryAdapter;
  entryClock?: () => Date;
  searchProviders?: readonly SearchProvider[];
  searchAuthzCheck?: SearchAuthzCheckFn;
  governanceCostSource?: GovernanceCostSourceFn;
  onMemberOffboardingSessionRevoke?: OffboardingSessionRevocationHook;
  specPeriodicAuditRunner?: PeriodicDriftAuditRunner;
  resolveRepoSpecSnapshot?: ResolveRepoSpecSnapshotFn;
  resolveOrgMaxAutonomyLevel?: (orgId: string) => Promise<KnowledgeAutonomyLevel>;
  telemetrySinks?: readonly TelemetrySink[];
  productTelemetryTransport?: TelemetryHttpTransport;
  productTelemetryHmacSecret?: string;
  productTelemetryDeploymentMode?: 'self_hosted' | 'fasrun_team';
  productTelemetryDefaultAgreementRef?: string;
  onNodeTelemetryReceived?: (event: {
    readonly orgId: string;
    readonly nodeId: string;
    readonly spoolSeq: number;
    readonly envelope: TelemetryEnvelope;
  }) => void | Promise<void>;
}

export interface CoreHost {
  readonly backend: Backend;
  readonly logger: Logger;
  readonly port: number;
  /** Listen address from FASRUN_CORE_HOST. */
  readonly hostname: string;
  readonly connectDataRef?: DataRefService;
  readonly connectEvents?: EventsService;
  readonly nodeGrpcServer?: NodeGrpcServer;
  readonly environmentRepository: EnvironmentRepository;
  readonly executionScheduler: ExecutionSchedulerService;
  readonly deviceAuthService: DeviceAuthService;
  readonly scopeService: ScopeService;
  readonly aboutService: AboutService;
  readonly serviceAccountService: ServiceAccountService;
  readonly memberOffboardingService: MemberOffboardingService;
  readonly directorySyncService: DirectorySyncService;
  readonly personalSettingsService: PersonalSettingsService;
  readonly platformAdminService: PlatformAdminService;
  readonly orchestrationRepository: OrchestrationRepository;
  readonly teamOrchestrationService: TeamOrchestrationService;
  readonly scheduleRuleService: ScheduleRuleService;
  readonly todoNotificationService: TodoNotificationService;
  readonly entryEventStreamHub: EntryEventStreamHub;
  readonly unifiedSearchService: UnifiedSearchService;
  readonly telemetryRecorder: FasrunTelemetryRecorder;
  readonly insightTelemetryStore: PostgresInsightTelemetryStore;
  readonly insightQueryService: InsightQueryService;
  readonly usageInsightService: UsageInsightService;
  readonly productTelemetryService: ProductTelemetryService;
  readonly governanceBudgetService: BudgetEvaluator;
  readonly securityPolicyService: SecurityPolicyEvaluator;
  readonly governanceAuditQueryService: GovernanceAuditQueryService;
  readonly mcpClientRegistryService: McpClientRegistryService;
  readonly specDriftDetectionService: SpecDriftDetectionService;
  readonly knowledgeService: KnowledgeGovernanceService;
  stop(): Promise<void>;
}

function readPemOrFile(inlinePem: string | undefined, filePath: string | undefined): Buffer | undefined {
  if (inlinePem && inlinePem.trim().length > 0) return Buffer.from(inlinePem, 'utf8');
  if (filePath && filePath.trim().length > 0) return readFileSync(filePath);
  return undefined;
}

function resolveNodeGrpcFromEnv(config: ReturnType<typeof createRootConfig>): CoreHostNodeGrpcConfig | undefined {
  const caCertPem = readPemOrFile(config.get('GRPC_CA_CERT'), config.get('GRPC_CA_CERT_PATH'));
  const serverCertPem = readPemOrFile(config.get('GRPC_SERVER_CERT'), config.get('GRPC_CERT_PATH'));
  const serverKeyPem = readPemOrFile(config.get('GRPC_SERVER_KEY'), config.get('GRPC_KEY_PATH'));
  if (!caCertPem || !serverCertPem || !serverKeyPem) return undefined;
  return {
    host: config.get('GRPC_HOST') ?? config.get('HOST') ?? DEFAULT_HOST,
    port: Number(config.get('GRPC_PORT') ?? DEFAULT_GRPC_PORT),
    tls: {
      caCertPem,
      serverCertPem,
      serverKeyPem,
    },
  };
}

export function createCoreHost(options: CoreHostOptions = {}): CoreHost {
  const env = options.env ?? process.env;
  const logger = options.logger ?? pino({ base: { component: 'fasrun-core-svc' } });
  const config = createRootConfig(COMPONENT, env);
  const pool = new pg.Pool({
    connectionString: config.getRequired('DATABASE_URL'),
    connectionTimeoutMillis: 2000,
    max: 4,
  });
  // A failed idle connection must not crash the process; readiness reports it instead.
  pool.on('error', (error) => logger.warn({ err: error }, 'database connection error'));
  const scopedPrincipalStore = new AsyncLocalStorage<{ principal?: AuthenticatedPrincipal }>();
  const hostPersonalSettingsRef: { current?: PersonalSettingsService } = {};
  const wrappedHostAuth: AuthService | undefined = options.auth
    ? {
        authenticate: async (credential, authOpts) => {
          if (hostPersonalSettingsRef.current?.isSessionRevoked(credential)) {
            throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Session has been logged out and revoked', {
              problemCode: 'identity.session_revoked',
            });
          }
          if (credential.startsWith(PAT_TOKEN_PREFIX) && hostPersonalSettingsRef.current) {
            const verified = await hostPersonalSettingsRef.current.verifyPat(credential);
            return {
              principalId: verified.memberId,
              memberId: verified.memberId,
              orgId: verified.orgId,
              kind: 'member',
              scopes: verified.scopes,
            };
          }
          return options.auth!.authenticate(credential, authOpts);
        },
        ...(options.auth.authorize
          ? {
              authorize: async (input) => {
                if (
                  input.principal.kind === 'member' &&
                  input.permission !== 'authenticated' &&
                  Array.isArray(input.principal.scopes) &&
                  input.principal.scopes.length > 0 &&
                  !input.principal.scopes.includes(input.permission)
                ) {
                  return {
                    allowed: false,
                    matchedRule: 'identity.pat_scope_denied',
                    reason: `Personal access token lacks required scope "${input.permission}"`,
                  };
                }
                return options.auth!.authorize!(input);
              },
            }
          : {}),
      }
    : undefined;
  const backendServices = wrappedHostAuth
    ? [
        createServiceFactory({
          service: coreServices.auth,
          deps: {},
          factory: (): AuthService => ({
            authenticate: (credential, authOpts) => {
              const scoped = scopedPrincipalStore.getStore()?.principal;
              if (scoped) return Promise.resolve(scoped);
              return wrappedHostAuth.authenticate(credential, authOpts);
            },
            ...(wrappedHostAuth.authorize ? { authorize: (input) => wrappedHostAuth.authorize!(input) } : {}),
          }),
        }),
      ]
    : undefined;
  const assembled = createBackend({
    component: COMPONENT,
    env,
    logger,
    ...(backendServices ? { services: backendServices } : {}),
  });
  if (options.auth) {
    assembled.server.addHook('onRequest', (_request, _reply, done) => {
      scopedPrincipalStore.run({}, done);
    });
  }
  for (const plugin of options.plugins ?? defaultPlugins) assembled.add(plugin);
  registerHostRoutes(assembled.server, logger, {
    ready: async () => {
      await withTimeout(pool.query('select 1'), 2000, 'database check');
    },
  });
  registerOAuthWellKnownRoute(assembled.server, config);

  const audit = createPostgresAuditService(pool);
  const internalToken = config.get('INTERNAL_TOKEN');
  const connectDb = createDatabaseService(pool, 'connect');
  const connectRepo = createConnectStoreRepository(connectDb);
  const writebackRepo = createConnectWritebackRepository(connectDb);
  const mcpClientRepo = createMcpClientRepository(connectDb);
  const mcpClientRegistryService = createMcpClientRegistryService({
    mcpClientRepository: mcpClientRepo,
    storeRepository: connectRepo,
    listReconciliationCursors: (orgId) => writebackRepo.listReconciliationCursors(orgId),
    audit,
  });
  registerConnectAdminRoutes(assembled.server, {
    prefix: '/api/connect/v1',
    mcpClientRegistryService,
  });
  const modelCallRepo = createModelCallRepository(connectDb);
  let connectDataRef: DataRefService | undefined;
  let connectEvents: EventsService | undefined;
  if (internalToken) {
    const inboxRepo = createConnectInboxRepository(connectDb);
    const storageDir = config.get('STORAGE_DIR') ?? join(tmpdir(), 'fasrun-core-storage');
    connectDataRef =
      options.connectDataRef ?? createDataRefService({ fileStorage: createLocalFileStorage(storageDir), audit });
    connectEvents = options.connectEvents ?? createEventsService();
    registerConnectStoreInternalRoutes(assembled.server, {
      repository: connectRepo,
      inboxRepository: inboxRepo,
      writebackRepository: writebackRepo,
      modelCallRepository: modelCallRepo,
      dataRef: connectDataRef,
      events: connectEvents,
      audit,
      internalToken,
    });
  }

  const envDb = createDatabaseService(pool, 'environment');
  const environmentRepository = createEnvironmentRepository(envDb);
  const versionPolicy = resolveNodeVersionPolicy(config);
  const nodeRegistryService = createNodeRegistryService({
    repository: environmentRepository,
    audit,
    versionPolicy,
  });
  const orchestrationDb = createDatabaseService(pool, 'orchestration');
  const orchestrationRepository = createOrchestrationRepository(orchestrationDb);

  const identityDb = createDatabaseService(pool, 'identity');
  const identityDirectoryRepo = createIdentityDirectoryRepository(identityDb);
  const rbacRepo = createRbacRepository(identityDb);
  const identityAuthorizationRepo = createAuthorizationRepository(identityDb);
  const identityAuthorizationService = createAuthorizationService({
    repository: identityAuthorizationRepo,
    audit,
  });
  const identityAuthzService = createAuthzService({
    repository: rbacRepo,
    authorizationRepository: identityAuthorizationRepo,
    audit,
  });
  const deviceTokenSecret = config.get('DEVICE_TOKEN_SECRET');
  const oidcIssuer = config.get('OIDC_ISSUER');
  const oidcAudience = config.get('OIDC_AUDIENCE');
  const deviceAuthService = createDeviceAuthService({
    audit,
    verifyRegisteredClient: async ({ orgId, clientId }) => {
      const verdict = await mcpClientRegistryService.verifyActiveClient(orgId, clientId);
      return verdict.allowed
        ? { allowed: true, clientName: verdict.client.name }
        : { allowed: false, reason: verdict.reason };
    },
    ...(deviceTokenSecret ? { signingSecret: deviceTokenSecret } : {}),
    ...(oidcIssuer ? { issuer: oidcIssuer } : {}),
    ...(oidcAudience ? { defaultAudience: oidcAudience } : {}),
  });
  const scopeService = createScopeService({
    directoryRepository: identityDirectoryRepo,
    rbacRepository: rbacRepo,
    audit,
    ...(options.listCandidateOrgIds ? { listCandidateOrgIds: options.listCandidateOrgIds } : {}),
  });
  const productVersion = config.get('PRODUCT_VERSION');
  const sourceRef = config.get('SOURCE_REF');
  const aboutService = createAboutService({
    ...(productVersion ? { productVersion } : {}),
    ...(sourceRef ? { sourceRef } : {}),
    nodeVersionPolicy: versionPolicy,
    listMemberNodes: async (orgId, memberId) => {
      const nodes = await environmentRepository.listNodes(orgId);
      return nodes
        .filter((node) => node.ownerMemberId === memberId)
        .map((node) => ({
          id: node.id,
          name: node.name,
          status: node.status,
          version: node.nodeVersion,
        }));
    },
  });
  if (wrappedHostAuth) {
    installScopeAwareAuthGuard(assembled.server, {
      auth: wrappedHostAuth,
      scopeService,
      onPrincipalResolved: (principal) => {
        const box = scopedPrincipalStore.getStore();
        if (box) box.principal = principal;
      },
    });
  }
  registerDeviceAuthRoutes(assembled.server, deviceAuthService, { prefix: '/api/identity/v1' });
  registerScopesRoute(assembled.server, scopeService, { prefix: '/api/identity/v1' });
  registerAboutRoute(assembled.server, aboutService, { prefix: '/api/identity/v1' });

  const entryDb = createDatabaseService(pool, 'entry');
  const entryEventStreamHub = createEntryEventStreamHub();
  const todoNotificationService = createTodoNotificationService({
    repository: createEntryTodoNotificationRepository(entryDb),
    audit,
    eventHub: entryEventStreamHub,
    ...(options.entryChannelSync ? { channelSync: options.entryChannelSync } : {}),
    ...(options.entryOutboxDelivery ? { outboxDelivery: options.entryOutboxDelivery } : {}),
    ...(options.entryClock ? { clock: options.entryClock } : {}),
  });
  registerEntryTodoNotificationRoutes(assembled.server, {
    prefix: '/api/entry/v1',
    todoNotificationService,
    eventHub: entryEventStreamHub,
    resolveActorName: async (orgId, memberId) => {
      const m = await identityDirectoryRepo.getMemberById(orgId, memberId);
      return m?.name;
    },
  });

  const entrySearchRepo = createEntrySearchRepository(entryDb);
  const defaultSearchAuthzCheck: SearchAuthzCheckFn = async (checkInput) => {
    const decision = await identityAuthzService.check({
      orgId: checkInput.orgId,
      principalId: checkInput.principalId,
      principalKind: 'member',
      permission: checkInput.permission,
      ...(checkInput.teamId ? { teamId: checkInput.teamId } : {}),
      resource: {
        entityType: checkInput.entityType,
        entityId: checkInput.entityId,
        ...(checkInput.teamId ? { teamId: checkInput.teamId } : {}),
      },
      requestId: `search:${checkInput.entityType}:${checkInput.entityId}`,
    });
    return decision.allowed;
  };
  const unifiedSearchService = createUnifiedSearchService({
    repository: entrySearchRepo,
    authzCheck: options.searchAuthzCheck ?? defaultSearchAuthzCheck,
    providers: [
      createIdentityMemberSearchProvider({ listMembers: (orgId) => identityDirectoryRepo.listMembers(orgId) }),
      createConnectRepoSearchProvider({ listIntegrations: (orgId) => connectRepo.listIntegrations(orgId) }),
      ...(options.searchProviders ?? []),
    ],
  });
  registerEntrySearchRoutes(assembled.server, {
    prefix: '/api/entry/v1',
    searchService: unifiedSearchService,
  });

  const governanceDb = createDatabaseService(pool, 'governance');
  const governanceRepo = createGovernanceRepository(governanceDb);
  const defaultGovernanceCostSource: GovernanceCostSourceFn = async (orgId) => {
    const records = await modelCallRepo.listRecords(orgId);
    return records.map((rec) => ({
      workId: rec.workId,
      executionId: rec.executionRunId,
      callMode: rec.callMode,
      costUsd: rec.callMode === 'personal_subscription' ? 0 : rec.estimatedCostCents / 100,
      tokens: rec.promptTokens + rec.completionTokens,
    }));
  };
  const governanceBudgetService = createGovernanceBudgetService({
    repository: governanceRepo,
    audit,
    costSource: options.governanceCostSource ?? defaultGovernanceCostSource,
    onBudgetReleaseRequested: async (event) => {
      if (!event.teamId) return;
      const members = await identityDirectoryRepo.listMembers(event.orgId);
      const approverIds: string[] = [];
      for (const m of members) {
        const assignments = await rbacRepo.listActiveRoleAssignments(event.orgId, m.id);
        if (assignments.some((a) => a.roleCode === 'team_lead' || a.roleCode === 'budget_admin')) {
          approverIds.push(m.id);
        }
      }
      if (approverIds.length === 0) return;
      await todoNotificationService.createTodo({
        orgId: event.orgId,
        workId: event.release.workId,
        gateId: event.release.id,
        teamId: event.teamId,
        kind: 'release_approval',
        title: `超预算放行审批：${event.policy.scopeType} 预算达强制上限`,
        assigneeMemberIds: approverIds,
        decisionCard: {
          blockingReason: event.release.reason ?? '执行预计消耗超出强制上限且未启用降级',
          options: [
            { id: 'approve_release', label: '批准本次超预算放行', value: 'approved', recommended: false },
            { id: 'reject_release', label: '拒绝放行并终止执行', value: 'rejected', recommended: true },
          ],
          recommendedOptionId: 'reject_release',
          allowFreeTextAnswer: true,
        },
        actorId: 'system:governance',
        requestId: `budget-release:${event.release.id}`,
      });
    },
  });
  const securityPolicyService = createSecurityPolicyService({
    repository: governanceRepo,
    audit,
  });
  const governanceAuditQueryService = createGovernanceAuditQueryService({
    repository: governanceRepo,
    audit,
  });
  registerGovernanceRoutes(assembled.server, {
    prefix: '/api/governance/v1',
    budgetService: governanceBudgetService,
    securityPolicyService,
    auditQueryService: governanceAuditQueryService,
    isPlatformAuditor: async ({ orgId, principalId }) => {
      const assignments = await rbacRepo.listActiveRoleAssignments(orgId, principalId);
      return assignments.some((a) => a.roleCode === 'platform_auditor');
    },
  });

  const insightDb = createDatabaseService(pool, 'insight');
  const insightTelemetryStore = createPostgresInsightTelemetryStore(insightDb);
  const telemetrySinks: TelemetrySink[] = [insightTelemetryStore, ...(options.telemetrySinks ?? [])];
  const telemetryRecorder = createFasrunTelemetryRecorder({
    tracerName: 'fasrun-core-svc',
    meterName: 'fasrun-core-svc',
    sinks: telemetrySinks,
  });

  const jaegerQueryUrl = config.get('JAEGER_QUERY_URL');
  const victoriaLogsUrl = config.get('VICTORIA_LOGS_URL');
  const jaegerAdapter = jaegerQueryUrl
    ? createJaegerV3HttpAdapter({
        jaegerQueryUrl,
        ...(victoriaLogsUrl ? { victoriaLogsUrl } : {}),
      })
    : undefined;

  const insightQueryService = createInsightQueryService({
    store: insightTelemetryStore,
    ...(jaegerAdapter ? { jaegerAdapter } : {}),
    listAuditEventsForTrace: async ({ orgId, workId, executionId, traceId }) => {
      const records = audit.list ? await audit.list(orgId, 500) : [];
      return records
        .filter((rec) => {
          const d = rec.details;
          if (traceId && d['traceId'] === traceId) return true;
          if (executionId && (d['executionId'] === executionId || d['runId'] === executionId)) return true;
          if (workId && d['workId'] === workId) return true;
          return false;
        })
        .map((rec) => ({
          id: rec.id,
          action: rec.action,
          actorId: rec.actorId,
          requestId: rec.requestId,
          createdAt: rec.createdAt,
          payload: rec.details,
        }));
    },
  });

  const usageInsightRepo = createUsageInsightRepository(insightDb);
  const usageInsightService = createUsageInsightService({
    repository: usageInsightRepo,
    audit,
  });
  const productTelemetryRepo = createProductTelemetryRepository(insightDb);
  const hostPlatformAdminRef: { current?: PlatformAdminService } = {};
  const envTelemetryMode = config.get('FASRUN_TELEMETRY_DEPLOYMENT_MODE');
  const telemetryDeploymentMode =
    options.productTelemetryDeploymentMode ?? (envTelemetryMode === 'fasrun_team' ? 'fasrun_team' : 'self_hosted');
  const envTelemetrySecret = config.get('FASRUN_TELEMETRY_HMAC_SECRET');
  const envTelemetryAgreement = config.get('FASRUN_TELEMETRY_DATA_AGREEMENT_REF');
  const resolvedTelemetrySecret = options.productTelemetryHmacSecret ?? envTelemetrySecret;
  const resolvedTelemetryAgreement = options.productTelemetryDefaultAgreementRef ?? envTelemetryAgreement;
  const productTelemetryService = createProductTelemetryService({
    repository: productTelemetryRepo,
    audit,
    deploymentMode: telemetryDeploymentMode,
    ...(resolvedTelemetrySecret ? { hmacSecret: resolvedTelemetrySecret } : {}),
    ...(resolvedTelemetryAgreement ? { defaultDataAgreementRef: resolvedTelemetryAgreement } : {}),
    ...(options.productTelemetryTransport ? { transport: options.productTelemetryTransport } : {}),
    listActiveOrgIds: async () => {
      if (options.listCandidateOrgIds) {
        return options.listCandidateOrgIds();
      }
      if (hostPlatformAdminRef.current) {
        const orgs = await hostPlatformAdminRef.current.listOrganizations();
        return orgs.map((o) => o.orgId);
      }
      return [];
    },
  });
  if (options.connectEvents) {
    attachProductEventSubscriber(options.connectEvents, productTelemetryService);
  }

  registerInsightRoutes(assembled.server, {
    prefix: '/api/insight/v1',
    insightQueryService,
    usageInsightService,
    productTelemetryService,
    resolveAllowedTeamIds: async ({ orgId, principalId }) => {
      const assignments = await rbacRepo.listActiveRoleAssignments(orgId, principalId);
      const hasOrgWideObserve = assignments.some(
        (a) =>
          (a.scopeType === 'organization' || a.scopeType === 'platform') &&
          (a.roleCode === 'org_admin' || a.roleCode === 'operator' || a.roleCode === 'platform_auditor'),
      );
      if (hasOrgWideObserve) return undefined;

      const teamIds = new Set<string>();
      for (const a of assignments) {
        if (a.scopeType === 'team') teamIds.add(a.scopeRefId);
      }
      const memberTeams = await identityDirectoryRepo.listTeamsForMember(orgId, principalId);
      for (const t of memberTeams) teamIds.add(t.id);
      return [...teamIds];
    },
    resolveUsageScope: async ({ orgId, principalId }) => {
      const assignments = await rbacRepo.listActiveRoleAssignments(orgId, principalId);
      const hasOrgAdmin = assignments.some((a) => a.scopeType === 'organization' && a.roleCode === 'org_admin');
      if (hasOrgAdmin) {
        return { mode: 'organization', isOrgAdmin: true };
      }
      const hasTenantUsageRole = assignments.some(
        (a) => a.roleCode === 'team_lead' || a.roleCode === 'member' || a.roleCode === 'viewer',
      );
      if (hasTenantUsageRole) {
        const teamIds = new Set<string>();
        for (const a of assignments) {
          if (a.scopeType === 'team') teamIds.add(a.scopeRefId);
        }
        const memberTeams = await identityDirectoryRepo.listTeamsForMember(orgId, principalId);
        for (const t of memberTeams) teamIds.add(t.id);
        return { mode: 'team', allowedTeamIds: [...teamIds], isOrgAdmin: false };
      }
      return { mode: 'forbidden', isOrgAdmin: false, isPurePlatformAdmin: true };
    },
  });

  const nodeGrpcCfg = options.nodeGrpc ?? resolveNodeGrpcFromEnv(config);
  let nodeGrpcServer: NodeGrpcServer | undefined;
  if (nodeGrpcCfg) {
    const registry = createNodeRegistryService({
      repository: environmentRepository,
      audit,
      versionPolicy,
      ...(nodeGrpcCfg.clock ? { clock: nodeGrpcCfg.clock } : {}),
    });
    nodeGrpcServer = createNodeGrpcServer({
      host: nodeGrpcCfg.host ?? DEFAULT_HOST,
      port: nodeGrpcCfg.port ?? DEFAULT_GRPC_PORT,
      tls: nodeGrpcCfg.tls,
      repository: environmentRepository,
      registry,
      audit,
      ...(nodeGrpcCfg.heartbeatTimeoutMs !== undefined ? { heartbeatTimeoutMs: nodeGrpcCfg.heartbeatTimeoutMs } : {}),
      ...(nodeGrpcCfg.heartbeatScanIntervalMs !== undefined
        ? { heartbeatScanIntervalMs: nodeGrpcCfg.heartbeatScanIntervalMs }
        : {}),
      ...(nodeGrpcCfg.maxInfraRetries !== undefined ? { maxInfraRetries: nodeGrpcCfg.maxInfraRetries } : {}),
      ...(nodeGrpcCfg.clock ? { clock: nodeGrpcCfg.clock } : {}),
      onFrameReceived: async (event) => {
        if (event.frame.kind === 'telemetry') {
          const parsed = TelemetryEnvelopeSchema.safeParse(event.frame.payload['envelope']);
          if (parsed.success) {
            const spoolSeq =
              typeof event.frame.payload['spoolSeq'] === 'number' ? event.frame.payload['spoolSeq'] : event.frame.seq;
            for (const sink of telemetrySinks) {
              await sink.emit(parsed.data);
            }
            await options.onNodeTelemetryReceived?.({
              orgId: event.orgId,
              nodeId: event.nodeId,
              spoolSeq,
              envelope: parsed.data,
            });
          }
        }
        await nodeGrpcCfg.onFrameReceived?.(event);
      },
      ...(nodeGrpcCfg.onNodeConnected ? { onNodeConnected: nodeGrpcCfg.onNodeConnected } : {}),
      ...(nodeGrpcCfg.onNodeDisconnected ? { onNodeDisconnected: nodeGrpcCfg.onNodeDisconnected } : {}),
      ...(nodeGrpcCfg.onInfraRetryScheduled ? { onInfraRetryScheduled: nodeGrpcCfg.onInfraRetryScheduled } : {}),
    });
  }

  const personalSettingsRepo = createPersonalSettingsRepository(identityDb);
  const platformAdminRepo = createPlatformAdminRepository(identityDb);
  const apiEndpoint = config.get('PUBLIC_API_URL');
  const personalSettingsService = createPersonalSettingsService({
    repository: personalSettingsRepo,
    directoryRepository: identityDirectoryRepo,
    rbacRepository: rbacRepo,
    authzService: identityAuthzService,
    audit,
    ...(apiEndpoint ? { apiEndpoint } : {}),
    ...(oidcIssuer ? { oidcIssuer } : {}),
    listMemberMachines: async (orgId, memberId) => {
      const nodes = await environmentRepository.listNodes(orgId);
      return nodes
        .filter((node) => node.ownerMemberId === memberId)
        .map((node) => ({
          id: node.id,
          name: node.name,
          status: node.status,
          version: node.nodeVersion,
          enabledCallModes: node.enabledCallModes,
        }));
    },
    listNotificationPreferences: async (orgId, memberId) => {
      const prefs = await todoNotificationService.listPreferences(orgId, memberId);
      return prefs.map((p) => ({
        eventType: p.eventType,
        channels: p.channels,
        mandatory: p.mandatory,
      }));
    },
  });
  hostPersonalSettingsRef.current = personalSettingsService;
  const platformAdminService = createPlatformAdminService({
    repository: platformAdminRepo,
    directoryRepository: identityDirectoryRepo,
    authzService: identityAuthzService,
    audit,
    onOrganizationProvisioned: async ({ orgId, monthlyLimitUsd, actorId, requestId }) => {
      await governanceBudgetService.upsertBudgetPolicy({
        orgId,
        payload: {
          scopeType: 'organization',
          scopeRefId: orgId,
          currency: 'USD',
          monthlyLimit: monthlyLimitUsd,
          mode: 'warn_only',
          warnThresholdPct: 80,
          hardThresholdPct: 100,
        },
        actorId,
        requestId,
      });
    },
  });
  hostPlatformAdminRef.current = platformAdminService;
  registerPersonalAndPlatformRoutes(assembled.server, {
    prefix: '/api/identity/v1',
    personalSettingsService,
    platformAdminService,
  });

  const serviceAccountRepo = createServiceAccountRepository(identityDb);
  const serviceAccountService = createServiceAccountService({
    repository: serviceAccountRepo,
    audit,
  });
  const memberOffboardingService = createMemberOffboardingService({
    directoryRepository: identityDirectoryRepo,
    rbacRepository: rbacRepo,
    audit,
    revokeSessionsAndCredentials:
      options.onMemberOffboardingSessionRevoke ??
      ((hookInput) => personalSettingsService.revokeAllMemberCredentialsForOffboarding(hookInput)),
    revokeMemberNodes: async (hookInput) => {
      const ownedNodes = (await environmentRepository.listNodes(hookInput.orgId)).filter(
        (n) => n.ownerMemberId === hookInput.memberId && n.certRevokedAt === null,
      );
      const revokedNodeIds: string[] = [];
      const disconnectedNodeIds: string[] = [];
      const requeuedRunIds: string[] = [];
      for (const node of ownedNodes) {
        const activeRunsBefore = await environmentRepository.listActiveRunsForNode(hookInput.orgId, node.id);
        const wasConnected = Boolean(nodeGrpcServer?.isNodeConnected(node.id));
        if (nodeGrpcServer) {
          await nodeGrpcServer.revokeNode({
            orgId: hookInput.orgId,
            nodeId: node.id,
            reason: hookInput.reason,
            actorId: hookInput.actorId,
            requestId: hookInput.requestId,
            clearTeamIds: true,
          });
        } else {
          await nodeRegistryService.revokeNodeCertificate({
            orgId: hookInput.orgId,
            nodeId: node.id,
            reason: hookInput.reason,
            actorId: hookInput.actorId,
            requestId: hookInput.requestId,
            clearTeamIds: true,
          });
        }
        const stillActiveRuns = await environmentRepository.listActiveRunsForNode(hookInput.orgId, node.id);
        for (const run of stillActiveRuns) {
          await environmentRepository.markRunInfraRetry({
            orgId: hookInput.orgId,
            runId: run.id,
          });
        }
        revokedNodeIds.push(node.id);
        if (wasConnected) disconnectedNodeIds.push(node.id);
        for (const run of activeRunsBefore) requeuedRunIds.push(run.id);
      }
      return { revokedNodeIds, disconnectedNodeIds, requeuedRunIds };
    },
    pauseTriggeredWorks: async (hookInput) => {
      const activeWorks = await orchestrationRepository.listActiveWorksByTriggerMember(
        hookInput.orgId,
        hookInput.memberId,
      );
      const memberTeams = await identityDirectoryRepo.listTeamsForMember(hookInput.orgId, hookInput.memberId);
      const primaryTeamId = memberTeams[0]?.id;
      const teamLeads = await hookInput.resolveTeamLeads(primaryTeamId);
      const pausedWorkIds: string[] = [];
      const createdTransferTodoIds: string[] = [];
      for (const activeWork of activeWorks) {
        const nowIso = new Date().toISOString();
        const transferItem = {
          id: newId('phi'),
          kind: 'work_transfer' as const,
          assigneeMemberId: teamLeads[0] ?? hookInput.actorId,
          summary: `触发成员已离职/停用，工作「${activeWork.title}」已暂停并等待团队负责人转交或取消`,
          createdAt: nowIso,
        };
        await orchestrationRepository.updateWork({
          orgId: hookInput.orgId,
          workId: activeWork.id,
          status: 'waiting_human_gate',
          pendingHumanItems: [...activeWork.pendingHumanItems, transferItem],
        });
        pausedWorkIds.push(activeWork.id);
        if (teamLeads.length > 0) {
          const createdTodo = await todoNotificationService.createTodo({
            orgId: hookInput.orgId,
            workId: activeWork.id,
            gateId: newId('gat'),
            teamId: primaryTeamId ?? hookInput.orgId,
            kind: 'work_transfer',
            title: `待转交工作：${activeWork.title}`,
            assigneeMemberIds: teamLeads,
            decisionCard: {
              blockingReason: `触发成员已离职/停用（${hookInput.reason}），请转交给新触发人重签授权或取消工作`,
              options: [
                { id: 'transfer', label: '转交给新触发人继续执行', value: 'transfer', recommended: true },
                { id: 'cancel', label: '取消该工作', value: 'cancel', recommended: false },
              ],
              recommendedOptionId: 'transfer',
              allowFreeTextAnswer: true,
            },
            actorId: hookInput.actorId,
            requestId: hookInput.requestId,
          });
          createdTransferTodoIds.push(createdTodo.id);
        }
      }
      return { pausedWorkIds, createdTransferTodoIds };
    },
    reassignPendingTodos: async (hookInput) => {
      const pending = await todoNotificationService.listTodos({
        orgId: hookInput.orgId,
        memberId: hookInput.memberId,
        status: 'pending',
      });
      const reassignedTodoIds: string[] = [];
      const escalatedTodoIds: string[] = [];
      let unaffectedTodoCount = 0;
      for (const todo of pending) {
        if (!todo.assigneeMemberIds.includes(hookInput.memberId)) {
          unaffectedTodoCount += 1;
          continue;
        }
        const replacement = await hookInput.resolveReplacementAssignees({
          todoId: todo.id,
          teamId: todo.teamId,
          kind: todo.kind,
          currentAssignees: todo.assigneeMemberIds,
        });
        if (replacement.assigneeMemberIds.length === 0) {
          unaffectedTodoCount += 1;
          continue;
        }
        await todoNotificationService.reassignTodo({
          orgId: hookInput.orgId,
          todoId: todo.id,
          assigneeMemberIds: replacement.assigneeMemberIds,
          ...(replacement.escalatedToTeamLead
            ? { escalatedToMemberIds: replacement.assigneeMemberIds, escalationLevel: 1 }
            : {}),
          reason: replacement.escalatedToTeamLead
            ? `原处理成员 ${hookInput.memberId} 已离职，同域无其他成员，已升级给团队负责人`
            : `原处理成员 ${hookInput.memberId} 已离职，已按权限规则重分配给同域成员`,
          actorId: hookInput.actorId,
          requestId: hookInput.requestId,
        });
        if (replacement.escalatedToTeamLead) {
          escalatedTodoIds.push(todo.id);
        } else {
          reassignedTodoIds.push(todo.id);
        }
      }
      return { reassignedTodoIds, escalatedTodoIds, unaffectedTodoCount };
    },
  });
  const directorySyncService = createDirectorySyncService({
    directoryRepository: identityDirectoryRepo,
    serviceAccountRepository: serviceAccountRepo,
    offboardingService: memberOffboardingService,
    audit,
  });
  registerIdentityAdminRoutes(assembled.server, {
    prefix: '/api/identity/v1',
    directoryRepository: identityDirectoryRepo,
    authzService: identityAuthzService,
    serviceAccountService,
    memberOffboardingService,
    directorySyncService,
  });

  const teamOrchestrationService = createTeamOrchestrationService({
    repository: orchestrationRepository,
    authzService: identityAuthzService,
    authorizationService: identityAuthorizationService,
    audit,
    isMemberActive: async (orgId, memberId) => {
      const member = await identityDirectoryRepo.getMemberById(orgId, memberId);
      return member !== undefined && member.deactivatedAt === null;
    },
    onWorkTransferResolved: async ({ orgId, workId, action, actorId, requestId }) => {
      const pendingTodos = await todoNotificationService.listTodos({
        orgId,
        workId,
        status: 'pending',
      });
      for (const todo of pendingTodos) {
        if (todo.kind === 'work_transfer') {
          await todoNotificationService.invalidateGateTodos({
            orgId,
            gateId: todo.gateId,
            reason: action === 'transfer' ? 'work_transferred_to_new_trigger' : 'work_cancelled_by_team_lead',
            actorId,
            requestId,
          });
        }
      }
    },
    decideBudgetRelease: async ({ orgId, releaseId, decision, reason, actorId, requestId }) => {
      const decided = await governanceBudgetService.decideBudgetRelease({
        orgId,
        releaseId,
        payload: {
          decision,
          ...(reason !== undefined ? { reason } : {}),
        },
        actorId,
        requestId,
      });
      return {
        id: decided.id,
        workId: decided.workId,
        executionId: decided.executionId,
        status: decided.status,
      };
    },
    onBudgetReleaseApproved: () => Promise.resolve(true),
  });

  const scheduleRuleService = createScheduleRuleService({
    repository: orchestrationRepository,
    authorizationService: identityAuthorizationService,
    audit,
    verifyActiveServiceAccount: async (orgId, serviceAccountId) => {
      const sa = await serviceAccountService.getServiceAccount(orgId, serviceAccountId);
      return sa !== undefined && sa.deactivatedAt === null;
    },
    checkTeamPendingCapacity: (orgId, teamId, triggerSource) =>
      todoNotificationService.checkTeamPendingDecisionCapacity(orgId, teamId, triggerSource),
    ...(options.entryClock ? { clock: options.entryClock } : {}),
  });

  registerOrchestrationRoutes(assembled.server, {
    prefix: '/api/orchestration/v1',
    teamOrchestrationService,
    scheduleRuleService,
  });

  const specDb = createDatabaseService(pool, 'spec');
  const driftRepo = createDriftFindingRepository(specDb);
  const specDriftDetectionService = createSpecDriftDetectionService({
    repository: driftRepo,
    audit,
    ...(options.specPeriodicAuditRunner ? { periodicAuditRunner: options.specPeriodicAuditRunner } : {}),
    onCreateFixWork: async (fixInput) => {
      const created = await teamOrchestrationService.createWorkFromWorkbench({
        orgId: fixInput.orgId,
        triggerMemberId: fixInput.actorId,
        requestId: fixInput.requestId,
        payload: {
          teamId: fixInput.teamId,
          projectId: fixInput.projectId,
          repo: fixInput.finding.repo,
          workType: 'maintenance',
          title: `[规格漂移修正] ${fixInput.finding.title}`,
          goal: fixInput.notes ?? fixInput.finding.summary,
          callMode: fixInput.callMode,
          ...(fixInput.processTemplateId ? { processTemplateId: fixInput.processTemplateId } : {}),
          maxReplans: 2,
        },
      });
      return { workId: created.work.id };
    },
  });
  registerSpecRoutes(assembled.server, {
    prefix: '/api/spec/v1',
    driftService: specDriftDetectionService,
    ...(options.resolveRepoSpecSnapshot ? { resolveRepoSpecSnapshot: options.resolveRepoSpecSnapshot } : {}),
  });

  const knowledgeDb = createDatabaseService(pool, 'knowledge');
  const knowledgeRepo = createKnowledgeRepository(knowledgeDb);
  const knowledgeService = createKnowledgeGovernanceService({
    repository: knowledgeRepo,
    audit,
    resolveOrgMaxAutonomyLevel:
      options.resolveOrgMaxAutonomyLevel ??
      (async (orgId) => {
        const policies = await securityPolicyService.listActivePolicies(orgId);
        for (const pol of policies) {
          const ceiling = pol.rulePayload['maxAutonomyLevel'];
          if (ceiling === 'L1' || ceiling === 'L2' || ceiling === 'L3') return ceiling;
        }
        return 'L2';
      }),
  });
  registerKnowledgeRoutes(assembled.server, {
    prefix: '/api/knowledge/v1',
    knowledgeService,
  });

  const teamMaxConcurrency = Number(
    config.get('TEAM_MAX_CONCURRENCY') ?? DEFAULT_CONCURRENCY_LIMITS.teamMaxConcurrency,
  );
  const orgMaxConcurrency = Number(config.get('ORG_MAX_CONCURRENCY') ?? DEFAULT_CONCURRENCY_LIMITS.orgMaxConcurrency);
  const executionScheduler = createExecutionScheduler({
    repository: createSchedulerRepository(envDb),
    audit,
    limits: { teamMaxConcurrency, orgMaxConcurrency },
    versionPolicy,
    ...(nodeGrpcCfg?.clock ? { clock: nodeGrpcCfg.clock } : {}),
    onDispatch: ({ nodeId, run, callMode }) => {
      if (nodeGrpcServer?.isNodeConnected(nodeId)) {
        nodeGrpcServer.sendToNode(nodeId, {
          kind: 'dispatch',
          runId: run.id,
          payload: {
            runId: run.id,
            workId: run.workId,
            stepRunId: run.stepRunId,
            attemptNumber: run.attemptNumber,
            executorKey: run.executorKey,
            callMode,
            branchName: run.branchName,
          },
        });
      }
    },
  });

  const backend: Backend = {
    server: assembled.server,
    add: (feature) => assembled.add(feature),
    start: async () => {
      await assembled.start();
      if (nodeGrpcServer) {
        const bound = await nodeGrpcServer.start();
        logger.info({ grpcHost: bound.host, grpcPort: bound.port }, 'fasrun-core-svc mTLS gRPC server listening');
      }
    },
    stop: async () => {
      if (nodeGrpcServer) {
        await nodeGrpcServer.stop();
      }
      await assembled.stop();
    },
  };

  return {
    backend,
    logger,
    port: Number(config.get('PORT') ?? DEFAULT_PORT),
    hostname: config.get('HOST') ?? DEFAULT_HOST,
    ...(connectDataRef ? { connectDataRef } : {}),
    ...(connectEvents ? { connectEvents } : {}),
    ...(nodeGrpcServer ? { nodeGrpcServer } : {}),
    environmentRepository,
    executionScheduler,
    deviceAuthService,
    scopeService,
    aboutService,
    serviceAccountService,
    memberOffboardingService,
    directorySyncService,
    personalSettingsService,
    platformAdminService,
    orchestrationRepository,
    teamOrchestrationService,
    scheduleRuleService,
    todoNotificationService,
    entryEventStreamHub,
    unifiedSearchService,
    telemetryRecorder,
    insightTelemetryStore,
    insightQueryService,
    usageInsightService,
    productTelemetryService,
    governanceBudgetService,
    securityPolicyService,
    governanceAuditQueryService,
    mcpClientRegistryService,
    specDriftDetectionService,
    knowledgeService,
    async stop() {
      await backend.stop();
      await pool.end();
    },
  };
}
