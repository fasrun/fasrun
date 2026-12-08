// Cross-plugin authorization contract exported by identity-node (SF-5 T005, D-4, R-identity-003).
import { createServiceRef } from '@fasrun/backend-plugin-api';
import type {
  AuthzCheckRequest,
  AuthzDecision,
  BuiltInRoleCode,
  EffectivePermissionsResponse,
  RoleAssignment,
  RoleScopeType,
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
