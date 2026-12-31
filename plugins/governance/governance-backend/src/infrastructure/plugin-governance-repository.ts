import { builtIns } from '../application/plugin-catalog.js';
import { formatReviewCode } from '@fasrun/contracts-core';
import { nextDisplaySequence } from '@fasrun/backend-defaults';
// RLS-scoped PostgreSQL repository for third-party plugin installations, review requests, hierarchical configs,
// and platform trusted publishers (SF-9 T001, D-1, R-platform-023). Row types stay strictly in infrastructure.
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type {
  PluginConfigRecord,
  PluginConfigScopeType,
  PluginDeprecationNotice,
  PluginDistributionSource,
  PluginGovernanceRuntimeMode,
  PluginInstallationRecord,
  PluginInstallationStatus,
  PluginPermissionDiffSummary,
  PluginPermissionGrant,
  PluginReviewRequestKind,
  PluginReviewRequestRecord,
  PluginReviewRequestStatus,
  TrustedPublisherRecord,
} from '@fasrun/plugin-governance-common';
import { and, desc, eq } from 'drizzle-orm';
import { pluginConfig, pluginInstallation, pluginReviewRequest, pluginTrustedPublisher } from './schema/index.js';

function computeDeprecationNotice(manifest: Readonly<Record<string, unknown>>): PluginDeprecationNotice {
  const caps = Array.isArray(manifest['capabilities']) ? manifest['capabilities'] : [];
  for (const cap of caps) {
    if (cap && typeof cap === 'object' && 'contractVersion' in cap) {
      const rawCv = (cap as Record<string, unknown>)['contractVersion'];
      const cv = typeof rawCv === 'string' ? rawCv : '1.0';
      if (cv.startsWith('0.')) {
        return { deprecated: true, contractVersion: cv, deprecationEndVersion: '2.0.0' };
      }
    }
  }
  return { deprecated: false };
}

function toInstallation(row: typeof pluginInstallation.$inferSelect): PluginInstallationRecord {
  let manifest = row.manifest as Readonly<Record<string, unknown>>;
  // Expose the optional signing reference for tenants seeded before webhook support without rewriting their settings.
  if (row.pluginName === 'fasrun.builtin.linear-ticket' && manifest['builtIn'] === true) {
    const fields = manifest['configSchema'] as { key: string }[] | undefined;
    const signing = builtIns
      .find((b) => b.manifest.name === row.pluginName)
      ?.manifest.configSchema.find((f) => f.key === 'webhookSecretRef');
    if (signing && Array.isArray(fields) && !fields.some((f) => f.key === signing.key))
      manifest = { ...manifest, configSchema: [...fields, signing] };
  }
  return {
    id: row.id,
    orgId: row.orgId,
    pluginName: row.pluginName,
    version: row.pluginVersion,
    previousVersion: row.previousVersion,
    publisher: row.publisher,
    runtimeMode: row.runtimeMode as PluginGovernanceRuntimeMode,
    source: row.source as PluginDistributionSource,
    artifactRef: row.artifactRef,
    contentSha256: row.contentSha256,
    status: row.status as PluginInstallationStatus,
    manifest,
    grantedPermissions: row.grantedPermissions as readonly PluginPermissionGrant[],
    targetTeamIds: row.targetTeamIds,
    targetProjectIds: row.targetProjectIds,
    businessDataPreserved: row.businessDataPreserved,
    deprecationNotice: computeDeprecationNotice(manifest),
    installedBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    versionLock: row.version,
  };
}

function toReviewRequest(row: typeof pluginReviewRequest.$inferSelect): PluginReviewRequestRecord {
  return {
    reviewCode: row.reviewCode,
    id: row.id,
    orgId: row.orgId,
    pluginName: row.pluginName,
    targetVersion: row.targetVersion,
    publisher: row.publisher,
    runtimeMode: row.runtimeMode as PluginGovernanceRuntimeMode,
    kind: row.kind as PluginReviewRequestKind,
    source: row.source as PluginDistributionSource,
    artifactRef: row.artifactRef,
    manifest: row.manifest,
    permissionDiff: row.permissionDiff as unknown as PluginPermissionDiffSummary,
    requiresSecurityReview: row.requiresSecurityReview,
    status: row.status as PluginReviewRequestStatus,
    requestedBy: row.requestedBy,
    securityReviewedBy: row.securityReviewedBy,
    securityReviewedAt: row.securityReviewedAt ? row.securityReviewedAt.toISOString() : null,
    securityReviewNotes: row.securityReviewNotes,
    approvedBy: row.approvedBy,
    approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
    decisionReason: row.decisionReason,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toPluginConfig(row: typeof pluginConfig.$inferSelect): PluginConfigRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    installationId: row.installationId,
    scopeType: row.scopeType as PluginConfigScopeType,
    scopeRefId: row.scopeRefId,
    values: row.values,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toTrustedPublisher(row: typeof pluginTrustedPublisher.$inferSelect): TrustedPublisherRecord {
  return {
    id: row.id,
    publisher: row.publisher,
    signingKeyRef: row.signingKeyRef,
    notes: row.notes,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export interface PluginGovernanceRepository {
  seedPublisher(publisher: string, signingKeyRef: string, actor: string): Promise<void>;
  seedInstallations(orgId: string, entries: typeof builtIns, actor: string): Promise<void>;
  listInstallations(orgId: string): Promise<readonly PluginInstallationRecord[]>;
  getInstallationById(orgId: string, id: string): Promise<PluginInstallationRecord | undefined>;
  getInstallationByName(orgId: string, pluginName: string): Promise<PluginInstallationRecord | undefined>;
  upsertInstallation(input: {
    readonly orgId: string;
    readonly pluginName: string;
    readonly pluginVersion: string;
    readonly previousVersion: string | null;
    readonly publisher: string;
    readonly runtimeMode: PluginGovernanceRuntimeMode;
    readonly source: PluginDistributionSource;
    readonly artifactRef: string;
    readonly contentSha256: string;
    readonly status: PluginInstallationStatus;
    readonly manifest: Record<string, unknown>;
    readonly grantedPermissions: readonly PluginPermissionGrant[];
    readonly targetTeamIds: readonly string[];
    readonly targetProjectIds: readonly string[];
    readonly businessDataPreserved: boolean;
    readonly actorId: string;
  }): Promise<PluginInstallationRecord>;
  updateInstallationStatus(input: {
    readonly orgId: string;
    readonly id: string;
    readonly status: PluginInstallationStatus;
    readonly pluginVersion?: string;
    readonly previousVersion?: string | null;
    readonly businessDataPreserved?: boolean;
  }): Promise<PluginInstallationRecord | undefined>;
  listReviewRequests(orgId: string): Promise<readonly PluginReviewRequestRecord[]>;
  getReviewRequestById(
    orgId: string,
    id: string,
  ): Promise<
    | {
        readonly record: PluginReviewRequestRecord;
        readonly targetTeamIds: readonly string[];
        readonly targetProjectIds: readonly string[];
      }
    | undefined
  >;
  createReviewRequest(input: {
    readonly orgId: string;
    readonly pluginName: string;
    readonly targetVersion: string;
    readonly publisher: string;
    readonly runtimeMode: PluginGovernanceRuntimeMode;
    readonly kind: PluginReviewRequestKind;
    readonly source: PluginDistributionSource;
    readonly artifactRef: string;
    readonly manifest: Record<string, unknown>;
    readonly permissionDiff: PluginPermissionDiffSummary;
    readonly requiresSecurityReview: boolean;
    readonly status: PluginReviewRequestStatus;
    readonly requestedBy: string;
    readonly targetTeamIds: readonly string[];
    readonly targetProjectIds: readonly string[];
  }): Promise<PluginReviewRequestRecord>;
  recordSecurityReview(input: {
    readonly orgId: string;
    readonly id: string;
    readonly reviewerId: string;
    readonly status: PluginReviewRequestStatus;
    readonly notes: string | null;
  }): Promise<PluginReviewRequestRecord | undefined>;
  recordApprovalDecision(input: {
    readonly orgId: string;
    readonly id: string;
    readonly approverId: string;
    readonly status: 'approved' | 'rejected';
    readonly reason: string | null;
  }): Promise<PluginReviewRequestRecord | undefined>;
  upsertConfig(input: {
    readonly orgId: string;
    readonly installationId: string;
    readonly scopeType: PluginConfigScopeType;
    readonly scopeRefId: string;
    readonly values: Record<string, unknown>;
    readonly actorId: string;
  }): Promise<PluginConfigRecord>;
  listConfigsForInstallation(orgId: string, installationId: string): Promise<readonly PluginConfigRecord[]>;
  listTrustedPublishers(): Promise<readonly TrustedPublisherRecord[]>;
  isTrustedPublisher(publisher: string): Promise<boolean>;
  upsertTrustedPublisher(input: {
    readonly publisher: string;
    readonly signingKeyRef: string;
    readonly notes: string | null;
    readonly actorId: string;
  }): Promise<TrustedPublisherRecord>;
}

export function createPluginGovernanceRepository(dbService: OrgScopedDatabaseService): PluginGovernanceRepository {
  return {
    async seedPublisher(publisher, signingKeyRef, createdBy) {
      await dbService.db
        .insert(pluginTrustedPublisher)
        .values({ id: newId('ptp'), publisher, signingKeyRef, createdBy })
        .onConflictDoNothing();
    },
    async seedInstallations(orgId, entries, createdBy) {
      await dbService.withOrg(orgId, async (tx) => {
        for (const { manifest, source, artifactRef } of entries) {
          const [added] = await tx
            .insert(pluginInstallation)
            .values({
              id: newId('pli'),
              orgId,
              pluginName: manifest.name,
              pluginVersion: manifest.version,
              publisher: manifest.publisher,
              runtimeMode: manifest.runtimeMode,
              source,
              artifactRef,
              contentSha256: manifest.integrity.contentSha256,
              status: manifest.runtimeMode === 'in_process' ? 'running' : 'stopped',
              manifest,
              createdBy,
              grantedPermissions: manifest.permissionPoints.map((p) => ({
                permissionCode: p.code,
                roles: p.suggestedRoles,
              })),
              targetTeamIds: [],
              targetProjectIds: [],
              businessDataPreserved: true,
            })
            .onConflictDoNothing({ target: [pluginInstallation.orgId, pluginInstallation.pluginName] })
            .returning();
          const row =
            added ??
            (
              await tx
                .select()
                .from(pluginInstallation)
                .where(and(eq(pluginInstallation.orgId, orgId), eq(pluginInstallation.pluginName, manifest.name)))
            )[0];
          if (!row || row.createdBy !== createdBy || row.status === 'uninstalled') continue;
          await tx
            .insert(pluginConfig)
            .values({
              id: newId('plc'),
              orgId,
              installationId: row.id,
              scopeType: 'organization',
              scopeRefId: orgId,
              values: Object.fromEntries(manifest.configSchema.map((f) => [f.key, f.defaultValue])),
              createdBy,
            })
            .onConflictDoNothing();
        }
      });
    },
    async listInstallations(orgId) {
      return dbService.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(pluginInstallation)
          .where(eq(pluginInstallation.orgId, orgId))
          .orderBy(desc(pluginInstallation.createdAt));
        return rows.map(toInstallation);
      });
    },

    async getInstallationById(orgId, id) {
      return dbService.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(pluginInstallation)
          .where(and(eq(pluginInstallation.orgId, orgId), eq(pluginInstallation.id, id)));
        return row ? toInstallation(row) : undefined;
      });
    },

    async getInstallationByName(orgId, pluginName) {
      return dbService.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(pluginInstallation)
          .where(and(eq(pluginInstallation.orgId, orgId), eq(pluginInstallation.pluginName, pluginName)));
        return row ? toInstallation(row) : undefined;
      });
    },

    async upsertInstallation(input) {
      return dbService.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(pluginInstallation)
          .where(and(eq(pluginInstallation.orgId, input.orgId), eq(pluginInstallation.pluginName, input.pluginName)));
        if (existing) {
          const [updated] = await tx
            .update(pluginInstallation)
            .set({
              pluginVersion: input.pluginVersion,
              previousVersion: input.previousVersion,
              publisher: input.publisher,
              runtimeMode: input.runtimeMode,
              source: input.source,
              artifactRef: input.artifactRef,
              contentSha256: input.contentSha256,
              status: input.status,
              manifest: input.manifest,
              grantedPermissions: [...input.grantedPermissions],
              targetTeamIds: [...input.targetTeamIds],
              targetProjectIds: [...input.targetProjectIds],
              businessDataPreserved: input.businessDataPreserved,
              updatedAt: new Date(),
              version: existing.version + 1,
            })
            .where(and(eq(pluginInstallation.orgId, input.orgId), eq(pluginInstallation.id, existing.id)))
            .returning();
          return toInstallation(updated!);
        }
        const [inserted] = await tx
          .insert(pluginInstallation)
          .values({
            id: newId('pli'),
            orgId: input.orgId,
            pluginName: input.pluginName,
            pluginVersion: input.pluginVersion,
            previousVersion: input.previousVersion,
            publisher: input.publisher,
            runtimeMode: input.runtimeMode,
            source: input.source,
            artifactRef: input.artifactRef,
            contentSha256: input.contentSha256,
            status: input.status,
            manifest: input.manifest,
            grantedPermissions: [...input.grantedPermissions],
            targetTeamIds: [...input.targetTeamIds],
            targetProjectIds: [...input.targetProjectIds],
            businessDataPreserved: input.businessDataPreserved,
            createdBy: input.actorId,
          })
          .returning();
        return toInstallation(inserted!);
      });
    },

    async updateInstallationStatus(input) {
      return dbService.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(pluginInstallation)
          .where(and(eq(pluginInstallation.orgId, input.orgId), eq(pluginInstallation.id, input.id)));
        if (!existing) return undefined;
        const [updated] = await tx
          .update(pluginInstallation)
          .set({
            status: input.status,
            ...(input.pluginVersion !== undefined ? { pluginVersion: input.pluginVersion } : {}),
            ...(input.previousVersion !== undefined ? { previousVersion: input.previousVersion } : {}),
            ...(input.businessDataPreserved !== undefined
              ? { businessDataPreserved: input.businessDataPreserved }
              : {}),
            updatedAt: new Date(),
            version: existing.version + 1,
          })
          .where(and(eq(pluginInstallation.orgId, input.orgId), eq(pluginInstallation.id, input.id)))
          .returning();
        return updated ? toInstallation(updated) : undefined;
      });
    },

    async listReviewRequests(orgId) {
      return dbService.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(pluginReviewRequest)
          .where(eq(pluginReviewRequest.orgId, orgId))
          .orderBy(desc(pluginReviewRequest.createdAt));
        return rows.map(toReviewRequest);
      });
    },

    async getReviewRequestById(orgId, id) {
      return dbService.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(pluginReviewRequest)
          .where(and(eq(pluginReviewRequest.orgId, orgId), eq(pluginReviewRequest.id, id)));
        return row
          ? { record: toReviewRequest(row), targetTeamIds: row.targetTeamIds, targetProjectIds: row.targetProjectIds }
          : undefined;
      });
    },

    async createReviewRequest(input) {
      return dbService.withOrg(input.orgId, async (tx) => {
        const reviewSeq = await nextDisplaySequence(
          tx,
          input.orgId,
          pluginReviewRequest,
          pluginReviewRequest.reviewSeq,
          1000,
        );
        const [inserted] = await tx
          .insert(pluginReviewRequest)
          .values({
            reviewSeq,
            reviewCode: formatReviewCode(reviewSeq),
            id: newId('plr'),
            orgId: input.orgId,
            pluginName: input.pluginName,
            targetVersion: input.targetVersion,
            publisher: input.publisher,
            runtimeMode: input.runtimeMode,
            kind: input.kind,
            source: input.source,
            artifactRef: input.artifactRef,
            manifest: input.manifest,
            permissionDiff: input.permissionDiff as unknown as Record<string, unknown>,
            requiresSecurityReview: input.requiresSecurityReview,
            status: input.status,
            requestedBy: input.requestedBy,
            targetTeamIds: [...input.targetTeamIds],
            targetProjectIds: [...input.targetProjectIds],
            createdBy: input.requestedBy,
          })
          .returning();
        return toReviewRequest(inserted!);
      });
    },

    async recordSecurityReview(input) {
      return dbService.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(pluginReviewRequest)
          .where(and(eq(pluginReviewRequest.orgId, input.orgId), eq(pluginReviewRequest.id, input.id)));
        if (!existing) return undefined;
        const [updated] = await tx
          .update(pluginReviewRequest)
          .set({
            status: input.status,
            securityReviewedBy: input.reviewerId,
            securityReviewedAt: new Date(),
            securityReviewNotes: input.notes,
            updatedAt: new Date(),
            version: existing.version + 1,
          })
          .where(
            and(
              eq(pluginReviewRequest.orgId, input.orgId),
              eq(pluginReviewRequest.id, input.id),
              eq(pluginReviewRequest.status, 'pending_security_review'),
            ),
          )
          .returning();
        return updated ? toReviewRequest(updated) : undefined;
      });
    },

    async recordApprovalDecision(input) {
      return dbService.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(pluginReviewRequest)
          .where(and(eq(pluginReviewRequest.orgId, input.orgId), eq(pluginReviewRequest.id, input.id)));
        if (!existing) return undefined;
        const [updated] = await tx
          .update(pluginReviewRequest)
          .set({
            status: input.status,
            approvedBy: input.approverId,
            approvedAt: new Date(),
            decisionReason: input.reason,
            updatedAt: new Date(),
            version: existing.version + 1,
          })
          .where(
            and(
              eq(pluginReviewRequest.orgId, input.orgId),
              eq(pluginReviewRequest.id, input.id),
              eq(pluginReviewRequest.status, 'security_reviewed'),
            ),
          )
          .returning();
        return updated ? toReviewRequest(updated) : undefined;
      });
    },

    async upsertConfig(input) {
      return dbService.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(pluginConfig)
          .where(
            and(
              eq(pluginConfig.orgId, input.orgId),
              eq(pluginConfig.installationId, input.installationId),
              eq(pluginConfig.scopeType, input.scopeType),
              eq(pluginConfig.scopeRefId, input.scopeRefId),
            ),
          );
        if (existing) {
          const [updated] = await tx
            .update(pluginConfig)
            .set({
              values: input.values,
              updatedAt: new Date(),
              version: existing.version + 1,
            })
            .where(and(eq(pluginConfig.orgId, input.orgId), eq(pluginConfig.id, existing.id)))
            .returning();
          return toPluginConfig(updated!);
        }
        const [inserted] = await tx
          .insert(pluginConfig)
          .values({
            id: newId('plc'),
            orgId: input.orgId,
            installationId: input.installationId,
            scopeType: input.scopeType,
            scopeRefId: input.scopeRefId,
            values: input.values,
            createdBy: input.actorId,
          })
          .returning();
        return toPluginConfig(inserted!);
      });
    },

    async listConfigsForInstallation(orgId, installationId) {
      return dbService.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(pluginConfig)
          .where(and(eq(pluginConfig.orgId, orgId), eq(pluginConfig.installationId, installationId)));
        return rows.map(toPluginConfig);
      });
    },

    async listTrustedPublishers() {
      const rows = await dbService.db
        .select()
        .from(pluginTrustedPublisher)
        .orderBy(desc(pluginTrustedPublisher.createdAt));
      return rows.map(toTrustedPublisher);
    },

    async isTrustedPublisher(publisher) {
      const [row] = await dbService.db
        .select()
        .from(pluginTrustedPublisher)
        .where(eq(pluginTrustedPublisher.publisher, publisher));
      return Boolean(row);
    },

    async upsertTrustedPublisher(input) {
      const [existing] = await dbService.db
        .select()
        .from(pluginTrustedPublisher)
        .where(eq(pluginTrustedPublisher.publisher, input.publisher));
      if (existing) {
        const [updated] = await dbService.db
          .update(pluginTrustedPublisher)
          .set({
            signingKeyRef: input.signingKeyRef,
            notes: input.notes,
            updatedAt: new Date(),
            version: existing.version + 1,
          })
          .where(eq(pluginTrustedPublisher.id, existing.id))
          .returning();
        return toTrustedPublisher(updated!);
      }
      const [inserted] = await dbService.db
        .insert(pluginTrustedPublisher)
        .values({
          id: newId('ptp'),
          publisher: input.publisher,
          signingKeyRef: input.signingKeyRef,
          notes: input.notes,
          createdBy: input.actorId,
        })
        .returning();
      return toTrustedPublisher(inserted!);
    },
  };
}
