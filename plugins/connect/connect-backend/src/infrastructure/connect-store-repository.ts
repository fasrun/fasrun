import { formatConnectorCode } from '@fasrun/contracts-core';
import { nextDisplaySequence } from '@fasrun/backend-defaults';
import { checkHistory, matchesIntegrationScope } from '@fasrun/plugin-connect-common';
import type {
  ExternalSourceTeamBinding,
  ConnectorSettings,
  ConnectorMappings,
  ConnectorDetails,
} from '@fasrun/plugin-connect-common';
// PostgreSQL repository for connect.external_integration and connect.integration_secret (SF-5 T007, D-7).
// Runs ONLY on fasrun-core-svc (connectStorePlugin); stores opaque AES-256-GCM envelopes and never sees plaintext or master keys.
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId, ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type {
  EncryptedSecretEnvelope,
  EncryptedSecretEnvelopePayload,
  ExternalIntegration,
  IntegrationHealthStatus,
  IntegrationProvider,
  IntegrationSecretKind,
} from '@fasrun/plugin-connect-common';
import { desc, and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { webhookInbox, webhookDelivery, externalIntegration, integrationSecret } from './schema/index.js';

function toExternalIntegration(
  row: typeof externalIntegration.$inferSelect,
  envelopes: readonly (typeof integrationSecret.$inferSelect)[],
): ExternalIntegration {
  const credentials = envelopes.map((e) => ({
    secretKind: e.secretKind as IntegrationSecretKind,
    keyFingerprint: e.keyFingerprint,
    lastRotatedAt: e.version > 1 ? e.updatedAt.toISOString() : null,
  }));
  const primary =
    envelopes.find(
      (e) => e.secretKind === 'private_key' || e.secretKind === 'access_token' || e.secretKind === 'app_secret',
    ) ?? envelopes[0];
  return {
    connectorCode: row.connectorCode,
    id: row.id,
    orgId: row.orgId,
    provider: row.provider as IntegrationProvider,
    name: row.name,
    scope: [...row.scope],
    config: { ...row.config },
    healthStatus: row.healthStatus as IntegrationHealthStatus,
    disabledAt: row.disabledAt ? row.disabledAt.toISOString() : null,
    credentials,
    secretConfigured: envelopes.length > 0,
    keyFingerprint: primary ? primary.keyFingerprint : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toEncryptedSecretEnvelope(row: typeof integrationSecret.$inferSelect): EncryptedSecretEnvelope {
  return {
    id: row.id,
    orgId: row.orgId,
    integrationId: row.integrationId,
    secretKind: row.secretKind as IntegrationSecretKind,
    masterKeyId: row.masterKeyId,
    encryptedDek: row.encryptedDek,
    dekIv: row.dekIv,
    dekAuthTag: row.dekAuthTag,
    ciphertext: row.ciphertext,
    iv: row.iv,
    authTag: row.authTag,
    keyFingerprint: row.keyFingerprint,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface ConnectStoreRepository {
  createIntegrationWithEnvelopes(input: {
    readonly orgId: string;
    readonly provider: IntegrationProvider;
    readonly name: string;
    readonly scope: readonly string[];
    readonly config: Readonly<Record<string, unknown>>;
    readonly healthStatus: IntegrationHealthStatus;
    readonly envelopes: readonly EncryptedSecretEnvelopePayload[];
    readonly createdBy: string;
  }): Promise<ExternalIntegration>;
  recentMappingSample(orgId: string, integrationId: string): Promise<Record<string, unknown> | undefined>;
  findIntegrationById(orgId: string, integrationId: string): Promise<ExternalIntegration | undefined>;
  feishuConnections(orgId: string): Promise<{ orgId: string; integrationId: string; version: number }[]>;
  listIntegrations(orgId: string): Promise<readonly ExternalIntegration[]>;
  metrics(orgId: string): Promise<{
    inboundEvents24h: number;
    medianLatencyMs: number | null;
    failedRetries24h: number;
    recent: Map<string, NonNullable<ConnectorDetails['recentEvents']>>;
    stats: Map<string, { eventCount24h: number; eventMedianMs: number | null }>;
  }>;
  configure(
    item: ExternalIntegration,
    settings: Omit<ConnectorSettings, 'replacement'>,
    enable: boolean,
    replacement?: EncryptedSecretEnvelopePayload & { version: number },
  ): Promise<boolean>;
  saveFeishuGroups(item: ExternalIntegration, groups: readonly object[]): Promise<boolean>;
  saveTeamBinding?(item: ExternalIntegration, binding: ExternalSourceTeamBinding): Promise<boolean>;
  saveMappings(orgId: string, id: string, mappings: ConnectorMappings): Promise<boolean>;
  rotateSecret(orgId: string, id: string, env: EncryptedSecretEnvelopePayload, version: number): Promise<boolean>;
  rememberProbeRepository(item: ExternalIntegration, repo: string): Promise<void>;
  probeTargets(orgId: string): Promise<{ id: string; provider: string; version: number }[]>;
  claimProbe(orgId: string, id: string, version: number): Promise<string | undefined>;
  recordIssueSync(orgId: string, integrationId: string): Promise<void>;
  recordIntegrationHealth(
    orgId: string,
    integrationId: string,
    status: 'healthy' | 'degraded',
    check?: { version: number; lease?: string; durationMs: number; transient?: boolean },
  ): Promise<void>;
  disableIntegration(orgId: string, integrationId: string, disabledAt: Date): Promise<ExternalIntegration | undefined>;
  listEnvelopes(orgId: string, integrationId: string): Promise<readonly EncryptedSecretEnvelope[]>;
}

export function createConnectStoreRepository(database: OrgScopedDatabaseService): ConnectStoreRepository {
  return {
    async createIntegrationWithEnvelopes(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const integrationId = newId('int');
        const connectorSeq = await nextDisplaySequence(
          tx,
          input.orgId,
          externalIntegration,
          externalIntegration.connectorSeq,
          0,
        );
        const [created] = await tx
          .insert(externalIntegration)
          .values({
            connectorSeq,
            connectorCode: formatConnectorCode(connectorSeq),
            id: integrationId,
            orgId: input.orgId,
            provider: input.provider,
            name: input.name,
            scope: [...input.scope],
            config: { ...input.config },
            healthStatus: input.healthStatus,
            createdBy: input.createdBy,
          })
          .returning();

        const insertedEnvelopes: (typeof integrationSecret.$inferSelect)[] = [];
        for (const env of input.envelopes) {
          const [secRow] = await tx
            .insert(integrationSecret)
            .values({
              id: newId('sec'),
              orgId: input.orgId,
              integrationId,
              secretKind: env.secretKind,
              masterKeyId: env.masterKeyId,
              encryptedDek: env.encryptedDek,
              dekIv: env.dekIv,
              dekAuthTag: env.dekAuthTag,
              ciphertext: env.ciphertext,
              iv: env.iv,
              authTag: env.authTag,
              keyFingerprint: env.keyFingerprint,
              createdBy: input.createdBy,
            })
            .returning();
          insertedEnvelopes.push(secRow!);
        }

        return toExternalIntegration(created!, insertedEnvelopes);
      });
    },

    async recentMappingSample(orgId, integrationId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select({ sample: webhookInbox.payloadSummary })
          .from(webhookInbox)
          .where(and(eq(webhookInbox.orgId, orgId), eq(webhookInbox.integrationId, integrationId)))
          .orderBy(desc(webhookInbox.receivedAt), desc(webhookInbox.id))
          .limit(1);
        return row?.sample;
      });
    },
    async findIntegrationById(orgId, integrationId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(externalIntegration)
          .where(and(eq(externalIntegration.orgId, orgId), eq(externalIntegration.id, integrationId)));
        if (!row) return undefined;
        const envelopes = await tx
          .select()
          .from(integrationSecret)
          .where(and(eq(integrationSecret.orgId, orgId), eq(integrationSecret.integrationId, integrationId)));
        return toExternalIntegration(row, envelopes);
      });
    },

    async feishuConnections(orgId) {
      const i = externalIntegration;
      return database.withOrg(orgId, async (tx) =>
        tx
          .select({ orgId: i.orgId, integrationId: i.id, version: i.version })
          .from(i)
          .where(
            and(
              eq(i.orgId, orgId),
              eq(i.provider, 'feishu'),
              isNull(i.disabledAt),
              sql`${i.config}->>'connectionMode' = 'websocket' and (${i.config} #>> '{policies,readOnly}') is distinct from 'true'`,
            ),
          ),
      );
    },
    async listIntegrations(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(externalIntegration)
          .where(eq(externalIntegration.orgId, orgId))
          .orderBy(asc(externalIntegration.createdAt), asc(externalIntegration.id));
        const allEnvelopes = await tx.select().from(integrationSecret).where(eq(integrationSecret.orgId, orgId));
        const byIntegration = new Map<string, (typeof integrationSecret.$inferSelect)[]>();
        for (const env of allEnvelopes) {
          const list = byIntegration.get(env.integrationId) ?? [];
          list.push(env);
          byIntegration.set(env.integrationId, list);
        }
        return rows.map((row) => toExternalIntegration(row, byIntegration.get(row.id) ?? []));
      });
    },

    async metrics(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const [inbox] = await tx
          .select({
            count: sql<number>`count(*)::int`,
            median: sql<
              number | null
            >`percentile_cont(0.5) within group(order by extract(epoch from (${webhookInbox.processedAt}-${webhookInbox.receivedAt}))*1000)`,
          })
          .from(webhookInbox)
          .where(and(eq(webhookInbox.orgId, orgId), sql`${webhookInbox.receivedAt}>=now()-interval '24 hours'`));
        const [retries] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(webhookDelivery)
          .where(
            and(
              eq(webhookDelivery.orgId, orgId),
              inArray(webhookDelivery.status, ['retrying', 'failed']),
              sql`${webhookDelivery.updatedAt}>=now()-interval '24 hours'`,
            ),
          );
        const ranked = tx
          .select({
            integrationId: webhookInbox.integrationId,
            receivedAt: webhookInbox.receivedAt,
            eventType: webhookInbox.eventType,
            status: webhookInbox.status,
            position:
              sql<number>`row_number() over (partition by ${webhookInbox.integrationId} order by ${webhookInbox.receivedAt} desc, ${webhookInbox.id} desc)`.as(
                'position',
              ),
          })
          .from(webhookInbox)
          .where(eq(webhookInbox.orgId, orgId))
          .as('ranked');
        const recent = new Map<string, NonNullable<ConnectorDetails['recentEvents']>>();
        for (const e of await tx
          .select()
          .from(ranked)
          .where(sql`${ranked.position} <= 10`)
          .orderBy(ranked.position)) {
          const records = recent.get(e.integrationId) ?? [];
          records.push({ receivedAt: e.receivedAt.toISOString(), eventType: e.eventType, status: e.status });
          recent.set(e.integrationId, records);
        }
        const stats = await tx
          .select({
            id: webhookInbox.integrationId,
            eventCount24h: sql<number>`count(*)::int`,
            eventMedianMs: sql<
              number | null
            >`percentile_cont(0.5) within group(order by extract(epoch from (${webhookInbox.processedAt}-${webhookInbox.receivedAt}))*1000)`,
          })
          .from(webhookInbox)
          .where(and(eq(webhookInbox.orgId, orgId), sql`${webhookInbox.receivedAt}>=now()-interval '24 hours'`))
          .groupBy(webhookInbox.integrationId);
        return {
          inboundEvents24h: inbox!.count,
          medianLatencyMs: inbox!.median,
          failedRetries24h: retries!.count,
          recent,
          stats: new Map(stats.map(({ id, ...values }) => [id, values])),
        };
      });
    },
    async configure(item, settings, enable, replacement) {
      return database.withOrg(item.orgId, async (tx) => {
        const config: Record<string, unknown> = { ...item.config, policies: settings.policies, ...settings.mappings };
        if (item.provider === 'jira') config.projectKey = settings.scope[0];
        const scopeChanged = JSON.stringify(item.scope) !== JSON.stringify(settings.scope);
        if (scopeChanged) {
          delete config.sampleRepo;
          delete config.teamBindings;
        }
        if (replacement || enable || scopeChanged)
          config.checks = [
            { at: new Date().toISOString(), status: 'healthy' },
            ...(checkHistory.safeParse(config.checks).data ?? []),
          ].slice(0, 10);
        const updated = await tx
          .update(externalIntegration)
          .set({
            name: settings.name,
            scope: settings.scope,
            config:
              replacement || enable || scopeChanged
                ? config
                : sql`${externalIntegration.config} || ${JSON.stringify({ policies: settings.policies, ...settings.mappings })}::jsonb`,
            ...(replacement || enable || scopeChanged ? { disabledAt: null, healthStatus: 'healthy' } : {}),
            updatedAt: new Date(),
            version: item.version + 1,
          })
          .where(
            and(
              eq(externalIntegration.orgId, item.orgId),
              eq(externalIntegration.id, item.id),
              eq(externalIntegration.version, item.version),
            ),
          )
          .returning({ id: externalIntegration.id });
        if (!updated.length) return false;
        if (replacement) {
          const { version, ...envelope } = replacement;
          const changed = await tx
            .update(integrationSecret)
            .set({ ...envelope, updatedAt: new Date(), version: version + 1 })
            .where(
              and(
                eq(integrationSecret.orgId, item.orgId),
                eq(integrationSecret.integrationId, item.id),
                eq(integrationSecret.secretKind, envelope.secretKind),
                eq(integrationSecret.version, version),
              ),
            )
            .returning({ id: integrationSecret.id });
          if (!changed.length) throw new FasrunError(ErrorCodes.CONFLICT, 'Credential version changed');
        }
        return true;
      });
    },
    async saveFeishuGroups(item, groups) {
      return database.withOrg(item.orgId, async (tx) => {
        const i = externalIntegration;
        const rows = await tx
          .update(i)
          .set({
            config: sql`${i.config} || ${JSON.stringify({ proactiveGroups: groups })}::jsonb`,
            updatedAt: new Date(),
            version: item.version + 1,
          })
          .where(
            and(
              eq(i.orgId, item.orgId),
              eq(i.id, item.id),
              eq(i.provider, 'feishu'),
              eq(i.version, item.version),
              isNull(i.disabledAt),
              eq(i.healthStatus, 'healthy'),
            ),
          )
          .returning({ id: i.id });
        return rows.length === 1;
      });
    },
    async saveTeamBinding(item, binding) {
      return database.withOrg(item.orgId, async (tx) => {
        const t = externalIntegration;
        const rows = await tx
          .update(t)
          .set({
            config: sql`jsonb_set(${t.config},'{teamBindings}',coalesce(${t.config}->'teamBindings','{}'::jsonb) || ${JSON.stringify({ [binding.teamId]: binding })}::jsonb)`,
            updatedAt: new Date(),
            version: item.version + 1,
          })
          .where(and(eq(t.orgId, item.orgId), eq(t.id, item.id), eq(t.version, item.version), isNull(t.disabledAt)))
          .returning({ id: t.id });
        return rows.length === 1;
      });
    },
    async saveMappings(orgId, id, mappings) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .update(externalIntegration)
          .set({
            config: sql`${externalIntegration.config} || ${JSON.stringify(mappings)}::jsonb`,
            updatedAt: new Date(),
            version: sql`${externalIntegration.version}+1`,
          })
          .where(
            and(
              eq(externalIntegration.orgId, orgId),
              eq(externalIntegration.id, id),
              isNull(externalIntegration.disabledAt),
            ),
          )
          .returning({ id: externalIntegration.id });
        return rows.length === 1;
      });
    },
    async rotateSecret(orgId, id, env, version) {
      return database.withOrg(orgId, async (tx) => {
        const active = and(
          eq(externalIntegration.orgId, orgId),
          eq(externalIntegration.id, id),
          isNull(externalIntegration.disabledAt),
        );
        const [row] = await tx
          .select({ id: externalIntegration.id })
          .from(externalIntegration)
          .where(active)
          .for('update');
        if (!row) return false;
        const updatedAt = new Date();
        const changed = await tx
          .update(integrationSecret)
          .set({ ...env, updatedAt, version: sql`${integrationSecret.version}+1` })
          .where(
            and(
              eq(integrationSecret.orgId, orgId),
              eq(integrationSecret.integrationId, id),
              eq(integrationSecret.secretKind, env.secretKind),
              eq(integrationSecret.version, version),
            ),
          )
          .returning({ id: integrationSecret.id });
        if (!changed.length) return false;
        await tx
          .update(externalIntegration)
          .set({
            updatedAt,
            healthStatus: 'unknown',
            config: sql`${externalIntegration.config} - 'probeLeaseUntil'`,
            version: sql`${externalIntegration.version}+1`,
          })
          .where(active);
        return true;
      });
    },
    // Manual pulls may be label-filtered and open-only. Never advance the reconciliation cursor here.
    async recordIssueSync(orgId, integrationId) {
      await database.withOrg(orgId, async (tx) => {
        await tx
          .update(externalIntegration)
          .set({
            config: sql`jsonb_set(${externalIntegration.config}, '{lastIssueSyncAt}', to_jsonb(clock_timestamp()))`,
            updatedAt: new Date(),
            version: sql`${externalIntegration.version} + 1`,
          })
          .where(
            and(
              eq(externalIntegration.orgId, orgId),
              eq(externalIntegration.id, integrationId),
              eq(externalIntegration.provider, 'github'),
              isNull(externalIntegration.disabledAt),
            ),
          );
      });
    },
    // A successful repository snapshot provides a real read target for wildcard Git credentials.
    // Keep the first target, including any explicit sample selected by the administrator.
    async rememberProbeRepository(item, repo) {
      if (
        !['gitlab', 'gitee', 'custom'].includes(item.provider) ||
        item.config.sampleRepo ||
        !item.scope.every((s) => s.endsWith('/*')) ||
        !matchesIntegrationScope(item.scope, repo)
      )
        return;
      await database.withOrg(item.orgId, async (tx) => {
        await tx
          .update(externalIntegration)
          .set({ config: sql`jsonb_set(${externalIntegration.config}, '{sampleRepo}', to_jsonb(${repo}::text))` })
          .where(
            and(
              eq(externalIntegration.orgId, item.orgId),
              eq(externalIntegration.id, item.id),
              eq(externalIntegration.version, item.version),
              isNull(externalIntegration.disabledAt),
              sql`not (${externalIntegration.config} ? 'sampleRepo')`,
            ),
          );
      });
    },
    async probeTargets(orgId) {
      return database.withOrg(orgId, async (tx) =>
        tx
          .select({
            id: externalIntegration.id,
            provider: externalIntegration.provider,
            version: externalIntegration.version,
          })
          .from(externalIntegration)
          .where(
            and(
              eq(externalIntegration.orgId, orgId),
              isNull(externalIntegration.disabledAt),
              sql`${externalIntegration.config}->>'provider' is distinct from 'alert'`,
              sql`(${externalIntegration.provider} in ('github','jira','feishu') or ${externalIntegration.config} ? 'sampleRepo' or exists (select 1 from jsonb_array_elements_text(to_jsonb(${externalIntegration.scope})) s where s not like '%/*'))`,
            ),
          ),
      );
    },
    async claimProbe(orgId, id, version) {
      // One short DB transaction per claim. Never hold a tenant connection during third-party I/O.
      return database.withOrg(orgId, async (tx) => {
        const lease = new Date(Date.now() + 150000).toISOString();
        const due = new Date(Date.now() - 300000).toISOString();
        const now = new Date().toISOString();
        const config = externalIntegration.config;
        const rows = await tx
          .update(externalIntegration)
          .set({ config: sql`jsonb_set(${config},'{probeLeaseUntil}',to_jsonb(${lease}::text))` })
          .where(
            and(
              eq(externalIntegration.orgId, orgId),
              eq(externalIntegration.id, id),
              eq(externalIntegration.version, version),
              isNull(externalIntegration.disabledAt),
              sql`coalesce(${config}->>'probeLeaseUntil','') <= ${now}`,
              sql`(${externalIntegration.healthStatus} = 'unknown' or coalesce(${config}#>>'{checks,0,at}','') <= ${due} or ${config}#>>'{checks,0,at}' > ${now})`,
            ),
          )
          .returning({ id: externalIntegration.id });
        return rows.length ? lease : undefined;
      });
    },
    async recordIntegrationHealth(orgId, integrationId, status, check) {
      await database.withOrg(orgId, async (tx) => {
        await tx
          .update(externalIntegration)
          .set({
            // Keep the failed sample, but require two consecutive transient scheduled failures
            // to demote a healthy GitHub connector. The previous check is shared by all replicas.
            healthStatus:
              check?.lease && check.transient && status === 'degraded'
                ? sql`case when ${externalIntegration.provider} = 'github'
                 and ${externalIntegration.healthStatus}='healthy'
                 and (${externalIntegration.config} #>> '{checks,0,transient}') is distinct from 'true'
                 then 'healthy' else 'degraded' end`
                : status,
            updatedAt: new Date(),
            ...(check?.lease ? {} : { version: sql`${externalIntegration.version} + 1` }),
            config: sql`jsonb_set(${externalIntegration.config} - 'probeLeaseUntil', '{checks}', jsonb_build_array(${JSON.stringify({ at: new Date().toISOString(), status, source: check?.lease ? 'scheduled' : 'manual', durationMs: check?.durationMs, ...(check?.transient ? { transient: true } : {}) })}::jsonb) || (coalesce(${externalIntegration.config}->'checks','[]'::jsonb) - 9))`,
          })
          .where(
            and(
              eq(externalIntegration.orgId, orgId),
              eq(externalIntegration.id, integrationId),
              check ? eq(externalIntegration.version, check.version) : undefined,
              check?.lease ? sql`${externalIntegration.config}->>'probeLeaseUntil' = ${check.lease}` : undefined,
              inArray(externalIntegration.provider, ['github', 'gitlab', 'gitee', 'custom', 'jira', 'feishu']),
              isNull(externalIntegration.disabledAt),
            ),
          );
      });
    },

    async disableIntegration(orgId, integrationId, disabledAt) {
      return database.withOrg(orgId, async (tx) => {
        const [updated] = await tx
          .update(externalIntegration)
          .set({
            disabledAt,
            healthStatus: 'disabled',
            updatedAt: disabledAt,
            version: sql`${externalIntegration.version} + 1`,
          })
          .where(and(eq(externalIntegration.orgId, orgId), eq(externalIntegration.id, integrationId)))
          .returning();
        if (!updated) return undefined;
        const envelopes = await tx
          .select()
          .from(integrationSecret)
          .where(and(eq(integrationSecret.orgId, orgId), eq(integrationSecret.integrationId, integrationId)));
        return toExternalIntegration(updated, envelopes);
      });
    },

    async listEnvelopes(orgId, integrationId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(integrationSecret)
          .where(and(eq(integrationSecret.orgId, orgId), eq(integrationSecret.integrationId, integrationId)))
          .orderBy(asc(integrationSecret.secretKind));
        return rows.map(toEncryptedSecretEnvelope);
      });
    },
  };
}
