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
  BuiltInRoleCode,
  DeviceAuthConfirmRequest,
  DeviceAuthConfirmResponse,
  DeviceAuthStartRequest,
  DeviceAuthStartResponse,
  DeviceAuthTokenRequest,
  DeviceAuthTokenResult,
  EffectivePermissionsResponse,
  IssuedAgentToken,
  ResolvedRequestScope,
  RoleAssignment,
  RoleScopeType,
  VerifiedAgentToken,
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
