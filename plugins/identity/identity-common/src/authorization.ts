// Immutable authorization records, append-only revocations, and short-lived agent identities (SF-5 T006, D-5, D-6, R-identity-004, R-identity-005).
import { APPROVAL_PERMISSIONS, type RoleScopeType } from './rbac.js';

export type AuthorizationRequestStrength = 'explicit' | 'inferred';

/** Immutable authorization record generated when work is accepted (`auth_` prefixed ULID). */
export interface AuthorizationRecord {
  readonly id: string;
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
  readonly createdAt: string;
  readonly createdBy: string;
}

/** Append-only revocation entry targeting an immutable AuthorizationRecord (`arv_` prefixed ULID). */
export interface AuthorizationRevocation {
  readonly id: string;
  readonly orgId: string;
  readonly authorizationRecordId: string;
  readonly reason: string;
  readonly revokedBy: string;
  readonly createdAt: string;
  readonly createdBy: string;
}

/** Outcome of verifying an authorization record at a runtime checkpoint. */
export interface AuthorizationCheckpointResult {
  readonly valid: boolean;
  readonly record?: AuthorizationRecord;
  readonly revocation?: AuthorizationRevocation;
  readonly matchedRule?: string;
  readonly reason?: string;
}

/** Persisted short-lived agent execution identity (`agt_` prefixed ULID). */
export interface AgentIdentity {
  readonly id: string;
  readonly orgId: string;
  readonly workId: string;
  readonly executionId: string;
  readonly authorizationRecordId: string;
  readonly triggerMemberId: string;
  readonly grantedPermissions: readonly string[];
  readonly expiresAt: string;
  readonly revokedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

/** Result returned when issuing a short-lived signed agent token; caller must never log `token`. */
export interface IssuedAgentToken {
  readonly identity: AgentIdentity;
  readonly token: string;
}

/** Verified short-lived agent token claims confirmed against live database revocation state. */
export interface VerifiedAgentToken {
  readonly agentId: string;
  readonly orgId: string;
  readonly workId: string;
  readonly executionId: string;
  readonly authorizationRecordId: string;
  readonly triggerMemberId: string;
  readonly grantedPermissions: readonly string[];
  readonly expiresAt: string;
}

/**
 * Computes effective permissions for a short-lived agent identity (D-6, R-identity-005):
 * `intersect(authRecordPermissions, projectGrantPermissions, envTemplatePermissions) \ APPROVAL_PERMISSIONS`.
 */
export function computeAgentPermissions(input: {
  readonly authRecordPermissions: readonly string[];
  readonly projectGrantPermissions: readonly string[];
  readonly envTemplatePermissions: readonly string[];
}): readonly string[] {
  const projectSet = new Set(input.projectGrantPermissions);
  const envSet = new Set(input.envTemplatePermissions);
  const result = new Set<string>();
  for (const permission of input.authRecordPermissions) {
    if (projectSet.has(permission) && envSet.has(permission) && !APPROVAL_PERMISSIONS.has(permission)) {
      result.add(permission);
    }
  }
  return [...result].sort();
}
