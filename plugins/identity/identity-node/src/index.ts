// Cross-plugin authorization, immutable authorization record, and short-lived agent identity contracts (SF-5 T005/T006, D-4/D-5/D-6).
import { createServiceRef } from '@fasrun/backend-plugin-api';
import type {
  AboutFasrunResponse,
  AccessibleScopesResponse,
  AgentIdentity,
  AuthorizationCheckpointResult,
  AuthorizationRecord,
  AuthorizationRequestStrength,
  AuthorizationRevocation,
  AuthzCheckRequest,
  AuthzDecision,
  AuthorizedClient,
  BuiltInRoleCode,
  CreatePatPayload,
  CreatePlatformReleasePayload,
  CreateServiceAccountPayload,
  DeviceAuthConfirmRequest,
  DeviceAuthConfirmResponse,
  DeviceAuthStartRequest,
  DeviceAuthStartResponse,
  DeviceAuthTokenRequest,
  DeviceAuthTokenResult,
  DirectorySyncPayload,
  DirectorySyncRun,
  EffectivePermissionsResponse,
  ExternalAccountLink,
  IssuedAgentToken,
  IssuedPersonalAccessToken,
  IssuedServiceAccountToken,
  IssueServiceAccountTokenPayload,
  LogoutResponse,
  Member,
  MemberConnectionsResponse,
  MemberOffboardingResult,
  MemberPermissionsResponse,
  MemberPreference,
  MemberProfileResponse,
  OffboardingTrigger,
  PersonalAccessToken,
  PlatformBackupHealthReport,
  PlatformOrganizationSummary,
  PlatformReleaseRecord,
  PlatformSettingsDocument,
  ProvisionOrganizationPayload,
  ResolvedRequestScope,
  RoleAssignment,
  RoleScopeType,
  RotateServiceAccountTokenPayload,
  ServiceAccount,
  ServiceAccountScopeType,
  ServiceAccountToken,
  UpdateMemberPreferencePayload,
  UpdatePlatformBackupStatusPayload,
  UpdatePlatformSettingsPayload,
  VerifiedAgentToken,
  VerifiedPersonalAccessToken,
  VerifiedServiceAccountToken,
} from '@fasrun/plugin-identity-common';

export interface AssignRoleInput {
  readonly orgId: string;
  readonly memberId: string;
  readonly roleCode: BuiltInRoleCode;
  readonly scopeType: RoleScopeType;
  readonly scopeRefId: string;
  readonly actorId: string;
  readonly requestId: string;
}

export interface RevokeRoleAssignmentInput {
  readonly orgId: string;
  readonly assignmentId: string;
  readonly actorId: string;
  readonly requestId: string;
}

export interface EffectivePermissionsQuery {
  readonly orgId: string;
  readonly principalId: string;
  readonly principalKind?: 'member' | 'agent' | 'service' | 'local_admin';
  readonly scopeType: RoleScopeType;
  readonly scopeRefId: string;
  readonly teamId?: string;
  readonly projectId?: string;
  readonly platformId?: string;
}

/** Unified authorization service invoked across HTTP, MCP, plan validation, and step execution checkpoints. */
export interface AuthzService {
  check(request: AuthzCheckRequest): Promise<AuthzDecision>;
  getEffectivePermissions(query: EffectivePermissionsQuery): Promise<EffectivePermissionsResponse>;
  assignRole(input: AssignRoleInput): Promise<RoleAssignment>;
  revokeRoleAssignment(input: RevokeRoleAssignmentInput): Promise<void>;
}

/** Root service reference allowing other plugins to consume identity's AuthzService without importing identity-backend. */
export const authzServiceRef = createServiceRef<AuthzService>({
  id: 'identity.authzService',
  scope: 'root',
});

export interface CreateAuthorizationRecordInput {
  readonly orgId: string;
  readonly policyVersion: string;
  readonly scopeType: RoleScopeType;
  readonly scopeRefId: string;
  readonly requestStrength: AuthorizationRequestStrength;
  readonly matchedRule: string;
  readonly principalId: string;
  readonly source: string;
  readonly grantedPermissions: readonly string[];
  readonly receiveScope: readonly string[];
  readonly actorId: string;
  readonly requestId: string;
}

export interface RevokeAuthorizationRecordInput {
  readonly orgId: string;
  readonly authorizationRecordId: string;
  readonly reason: string;
  readonly actorId: string;
  readonly requestId: string;
}

export interface VerifyAuthorizationCheckpointInput {
  readonly orgId: string;
  readonly authorizationRecordId: string;
  readonly requiredPermission?: string;
  readonly actorId: string;
  readonly requestId: string;
}

/** Manages append-only authorization records and instant revocation checkpoints (D-5, R-identity-004). */
export interface AuthorizationService {
  createRecord(input: CreateAuthorizationRecordInput): Promise<AuthorizationRecord>;
  getRecord(orgId: string, authorizationRecordId: string): Promise<AuthorizationRecord | undefined>;
  revokeRecord(input: RevokeAuthorizationRecordInput): Promise<AuthorizationRevocation>;
  isRevoked(orgId: string, authorizationRecordId: string): Promise<boolean>;
  verifyCheckpoint(input: VerifyAuthorizationCheckpointInput): Promise<AuthorizationCheckpointResult>;
}

export const authorizationServiceRef = createServiceRef<AuthorizationService>({
  id: 'identity.authorizationService',
  scope: 'root',
});

export interface IssueAgentTokenInput {
  readonly orgId: string;
  readonly workId: string;
  readonly executionId: string;
  readonly authorizationRecordId: string;
  readonly triggerMemberId: string;
  readonly projectGrantPermissions: readonly string[];
  readonly envTemplatePermissions: readonly string[];
  readonly ttlSeconds?: number;
  readonly actorId: string;
  readonly requestId: string;
}

export interface VerifyAgentTokenOptions {
  readonly requiredPermission?: string;
  readonly requestId?: string;
  readonly now?: Date;
}

export interface RevokeAgentIdentityInput {
  readonly orgId: string;
  readonly agentId: string;
  readonly reason: string;
  readonly actorId: string;
  readonly requestId: string;
}

export interface RevokeExecutionAgentsInput {
  readonly orgId: string;
  readonly executionId: string;
  readonly reason: string;
  readonly actorId: string;
  readonly requestId: string;
}

export interface RevokeAuthorizationAgentsInput {
  readonly orgId: string;
  readonly authorizationRecordId: string;
  readonly reason: string;
  readonly actorId: string;
  readonly requestId: string;
}

/** Issues, verifies, and immediately revokes short-lived per-execution agent identity tokens (D-6, R-identity-005). */
export interface AgentIdentityService {
  issueToken(input: IssueAgentTokenInput): Promise<IssuedAgentToken>;
  verifyToken(token: string, options?: VerifyAgentTokenOptions): Promise<VerifiedAgentToken>;
  getIdentity(orgId: string, agentId: string): Promise<AgentIdentity | undefined>;
  revokeByAgentId(input: RevokeAgentIdentityInput): Promise<void>;
  revokeByExecution(input: RevokeExecutionAgentsInput): Promise<number>;
  revokeByAuthorizationRecord(input: RevokeAuthorizationAgentsInput): Promise<number>;
}

export const agentIdentityServiceRef = createServiceRef<AgentIdentityService>({
  id: 'identity.agentIdentityService',
  scope: 'root',
});

/** OAuth 2.0 RFC 8628 device authorization confirmation state machine (SF-7 T002, D-2, R-identity-006.S1). */
export interface DeviceAuthService {
  start(input: DeviceAuthStartRequest): Promise<DeviceAuthStartResponse>;
  confirm(input: {
    readonly userCode: string;
    readonly decision: DeviceAuthConfirmRequest['decision'];
    readonly orgId: string;
    readonly actorId: string;
    readonly actorKind?: 'member' | 'agent' | 'service' | 'local_admin';
    readonly requestId: string;
  }): Promise<DeviceAuthConfirmResponse>;
  exchangeToken(input: DeviceAuthTokenRequest): Promise<DeviceAuthTokenResult>;
}

export const deviceAuthServiceRef = createServiceRef<DeviceAuthService>({
  id: 'identity.deviceAuthService',
  scope: 'root',
});

/** Multi-organization & team scope listing and per-request withOrg scope verification (SF-7 T002, D-2, R-identity-006.S2). */
export interface ScopeService {
  listAccessibleScopes(input: {
    readonly principalId: string;
    readonly externalSubject?: string;
    readonly currentOrgId: string;
    readonly currentTeamId?: string | null;
    readonly candidateOrgIds?: readonly string[];
  }): Promise<AccessibleScopesResponse>;
  resolveRequestScope(input: {
    readonly serviceScope?: { readonly scopeType: 'organization' | 'team'; readonly scopeRefId: string };
    readonly principalId: string;
    readonly sourceOrgId?: string;
    readonly externalSubject?: string;
    readonly targetOrgId: string;
    readonly targetTeamId?: string | null;
    readonly requestId: string;
  }): Promise<ResolvedRequestScope>;
}

export const scopeServiceRef = createServiceRef<ScopeService>({
  id: 'identity.scopeService',
  scope: 'root',
});

/** Read-only About Fasrun (B20) metadata service (SF-7 T002, D-2, R-identity-006.S2). */
export interface AboutService {
  getAbout(input: { readonly orgId: string; readonly memberId: string }): Promise<AboutFasrunResponse>;
}

export const aboutServiceRef = createServiceRef<AboutService>({
  id: 'identity.aboutService',
  scope: 'root',
});

/** Organization/team-scoped service account lifecycle, token rotation/revocation, and security boundaries (SF-8 T002, D-2, R-identity-007.S1). */
export interface ServiceAccountService {
  createServiceAccount(input: {
    readonly orgId: string;
    readonly payload: CreateServiceAccountPayload;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<ServiceAccount>;
  getServiceAccount(orgId: string, serviceAccountId: string): Promise<ServiceAccount | undefined>;
  listServiceAccounts(
    orgId: string,
    filter?: {
      readonly scopeType?: ServiceAccountScopeType;
      readonly scopeRefId?: string;
      readonly includeDeactivated?: boolean;
    },
  ): Promise<readonly ServiceAccount[]>;
  deactivateServiceAccount(input: {
    readonly orgId: string;
    readonly serviceAccountId: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<ServiceAccount>;
  issueToken(input: {
    readonly orgId: string;
    readonly serviceAccountId: string;
    readonly payload: IssueServiceAccountTokenPayload;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<IssuedServiceAccountToken>;
  listTokens(orgId: string, serviceAccountId: string): Promise<readonly ServiceAccountToken[]>;
  rotateToken(input: {
    readonly orgId: string;
    readonly serviceAccountId: string;
    readonly tokenId: string;
    readonly payload?: RotateServiceAccountTokenPayload;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<IssuedServiceAccountToken>;
  revokeToken(input: {
    readonly orgId: string;
    readonly serviceAccountId: string;
    readonly tokenId: string;
    readonly reason?: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<ServiceAccountToken>;
  verifyToken(
    plaintextToken: string,
    options?: { readonly requiredScope?: string; readonly now?: Date },
  ): Promise<VerifiedServiceAccountToken>;
  rejectInteractiveLogin(input: {
    readonly orgId: string;
    readonly serviceAccountId: string;
    readonly channel: string;
    readonly requestId: string;
  }): Promise<never>;
  assertAssignableRole(input: {
    readonly orgId: string;
    readonly serviceAccountId: string;
    readonly roleCode: BuiltInRoleCode;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<void>;
}

export const serviceAccountServiceRef = createServiceRef<ServiceAccountService>({
  id: 'identity.serviceAccountService',
  scope: 'root',
});

/** Cross-plugin offboarding hook: Step 1 revokes sessions, PATs, authorized OAuth clients, and agent tokens. */
export type OffboardingSessionRevocationHook = (input: {
  readonly orgId: string;
  readonly memberId: string;
  readonly actorId: string;
  readonly requestId: string;
}) => Promise<{
  readonly revokedSessionCount: number;
  readonly revokedPatCount: number;
  readonly revokedClientCount: number;
  readonly warnings?: readonly string[];
  readonly revokedAgentTokenCount?: number;
}>;

/** Cross-plugin offboarding hook: Step 2 revokes node certs owned by member, clears team assignments, disconnects gRPC streams, and requeues runs. */
export type OffboardingNodeRevocationHook = (input: {
  readonly orgId: string;
  readonly memberId: string;
  readonly reason: string;
  readonly actorId: string;
  readonly requestId: string;
}) => Promise<{
  readonly revokedNodeIds: readonly string[];
  readonly disconnectedNodeIds: readonly string[];
  readonly requeuedRunIds: readonly string[];
}>;

/** Cross-plugin offboarding hook: Step 3 pauses unfinished works triggered by member and creates work_transfer todos for team leads. */
export type OffboardingWorkPauseHook = (input: {
  readonly orgId: string;
  readonly memberId: string;
  readonly reason: string;
  readonly actorId: string;
  readonly requestId: string;
  readonly resolveTeamLeads: (teamId?: string) => Promise<readonly string[]>;
}) => Promise<{
  readonly pausedWorkIds: readonly string[];
  readonly createdTransferTodoIds: readonly string[];
}>;

/** Cross-plugin offboarding hook: Step 4 reassigns pending todos to active peers in same domain/team or escalates to team_lead. */
export type OffboardingTodoReassignHook = (input: {
  readonly orgId: string;
  readonly memberId: string;
  readonly actorId: string;
  readonly requestId: string;
  readonly resolveReplacementAssignees: (todo: {
    readonly todoId: string;
    readonly teamId: string;
    readonly kind: string;
    readonly currentAssignees: readonly string[];
    readonly triggerMemberId?: string | undefined;
    readonly approvalCandidates?: readonly string[] | undefined;
  }) => Promise<{
    readonly assigneeMemberIds: readonly string[];
    readonly escalatedToTeamLead: boolean;
  }>;
}) => Promise<{
  readonly reassignedTodoIds: readonly string[];
  readonly escalatedTodoIds: readonly string[];
  readonly unaffectedTodoCount: number;
}>;

/** Five-step member offboarding & deactivation orchestrator (SF-8 T002, D-2, R-identity-007.S2, TC-ID-002). */
export interface MemberOffboardingService {
  offboardMember(input: {
    readonly orgId: string;
    readonly memberId: string;
    readonly handoverMemberId?: string;
    readonly triggeredBy: OffboardingTrigger;
    readonly reason?: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<MemberOffboardingResult>;
}

export const memberOffboardingServiceRef = createServiceRef<MemberOffboardingService>({
  id: 'identity.memberOffboardingService',
  scope: 'root',
});

/** External directory synchronization and admin confirmation for ambiguous external links (SF-8 T002, D-2, R-identity-007). */
export interface DirectorySyncService {
  syncDirectory(input: {
    readonly trustedDirectory?: boolean;
    readonly scheduledRunId?: string;
    readonly orgId: string;
    readonly payload: Pick<DirectorySyncPayload, 'provider' | 'deactivateMissing'> & {
      readonly members: readonly unknown[];
      readonly unmatchedExternalLinks: readonly unknown[];
    };
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<{
    readonly run: DirectorySyncRun;
    readonly addedMembers: readonly Member[];
    readonly offboardedMembers: readonly MemberOffboardingResult[];
    readonly pendingLinks: readonly ExternalAccountLink[];
  }>;
  listSyncRuns(orgId: string): Promise<readonly DirectorySyncRun[]>;
  listPendingExternalLinks(orgId: string): Promise<readonly ExternalAccountLink[]>;
  confirmExternalLink(input: {
    readonly orgId: string;
    readonly linkId: string;
    readonly memberId: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<ExternalAccountLink>;
}

export const directorySyncServiceRef = createServiceRef<DirectorySyncService>({
  id: 'identity.directorySyncService',
  scope: 'root',
});

/** Personal settings four pages (B19), <= 90-day PAT lifecycle, authorized clients, and interactive logout (SF-8 T003, D-3, R-identity-008). */
export interface PersonalSettingsService {
  getProfile(input: { readonly orgId: string; readonly memberId: string }): Promise<MemberProfileResponse>;
  getPermissions(input: {
    readonly orgId: string;
    readonly memberId: string;
    readonly teamId?: string;
    readonly projectId?: string;
  }): Promise<MemberPermissionsResponse>;
  getPreferences(orgId: string, memberId: string): Promise<MemberPreference>;
  updatePreferences(input: {
    readonly orgId: string;
    readonly memberId: string;
    readonly payload: UpdateMemberPreferencePayload;
    readonly requestId: string;
  }): Promise<MemberPreference>;
  getConnections(orgId: string, memberId: string): Promise<MemberConnectionsResponse>;
  listPats(orgId: string, memberId: string): Promise<readonly PersonalAccessToken[]>;
  createPat(input: {
    readonly orgId: string;
    readonly memberId: string;
    readonly payload: CreatePatPayload;
    readonly requestId: string;
  }): Promise<IssuedPersonalAccessToken>;
  revokePat(input: {
    readonly orgId: string;
    readonly memberId: string;
    readonly tokenId: string;
    readonly requestId: string;
  }): Promise<PersonalAccessToken>;
  verifyPat(
    plaintextToken: string,
    options?: { readonly requiredScope?: string; readonly now?: Date },
  ): Promise<VerifiedPersonalAccessToken>;
  recordAuthorizedClient(input: {
    readonly orgId: string;
    readonly memberId: string;
    readonly clientId: string;
    readonly clientName: string;
    readonly scopes: readonly string[];
    readonly actorId: string;
  }): Promise<AuthorizedClient>;
  listAuthorizedClients(orgId: string, memberId: string): Promise<readonly AuthorizedClient[]>;
  revokeAuthorizedClient(input: {
    readonly orgId: string;
    readonly memberId: string;
    readonly clientId: string;
    readonly requestId: string;
  }): Promise<AuthorizedClient>;
  logoutSession(input: {
    readonly orgId: string;
    readonly memberId: string;
    readonly sessionToken: string;
    readonly requestId: string;
  }): Promise<LogoutResponse>;
  isSessionRevoked(orgId: string, memberId: string, sessionToken: string): Promise<boolean>;
  /** Used by Step 1 of member offboarding to revoke all member PATs and authorized OAuth clients in PostgreSQL. */
  revokeAllMemberCredentialsForOffboarding(input: {
    readonly orgId: string;
    readonly memberId: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<{
    readonly revokedSessionCount: number;
    readonly revokedPatCount: number;
    readonly revokedClientCount: number;
  }>;
}

export const personalSettingsServiceRef = createServiceRef<PersonalSettingsService>({
  id: 'identity.personalSettingsService',
  scope: 'root',
});

/** Platform-level organization provisioning, 5-category settings, release approval gates, and backup monitoring (SF-8 T003, D-3, R-identity-009). */
export interface PlatformAdminService {
  updateOrganization?(input: {
    orgId: string;
    actorId: string;
    requestId: string;
    name?: string | undefined;
    maxPatDays?: number | undefined;
    initialMonthlyBudgetUsd?: number | undefined;
    reactivate?: boolean;
  }): Promise<PlatformOrganizationSummary>;
  listOrganizations(options?: { includeMetrics?: boolean }): Promise<readonly PlatformOrganizationSummary[]>;
  resendFirstAdminInvite(input: {
    orgId: string;
    actorId: string;
    requestId: string;
  }): Promise<{ email: string; invitations: unknown }>;
  provisionOrganization(input: {
    readonly payload: ProvisionOrganizationPayload;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<{
    readonly organization: PlatformOrganizationSummary;
    readonly firstAdmin: Member;
  }>;
  deactivateOrganization(input: {
    readonly orgId: string;
    readonly reason?: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<PlatformOrganizationSummary>;
  archiveOrganization(input: {
    readonly orgId: string;
    readonly reason?: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<PlatformOrganizationSummary>;
  getSettings(): Promise<PlatformSettingsDocument>;
  updateSettings(input: {
    readonly payload: UpdatePlatformSettingsPayload;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<PlatformSettingsDocument>;
  testNotificationChannel(input: {
    readonly recipientEmail?: string;
    readonly channel: 'email' | 'feishu';
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<{ readonly ok: true; readonly channel: 'email' | 'feishu'; readonly testedAt: string }>;
  listReleases(): Promise<{
    readonly items: readonly PlatformReleaseRecord[];
    readonly incompatibleMachines: readonly {
      readonly orgId: string;
      readonly nodeId: string;
      readonly name: string;
      readonly version: string;
    }[];
  }>;
  createRelease(input: {
    readonly payload: CreatePlatformReleasePayload;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<PlatformReleaseRecord>;
  approveRelease(input: {
    readonly releaseId: string;
    readonly notes?: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<PlatformReleaseRecord>;
  getBackupStatus(): Promise<PlatformBackupHealthReport>;
  updateBackupStatus(input: {
    readonly payload: UpdatePlatformBackupStatusPayload;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<PlatformBackupHealthReport>;
}

export const platformAdminServiceRef = createServiceRef<PlatformAdminService>({
  id: 'identity.platformAdminService',
  scope: 'root',
});

export type {
  InvitationInput,
  InvitationSummary,
  InvitationPreview,
  DirectoryCandidate,
} from '@fasrun/plugin-identity-common';
