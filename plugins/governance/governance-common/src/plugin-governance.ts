// Shared contracts for third-party plugin distribution, security review SoD, approval, config hierarchy,
// permission grants, and trusted publishers (SF-9 T001, D-1, R-platform-023, C5).
import { z } from 'zod';

export const PLUGIN_DISTRIBUTION_SOURCES = ['npm', 'oci', 'offline_bundle'] as const;
export type PluginDistributionSource = (typeof PLUGIN_DISTRIBUTION_SOURCES)[number];

export const PLUGIN_GOVERNANCE_RUNTIME_MODES = ['in_process', 'wasm_sandbox', 'container'] as const;
export type PluginGovernanceRuntimeMode = (typeof PLUGIN_GOVERNANCE_RUNTIME_MODES)[number];

export const PLUGIN_INSTALLATION_STATUSES = [
  'installed',
  'enabled',
  'running',
  'stopped',
  'disabled',
  'uninstalled',
] as const;
export type PluginInstallationStatus = (typeof PLUGIN_INSTALLATION_STATUSES)[number];

export const PLUGIN_REVIEW_REQUEST_KINDS = ['install', 'upgrade', 'disable', 'uninstall'] as const;
export type PluginReviewRequestKind = (typeof PLUGIN_REVIEW_REQUEST_KINDS)[number];

export const PLUGIN_REVIEW_REQUEST_STATUSES = [
  'pending_security_review',
  'security_reviewed',
  'approved',
  'rejected',
] as const;
export type PluginReviewRequestStatus = (typeof PLUGIN_REVIEW_REQUEST_STATUSES)[number];

export const PLUGIN_CONFIG_SCOPE_TYPES = ['organization', 'team', 'project'] as const;
export type PluginConfigScopeType = (typeof PLUGIN_CONFIG_SCOPE_TYPES)[number];

export const PluginPermissionGrantSchema = z
  .object({
    permissionCode: z.string().min(1).max(120),
    roles: z.array(z.string().min(1).max(80)).min(1),
  })
  .strict();
export type PluginPermissionGrant = z.infer<typeof PluginPermissionGrantSchema>;

export const RequestPluginGovernanceInputSchema = z
  .object({
    kind: z.enum(PLUGIN_REVIEW_REQUEST_KINDS).default('install'),
    source: z.enum(PLUGIN_DISTRIBUTION_SOURCES).default('npm'),
    artifactRef: z.string().min(1).max(400),
    manifest: z.record(z.string(), z.unknown()),
    targetTeamIds: z.array(z.string().min(1).max(120)).optional(),
    targetProjectIds: z.array(z.string().min(1).max(120)).optional(),
    contractTestReport: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
export type RequestPluginGovernanceInput = z.infer<typeof RequestPluginGovernanceInputSchema>;

export const SecurityReviewPluginInputSchema = z
  .object({
    decision: z.enum(['approve', 'reject']),
    notes: z.string().min(1).max(1000).optional(),
  })
  .strict();
export type SecurityReviewPluginInput = z.infer<typeof SecurityReviewPluginInputSchema>;

export const ApprovePluginRequestInputSchema = z
  .object({
    decision: z.enum(['approve', 'reject']),
    reason: z.string().min(1).max(1000).optional(),
    permissionGrants: z.array(PluginPermissionGrantSchema).optional(),
  })
  .strict();
export type ApprovePluginRequestInput = z.infer<typeof ApprovePluginRequestInputSchema>;

export const UpsertPluginConfigInputSchema = z
  .object({
    scopeType: z.enum(PLUGIN_CONFIG_SCOPE_TYPES),
    scopeRefId: z.string().min(1).max(200),
    values: z.record(z.string(), z.unknown()),
  })
  .strict();
export type UpsertPluginConfigInput = z.infer<typeof UpsertPluginConfigInputSchema>;

export const PluginLifecycleTransitionInputSchema = z
  .object({
    action: z.enum(['enable', 'start', 'stop', 'disable', 'uninstall', 'rollback']),
    reason: z.string().min(1).max(500).optional(),
  })
  .strict();
export type PluginLifecycleTransitionInput = z.infer<typeof PluginLifecycleTransitionInputSchema>;

export const RegisterTrustedPublisherInputSchema = z
  .object({
    publisher: z.string().min(1).max(120),
    signingKeyRef: z.string().min(1).max(200),
    notes: z.string().max(500).optional(),
  })
  .strict();
export type RegisterTrustedPublisherInput = z.infer<typeof RegisterTrustedPublisherInputSchema>;

export interface PluginPermissionDiffSummary {
  readonly hasAddedPermissions: boolean;
  readonly addedPlatformServices: readonly string[];
  readonly addedOutboundDomains: readonly string[];
  readonly addedDataCategories: readonly string[];
  readonly addedPublishEvents: readonly string[];
  readonly addedSubscribeEvents: readonly string[];
  readonly addedPermissionPoints: readonly string[];
}

export interface PluginDeprecationNotice {
  readonly deprecated: boolean;
  readonly contractVersion?: string;
  readonly deprecationEndVersion?: string;
}

export interface PluginInstallationRecord {
  readonly circuitState?: 'closed' | 'half_open' | 'open';
  readonly trustedPublisher?: boolean;
  readonly id: string;
  readonly orgId: string;
  readonly pluginName: string;
  readonly version: string;
  readonly previousVersion: string | null;
  readonly publisher: string;
  readonly runtimeMode: PluginGovernanceRuntimeMode;
  readonly source: PluginDistributionSource;
  readonly artifactRef: string;
  readonly contentSha256: string;
  readonly status: PluginInstallationStatus;
  readonly manifest: Readonly<Record<string, unknown>>;
  readonly grantedPermissions: readonly PluginPermissionGrant[];
  readonly targetTeamIds: readonly string[];
  readonly targetProjectIds: readonly string[];
  readonly businessDataPreserved: boolean;
  readonly deprecationNotice: PluginDeprecationNotice;
  readonly installedBy: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly versionLock: number;
}

export interface PluginReviewRequestRecord {
  readonly requestedByName?: string;
  readonly securityReviewedByName?: string;
  readonly approvedByName?: string;
  readonly reviewCode?: string;
  readonly id: string;
  readonly orgId: string;
  readonly pluginName: string;
  readonly targetVersion: string;
  readonly publisher: string;
  readonly runtimeMode: PluginGovernanceRuntimeMode;
  readonly kind: PluginReviewRequestKind;
  readonly source: PluginDistributionSource;
  readonly artifactRef: string;
  readonly manifest: Readonly<Record<string, unknown>>;
  readonly permissionDiff: PluginPermissionDiffSummary;
  readonly requiresSecurityReview: boolean;
  readonly status: PluginReviewRequestStatus;
  readonly requestedBy: string;
  readonly securityReviewedBy: string | null;
  readonly securityReviewedAt: string | null;
  readonly securityReviewNotes: string | null;
  readonly approvedBy: string | null;
  readonly approvedAt: string | null;
  readonly decisionReason: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PluginConfigRecord {
  readonly id: string;
  readonly orgId: string;
  readonly installationId: string;
  readonly scopeType: PluginConfigScopeType;
  readonly scopeRefId: string;
  readonly values: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface TrustedPublisherRecord {
  readonly id: string;
  readonly publisher: string;
  readonly signingKeyRef: string;
  readonly notes: string | null;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}
