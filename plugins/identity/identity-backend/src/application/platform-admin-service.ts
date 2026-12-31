import { parseSemver, compareSemver } from '@fasrun/plugin-environment-common';
import type { Member } from '@fasrun/plugin-identity-common';
// Platform-level organization provisioning, 5-category platform settings, release approval gates, and backup health monitoring (SF-8 T003, D-3, R-identity-009, TC-PLT-001).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import {
  BACKUP_STALE_THRESHOLD_HOURS,
  CreatePlatformReleaseInputSchema,
  ProvisionOrganizationInputSchema,
  RETENTION_DEFAULT_DAYS,
  RETENTION_MINIMUM_DAYS,
  UpdatePlatformBackupStatusInputSchema,
  UpdatePlatformSettingsInputSchema,
  type PlatformBackupHealthReport,
  type PlatformBackupStatus,
  type PlatformDataRetentionSettings,
  type PlatformOrganizationSummary,
  type PlatformReleaseRecord,
  type PlatformIncompatibleNode,
  type PlatformSettingsDocument,
} from '@fasrun/plugin-identity-common';
import type { AuthzService, PlatformAdminService } from '@fasrun/plugin-identity-node';
import type { IdentityDirectoryRepository } from '../infrastructure/directory-repository.js';
import type { PlatformAdminRepository } from '../infrastructure/personal-and-platform-repository.js';

const SETTINGS_KEY_PLATFORM = 'platform_settings';
const SETTINGS_KEY_ORG_REGISTRY = 'organization_registry';
const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

export interface ProvisionedOrganizationBudgetHook {
  (input: {
    readonly orgId: string;
    readonly monthlyLimitUsd: number;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<void>;
}

export interface CreatePlatformAdminServiceOptions {
  readonly sealMailSecret?: (secret: string) => unknown;
  readonly sendTestFeishu?: (actorId: string, appId: string | null) => Promise<void>;
  readonly sendTestMail?: (recipient: string) => Promise<void>;
  readonly repository: PlatformAdminRepository;
  readonly directoryRepository: IdentityDirectoryRepository;
  readonly authzService: AuthzService;
  readonly audit: AuditService;
  readonly defaultIssuer?: string;
  readonly getOrganizationMetrics?: (
    orgIds: readonly string[],
  ) => Promise<ReadonlyMap<string, NonNullable<PlatformOrganizationSummary['metrics']>>>;
  readonly findAdminId?: (orgId: string, preferred?: string | null) => Promise<string | undefined>;
  readonly inviteAdmin?: (member: Member, actor: string, requestId: string, resend?: boolean) => Promise<unknown>;
  readonly onWelcome?: (orgId: string, memberId: string) => Promise<void>;
  readonly onBudgetUpdated?: ProvisionedOrganizationBudgetHook;
  readonly onTeamCreated?: (orgId: string, teamId: string, requestId: string) => Promise<void>;
  readonly onOrganizationProvisioned?: ProvisionedOrganizationBudgetHook;
  readonly listIncompatibleNodes?: (policy: {
    readonly minNodeVersion: string;
    readonly maxNodeVersion: string | null;
  }) => Promise<readonly PlatformIncompatibleNode[]>;
  readonly clock?: () => Date;
}

const DEFAULT_ISSUER = 'https://auth.fasrun.dev/realms/fasrun';
// Older documents materialized the sample issuer even on unrelated settings changes.
function inheritsIssuer(payload?: Record<string, unknown>) {
  const stored = (payload?.['identityProvider'] as Partial<PlatformSettingsDocument['identityProvider']> | undefined)
    ?.keycloakIssuer;
  return (
    payload?.['usesRuntimeIssuer'] === true ||
    (payload?.['usesRuntimeIssuer'] === undefined && (!stored || stored === DEFAULT_ISSUER))
  );
}
function buildDefaultSettings(nowIso: string): PlatformSettingsDocument {
  return {
    identityProvider: {
      keycloakIssuer: DEFAULT_ISSUER,
      keycloakStatus: 'connected',
      feishuEnabled: false,
      feishuStatus: 'disabled',
      sessionTtlMinutes: 480,
      enforceMfa: true,
      directorySyncCron: '0 */4 * * *',
    },
    domainTls: {
      primaryDomain: 'app.fasrun.dev',
      tlsAutoRenew: true,
      certExpiresAt: null,
      certStatus: 'valid',
    },
    dataRetention: {
      traces: RETENTION_DEFAULT_DAYS.traces,
      logs: RETENTION_DEFAULT_DAYS.logs,
      metrics: RETENTION_DEFAULT_DAYS.metrics,
      productEvents: RETENTION_DEFAULT_DAYS.productEvents,
      assistantConversations: RETENTION_DEFAULT_DAYS.assistantConversations,
      archivedOrgData: RETENTION_DEFAULT_DAYS.archivedOrgData,
      auditRetentionImmutable: true,
    },
    notificationChannels: {
      emailProvider: 'smtp',
      emailSmtpPort: 587,
      emailSmtpSecurity: 'starttls',
      emailSmtpUser: null,
      emailSmtpPasswordConfigured: false,
      emailHttpEndpointUrl: null,
      emailHttpPreset: 'resend',
      emailHttpAuthHeader: 'Authorization',
      emailHttpSecretConfigured: false,
      emailFromAddress: null,
      emailFromName: 'Fasrun 帆驭',
      emailReplyTo: null,
      lastTestRecipient: null,
      lastTestError: null,
      lastTestLatencyMs: null,
      emailEnabled: false,
      emailSmtpHost: null,
      feishuEnabled: false,
      feishuAppId: null,
      lastTestSentAt: null,
      lastTestStatus: 'never',
    },
    pluginSources: {
      npmRegistryUrl: 'https://registry.npmjs.org',
      ociRegistryUrl: 'ghcr.io/fasrun',
      trustedPublishers: ['@fasrun'],
    },
    updatedAt: nowIso,
  };
}

function validateRetentionBounds(next: PlatformDataRetentionSettings): void {
  const checks: Array<{ key: keyof typeof RETENTION_MINIMUM_DAYS; value: number; min: number }> = [
    { key: 'traces', value: next.traces, min: RETENTION_MINIMUM_DAYS.traces },
    { key: 'logs', value: next.logs, min: RETENTION_MINIMUM_DAYS.logs },
    { key: 'metrics', value: next.metrics, min: RETENTION_MINIMUM_DAYS.metrics },
    { key: 'productEvents', value: next.productEvents, min: RETENTION_MINIMUM_DAYS.productEvents },
    {
      key: 'assistantConversations',
      value: next.assistantConversations,
      min: RETENTION_MINIMUM_DAYS.assistantConversations,
    },
    { key: 'archivedOrgData', value: next.archivedOrgData, min: RETENTION_MINIMUM_DAYS.archivedOrgData },
  ];

  for (const item of checks) {
    if (item.value < item.min) {
      throw new FasrunError(
        ErrorCodes.VALIDATION_FAILED,
        `Data retention for "${item.key}" (${item.value} days) is below mandatory minimum (${item.min} days)`,
        {
          field: item.key,
          value: item.value,
          minimumDays: item.min,
          problemCode: 'identity.retention_below_minimum',
        },
      );
    }
  }
}

export function evaluateBackupHealth(status: PlatformBackupStatus, now: Date): PlatformBackupHealthReport {
  const alerts: string[] = [];
  let backupAgeHours: number | null = null;

  if (status.walArchiveFailedCount > 0) {
    alerts.push(`WAL 归档存在 ${status.walArchiveFailedCount} 次失败记录，请立即检查归档链路与对象存储凭据`);
  }
  if (!status.walArchiveHealthy) {
    alerts.push('WAL 归档通道当前标记为不健康');
  }

  if (status.lastFullBackupAt === null) {
    alerts.push('尚未检测到成功的全量备份记录');
  } else {
    backupAgeHours = Math.max(0, (now.getTime() - new Date(status.lastFullBackupAt).getTime()) / MS_PER_HOUR);
    if (backupAgeHours > BACKUP_STALE_THRESHOLD_HOURS) {
      alerts.push(
        `距上次成功全量备份已超过 ${BACKUP_STALE_THRESHOLD_HOURS} 小时（当前 ${backupAgeHours.toFixed(1)} 小时）`,
      );
    }
  }

  return {
    status,
    alertLevel: alerts.length > 0 ? 'critical' : 'ok',
    alerts,
    backupAgeHours: backupAgeHours !== null ? Math.round(backupAgeHours * 10) / 10 : null,
  };
}

function validateNodeVersions(range: { minNodeVersion: string; maxNodeVersion?: string | null | undefined }) {
  const min = parseSemver(range.minNodeVersion);
  const max = range.maxNodeVersion == null ? undefined : parseSemver(range.maxNodeVersion);
  if (!min || max === null || (max && compareSemver(min, max) > 0))
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请填写有效的节点版本，最高版本不得低于最低版本');
}
function resolveDatePatch(incoming: string | null | undefined, existing: string | null | undefined): Date | null {
  if (incoming !== undefined) return incoming ? new Date(incoming) : null;
  return existing ? new Date(existing) : null;
}

function mergeDefined<T extends object>(base: T, patch: { [K in keyof T]?: T[K] | undefined } | undefined): T {
  if (!patch) return base;
  const next = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) {
      (next as Record<string, unknown>)[key] = value;
    }
  }
  return next;
}

export function createPlatformAdminService(options: CreatePlatformAdminServiceOptions): PlatformAdminService {
  const clock = options.clock ?? (() => new Date());

  const loadSettingsDocument = async (): Promise<PlatformSettingsDocument> => {
    const existing = await options.repository.getPlatformSetting(SETTINGS_KEY_PLATFORM);
    const defaults = buildDefaultSettings(clock().toISOString());
    const runtime = options.defaultIssuer?.trim();
    if (!existing)
      return runtime
        ? { ...defaults, identityProvider: { ...defaults.identityProvider, keycloakIssuer: runtime } }
        : defaults;
    const p = existing.payload as Partial<PlatformSettingsDocument>;
    return {
      identityProvider: {
        ...defaults.identityProvider,
        ...(p.identityProvider ?? {}),
        ...(runtime && inheritsIssuer(existing.payload) ? { keycloakIssuer: runtime } : {}),
      },
      domainTls: { ...defaults.domainTls, ...(p.domainTls ?? {}) },
      dataRetention: {
        ...defaults.dataRetention,
        ...(p.dataRetention ?? {}),
        auditRetentionImmutable: true,
      },
      notificationChannels: { ...defaults.notificationChannels, ...(p.notificationChannels ?? {}) },
      pluginSources: { ...defaults.pluginSources, ...(p.pluginSources ?? {}) },
      updatedAt: existing.updatedAt,
    };
  };

  const loadOrgRegistry = async (): Promise<PlatformOrganizationSummary[]> => {
    const existing = await options.repository.getPlatformSetting(SETTINGS_KEY_ORG_REGISTRY);
    if (!existing) return [];
    const items = existing.payload['items'];
    return Array.isArray(items) ? (items as PlatformOrganizationSummary[]) : [];
  };

  const saveOrgRegistry = async (items: readonly PlatformOrganizationSummary[], actorId: string) => {
    await options.repository.upsertPlatformSetting({
      settingKey: SETTINGS_KEY_ORG_REGISTRY,
      payload: { items: [...items] },
      actorId,
      now: clock(),
    });
  };

  return {
    async listOrganizations({ includeMetrics = true } = {}): Promise<readonly PlatformOrganizationSummary[]> {
      const registry = (await loadOrgRegistry()).filter((r) => r.orgId !== PLATFORM_ORG_ID);
      const metrics = includeMetrics ? await options.getOrganizationMetrics?.(registry.map((r) => r.orgId)) : undefined;
      return Promise.all(
        registry.map(async (entry) => {
          const org = await options.directoryRepository.getOrganization(entry.orgId);
          const counts = metrics?.get(entry.orgId);
          // Keep the designated administrator private to provisioning and invite rotation.
          return {
            ...entry,
            firstAdminMemberId: null,
            firstAdminEmail: null,
            name: org?.name ?? entry.name,
            ...(counts
              ? {
                  metrics: {
                    teamCount: counts.teamCount,
                    activeMemberCount: counts.activeMemberCount,
                    onlineNodeCount: counts.onlineNodeCount,
                  },
                }
              : {}),
          };
        }),
      );
    },

    async resendFirstAdminInvite({ orgId, actorId, requestId }) {
      if (orgId === PLATFORM_ORG_ID) throw new FasrunError(ErrorCodes.FORBIDDEN, '平台组织不支持重发首管邀请');
      const org = await options.directoryRepository.getOrganization(orgId);
      if (!org) throw new FasrunError(ErrorCodes.NOT_FOUND, '组织不存在');
      const entry = (await loadOrgRegistry()).find((r) => r.orgId === orgId);
      if (org.archivedAt || entry?.status === 'archived')
        throw new FasrunError(ErrorCodes.CONFLICT, '已归档的组织不能重发邀请');
      const id = options.findAdminId
        ? await options.findAdminId(orgId, entry?.firstAdminMemberId)
        : entry?.firstAdminMemberId;
      const admin = id ? await options.directoryRepository.getMemberById(orgId, id) : undefined;
      if (!admin || admin.deactivatedAt || admin.suspended || !options.inviteAdmin)
        throw new FasrunError(ErrorCodes.CONFLICT, '找不到可邀请的活跃组织管理员');
      const invitations = await options.inviteAdmin(admin, actorId, requestId, true);
      await options.audit.record(
        { orgId: PLATFORM_ORG_ID, actorId, requestId },
        'platform.organization_admin_invite_resent',
        { targetOrgId: orgId, organizationName: org.name },
      );
      return { email: admin.email, invitations };
    },
    async updateOrganization(input) {
      const registry = await loadOrgRegistry();
      let existing = registry.find((r) => r.orgId === input.orgId);
      if (!existing && input.orgId !== PLATFORM_ORG_ID) {
        const org = await options.directoryRepository.getOrganization(input.orgId);
        if (org) {
          existing = {
            orgId: org.id,
            name: org.name,
            slug: org.slug,
            status: org.archivedAt ? 'archived' : org.deactivatedAt ? 'deactivated' : 'active',
            firstAdminMemberId: null,
            firstAdminEmail: null,
            initialMonthlyBudgetUsd: null,
            maxPatDays: org.maxPatDays,
            deactivatedAt: org.deactivatedAt,
            archivedAt: org.archivedAt,
            retentionCleanupAfter: org.retentionCleanupAfter,
            createdAt: org.createdAt,
            updatedAt: org.updatedAt,
          };
          registry.push(existing);
        }
      }
      if (
        !existing ||
        existing.status === 'archived' ||
        input.orgId === PLATFORM_ORG_ID ||
        (input.reactivate && existing.status !== 'deactivated')
      )
        throw new FasrunError(ErrorCodes.CONFLICT, '组织不存在或状态不支持此操作');
      const updated = await options.directoryRepository.updateOrganization?.(input.orgId, {
        ...(input.name ? { name: input.name } : {}),
        ...(input.maxPatDays ? { maxPatDays: input.maxPatDays } : {}),
        ...(input.reactivate ? { deactivatedAt: null } : {}),
      });
      if (!updated) throw new FasrunError(ErrorCodes.CONFLICT, '组织不存在或已归档');
      if (input.initialMonthlyBudgetUsd !== undefined)
        await options.onBudgetUpdated?.({ ...input, monthlyLimitUsd: input.initialMonthlyBudgetUsd });
      const summary: PlatformOrganizationSummary = {
        ...existing,
        name: updated.name,
        maxPatDays: updated.maxPatDays,
        initialMonthlyBudgetUsd: input.initialMonthlyBudgetUsd ?? existing.initialMonthlyBudgetUsd,
        status: input.reactivate ? 'active' : existing.status,
        deactivatedAt: updated.deactivatedAt,
        updatedAt: clock().toISOString(),
      };
      await saveOrgRegistry(
        registry.map((r) => (r.orgId === input.orgId ? summary : r)),
        input.actorId,
      );
      await options.audit.record(
        { orgId: PLATFORM_ORG_ID, actorId: input.actorId, requestId: input.requestId },
        input.reactivate ? 'platform.organization_reactivated' : 'platform.organization_updated',
        { ...input },
      );
      return summary;
    },
    async provisionOrganization(input) {
      const parsed = ProvisionOrganizationInputSchema.parse(input.payload);
      const registry = await loadOrgRegistry();
      if (registry.some((o) => o.slug.toLowerCase() === parsed.slug.toLowerCase())) {
        throw new FasrunError(ErrorCodes.CONFLICT, `Organization slug "${parsed.slug}" already exists`, {
          slug: parsed.slug,
          problemCode: 'identity.organization_slug_conflict',
        });
      }

      const org = await options.directoryRepository.createOrganization({
        name: parsed.name,
        slug: parsed.slug,
        maxPatDays: parsed.maxPatDays,
        createdBy: input.actorId,
      });

      const firstAdmin = await options.directoryRepository.createMember({
        orgId: org.id,
        name: parsed.firstAdminName,
        email: parsed.firstAdminEmail,
        source: 'invite',
        createdBy: input.actorId,
      });

      const team = await options.directoryRepository.createTeam({
        orgId: org.id,
        name: '默认团队',
        slug: 'default',
        createdBy: input.actorId,
      });
      await options.directoryRepository.addMemberToTeam({
        orgId: org.id,
        teamId: team.id,
        memberId: firstAdmin.id,
        createdBy: input.actorId,
      });

      await options.authzService.assignRole({
        orgId: org.id,
        memberId: firstAdmin.id,
        roleCode: 'org_admin',
        scopeType: 'organization',
        scopeRefId: org.id,
        actorId: input.actorId,
        requestId: input.requestId,
      });

      if (options.onOrganizationProvisioned) {
        await options.onOrganizationProvisioned({
          orgId: org.id,
          monthlyLimitUsd: parsed.initialMonthlyBudgetUsd,
          actorId: input.actorId,
          requestId: input.requestId,
        });
      }

      const nowIso = clock().toISOString();
      const summary: PlatformOrganizationSummary = {
        orgId: org.id,
        name: org.name,
        slug: org.slug,
        status: 'active',
        firstAdminMemberId: firstAdmin.id,
        firstAdminEmail: firstAdmin.email,
        initialMonthlyBudgetUsd: parsed.initialMonthlyBudgetUsd,
        maxPatDays: org.maxPatDays,
        deactivatedAt: null,
        archivedAt: null,
        retentionCleanupAfter: null,
        createdAt: org.createdAt,
        updatedAt: nowIso,
      };
      await saveOrgRegistry([summary, ...registry], input.actorId);
      try {
        await options.onTeamCreated?.(org.id, team.id, input.requestId);
      } catch {
        // The host logs preset failures. The registered organization remains usable and presets can be imported later.
      }

      await options.audit.record(
        { orgId: PLATFORM_ORG_ID, actorId: input.actorId, requestId: input.requestId },
        'platform.organization_provisioned',
        {
          orgId: org.id,
          slug: org.slug,
          name: org.name,
          defaultTeamId: team.id,
          firstAdminMemberId: firstAdmin.id,
          firstAdminEmail: firstAdmin.email,
          initialMonthlyBudgetUsd: parsed.initialMonthlyBudgetUsd,
          maxPatDays: org.maxPatDays,
        },
      );

      const invitations = await options.inviteAdmin?.(firstAdmin, input.actorId, input.requestId);
      return { organization: summary, firstAdmin, ...(invitations ? { invitations } : {}) };
    },

    async deactivateOrganization(input): Promise<PlatformOrganizationSummary> {
      if (input.orgId === PLATFORM_ORG_ID)
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'Platform organization is protected', {
          problemCode: 'identity.platform_org_protected',
        });
      const now = clock();
      const updatedOrg = await options.directoryRepository.deactivateOrganization(input.orgId, now);
      if (!updatedOrg) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Organization "${input.orgId}" not found`, {
          orgId: input.orgId,
          problemCode: 'identity.organization_not_found',
        });
      }

      const registry = await loadOrgRegistry();
      const existing = registry.find((o) => o.orgId === input.orgId);
      const summary: PlatformOrganizationSummary = {
        orgId: updatedOrg.id,
        name: updatedOrg.name,
        slug: updatedOrg.slug,
        status: 'deactivated',
        firstAdminMemberId: existing?.firstAdminMemberId ?? null,
        firstAdminEmail: existing?.firstAdminEmail ?? null,
        initialMonthlyBudgetUsd: existing?.initialMonthlyBudgetUsd ?? null,
        maxPatDays: updatedOrg.maxPatDays,
        deactivatedAt: updatedOrg.deactivatedAt,
        archivedAt: updatedOrg.archivedAt,
        retentionCleanupAfter: updatedOrg.retentionCleanupAfter,
        createdAt: updatedOrg.createdAt,
        updatedAt: now.toISOString(),
      };
      const nextRegistry = existing
        ? registry.map((o) => (o.orgId === input.orgId ? summary : o))
        : [summary, ...registry];
      await saveOrgRegistry(nextRegistry, input.actorId);

      await options.audit.record(
        { orgId: PLATFORM_ORG_ID, actorId: input.actorId, requestId: input.requestId },
        'platform.organization_deactivated',
        { orgId: updatedOrg.id, reason: input.reason ?? 'deactivated_by_platform_admin' },
      );

      return summary;
    },

    async archiveOrganization(input): Promise<PlatformOrganizationSummary> {
      if (input.orgId === PLATFORM_ORG_ID)
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'Platform organization is protected', {
          problemCode: 'identity.platform_org_protected',
        });
      const now = clock();
      const settings = await loadSettingsDocument();
      const retentionDays = Math.max(RETENTION_MINIMUM_DAYS.archivedOrgData, settings.dataRetention.archivedOrgData);
      const cleanupAfter = new Date(now.getTime() + retentionDays * MS_PER_DAY);

      // Archive marks retention window for business data; append-only audit events & authorization records are NEVER deleted (R-identity-009).
      const updatedOrg = await options.directoryRepository.archiveOrganization(input.orgId, now, cleanupAfter);
      if (!updatedOrg) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Organization "${input.orgId}" not found`, {
          orgId: input.orgId,
          problemCode: 'identity.organization_not_found',
        });
      }

      const registry = await loadOrgRegistry();
      const existing = registry.find((o) => o.orgId === input.orgId);
      const summary: PlatformOrganizationSummary = {
        orgId: updatedOrg.id,
        name: updatedOrg.name,
        slug: updatedOrg.slug,
        status: 'archived',
        firstAdminMemberId: existing?.firstAdminMemberId ?? null,
        firstAdminEmail: existing?.firstAdminEmail ?? null,
        initialMonthlyBudgetUsd: existing?.initialMonthlyBudgetUsd ?? null,
        maxPatDays: updatedOrg.maxPatDays,
        deactivatedAt: updatedOrg.deactivatedAt,
        archivedAt: updatedOrg.archivedAt,
        retentionCleanupAfter: updatedOrg.retentionCleanupAfter,
        createdAt: updatedOrg.createdAt,
        updatedAt: now.toISOString(),
      };
      const nextRegistry = existing
        ? registry.map((o) => (o.orgId === input.orgId ? summary : o))
        : [summary, ...registry];
      await saveOrgRegistry(nextRegistry, input.actorId);

      await options.audit.record(
        { orgId: PLATFORM_ORG_ID, actorId: input.actorId, requestId: input.requestId },
        'platform.organization_archived',
        {
          orgId: updatedOrg.id,
          archivedAt: updatedOrg.archivedAt,
          retentionCleanupAfter: updatedOrg.retentionCleanupAfter,
          auditAndAuthorizationPreserved: true,
          reason: input.reason ?? 'archived_by_platform_admin',
        },
      );

      return summary;
    },

    getSettings(): Promise<PlatformSettingsDocument> {
      return loadSettingsDocument();
    },

    async updateSettings(input): Promise<PlatformSettingsDocument> {
      const parsed = UpdatePlatformSettingsInputSchema.parse(input.payload);
      if (parsed.dataRetention?.auditRetentionDays !== undefined) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          'Audit event retention is immutable and cannot be shortened or overridden',
          {
            problemCode: 'identity.audit_retention_immutable',
          },
        );
      }

      const current = await loadSettingsDocument();
      const nextRetention: PlatformDataRetentionSettings = {
        traces: parsed.dataRetention?.traces ?? current.dataRetention.traces,
        logs: parsed.dataRetention?.logs ?? current.dataRetention.logs,
        metrics: parsed.dataRetention?.metrics ?? current.dataRetention.metrics,
        productEvents: parsed.dataRetention?.productEvents ?? current.dataRetention.productEvents,
        assistantConversations:
          parsed.dataRetention?.assistantConversations ?? current.dataRetention.assistantConversations,
        archivedOrgData: parsed.dataRetention?.archivedOrgData ?? current.dataRetention.archivedOrgData,
        auditRetentionImmutable: true,
      };
      validateRetentionBounds(nextRetention);

      const now = clock();
      const { emailSmtpPassword, emailHttpSecret, ...changes } = parsed.notificationChannels ?? {};
      const saved = await options.repository.getPlatformSetting(SETTINGS_KEY_PLATFORM);
      const usesRuntimeIssuer = parsed.identityProvider?.keycloakIssuer === undefined && inheritsIssuer(saved?.payload);
      const mailSecrets = {
        ...(saved?.payload['mailSecrets'] as Record<string, unknown>),
      };
      const channels = mergeDefined(current.notificationChannels, changes);
      for (const [kind, value, changed] of [
        [
          'smtp',
          emailSmtpPassword,
          channels.emailSmtpHost !== current.notificationChannels.emailSmtpHost ||
            channels.emailSmtpPort !== current.notificationChannels.emailSmtpPort ||
            channels.emailSmtpSecurity !== current.notificationChannels.emailSmtpSecurity,
        ],
        ['http', emailHttpSecret, channels.emailHttpEndpointUrl !== current.notificationChannels.emailHttpEndpointUrl],
      ] as const) {
        if (value) {
          if (!options.sealMailSecret)
            throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Mail encryption is not configured');
          mailSecrets[kind] = options.sealMailSecret(value);
        } else if (changed || value === null) delete mailSecrets[kind];
      }
      const nextDoc: PlatformSettingsDocument = {
        identityProvider: mergeDefined(current.identityProvider, parsed.identityProvider),
        domainTls: mergeDefined(current.domainTls, parsed.domainTls),
        dataRetention: nextRetention,
        notificationChannels: {
          ...channels,
          emailHttpSecretConfigured: !!mailSecrets['http'],
          emailSmtpPasswordConfigured: !!mailSecrets['smtp'],
          ...(parsed.notificationChannels
            ? {
                lastTestStatus: 'never',
                lastTestError: null,
                lastTestSentAt: null,
                lastTestLatencyMs: null,
                lastTestRecipient: null,
              }
            : {}),
        },
        pluginSources: mergeDefined(current.pluginSources, parsed.pluginSources),
        updatedAt: now.toISOString(),
      };

      await options.repository.upsertPlatformSetting({
        settingKey: SETTINGS_KEY_PLATFORM,
        payload: { ...nextDoc, mailSecrets, usesRuntimeIssuer },
        actorId: input.actorId,
        now,
      });

      await options.audit.record(
        { orgId: PLATFORM_ORG_ID, actorId: input.actorId, requestId: input.requestId },
        'platform.settings_updated',
        {
          updatedCategories: Object.keys(parsed),
          dataRetention: nextRetention,
        },
      );

      return nextDoc;
    },

    async testNotificationChannel(input) {
      const current = await loadSettingsDocument();
      const now = clock();
      const feishu = input.channel === 'feishu';
      const recipient = feishu ? input.actorId : input.recipientEmail?.trim();
      if (feishu && (!current.notificationChannels.feishuEnabled || !options.sendTestFeishu))
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请配置飞书通知通道', {
          problemCode: 'identity.feishu_unconfigured',
        });
      if (
        !feishu &&
        (input.channel !== 'email' ||
          !current.notificationChannels.emailEnabled ||
          !options.sendTestMail ||
          !recipient ||
          !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(recipient) ||
          recipient.length > 254)
      )
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Configure email and provide a valid recipient', {
          problemCode: 'identity.mail_unconfigured',
        });
      const started = Date.now();
      let failure: string | null = null;
      try {
        if (feishu) await options.sendTestFeishu!(input.actorId, current.notificationChannels.feishuAppId);
        else await options.sendTestMail!(recipient!);
      } catch (e) {
        failure = feishu
          ? '飞书测试投递失败，请检查应用与账号绑定'
          : e instanceof Error &&
              /^Mail (HTTP \d{3}|SMTP \d{3}|timeout|host forbidden|configuration invalid|connection failed)$/.test(
                e.message,
              )
            ? e.message
            : 'Mail connection failed';
      }
      const latencyMs = Date.now() - started;
      const saved = await options.repository.getPlatformSetting(SETTINGS_KEY_PLATFORM);
      if (saved?.updatedAt !== current.updatedAt) throw new FasrunError(ErrorCodes.CONFLICT, 'Mail settings changed');
      const testedAt = now.toISOString();
      const nextDoc: PlatformSettingsDocument = {
        ...current,
        notificationChannels: {
          ...current.notificationChannels,
          lastTestSentAt: testedAt,
          lastTestStatus: failure ? 'failed' : 'ok',
          lastTestRecipient: recipient ?? null,
          lastTestLatencyMs: latencyMs,
          lastTestError: failure,
        },
        updatedAt: testedAt,
      };
      await options.repository.upsertPlatformSetting({
        settingKey: SETTINGS_KEY_PLATFORM,
        payload: {
          ...nextDoc,
          mailSecrets: saved?.payload['mailSecrets'],
          usesRuntimeIssuer: inheritsIssuer(saved?.payload),
        },
        actorId: input.actorId,
        now,
      });
      await options.audit.record(
        { orgId: PLATFORM_ORG_ID, actorId: input.actorId, requestId: input.requestId },
        'platform.notification_channel_tested',
        { channel: input.channel, testedAt, latencyMs, failure },
      );
      if (failure)
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, failure, {
          problemCode: feishu ? 'identity.feishu_test_failed' : 'identity.mail_test_failed',
        });
      return { ok: true as const, channel: input.channel, testedAt, latencyMs };
    },

    async listReleases() {
      const items = await options.repository.listPlatformReleaseRecords();
      const latest = items[0];
      const incompatibleMachines =
        latest && options.listIncompatibleNodes
          ? await options.listIncompatibleNodes({
              minNodeVersion: latest.minNodeVersion,
              maxNodeVersion: latest.maxNodeVersion,
            })
          : [];
      return { items, incompatibleMachines };
    },

    async createRelease(input): Promise<PlatformReleaseRecord> {
      const parsed = CreatePlatformReleaseInputSchema.parse(input.payload);
      validateNodeVersions(parsed);
      const now = clock();
      const created = await options.repository.insertPlatformReleaseRecord({
        componentVersion: parsed.componentVersion,
        releaseType: parsed.releaseType,
        minNodeVersion: parsed.minNodeVersion,
        maxNodeVersion: parsed.maxNodeVersion ?? null,
        stagingAcceptanceStatus: parsed.stagingAcceptanceStatus,
        stagingAcceptanceRef: parsed.stagingAcceptanceRef ?? null,
        stagingAcceptedAt: parsed.stagingAcceptanceStatus === 'passed' ? now : null,
        notes: parsed.notes,
        createdBy: input.actorId,
      });

      await options.audit.record(
        { orgId: PLATFORM_ORG_ID, actorId: input.actorId, requestId: input.requestId },
        'platform.release_created',
        {
          releaseId: created.id,
          componentVersion: created.componentVersion,
          releaseType: created.releaseType,
          stagingAcceptanceStatus: created.stagingAcceptanceStatus,
        },
      );

      return created;
    },

    async approveRelease(input): Promise<PlatformReleaseRecord> {
      const existing = await options.repository.getPlatformReleaseRecordById(input.releaseId);
      if (!existing) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Platform release "${input.releaseId}" not found`, {
          releaseId: input.releaseId,
          problemCode: 'identity.release_not_found',
        });
      }

      if (
        (existing.releaseType === 'minor' || existing.releaseType === 'major') &&
        existing.stagingAcceptanceStatus !== 'passed'
      ) {
        await options.audit.record(
          { orgId: PLATFORM_ORG_ID, actorId: input.actorId, requestId: input.requestId },
          'platform.release_approval_blocked',
          {
            releaseId: existing.id,
            componentVersion: existing.componentVersion,
            releaseType: existing.releaseType,
            stagingAcceptanceStatus: existing.stagingAcceptanceStatus,
            reason: 'staging_acceptance_required',
          },
        );
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Approving ${existing.releaseType} release "${existing.componentVersion}" requires a passed staging acceptance record`,
          {
            releaseId: existing.id,
            releaseType: existing.releaseType,
            stagingAcceptanceStatus: existing.stagingAcceptanceStatus,
            problemCode: 'identity.staging_acceptance_required',
          },
        );
      }

      const now = clock();
      validateNodeVersions(existing);
      const approved = (await options.repository.approvePlatformReleaseRecord({
        releaseId: existing.id,
        approvedBy: input.actorId,
        approvedAt: now,
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      }))!;

      await options.audit.record(
        { orgId: PLATFORM_ORG_ID, actorId: input.actorId, requestId: input.requestId },
        'platform.release_approved',
        {
          releaseId: approved.id,
          componentVersion: approved.componentVersion,
          releaseType: approved.releaseType,
          stagingAcceptanceRef: approved.stagingAcceptanceRef,
        },
      );

      return approved;
    },

    async getBackupStatus(): Promise<PlatformBackupHealthReport> {
      const existing = await options.repository.getLatestPlatformBackupStatus();
      const now = clock();
      const status: PlatformBackupStatus = existing ?? {
        id: newId('pbs'),
        lastFullBackupAt: null,
        walArchiveHealthy: true,
        walArchiveFailedCount: 0,
        objectStorageLastBackupAt: null,
        lastDrillAt: null,
        lastDrillStatus: 'not_run',
        offlineKeyCustodians: [],
        notes: '',
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        createdBy: 'system',
        version: 1,
      };
      return evaluateBackupHealth(status, now);
    },

    async updateBackupStatus(input): Promise<PlatformBackupHealthReport> {
      const parsed = UpdatePlatformBackupStatusInputSchema.parse(input.payload);
      const existing = await options.repository.getLatestPlatformBackupStatus();
      const now = clock();
      const saved = await options.repository.upsertPlatformBackupStatus({
        lastFullBackupAt: resolveDatePatch(parsed.lastFullBackupAt, existing?.lastFullBackupAt),
        walArchiveHealthy: parsed.walArchiveHealthy ?? existing?.walArchiveHealthy ?? true,
        walArchiveFailedCount: parsed.walArchiveFailedCount ?? existing?.walArchiveFailedCount ?? 0,
        objectStorageLastBackupAt: resolveDatePatch(
          parsed.objectStorageLastBackupAt,
          existing?.objectStorageLastBackupAt,
        ),
        lastDrillAt: resolveDatePatch(parsed.lastDrillAt, existing?.lastDrillAt),
        lastDrillStatus: parsed.lastDrillStatus ?? existing?.lastDrillStatus ?? 'not_run',
        offlineKeyCustodians: parsed.offlineKeyCustodians ?? existing?.offlineKeyCustodians ?? [],
        notes: parsed.notes ?? existing?.notes ?? '',
        actorId: input.actorId,
        now,
      });

      const report = evaluateBackupHealth(saved, now);
      await options.audit.record(
        { orgId: PLATFORM_ORG_ID, actorId: input.actorId, requestId: input.requestId },
        'platform.backup_status_updated',
        {
          backupStatusId: saved.id,
          walArchiveFailedCount: saved.walArchiveFailedCount,
          walArchiveHealthy: saved.walArchiveHealthy,
          alertLevel: report.alertLevel,
        },
      );

      return report;
    },
  };
}
