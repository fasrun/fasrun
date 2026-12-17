// Unified PluginTestHost providing simulated implementations of all 11 platform services (tech plan 2.5, test plan 3.5, SF-9 T001, D-1, TC-PLG-002).
// Shared identically by Fasrun built-in plugins and third-party plugins across in-process, WASM sandbox, and container tests.
import { createHash } from 'node:crypto';
import type {
  PluginCallerContext,
  PluginConfigScopeContext,
  PluginManifest,
  PluginOutboundRequest,
  PluginOutboundResponse,
  PluginPlatformServices,
} from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId, type DataLabels } from '@fasrun/contracts-core';

export interface RecordedPluginAuditEvent {
  readonly id: string;
  readonly orgId: string;
  readonly actorId: string;
  readonly action: string;
  readonly requestId: string;
  readonly details: Readonly<Record<string, unknown>>;
}

export interface RecordedPluginTelemetry {
  readonly kind: 'metric' | 'span';
  readonly name: string;
  readonly value: number;
  readonly attributes: Readonly<Record<string, string>>;
}

export interface RecordedPluginOutboundCall {
  readonly url: string;
  readonly method: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly injectedSecretNames: readonly string[];
  readonly allowed: boolean;
  readonly reason?: string;
}

export interface PluginTestHostOptions {
  readonly manifest: PluginManifest;
  readonly activeOrgId: string;
  readonly caller?: PluginCallerContext;
  /** Optional security policy network egress allowlist (intersects with manifest.permissions.outboundDomains). */
  readonly policyAllowedOutboundDomains?: readonly string[];
  /** Optional secrets store (never exposed in plaintext to wasm_sandbox or container runtimes). */
  readonly secrets?: Readonly<Record<string, string>>;
  /** Optional local stub HTTP handler (never touches external internet). */
  readonly outboundHandler?: (request: {
    readonly url: string;
    readonly method: string;
    readonly headers: Readonly<Record<string, string>>;
    readonly body?: string;
  }) => Promise<PluginOutboundResponse> | PluginOutboundResponse;
}

export interface PluginTestHost {
  readonly manifest: PluginManifest;
  readonly services: PluginPlatformServices;
  readonly auditEvents: readonly RecordedPluginAuditEvent[];
  readonly logEntries: readonly {
    readonly level: string;
    readonly message: string;
    readonly fields: Readonly<Record<string, unknown>>;
  }[];
  readonly telemetry: readonly RecordedPluginTelemetry[];
  readonly outboundCalls: readonly RecordedPluginOutboundCall[];
  readonly publishedEvents: readonly {
    readonly topic: string;
    readonly orgId: string;
    readonly payload: Readonly<Record<string, unknown>>;
  }[];
  setConfigValue(scope: 'organization' | 'team' | 'project', scopeId: string, key: string, value: unknown): void;
  setSecret(name: string, value: string): void;
  grantPermission(permissionCode: string): void;
  revokePermission(permissionCode: string): void;
  emitPlatformEvent(topic: string, orgId: string, payload: Readonly<Record<string, unknown>>): Promise<void>;
}

function redactSecrets(input: unknown, secretValues: readonly string[]): unknown {
  if (typeof input === 'string') {
    let out = input;
    for (const secret of secretValues) {
      if (secret.length >= 4 && out.includes(secret)) {
        out = out.split(secret).join('[REDACTED]');
      }
    }
    return out;
  }
  if (Array.isArray(input)) return input.map((item) => redactSecrets(item, secretValues));
  if (input && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input)) {
      if (/(token|secret|password|apikey|api_key|authorization)/i.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSecrets(v, secretValues);
      }
    }
    return out;
  }
  return input;
}

function normalizeHost(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  return parsed.hostname.toLowerCase();
}

function hostMatchesDomain(hostname: string, pattern: string): boolean {
  const normalized = pattern.toLowerCase().trim();
  if (normalized.startsWith('*.')) {
    const suffix = normalized.slice(1);
    return hostname.endsWith(suffix) && hostname.length > suffix.length;
  }
  return hostname === normalized;
}

/** Creates a deterministic in-memory test host implementing all 11 platform services with full isolation semantics. */
export function createPluginTestHost(options: PluginTestHostOptions): PluginTestHost {
  const { manifest, activeOrgId } = options;
  const pluginActorId = `plugin:${manifest.name}`;
  const grantedPermissions = new Set<string>(options.caller?.grantedPermissions ?? []);
  const caller: PluginCallerContext = options.caller ?? {
    orgId: activeOrgId,
    principalId: 'mem_test_caller',
    memberId: 'mem_test_caller',
    roles: ['member'],
    grantedPermissions: [...grantedPermissions],
  };

  const orgConfig = new Map<string, Map<string, unknown>>();
  const teamConfig = new Map<string, Map<string, unknown>>();
  const projectConfig = new Map<string, Map<string, unknown>>();
  const secretStore = new Map<string, string>(Object.entries(options.secrets ?? {}));
  const auditEvents: RecordedPluginAuditEvent[] = [];
  const logEntries: {
    readonly level: string;
    readonly message: string;
    readonly fields: Readonly<Record<string, unknown>>;
  }[] = [];
  const telemetry: RecordedPluginTelemetry[] = [];
  const outboundCalls: RecordedPluginOutboundCall[] = [];
  const publishedEvents: {
    readonly topic: string;
    readonly orgId: string;
    readonly payload: Readonly<Record<string, unknown>>;
  }[] = [];

  // Plugin-scoped tenant-isolated DB: orgId -> collection -> id -> record
  const dbRows = new Map<string, Map<string, Map<string, Readonly<Record<string, unknown>>>>>();
  // Plugin-scoped file storage: key -> bytes
  const files = new Map<string, Uint8Array>();
  // DataRef store: ref -> { orgId, content, labels }
  const dataRefs = new Map<
    string,
    { readonly orgId: string; readonly content: Uint8Array; readonly labels: DataLabels }
  >();
  // Event subscribers: topic -> handlers
  const subscribers = new Map<
    string,
    Set<
      (event: {
        readonly topic: string;
        readonly orgId: string;
        readonly payload: Readonly<Record<string, unknown>>;
      }) => Promise<void> | void
    >
  >();

  const configFieldMap = new Map(manifest.configSchema.map((f) => [f.key, f]));
  const declaredServices = new Set(manifest.permissions.platformServices);

  const requireServiceDeclared = (service: (typeof manifest.permissions.platformServices)[number]) => {
    if (!declaredServices.has(service)) {
      throw new FasrunError(
        ErrorCodes.FORBIDDEN,
        `Plugin "${manifest.name}" did not declare platform service "${service}" in manifest`,
        { pluginName: manifest.name, service, problemCode: 'plugin.service_undeclared' },
      );
    }
  };

  const appendAudit = (
    orgId: string,
    action: string,
    requestId: string,
    details: Readonly<Record<string, unknown>> = {},
  ) => {
    const record: RecordedPluginAuditEvent = {
      id: newId('aud'),
      orgId,
      actorId: pluginActorId,
      action,
      requestId,
      details,
    };
    auditEvents.push(record);
    return record;
  };

  const ensureOrgRls = (targetOrgId: string, op: string) => {
    if (targetOrgId !== activeOrgId) {
      appendAudit(activeOrgId, 'plugin.database.rls_blocked', newId('req'), {
        pluginName: manifest.name,
        attemptedOrgId: targetOrgId,
        op,
      });
      throw new FasrunError(
        ErrorCodes.FORBIDDEN,
        `Plugin "${manifest.name}" blocked from cross-organization database access (${targetOrgId} !== ${activeOrgId})`,
        { pluginName: manifest.name, attemptedOrgId: targetOrgId, problemCode: 'plugin.database_rls_violation' },
      );
    }
  };

  const resolveScopedConfig = (scope: PluginConfigScopeContext): Readonly<Record<string, unknown>> => {
    requireServiceDeclared('config');
    const resolved: Record<string, unknown> = {};
    for (const field of manifest.configSchema) {
      if (field.defaultValue !== undefined) resolved[field.key] = field.defaultValue;
    }
    const orgValues = orgConfig.get(scope.orgId);
    if (orgValues) {
      for (const [k, v] of orgValues) resolved[k] = v;
    }
    if (scope.teamId) {
      const teamValues = teamConfig.get(scope.teamId);
      if (teamValues) {
        for (const [k, v] of teamValues) {
          const decl = configFieldMap.get(k);
          if (!decl || decl.overridable !== false) resolved[k] = v;
        }
      }
    }
    if (scope.projectId) {
      const projectValues = projectConfig.get(scope.projectId);
      if (projectValues) {
        for (const [k, v] of projectValues) {
          const decl = configFieldMap.get(k);
          if (!decl || decl.overridable !== false) resolved[k] = v;
        }
      }
    }
    return resolved;
  };

  const logWrite = (
    level: 'debug' | 'info' | 'warn' | 'error',
    message: string,
    fields: Readonly<Record<string, unknown>> = {},
  ) => {
    requireServiceDeclared('logger');
    const secretValues = [...secretStore.values()];
    logEntries.push({
      level,
      message: String(redactSecrets(message, secretValues)),
      fields: redactSecrets({ plugin: manifest.name, ...fields }, secretValues) as Readonly<Record<string, unknown>>,
    });
  };

  const services: PluginPlatformServices = {
    config: {
      get: <T = unknown>(key: string, scope: PluginConfigScopeContext): Promise<T | undefined> => {
        const all = resolveScopedConfig(scope);
        return Promise.resolve(all[key] as T | undefined);
      },
      getAll: (scope: PluginConfigScopeContext) => Promise.resolve(resolveScopedConfig(scope)),
    },
    secrets: {
      getSecretRef: (name: string) => {
        requireServiceDeclared('secrets');
        if (!secretStore.has(name)) {
          return Promise.reject(
            new FasrunError(ErrorCodes.NOT_FOUND, `Secret "${name}" not configured`, {
              name,
              problemCode: 'plugin.secret_not_found',
            }),
          );
        }
        return Promise.resolve(`{{secret:${name}}}`);
      },
      getPlaintext: (name: string) => {
        requireServiceDeclared('secrets');
        if (manifest.runtimeMode !== 'in_process') {
          appendAudit(activeOrgId, 'plugin.secrets.plaintext_blocked', newId('req'), {
            pluginName: manifest.name,
            runtimeMode: manifest.runtimeMode,
            secretName: name,
          });
          return Promise.reject(
            new FasrunError(
              ErrorCodes.FORBIDDEN,
              `Runtime mode "${manifest.runtimeMode}" cannot read plaintext secret "${name}"; reference it via outbound proxy secretHeaders`,
              {
                pluginName: manifest.name,
                runtimeMode: manifest.runtimeMode,
                problemCode: 'plugin.secret_plaintext_forbidden',
              },
            ),
          );
        }
        const val = secretStore.get(name);
        if (val === undefined) {
          return Promise.reject(
            new FasrunError(ErrorCodes.NOT_FOUND, `Secret "${name}" not configured`, {
              name,
              problemCode: 'plugin.secret_not_found',
            }),
          );
        }
        return Promise.resolve(val);
      },
    },
    logger: {
      debug: (msg, fields) => logWrite('debug', msg, fields),
      info: (msg, fields) => logWrite('info', msg, fields),
      warn: (msg, fields) => logWrite('warn', msg, fields),
      error: (msg, fields) => logWrite('error', msg, fields),
    },
    telemetry: {
      recordMetric: (name, value, attributes = {}) => {
        requireServiceDeclared('telemetry');
        telemetry.push({
          kind: 'metric',
          name,
          value,
          attributes: { 'fasrun.plugin.id': manifest.name, ...attributes },
        });
      },
      recordSpan: (name, durationMs, attributes = {}) => {
        requireServiceDeclared('telemetry');
        telemetry.push({
          kind: 'span',
          name,
          value: durationMs,
          attributes: { 'fasrun.plugin.id': manifest.name, ...attributes },
        });
      },
    },
    database: {
      schema: `plugin_${manifest.name.replaceAll(/[^a-z0-9]/gi, '_').toLowerCase()}`,
      putRecord: (orgId, collection, id, record) => {
        try {
          requireServiceDeclared('database');
          ensureOrgRls(orgId, 'putRecord');
        } catch (err) {
          return Promise.reject(err instanceof Error ? err : new Error(String(err)));
        }
        let orgMap = dbRows.get(orgId);
        if (!orgMap) {
          orgMap = new Map();
          dbRows.set(orgId, orgMap);
        }
        let colMap = orgMap.get(collection);
        if (!colMap) {
          colMap = new Map();
          orgMap.set(collection, colMap);
        }
        colMap.set(id, { ...record, id, orgId });
        return Promise.resolve();
      },
      getRecord: (orgId, collection, id) => {
        try {
          requireServiceDeclared('database');
          ensureOrgRls(orgId, 'getRecord');
        } catch (err) {
          return Promise.reject(err instanceof Error ? err : new Error(String(err)));
        }
        return Promise.resolve(dbRows.get(orgId)?.get(collection)?.get(id));
      },
      listRecords: (orgId, collection) => {
        try {
          requireServiceDeclared('database');
          ensureOrgRls(orgId, 'listRecords');
        } catch (err) {
          return Promise.reject(err instanceof Error ? err : new Error(String(err)));
        }
        const colMap = dbRows.get(orgId)?.get(collection);
        return Promise.resolve(colMap ? [...colMap.values()] : []);
      },
      deleteRecord: (orgId, collection, id) => {
        try {
          requireServiceDeclared('database');
          ensureOrgRls(orgId, 'deleteRecord');
        } catch (err) {
          return Promise.reject(err instanceof Error ? err : new Error(String(err)));
        }
        return Promise.resolve(dbRows.get(orgId)?.get(collection)?.delete(id) ?? false);
      },
    },
    fileStorage: {
      quotaBytes: manifest.permissions.fileStorageQuotaBytes,
      put: (relativeKey, data) => {
        try {
          requireServiceDeclared('fileStorage');
        } catch (err) {
          return Promise.reject(err instanceof Error ? err : new Error(String(err)));
        }
        if (relativeKey.includes('..') || relativeKey.startsWith('/')) {
          return Promise.reject(
            new FasrunError(ErrorCodes.FORBIDDEN, 'Path traversal outside plugin file namespace is forbidden', {
              relativeKey,
              problemCode: 'plugin.storage_path_traversal',
            }),
          );
        }
        let used = 0;
        for (const [k, v] of files) {
          if (k !== relativeKey) used += v.byteLength;
        }
        if (used + data.byteLength > manifest.permissions.fileStorageQuotaBytes) {
          return Promise.reject(
            new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Plugin file storage quota exceeded', {
              used,
              incoming: data.byteLength,
              quotaBytes: manifest.permissions.fileStorageQuotaBytes,
              problemCode: 'plugin.storage_quota_exceeded',
            }),
          );
        }
        files.set(relativeKey, new Uint8Array(data));
        return Promise.resolve();
      },
      get: (relativeKey) => {
        requireServiceDeclared('fileStorage');
        return Promise.resolve(files.get(relativeKey));
      },
      delete: (relativeKey) => {
        requireServiceDeclared('fileStorage');
        return Promise.resolve(files.delete(relativeKey));
      },
      getUsageBytes: () => {
        requireServiceDeclared('fileStorage');
        let total = 0;
        for (const v of files.values()) total += v.byteLength;
        return Promise.resolve(total);
      },
    },
    dataRef: {
      write: (input) => {
        try {
          requireServiceDeclared('dataRef');
          ensureOrgRls(input.orgId, 'dataRef.write');
        } catch (err) {
          return Promise.reject(err instanceof Error ? err : new Error(String(err)));
        }
        const bytes =
          typeof input.content === 'string' ? Buffer.from(input.content, 'utf8') : Buffer.from(input.content);
        const sha256 = createHash('sha256').update(bytes).digest('hex');
        const ref = `fasrun://data/${input.orgId}/${manifest.name}/${input.kind}/${newId('dat')}`;
        dataRefs.set(ref, { orgId: input.orgId, content: bytes, labels: input.labels });
        return Promise.resolve({ ref, sha256, sizeBytes: bytes.byteLength });
      },
      read: (input) => {
        try {
          requireServiceDeclared('dataRef');
          ensureOrgRls(input.orgId, 'dataRef.read');
        } catch (err) {
          return Promise.reject(err instanceof Error ? err : new Error(String(err)));
        }
        const stored = dataRefs.get(input.ref);
        if (!stored || stored.orgId !== input.orgId) {
          return Promise.reject(
            new FasrunError(ErrorCodes.NOT_FOUND, `DataRef "${input.ref}" not found in org`, {
              ref: input.ref,
              problemCode: 'plugin.dataref_not_found',
            }),
          );
        }
        appendAudit(input.orgId, 'plugin.dataref.read', input.requestId, {
          ref: input.ref,
          trust: stored.labels.trust,
        });
        return Promise.resolve({ ref: input.ref, content: stored.content, labels: stored.labels });
      },
    },
    auth: {
      getCaller: () => {
        requireServiceDeclared('auth');
        return { ...caller, grantedPermissions: [...grantedPermissions] };
      },
      hasPermission: (permissionCode: string) => {
        requireServiceDeclared('auth');
        return Promise.resolve(grantedPermissions.has(permissionCode));
      },
    },
    audit: {
      record: (input) => {
        requireServiceDeclared('audit');
        const rec = appendAudit(input.orgId, input.action, input.requestId, input.details);
        return Promise.resolve({ id: rec.id, actorId: rec.actorId, action: rec.action });
      },
    },
    events: {
      publish: (topic, payload, orgId) => {
        requireServiceDeclared('events');
        if (!manifest.permissions.publishEvents.includes(topic)) {
          appendAudit(activeOrgId, 'plugin.events.publish_blocked', newId('req'), { topic });
          return Promise.reject(
            new FasrunError(
              ErrorCodes.FORBIDDEN,
              `Plugin "${manifest.name}" is not allowed to publish undeclared event "${topic}"`,
              { topic, problemCode: 'plugin.event_undeclared' },
            ),
          );
        }
        publishedEvents.push({ topic, orgId, payload });
        return Promise.resolve();
      },
      subscribe: (topic, handler) => {
        requireServiceDeclared('events');
        if (!manifest.permissions.subscribeEvents.includes(topic)) {
          appendAudit(activeOrgId, 'plugin.events.subscribe_blocked', newId('req'), { topic });
          throw new FasrunError(
            ErrorCodes.FORBIDDEN,
            `Plugin "${manifest.name}" is not allowed to subscribe to undeclared event "${topic}"`,
            { topic, problemCode: 'plugin.event_undeclared' },
          );
        }
        let set = subscribers.get(topic);
        if (!set) {
          set = new Set();
          subscribers.set(topic, set);
        }
        set.add(handler);
        return () => {
          set?.delete(handler);
        };
      },
    },
    outbound: {
      fetch: async (request: PluginOutboundRequest): Promise<PluginOutboundResponse> => {
        requireServiceDeclared('outbound');
        const hostname = normalizeHost(request.url);
        const manifestAllowed = manifest.permissions.outboundDomains.some((d) => hostMatchesDomain(hostname, d));
        const policyAllowed =
          !options.policyAllowedOutboundDomains ||
          options.policyAllowedOutboundDomains.some((d) => hostMatchesDomain(hostname, d));
        const method = request.method ?? 'GET';
        if (!manifestAllowed || !policyAllowed) {
          const reason = !manifestAllowed ? 'domain_not_in_manifest' : 'domain_blocked_by_security_policy';
          outboundCalls.push({
            url: request.url,
            method,
            headers: request.headers ?? {},
            injectedSecretNames: [],
            allowed: false,
            reason,
          });
          appendAudit(activeOrgId, 'plugin.outbound.blocked', newId('req'), {
            hostname,
            reason,
          });
          throw new FasrunError(ErrorCodes.FORBIDDEN, `Outbound request to "${hostname}" blocked (${reason})`, {
            hostname,
            reason,
            problemCode: 'plugin.outbound_domain_blocked',
          });
        }

        // Gateway-side secret substitution (plaintext never leaves gateway / test host into plugin memory)
        const resolvedHeaders: Record<string, string> = { ...(request.headers ?? {}) };
        const injectedSecretNames: string[] = [];
        for (const [headerName, templateOrSecretName] of Object.entries(request.secretHeaders ?? {})) {
          const match = /^\{\{secret:([a-zA-Z0-9_.-]+)\}\}$/.exec(templateOrSecretName.trim());
          const secretName = match?.[1] ?? templateOrSecretName.trim();
          const secretVal = secretStore.get(secretName);
          if (secretVal === undefined) {
            throw new FasrunError(ErrorCodes.NOT_FOUND, `Outbound secret "${secretName}" not found`, {
              secretName,
              problemCode: 'plugin.secret_not_found',
            });
          }
          resolvedHeaders[headerName] = resolvedHeaders[headerName]
            ? resolvedHeaders[headerName].replace(`{{secret:${secretName}}}`, secretVal)
            : secretVal;
          injectedSecretNames.push(secretName);
        }
        for (const [hKey, hVal] of Object.entries(resolvedHeaders)) {
          const tokenMatch = /\{\{secret:([a-zA-Z0-9_.-]+)\}\}/.exec(hVal);
          if (tokenMatch?.[1]) {
            const sName = tokenMatch[1];
            const sVal = secretStore.get(sName);
            if (sVal !== undefined) {
              resolvedHeaders[hKey] = hVal.replace(`{{secret:${sName}}}`, sVal);
              if (!injectedSecretNames.includes(sName)) injectedSecretNames.push(sName);
            }
          }
        }

        outboundCalls.push({
          url: request.url,
          method,
          headers: resolvedHeaders,
          injectedSecretNames,
          allowed: true,
        });

        if (options.outboundHandler) {
          return options.outboundHandler({
            url: request.url,
            method,
            headers: resolvedHeaders,
            ...(request.body !== undefined ? { body: request.body } : {}),
          });
        }
        return { status: 200, headers: { 'content-type': 'application/json' }, bodyText: '{"ok":true}' };
      },
    },
  };

  return {
    manifest,
    services,
    auditEvents,
    logEntries,
    telemetry,
    outboundCalls,
    publishedEvents,
    setConfigValue(scope, scopeId, key, value) {
      const target = scope === 'organization' ? orgConfig : scope === 'team' ? teamConfig : projectConfig;
      let map = target.get(scopeId);
      if (!map) {
        map = new Map();
        target.set(scopeId, map);
      }
      map.set(key, value);
    },
    setSecret(name, value) {
      secretStore.set(name, value);
    },
    grantPermission(permissionCode) {
      grantedPermissions.add(permissionCode);
    },
    revokePermission(permissionCode) {
      grantedPermissions.delete(permissionCode);
    },
    async emitPlatformEvent(topic, orgId, payload) {
      const handlers = subscribers.get(topic);
      if (!handlers) return;
      for (const h of handlers) {
        await h({ topic, orgId, payload });
      }
    },
  };
}
