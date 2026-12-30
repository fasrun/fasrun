// Personal settings (B19 four tabs), <= 90-day personal access tokens (PAT), authorized clients, and session logout contracts (SF-8 T003, D-3, R-identity-008).
import { z } from 'zod';
import type { ExternalAccountLink } from './index.js';
import type { BuiltInRoleCode, EffectivePermissionsResponse, RoleScopeType } from './rbac.js';

/** Hard platform maximum PAT lifetime in days (R-identity-008.S1, TC-PRF-003). */
export const MAX_PAT_TTL_DAYS = 90;

export const PREFERENCE_THEMES = ['light', 'dark', 'system'] as const;
export type PreferenceTheme = (typeof PREFERENCE_THEMES)[number];

export interface MemberProfileMachineSummary {
  readonly id: string;
  readonly name: string;
  readonly status: string;
  readonly version: string;
  readonly enabledCallModes: readonly string[];
}

/** Read-only B19 tab 1: profile synced from identity provider + organizations, teams, and owned machines. */
export interface MemberProfileResponse {
  readonly readOnly: true;
  readonly syncedFromIdp: boolean;
  readonly member: {
    readonly id: string;
    readonly orgId: string;
    readonly name: string;
    readonly email: string;
    readonly avatarUrl: string | null;
    readonly source: string;
    readonly externalSubject: string | null;
    readonly createdAt: string;
  };
  readonly organizations: readonly {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
  }[];
  readonly teams: readonly {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
  }[];
  readonly machines: readonly MemberProfileMachineSummary[];
}

export interface ScopedRoleSummary {
  readonly scopeType: RoleScopeType;
  readonly scopeRefId: string;
  readonly roles: readonly BuiltInRoleCode[];
}

/** Read-only B19 tab 2: roles grouped by scope and effective permissions with source rules. */
export interface MemberPermissionsResponse {
  readonly readOnly: true;
  readonly memberId: string;
  readonly orgId: string;
  readonly rolesByScope: readonly ScopedRoleSummary[];
  readonly effective: EffectivePermissionsResponse;
}

/** Writable B19 tab 3: member preferences persisted locally in Fasrun (never written back to Keycloak). */
const guideStepIds = z.array(z.string().max(80)).max(80);
const clockTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .nullable();
const preferenceOptions = z.object({
  navigateOnNotificationClick: z.boolean().optional(),
  onboarding: z
    .object({
      welcomedAt: z.string().datetime().nullable(),
      dismissed: z.boolean(),
      skippedStepIds: guideStepIds,
      completedStepIds: guideStepIds.default([]),
    })
    .optional(),
  mail: z
    .object({
      frequency: z
        .enum(['immediate', 'batch', 'daily', 'coalesce_5m'])
        .transform((v) => (v === 'coalesce_5m' ? ('batch' as const) : v)),
      quietStart: clockTime,
      quietEnd: clockTime,
      timezone: z
        .string()
        .max(80)
        .refine((timeZone) => {
          try {
            new Intl.DateTimeFormat('en', { timeZone });
            return true;
          } catch {
            return false;
          }
        }),
      urgentBypass: z.boolean(),
      locale: z.enum(['zh-CN', 'zh-TW', 'en']),
    })
    .refine((v) => (v.quietStart === null) === (v.quietEnd === null))
    .optional(),
});
export type MemberOptions = z.infer<typeof preferenceOptions> & { readonly timezoneExplicit?: boolean };
export interface MemberPreference extends MemberOptions {
  readonly timezoneSource?: 'organization' | 'personal';
  readonly organizationTimezone?: string;
  readonly id: string;
  readonly orgId: string;
  readonly memberId: string;
  readonly timezone: string;
  readonly theme: PreferenceTheme;
  readonly defaultOrgId: string | null;
  readonly defaultTeamId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
}

export const UpdateMemberPreferenceInputSchema = z.object({
  ...preferenceOptions.shape,
  timezone: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .refine((timeZone) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone });
        return true;
      } catch {
        return false;
      }
    })
    .nullish(),
  useOrganizationTimezone: z.boolean().optional(),
  theme: z.enum(PREFERENCE_THEMES).optional(),
  defaultOrgId: z.string().trim().min(1).max(128).nullable().optional(),
  defaultTeamId: z.string().trim().min(1).max(128).nullable().optional(),
});

export type UpdateMemberPreferencePayload = z.infer<typeof UpdateMemberPreferenceInputSchema>;

/** Public PAT metadata returned on list/revoke — NEVER exposes plaintext or SHA-256 hash. */
export interface PersonalAccessToken {
  readonly id: string;
  readonly orgId: string;
  readonly memberId: string;
  readonly name: string;
  readonly tokenPrefix: string;
  readonly scopes: readonly string[];
  readonly expiresAt: string;
  readonly revokedAt: string | null;
  readonly lastUsedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
}

export interface PatCliUsageHint {
  readonly endpointEnv: string;
  readonly apiKeyEnv: string;
  readonly exampleCommand: string;
  readonly recommendedLoginHint: string;
}

/** Returned ONCE on PAT creation with plaintext token and CLI usage instructions (R-identity-008.S1). */
export interface IssuedPersonalAccessToken {
  readonly token: PersonalAccessToken;
  readonly plaintextToken: string;
  readonly cliUsage: PatCliUsageHint;
}

export interface VerifiedPersonalAccessToken {
  readonly token: PersonalAccessToken;
  readonly memberId: string;
  readonly orgId: string;
  readonly scopes: readonly string[];
}

export const CreatePatInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  scopes: z.array(z.string().trim().min(1).max(120)).min(1).max(64),
  expiresInDays: z.number().int().min(1).max(3650),
});

export type CreatePatPayload = z.infer<typeof CreatePatInputSchema>;

/** OAuth / MCP client explicitly authorized by the member (survives interactive browser logout). */
export interface AuthorizedClient {
  readonly id: string;
  readonly orgId: string;
  readonly memberId: string;
  readonly clientId: string;
  readonly clientName: string;
  readonly scopes: readonly string[];
  readonly grantedAt: string;
  readonly lastUsedAt: string | null;
  readonly revokedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
}

export interface MemberNotificationChannelPreference {
  readonly eventType: string;
  readonly channels: readonly string[];
  readonly mandatory: boolean;
}

/** B19 tab 4: connections & notifications summary. */
export interface MemberConnectionsResponse {
  readonly externalLinks: readonly ExternalAccountLink[];
  readonly notificationPreferences: readonly MemberNotificationChannelPreference[];
  readonly personalAccessTokens: readonly PersonalAccessToken[];
  readonly authorizedClients: readonly AuthorizedClient[];
  readonly orgMaxPatDays: number;
}

export interface LogoutResponse {
  readonly sessionRevoked: true;
  readonly revokedAt: string;
  readonly keycloakLogoutUrl: string;
  readonly patUnaffected: true;
  readonly authorizedClientsUnaffected: true;
}
