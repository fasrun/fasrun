// PostgreSQL repository for connect.external_integration and connect.integration_secret (SF-5 T007, D-7).
// Runs ONLY on fasrun-core-svc (connectStorePlugin); stores opaque AES-256-GCM envelopes and never sees plaintext or master keys.
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type {
  EncryptedSecretEnvelope,
  EncryptedSecretEnvelopePayload,
  ExternalIntegration,
  IntegrationHealthStatus,
  IntegrationProvider,
  IntegrationSecretKind,
} from '@fasrun/plugin-connect-common';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { externalIntegration, integrationSecret } from './schema/index.js';

function toExternalIntegration(
  row: typeof externalIntegration.$inferSelect,
  envelopes: readonly (typeof integrationSecret.$inferSelect)[],
): ExternalIntegration {
  const primary = envelopes.find((e) => e.secretKind === 'private_key') ?? envelopes[0];
  return {
    id: row.id,
    orgId: row.orgId,
    provider: row.provider as IntegrationProvider,
    name: row.name,
    scope: [...row.scope],
    config: { ...row.config },
    healthStatus: row.healthStatus as IntegrationHealthStatus,
    disabledAt: row.disabledAt ? row.disabledAt.toISOString() : null,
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
  findIntegrationById(orgId: string, integrationId: string): Promise<ExternalIntegration | undefined>;
  listIntegrations(orgId: string): Promise<readonly ExternalIntegration[]>;
  recordGithubHealth(orgId: string, integrationId: string, status: 'healthy' | 'degraded'): Promise<void>;
  disableIntegration(orgId: string, integrationId: string, disabledAt: Date): Promise<ExternalIntegration | undefined>;
  listEnvelopes(orgId: string, integrationId: string): Promise<readonly EncryptedSecretEnvelope[]>;
}

export function createConnectStoreRepository(database: OrgScopedDatabaseService): ConnectStoreRepository {
  return {
    async createIntegrationWithEnvelopes(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const integrationId = newId('int');
        const [created] = await tx
          .insert(externalIntegration)
          .values({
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

    async recordGithubHealth(orgId, integrationId, status) {
      await database.withOrg(orgId, async (tx) => {
        await tx
          .update(externalIntegration)
          .set({ healthStatus: status, updatedAt: new Date(), version: sql`${externalIntegration.version} + 1` })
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
