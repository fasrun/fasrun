// Platform-level organization provisioning, 5-category platform settings, release gating, and backup status contracts (SF-8 T003, D-3, R-identity-009, TC-PLT-001).
import { z } from 'zod';

/** Mandatory minimum data retention periods in days (R-identity-009.S1, TC-PLT-001). */
export const RETENTION_MINIMUM_DAYS = {
  traces: 3,
  logs: 7,
  metrics: 30,
  productEvents: 30,
  assistantConversations: 7,
  archivedOrgData: 30,
} as const;

/** Default platform data retention periods in days (R-identity-009). */
export const RETENTION_DEFAULT_DAYS = {
  traces: 14,
  logs: 30,
  metrics: 395,
  productEvents: 90,
  assistantConversations: 30,
  archivedOrgData: 90,
} as const;

/** Maximum allowed hours since last successful full backup before raising critical alert (R-identity-009). */
export const BACKUP_STALE_THRESHOLD_HOURS = 26;

export const PLATFORM_ORG_STATUSES = ['active', 'deactivated', 'archived'] as const;
export type PlatformOrganizationStatus = (typeof PLATFORM_ORG_STATUSES)[number];

export const RELEASE_TYPES = ['patch', 'minor', 'major'] as const;
export type ReleaseType = (typeof RELEASE_TYPES)[number];

export const STAGING_ACCEPTANCE_STATUSES = ['not_run', 'failed', 'passed'] as const;
export type StagingAcceptanceStatus = (typeof STAGING_ACCEPTANCE_STATUSES)[number];

export const RELEASE_APPROVAL_STATUSES = ['draft', 'approved', 'rolled_out', 'rejected'] as const;
export type ReleaseApprovalStatus = (typeof RELEASE_APPROVAL_STATUSES)[number];

export const BACKUP_DRILL_STATUSES = ['not_run', 'passed', 'failed'] as const;
export type BackupDrillStatus = (typeof BACKUP_DRILL_STATUSES)[number];

export interface PlatformOrganizationSummary {
  readonly metrics?: {
    readonly teamCount: number;
    readonly activeMemberCount: number;
    readonly onlineNodeCount: number;
  };
  readonly orgId: string;
  readonly name: string;
  readonly slug: string;
  readonly status: PlatformOrganizationStatus;
  readonly firstAdminMemberId: string | null;
  readonly firstAdminEmail: string | null;
  readonly initialMonthlyBudgetUsd: number | null;
  readonly maxPatDays: number;
  readonly deactivatedAt: string | null;
  readonly archivedAt: string | null;
  readonly retentionCleanupAfter: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export const ProvisionOrganizationInputSchema = z.object({
  name: z.string().trim().min(1).max(200),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(
      /^[a-z0-9][a-z0-9-]*$/i,
      'Slug must start with a letter or digit and contain only letters, digits and hyphens',
    ),
  firstAdminName: z.string().trim().min(1).max(200),
  firstAdminEmail: z.string().trim().email().max(320),
  initialMonthlyBudgetUsd: z.number().nonnegative().max(10_000_000).optional().default(500),
  maxPatDays: z.number().int().min(1).max(90).optional().default(90),
});

export type ProvisionOrganizationPayload = z.infer<typeof ProvisionOrganizationInputSchema>;

export interface PlatformIdentityProviderSettings {
  readonly keycloakIssuer: string;
  readonly keycloakStatus: 'connected' | 'degraded' | 'disabled';
  readonly feishuEnabled: boolean;
  readonly feishuStatus: 'configured' | 'connected' | 'degraded' | 'disabled';
  readonly sessionTtlMinutes: number;
  readonly enforceMfa: boolean;
  readonly directorySyncCron: string;
}

export interface PlatformDomainTlsSettings {
  readonly primaryDomain: string;
  readonly tlsAutoRenew: boolean;
  readonly certExpiresAt: string | null;
  readonly certStatus: 'valid' | 'expiring_soon' | 'expired';
}

export interface PlatformDataRetentionSettings {
  readonly traces: number;
  readonly logs: number;
  readonly metrics: number;
  readonly productEvents: number;
  readonly assistantConversations: number;
  readonly archivedOrgData: number;
  readonly auditRetentionImmutable: true;
}

export interface PlatformNotificationChannelsSettings {
  readonly emailProvider?: 'smtp' | 'http_api';
  readonly emailSmtpPort?: number;
  readonly emailSmtpSecurity?: 'starttls' | 'tls' | 'none';
  readonly emailSmtpUser?: string | null;
  readonly emailSmtpPasswordConfigured?: boolean;
  readonly emailHttpEndpointUrl?: string | null;
  readonly emailHttpPreset?: 'resend' | 'generic_webhook';
  readonly emailHttpAuthHeader?: string;
  readonly emailHttpSecretConfigured?: boolean;
  readonly emailFromAddress?: string | null;
  readonly emailFromName?: string;
  readonly emailReplyTo?: string | null;
  readonly lastTestRecipient?: string | null;
  readonly lastTestError?: string | null;
  readonly lastTestLatencyMs?: number | null;
  readonly emailEnabled: boolean;
  readonly emailSmtpHost: string | null;
  readonly feishuEnabled: boolean;
  readonly feishuAppId: string | null;
  readonly lastTestSentAt: string | null;
  readonly lastTestStatus: 'never' | 'ok' | 'failed';
}

export interface PlatformPluginSourcesSettings {
  readonly npmRegistryUrl: string;
  readonly ociRegistryUrl: string;
  readonly trustedPublishers: readonly string[];
}

export interface PlatformSettingsDocument {
  readonly identityProvider: PlatformIdentityProviderSettings;
  readonly domainTls: PlatformDomainTlsSettings;
  readonly dataRetention: PlatformDataRetentionSettings;
  readonly notificationChannels: PlatformNotificationChannelsSettings;
  readonly pluginSources: PlatformPluginSourcesSettings;
  readonly updatedAt: string;
}

export const UpdatePlatformSettingsInputSchema = z.object({
  identityProvider: z
    .object({
      keycloakIssuer: z.string().trim().url().optional(),
      keycloakStatus: z.enum(['connected', 'degraded', 'disabled']).optional(),
      feishuEnabled: z.boolean().optional(),
      feishuStatus: z.enum(['configured', 'connected', 'degraded', 'disabled']).optional(),
      sessionTtlMinutes: z.number().int().min(5).max(43200).optional(),
      enforceMfa: z.boolean().optional(),
      directorySyncCron: z.string().trim().min(5).max(100).optional(),
    })
    .optional(),
  domainTls: z
    .object({
      primaryDomain: z.string().trim().min(1).max(255).optional(),
      tlsAutoRenew: z.boolean().optional(),
      certExpiresAt: z.string().datetime().nullable().optional(),
      certStatus: z.enum(['valid', 'expiring_soon', 'expired']).optional(),
    })
    .optional(),
  dataRetention: z
    .object({
      traces: z.number().int().optional(),
      logs: z.number().int().optional(),
      metrics: z.number().int().optional(),
      productEvents: z.number().int().optional(),
      assistantConversations: z.number().int().optional(),
      archivedOrgData: z.number().int().optional(),
      /** Any attempt to pass a finite audit retention override is rejected as immutable. */
      auditRetentionDays: z.number().int().optional(),
    })
    .optional(),
  notificationChannels: z
    .object({
      emailEnabled: z.boolean().optional(),
      emailSmtpHost: z
        .string()
        .trim()
        .max(255)
        .regex(/^[\w.:-]+$/)
        .nullable()
        .optional(),
      emailProvider: z.enum(['smtp', 'http_api']).optional(),
      emailSmtpPort: z.number().int().min(1).max(65535).optional(),
      emailSmtpSecurity: z.enum(['starttls', 'tls', 'none']).optional(),
      emailSmtpUser: z
        .string()
        .max(255)
        .regex(/^[^\r\n\0]*$/)
        .nullable()
        .optional(),
      emailSmtpPassword: z.string().min(1).max(4096).nullable().optional(),
      emailHttpEndpointUrl: z
        .string()
        .url()
        .max(1024)
        .refine((value) => {
          try {
            const u = new URL(value);
            return (
              !u.password &&
              !u.username &&
              !u.search &&
              !u.hash &&
              (u.protocol === 'https:' ||
                (typeof process !== 'undefined' &&
                  process.env['NODE_ENV'] === 'test' &&
                  u.protocol === 'http:' &&
                  u.hostname === '127.0.0.1'))
            );
          } catch {
            return false;
          }
        })
        .nullable()
        .optional(),
      emailHttpPreset: z.enum(['resend', 'generic_webhook']).optional(),
      emailHttpAuthHeader: z
        .string()
        .regex(/^(authorization|api-key|x-[a-z0-9-]{1,80})$/i)
        .optional(),
      emailHttpSecret: z
        .string()
        .min(1)
        .max(4096)
        .regex(/^[^\r\n]+$/)
        .nullable()
        .optional(),
      emailFromAddress: z.string().email().nullable().optional(),
      emailFromName: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .regex(/^[^<>\r\n]+$/)
        .optional(),
      emailReplyTo: z.string().email().nullable().optional(),
      feishuEnabled: z.boolean().optional(),
      feishuAppId: z.string().trim().max(128).nullable().optional(),
    })
    .optional(),
  pluginSources: z
    .object({
      npmRegistryUrl: z.string().trim().url().optional(),
      ociRegistryUrl: z.string().trim().min(1).max(255).optional(),
      trustedPublishers: z.array(z.string().trim().min(1).max(120)).max(100).optional(),
    })
    .optional(),
});

export type UpdatePlatformSettingsPayload = z.infer<typeof UpdatePlatformSettingsInputSchema>;

export interface PlatformIncompatibleNode {
  readonly orgId: string;
  readonly orgName?: string;
  readonly nodeId: string;
  readonly name: string;
  readonly version: string;
}

export interface PlatformReleaseRecord {
  readonly id: string;
  readonly componentVersion: string;
  readonly releaseType: ReleaseType;
  readonly minNodeVersion: string;
  readonly maxNodeVersion: string | null;
  readonly stagingAcceptanceStatus: StagingAcceptanceStatus;
  readonly stagingAcceptanceRef: string | null;
  readonly stagingAcceptedAt: string | null;
  readonly approvalStatus: ReleaseApprovalStatus;
  readonly approvedBy: string | null;
  readonly approvedAt: string | null;
  readonly notes: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export const CreatePlatformReleaseInputSchema = z.object({
  componentVersion: z.string().trim().min(1).max(64),
  releaseType: z.enum(RELEASE_TYPES),
  minNodeVersion: z.string().trim().min(1).max(64),
  maxNodeVersion: z.string().trim().min(1).max(64).nullable().optional(),
  stagingAcceptanceStatus: z.enum(STAGING_ACCEPTANCE_STATUSES).optional().default('not_run'),
  stagingAcceptanceRef: z.string().trim().max(256).nullable().optional(),
  notes: z.string().trim().max(2000).optional().default(''),
});

export type CreatePlatformReleasePayload = z.infer<typeof CreatePlatformReleaseInputSchema>;

export const ApprovePlatformReleaseInputSchema = z.object({
  notes: z.string().trim().max(1000).optional(),
});

export interface PlatformBackupStatus {
  readonly id: string;
  readonly lastFullBackupAt: string | null;
  readonly walArchiveHealthy: boolean;
  readonly walArchiveFailedCount: number;
  readonly objectStorageLastBackupAt: string | null;
  readonly lastDrillAt: string | null;
  readonly lastDrillStatus: BackupDrillStatus;
  readonly offlineKeyCustodians: readonly string[];
  readonly notes: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface PlatformBackupHealthReport {
  readonly status: PlatformBackupStatus;
  readonly alertLevel: 'ok' | 'critical';
  readonly alerts: readonly string[];
  readonly backupAgeHours: number | null;
}

export const UpdatePlatformBackupStatusInputSchema = z.object({
  lastFullBackupAt: z.string().datetime().nullable().optional(),
  walArchiveHealthy: z.boolean().optional(),
  walArchiveFailedCount: z.number().int().min(0).optional(),
  objectStorageLastBackupAt: z.string().datetime().nullable().optional(),
  lastDrillAt: z.string().datetime().nullable().optional(),
  lastDrillStatus: z.enum(BACKUP_DRILL_STATUSES).optional(),
  offlineKeyCustodians: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
  notes: z.string().trim().max(2000).optional(),
});

export type UpdatePlatformBackupStatusPayload = z.infer<typeof UpdatePlatformBackupStatusInputSchema>;
