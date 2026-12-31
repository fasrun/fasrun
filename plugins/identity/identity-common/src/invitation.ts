import { z } from 'zod';
import { BUILT_IN_ROLE_CODES } from './rbac.js';
export const PLATFORM_ROLES = ['platform_admin', 'platform_auditor', 'operator'] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];
export function isPlatformRole(role: string): role is PlatformRole {
  return PLATFORM_ROLES.some((code) => code === role);
}
export function conflictsWithPlatformRole(current: string, next: PlatformRole) {
  return (
    (current === 'platform_admin' && next === 'platform_auditor') ||
    (current === 'platform_auditor' && next === 'platform_admin')
  );
}
export const organizationOnlyRoles: ReadonlySet<string> = new Set([
  'org_admin',
  'security_admin',
  'org_auditor',
  'budget_admin',
  'operator',
  'env_template_admin',
]);
export const teamOnlyRoles: ReadonlySet<string> = new Set(['team_lead']);
export const tenantRoles = BUILT_IN_ROLE_CODES.filter(
  (role) => role !== 'platform_admin' && role !== 'platform_auditor',
);
export const emailAddress = z.string().trim().email().max(320).toLowerCase();
export const grantFields = z.object({
  teamIds: z
    .array(z.string().min(1).max(128))
    .max(100)
    .default([])
    .transform((ids) => [...new Set(ids)]),
  roleCode: z.enum(BUILT_IN_ROLE_CODES).optional(),
  roleCodes: z.array(z.enum(BUILT_IN_ROLE_CODES)).max(BUILT_IN_ROLE_CODES.length).optional(),
  departmentId: z.string().min(1).max(64).nullish(),
});
export function normalizeGrant<T extends z.infer<typeof grantFields>>(input: T) {
  const roleCodes = [...new Set([...(input.roleCode ? [input.roleCode] : []), ...(input.roleCodes ?? [])])];
  if (!roleCodes.length) roleCodes.push('member');
  return { ...input, roleCodes, roleCode: roleCodes[0]! };
}
export const tenantGrant = grantFields.transform(normalizeGrant);
export const candidate = z.object({
  email: emailAddress,
  name: z.string().trim().min(1).max(200),
  externalProvider: z.enum(['feishu', 'slack']),
  externalUserId: z.string().trim().min(1).max(200),
});
export type DirectoryCandidate = z.infer<typeof candidate>;
export const DEFAULT_INVITATION_HOURS = 168;
export const TEAM_INVITE_LINK = { expiresInHours: 24, maxUses: 50 } as const;

// Only the standard single-team member link can be reset from the quick invite dialog.
export function isTeamInviteLink(
  row: Pick<
    InvitationSummary,
    'teamIds' | 'teamCount' | 'roleCode' | 'roleCodes' | 'departmentId' | 'allowedDomains' | 'maxUses'
  > & { source: string },
) {
  return (
    row.source === 'link' &&
    row.teamIds.length === 1 &&
    (row.teamCount ?? 1) === 1 &&
    row.roleCode === 'member' &&
    !row.roleCodes?.some((role) => role !== 'member') &&
    !row.departmentId &&
    !row.allowedDomains.length &&
    row.maxUses === TEAM_INVITE_LINK.maxUses
  );
}
export const invitationInput = grantFields
  .extend({
    source: z.enum(['email', 'directory', 'link']).default('email'),
    emails: z.array(emailAddress).max(100).default([]),
    directoryEntries: z.array(candidate).max(100).default([]),
    inviteeName: z.string().trim().min(1).max(200).optional(),
    maxUses: z.number().int().min(1).max(1000).default(1),
    expiresInHours: z.number().int().min(1).max(720).default(DEFAULT_INVITATION_HOURS),
    allowedDomains: z
      .array(
        z
          .string()
          .trim()
          .toLowerCase()
          .max(253)
          .regex(/^(?:[a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,63}$/),
      )
      .max(50)
      .default([]),
  })
  .refine((v) =>
    v.source === 'link'
      ? v.teamIds.length > 0
      : v.source === 'email'
        ? v.emails.length > 0
        : v.directoryEntries.length > 0,
  )
  .transform(normalizeGrant);
export const acceptInvitation = z.object({
  token: z.string().max(160),
  email: emailAddress.optional(),
  name: z.string().trim().min(1).max(200).optional(),
});
export type InvitationInput = z.infer<typeof invitationInput>;
export interface InvitationSummary {
  id: string;
  source: 'email' | 'directory' | 'link';
  teamIds: string[];
  email: string | null;
  roleCode: string;
  roleCodes?: string[];
  teamCount?: number;
  departmentId?: string | null | undefined;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  createdAt?: string;
  invitedBy?: string;
  acceptedMemberId?: string | null;
  lastSentAt?: string | null;
  expiresAt: string;
  usedCount: number;
  maxUses: number;
  allowedDomains: string[];
}
export interface InvitationPreview {
  organizationName: string;
  teamNames: string[];
  roleCode: string;
  roleCodes?: string[];
  teamCount?: number;
  departmentId?: string | null;
  status: InvitationSummary['status'];
  maskedEmail: string | null;
  loginMethods: string[];
  allowedDomains: string[];
}
