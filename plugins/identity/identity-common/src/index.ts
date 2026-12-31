export { ROLE_LABELS_ZH, roleLabelZh, roleNotificationLabel, personName } from './role-labels.js';
export {
  computeAgentPermissions,
  type AgentIdentity,
  type AuthorizationCheckpointResult,
  type AuthorizationRecord,
  type AuthorizationRequestStrength,
  type AuthorizationRevocation,
  type IssuedAgentToken,
  type VerifiedAgentToken,
} from './authorization.js';
export {
  PLATFORM_ONLY_PERMISSIONS,
  APPROVAL_PERMISSIONS,
  BUILT_IN_PERMISSION_MATRIX,
  BUILT_IN_ROLE_CODES,
  TEAM_GROUP_ROLES,
  DYNAMIC_PRINCIPAL_DOMAINS,
  PERMISSION_MATRIX_VERSION,
  PERMISSION_POINTS,
  TEAM_SERVICE_SCOPES,
  type AuthzCheckRequest,
  type AuthzDecision,
  type AuthzResourceContext,
  type BuiltInPermissionRuleDefinition,
  type BuiltInRoleCode,
  type DynamicPrincipalDomain,
  type EffectivePermissionEntry,
  type EffectivePermissionsResponse,
  type PermissionPoint,
  type PermissionRule,
  type RoleAssignment,
  type RoleScopeType,
} from './rbac.js';
export {
  ADMIN_CONSOLE_ROLE_CODES,
  isAdminConsoleRole,
  type AboutFasrunResponse,
  type AboutMemberNode,
  type AboutNodeVersionPolicy,
  type AccessibleScopesResponse,
  type DeviceAuthConfirmRequest,
  type DeviceAuthConfirmResponse,
  type DeviceAuthStartRequest,
  type DeviceAuthStartResponse,
  type DeviceAuthStatus,
  type DeviceAuthTokenErrorCode,
  type DeviceAuthTokenErrorResponse,
  type DeviceAuthTokenRequest,
  type DeviceAuthTokenResult,
  type DeviceAuthTokenSuccessResponse,
  type ResolvedRequestScope,
  type ScopeOrganizationEntry,
  type ScopeTeamEntry,
  type ThirdPartyLicenseEntry,
} from './portal.js';
export {
  AssignRoleInputSchema,
  ConfirmExternalLinkInputSchema,
  CreateMemberInputSchema,
  CreateServiceAccountInputSchema,
  DeactivateMemberInputSchema,
  DIRECTORY_SYNC_STATUSES,
  DirectorySyncExternalLinkSchema,
  DirectorySyncInputSchema,
  DirectorySyncMemberEntrySchema,
  HUMAN_ONLY_ROLE_SET,
  HUMAN_ONLY_ROLES,
  isHumanOnlyRole,
  IssueServiceAccountTokenInputSchema,
  OFFBOARDING_TRIGGERS,
  RotateServiceAccountTokenInputSchema,
  SERVICE_ACCOUNT_SCOPE_TYPES,
  type AssignRolePayload,
  type CreateMemberPayload,
  type CreateServiceAccountPayload,
  type DirectorySyncMemberEntry,
  type DirectorySyncPayload,
  type DirectorySyncRun,
  type DirectorySyncStatus,
  type HumanOnlyRoleCode,
  type IssuedServiceAccountToken,
  type IssueServiceAccountTokenPayload,
  type MemberOffboardingResult,
  type MemberOffboardingStep1Result,
  type MemberOffboardingStep2Result,
  type MemberOffboardingStep3Result,
  type MemberOffboardingStep4Result,
  type MemberOffboardingStep5Result,
  type OffboardingTrigger,
  type RotateServiceAccountTokenPayload,
  type ServiceAccount,
  type ServiceAccountScopeType,
  type ServiceAccountToken,
  type VerifiedServiceAccountToken,
} from './service-account.js';
export {
  CreatePatInputSchema,
  MAX_PAT_TTL_DAYS,
  PREFERENCE_THEMES,
  UpdateMemberPreferenceInputSchema,
  type AuthorizedClient,
  type CreatePatPayload,
  type IssuedPersonalAccessToken,
  type LogoutResponse,
  type MemberConnectionsResponse,
  type MemberNotificationChannelPreference,
  type MemberPermissionsResponse,
  type MemberOptions,
  type MemberPreference,
  type MemberProfileMachineSummary,
  type MemberProfileResponse,
  type PatCliUsageHint,
  type PersonalAccessToken,
  type PreferenceTheme,
  type ScopedRoleSummary,
  type UpdateMemberPreferencePayload,
  type VerifiedPersonalAccessToken,
} from './personal-settings.js';
export {
  ApprovePlatformReleaseInputSchema,
  BACKUP_DRILL_STATUSES,
  BACKUP_STALE_THRESHOLD_HOURS,
  CreatePlatformReleaseInputSchema,
  PLATFORM_ORG_STATUSES,
  ProvisionOrganizationInputSchema,
  RELEASE_APPROVAL_STATUSES,
  RELEASE_TYPES,
  RETENTION_DEFAULT_DAYS,
  RETENTION_MINIMUM_DAYS,
  STAGING_ACCEPTANCE_STATUSES,
  UpdatePlatformBackupStatusInputSchema,
  UpdatePlatformSettingsInputSchema,
  type BackupDrillStatus,
  type CreatePlatformReleasePayload,
  type PlatformBackupHealthReport,
  type PlatformBackupStatus,
  type PlatformDataRetentionSettings,
  type PlatformDomainTlsSettings,
  type PlatformIdentityProviderSettings,
  type PlatformNotificationChannelsSettings,
  type PlatformOrganizationStatus,
  type PlatformOrganizationSummary,
  type PlatformPluginSourcesSettings,
  type PlatformReleaseRecord,
  type PlatformIncompatibleNode,
  type PlatformSettingsDocument,
  type ProvisionOrganizationPayload,
  type ReleaseApprovalStatus,
  type ReleaseType,
  type StagingAcceptanceStatus,
  type UpdatePlatformBackupStatusPayload,
  type UpdatePlatformSettingsPayload,
} from './platform-admin.js';

/** Plugin identifier of identity; also its database schema and route prefix (tech plan 2.1). */
export const IDENTITY_PLUGIN_ID = 'identity';

/** Status reported by the identity plugin at /api/identity/v1/status. */
export interface IdentityStatus {
  plugin: typeof IDENTITY_PLUGIN_ID;
  status: 'ok';
}

/** RFC 8414 OAuth 2.0 Authorization Server Metadata advertised at /.well-known/oauth-authorization-server (R-identity-001). */
export interface OAuthAuthorizationServerMetadata {
  readonly issuer: string;
  readonly device_authorization_endpoint: string;
  readonly token_endpoint: string;
  readonly jwks_uri: string;
  readonly grant_types_supported: readonly string[];
  readonly token_endpoint_auth_methods_supported: readonly string[];
  readonly response_types_supported: readonly string[];
}

export type TeamSyncSource = 'manual' | 'idp' | 'scim';

export interface Team {
  readonly logoVersion?: number | null;
  readonly externalGroupId?: string | null;
  readonly leadMemberId?: string | null;
  readonly id: string;
  readonly orgId: string;
  readonly name: string;
  readonly slug: string;
  readonly syncSource: TeamSyncSource;
  readonly deactivatedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export type MemberSource = 'idp' | 'invite' | 'local';

export interface Member {
  readonly suspended?: boolean;
  readonly id: string;
  readonly orgId: string;
  readonly name: string;
  readonly email: string;
  readonly source: MemberSource;
  readonly externalSubject: string | null;
  readonly deactivatedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface TeamMembership {
  readonly id: string;
  readonly orgId: string;
  readonly teamId: string;
  readonly memberId: string;
  readonly createdAt: string;
}

export type ExternalAccountLinkStatus = 'linked' | 'pending_confirmation';

export interface ExternalAccountLink {
  readonly issuesEnabled?: boolean;
  readonly issuesRepository?: string | null;
  readonly id: string;
  readonly orgId: string;
  readonly memberId: string | null;
  readonly provider: string;
  readonly externalUserId: string;
  readonly externalUsername: string | null;
  readonly status: ExternalAccountLinkStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
}

export type ResolveExternalAccountResult =
  | { readonly resolved: true; readonly member: Member; readonly link: ExternalAccountLink }
  | { readonly resolved: false; readonly reason: 'pending_confirmation'; readonly link: ExternalAccountLink }
  | {
      readonly resolved: false;
      readonly reason: 'member_deactivated';
      readonly memberId: string;
      readonly link: ExternalAccountLink;
    };

/** Builds RFC 8414 OAuth Authorization Server Metadata from an OIDC issuer URL (SF-5 D-2). */
export function buildOAuthServerMetadata(options: {
  issuer: string;
  deviceAuthorizationEndpoint?: string;
  tokenEndpoint?: string;
  jwksUri?: string;
}): OAuthAuthorizationServerMetadata {
  const base = options.issuer.replace(/\/+$/, '');
  return {
    issuer: base,
    device_authorization_endpoint: options.deviceAuthorizationEndpoint ?? `${base}/protocol/openid-connect/auth/device`,
    token_endpoint: options.tokenEndpoint ?? `${base}/protocol/openid-connect/token`,
    jwks_uri: options.jwksUri ?? `${base}/protocol/openid-connect/certs`,
    grant_types_supported: ['urn:ietf:params:oauth:grant-type:device_code', 'authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_basic', 'client_secret_post'],
    response_types_supported: ['code'],
  };
}

export * from './invitation.js';
export * from './org-settings.js';

export { mailCredentialTargetChanged, organizationMailReady, type OrganizationMailConfig } from './org-settings.js';
