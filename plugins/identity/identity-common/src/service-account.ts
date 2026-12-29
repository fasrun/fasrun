import { grantFields, normalizeGrant } from './invitation.js';
// Service account, directory sync, and 5-step member offboarding contracts (SF-8 T002, D-2, R-identity-007).
import { z } from 'zod';
import { BUILT_IN_ROLE_CODES } from './rbac.js';

/** Built-in human-judgment / governance roles strictly forbidden for service accounts (R-identity-007.S1, TC-ID-001). */
export const HUMAN_ONLY_ROLES = [
  'requirement_reviewer',
  'design_reviewer',
  'merge_approver',
  'security_admin',
  'org_auditor',
  'platform_auditor',
] as const;

export type HumanOnlyRoleCode = (typeof HUMAN_ONLY_ROLES)[number];

export const HUMAN_ONLY_ROLE_SET: ReadonlySet<string> = new Set<string>(HUMAN_ONLY_ROLES);

export function isHumanOnlyRole(roleCode: string): roleCode is HumanOnlyRoleCode {
  return HUMAN_ONLY_ROLE_SET.has(roleCode);
}

/** Scope ownership for service accounts: strictly organization or team, NEVER personal (R-identity-007). */
export const SERVICE_ACCOUNT_SCOPE_TYPES = ['organization', 'team'] as const;
export type ServiceAccountScopeType = (typeof SERVICE_ACCOUNT_SCOPE_TYPES)[number];

export const DIRECTORY_SYNC_STATUSES = ['completed', 'partial', 'failed'] as const;
export type DirectorySyncStatus = (typeof DIRECTORY_SYNC_STATUSES)[number];

export const OFFBOARDING_TRIGGERS = ['manual', 'directory_sync'] as const;
export type OffboardingTrigger = (typeof OFFBOARDING_TRIGGERS)[number];

export interface ServiceAccount {
  readonly id: string;
  readonly orgId: string;
  readonly scopeType: ServiceAccountScopeType;
  readonly scopeRefId: string;
  readonly name: string;
  readonly description: string;
  readonly deactivatedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly creatorName?: string;
  readonly version: number;
}

/** Public token metadata returned by list/rotate/revoke endpoints — NEVER exposes plaintext or SHA-256 hash. */
export interface ServiceAccountToken {
  readonly id: string;
  readonly orgId: string;
  readonly serviceAccountId: string;
  readonly tokenPrefix: string;
  readonly scopes: readonly string[];
  readonly expiresAt: string;
  readonly revokedAt: string | null;
  readonly lastUsedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly creatorName?: string;
  readonly version: number;
}

/** Returned ONCE on token creation or rotation; subsequent reads return only ServiceAccountToken metadata. */
export interface IssuedServiceAccountToken {
  readonly token: ServiceAccountToken;
  readonly plaintextToken: string;
}

export interface VerifiedServiceAccountToken {
  readonly serviceAccount: ServiceAccount;
  readonly token: ServiceAccountToken;
  readonly scopes: readonly string[];
}

export interface DirectorySyncRun {
  readonly id: string;
  readonly orgId: string;
  readonly provider: string;
  readonly addedCount: number;
  readonly deactivatedCount: number;
  readonly pendingLinkCount: number;
  readonly status: DirectorySyncStatus;
  readonly summary: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface MemberOffboardingStep1Result {
  readonly memberDeactivated: boolean;
  readonly deactivatedAt: string;
  readonly revokedSessionCount: number;
  readonly revokedPatCount: number;
  readonly revokedClientCount: number;
  readonly revokedAgentTokenCount: number;
}

export interface MemberOffboardingStep2Result {
  readonly revokedNodeIds: readonly string[];
  readonly disconnectedNodeIds: readonly string[];
  readonly requeuedRunIds: readonly string[];
}

export interface MemberOffboardingStep3Result {
  readonly pausedWorkIds: readonly string[];
  readonly createdTransferTodoIds: readonly string[];
}

export interface MemberOffboardingStep4Result {
  readonly reassignedTodoIds: readonly string[];
  readonly escalatedTodoIds: readonly string[];
  readonly unaffectedTodoCount: number;
}

export interface MemberOffboardingStep5Result {
  readonly historyPreserved: true;
  readonly teamApiKeysUntouched: true;
  readonly serviceAccountsUntouched: true;
}

export interface MemberOffboardingResult {
  readonly warnings?: readonly string[];
  readonly memberId: string;
  readonly orgId: string;
  readonly triggeredBy: OffboardingTrigger;
  readonly alreadyDeactivated: boolean;
  readonly step1AccountAndCredentials: MemberOffboardingStep1Result;
  readonly step2Nodes: MemberOffboardingStep2Result;
  readonly step3Works: MemberOffboardingStep3Result;
  readonly step4Todos: MemberOffboardingStep4Result;
  readonly step5Preservation: MemberOffboardingStep5Result;
}

export const CreateServiceAccountInputSchema = z.object({
  scopeType: z.enum(SERVICE_ACCOUNT_SCOPE_TYPES),
  scopeRefId: z.string().trim().min(1).max(128),
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).optional().default(''),
});

export type CreateServiceAccountPayload = z.infer<typeof CreateServiceAccountInputSchema>;

export const IssueServiceAccountTokenInputSchema = z.object({
  scopes: z.array(z.string().trim().min(1).max(120)).min(1).max(64),
  expiresInDays: z.number().int().min(1).max(365).default(90),
});

export type IssueServiceAccountTokenPayload = z.infer<typeof IssueServiceAccountTokenInputSchema>;

export const RotateServiceAccountTokenInputSchema = z.object({
  revokeOldToken: z.boolean().optional().default(true),
  scopes: z.array(z.string().trim().min(1).max(120)).min(1).max(64).optional(),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

export type RotateServiceAccountTokenPayload = z.infer<typeof RotateServiceAccountTokenInputSchema>;

export const CreateMemberInputSchema = grantFields
  .extend({
    title: z.string().trim().min(1).max(120).optional(),
    name: z.string().trim().min(1).max(200),
    email: z.string().trim().email().max(320),
    source: z.enum(['idp', 'invite', 'local']).optional().default('invite'),
    externalSubject: z.string().trim().min(1).max(200).nullable().optional(),
  })
  .transform(normalizeGrant);

export type CreateMemberPayload = z.infer<typeof CreateMemberInputSchema>;

export const AssignRoleInputSchema = z.object({
  memberId: z.string().trim().min(1).max(128),
  roleCode: z.enum(BUILT_IN_ROLE_CODES),
  scopeType: z.enum(['platform', 'organization', 'team', 'project', 'personal']),
  scopeRefId: z.string().trim().min(1).max(128),
});

export type AssignRolePayload = z.infer<typeof AssignRoleInputSchema>;

export const DeactivateMemberInputSchema = z.object({
  handoverMemberId: z.string().min(1).optional(),
  reason: z.string().trim().max(500).optional(),
});

export const DirectorySyncExternalLinkSchema = z.object({
  provider: z.string().trim().min(1).max(64),
  externalUserId: z.string().trim().min(1).max(200),
  externalUsername: z.string().trim().max(200).nullable().optional(),
  ambiguous: z.boolean().optional().default(false),
});

export const DirectorySyncMemberEntrySchema = z.object({
  externalSubject: z.string().trim().min(1).max(200),
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(320),
  active: z.boolean().default(true),
  teamSlugs: z.array(z.string().trim().min(1).max(100)).optional(),
  departmentPath: z
    .array(z.object({ id: z.string().min(1), name: z.string().trim().min(1).max(80) }))
    .max(64)
    .optional(),
  externalLinks: z.array(DirectorySyncExternalLinkSchema).optional().default([]),
});

export type DirectorySyncMemberEntry = z.infer<typeof DirectorySyncMemberEntrySchema>;

export const DirectorySyncInputSchema = z.object({
  provider: z.string().trim().min(1).max(64),
  members: z.array(DirectorySyncMemberEntrySchema).max(5000),
  unmatchedExternalLinks: z.array(DirectorySyncExternalLinkSchema).optional().default([]),
  deactivateMissing: z.boolean().optional().default(true),
});

export type DirectorySyncPayload = z.infer<typeof DirectorySyncInputSchema>;

export const ConfirmExternalLinkInputSchema = z.object({
  memberId: z.string().trim().min(1).max(128),
});
