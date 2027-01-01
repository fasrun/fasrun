import type { AuditContext, DataLabels } from '@fasrun/contracts-core';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { FastifyPluginAsync } from 'fastify';
import { createServiceRef } from './services.js';

/** Configuration of one component, read from FASRUN_<COMPONENT>_<NAME> environment variables. */
export interface RootConfigService {
  /** Component segment of the variable names, e.g. "CORE". */
  readonly component: string;
  /** Value of FASRUN_<COMPONENT>_<name>. */
  get(name: string): string | undefined;
  /** Like `get`, but throws FASRUN_CONFIG_INVALID when the variable is missing or empty. */
  getRequired(name: string): string;
  /** Validates all of the component's variables (keys without the prefix) with a schema such as Zod's. */
  parse<T>(schema: { parse(input: unknown): T }): T;
}

export type LogFields = Record<string, unknown>;

export interface LoggerService {
  debug(message: string, fields?: LogFields): void;
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
  child(fields: LogFields): LoggerService;
}

/** The plugin's database access; each plugin reads and writes only its own schema (tech plan 2.1). */
export interface DatabaseService {
  /** PostgreSQL schema owned by the plugin. */
  readonly schema: string;
  readonly db: NodePgDatabase;
}

/** Risk metadata mandatory on every business HTTP route and MCP tool (SF-5 D-1, R-entry-001/002). */
export interface RouteRiskAttributes {
  readonly readOnly: boolean;
  readonly destructive: boolean;
  readonly idempotent: boolean;
}

/** Authorization and risk declaration attached to Fastify route `config.fasrunAuth`. */
export type FieldRedactionPolicy = 'cost_money' | 'pii_email' | 'secret_material';
export interface RouteAuthDeclaration {
  readonly scopeMode?: 'platform' | 'organization' | 'team' | 'self';
  readonly redactPolicies?: readonly (
    FieldRedactionPolicy | { readonly policy: FieldRedactionPolicy; readonly skipIfPermission?: string }
  )[];
  /** Permission point (e.g. `work.read`) or `'public'` for explicitly public endpoints. */
  readonly permission: string;
  readonly risk: RouteRiskAttributes;
  readonly summary?: string;
}

/** Routes registered here are served under /api/<pluginId>/v1. */
export interface HttpRouterService {
  use(routes: FastifyPluginAsync): void;
}

export interface SecretsService {
  get(name: string): Promise<string>;
}

export interface TelemetryService {
  recordMetric(name: string, value: number, attributes?: Record<string, string>): void;
}

export interface StoredFileMeta {
  readonly key: string;
  readonly sha256: string;
  readonly sizeBytes: number;
}

export interface FileStorageService {
  put(key: string, data: Uint8Array): Promise<void>;
  get(key: string): Promise<Uint8Array | undefined>;
  /** Stores immutable content addressed by SHA-256 hash. */
  putImmutable?(data: Uint8Array): Promise<StoredFileMeta>;
}

export interface WriteDataRefInput {
  readonly orgId: string;
  readonly plugin: string;
  readonly kind: string;
  readonly content: Uint8Array | string;
  readonly labels: DataLabels;
  readonly createdBy: string;
  readonly id?: string;
}

export interface StoredDataRef {
  readonly ref: string;
  readonly orgId: string;
  readonly storageKey: string;
  readonly labels: DataLabels;
  readonly sizeBytes: number;
  readonly createdAt: string;
}

export interface ReadDataRefOptions {
  readonly orgId: string;
  readonly actorId: string;
  readonly requestId: string;
  readonly requiredScope?: string;
  readonly authorizationRecordId?: string;
}

export interface DataRefReadResult {
  readonly ref: string;
  readonly content: Uint8Array;
  readonly labels: DataLabels;
}

export interface DataRefService {
  read(ref: string, options?: ReadDataRefOptions): Promise<unknown>;
  write?(input: WriteDataRefInput): Promise<StoredDataRef>;
  readWithLabels?(ref: string, options: ReadDataRefOptions): Promise<DataRefReadResult>;
}

export type PrincipalKind = 'member' | 'agent' | 'service' | 'local_admin';

export interface AuthenticatedPrincipal {
  readonly principalId: string;
  readonly orgId: string;
  readonly kind?: PrincipalKind;
  readonly memberId?: string;
  readonly agentIdentityId?: string;
  readonly authorizationRecordId?: string;
  readonly serviceScope?: { readonly scopeType: 'organization' | 'team'; readonly scopeRefId: string };
  readonly credentialKind?: 'oidc' | 'pat' | 'device' | 'service';
  readonly clientId?: string;
  readonly clientName?: string;
  readonly actorDisplay?: string;
  readonly audience?: string;
  readonly scopes?: readonly string[];
}

export interface AuthzEvaluationInput {
  readonly principal: AuthenticatedPrincipal;
  readonly permission: string;
  readonly scopeType?: 'platform' | 'organization' | 'team' | 'project';
  readonly scopeId?: string;
  readonly resource?: Readonly<Record<string, unknown>>;
}

export interface AuthzEvaluationResult {
  readonly allowed: boolean;
  readonly matchedRule?: string;
  readonly reason?: string;
}

export interface AuthService {
  /** Resolves the principal of a request credential (bearer token or agent token). */
  authenticate(
    credential: string,
    options?: { audience?: string; discoverMembership?: boolean },
  ): Promise<AuthenticatedPrincipal>;
  /** Evaluates whether the authenticated principal has `permission` on the target scope/resource. */
  authorize?(input: AuthzEvaluationInput): Promise<AuthzEvaluationResult>;
}

export interface AuditRecord {
  readonly id: string;
  readonly orgId: string;
  readonly seq: number;
  readonly action: string;
  readonly actorId: string;
  readonly actorDisplay?: string;
  readonly requestId: string;
  readonly details: Readonly<Record<string, unknown>>;
  readonly prevHash: string;
  readonly eventHash: string;
  readonly createdAt: string;
  readonly createdBy: string;
}

export interface AuditChainVerificationResult {
  readonly ok: boolean;
  readonly checkedCount: number;
  readonly brokenAtSeq?: number;
  readonly reason?: string;
}

export interface AuditService {
  record(context: AuditContext, action: string, details?: Record<string, unknown>): Promise<void>;
  verifyChain?(orgId: string): Promise<AuditChainVerificationResult>;
  list?(orgId: string, limit?: number): Promise<readonly AuditRecord[]>;
}

export interface EventMeta {
  readonly eventId: string;
  readonly topic: string;
  readonly orgId?: string;
  readonly publishedAt: string;
}

export interface PublishEventOptions {
  readonly eventId?: string;
  readonly orgId?: string;
}

export interface EventsService {
  publish(topic: string, payload: unknown, options?: PublishEventOptions): Promise<void>;
  subscribe(topic: string, handler: (payload: unknown, meta?: EventMeta) => Promise<void>): void;
}

export interface OutboundService {
  fetch(url: string, init?: RequestInit): Promise<Response>;
}

export const coreServices = {
  rootConfig: createServiceRef<RootConfigService>({ id: 'core.rootConfig', scope: 'root' }),
  rootLogger: createServiceRef<LoggerService>({ id: 'core.rootLogger', scope: 'root' }),
  logger: createServiceRef<LoggerService>({ id: 'core.logger' }),
  database: createServiceRef<DatabaseService>({ id: 'core.database' }),
  httpRouter: createServiceRef<HttpRouterService>({ id: 'core.httpRouter' }),
  secrets: createServiceRef<SecretsService>({ id: 'core.secrets' }),
  telemetry: createServiceRef<TelemetryService>({ id: 'core.telemetry' }),
  fileStorage: createServiceRef<FileStorageService>({ id: 'core.fileStorage' }),
  dataRef: createServiceRef<DataRefService>({ id: 'core.dataRef' }),
  auth: createServiceRef<AuthService>({ id: 'core.auth' }),
  audit: createServiceRef<AuditService>({ id: 'core.audit' }),
  events: createServiceRef<EventsService>({ id: 'core.events' }),
  outbound: createServiceRef<OutboundService>({ id: 'core.outbound' }),
} as const;
