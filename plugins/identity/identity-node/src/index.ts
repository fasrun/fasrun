// Cross-plugin authorization, immutable authorization record, and short-lived agent identity contracts (SF-5 T005/T006, D-4/D-5/D-6).
import { createServiceRef } from '@fasrun/backend-plugin-api';
import type {
  AgentIdentity,
  AuthorizationCheckpointResult,
  AuthorizationRecord,
  AuthorizationRequestStrength,
  AuthorizationRevocation,
  AuthzCheckRequest,
  AuthzDecision,
  BuiltInRoleCode,
  EffectivePermissionsResponse,
  IssuedAgentToken,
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
