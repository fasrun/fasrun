// Personal settings four-page service (B19), <= 90-day PAT lifecycle, authorized clients, and interactive logout (SF-8 T003, D-3, R-identity-008, TC-PRF-003).
import { createHash, randomBytes } from 'node:crypto';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  CreatePatInputSchema,
  MAX_PAT_TTL_DAYS,
  UpdateMemberPreferenceInputSchema,
  type AuthorizedClient,
  type IssuedPersonalAccessToken,
  type LogoutResponse,
  type MemberConnectionsResponse,
  type MemberNotificationChannelPreference,
  type MemberPermissionsResponse,
  type MemberPreference,
  type MemberProfileMachineSummary,
  type MemberProfileResponse,
  type PersonalAccessToken,
  type ScopedRoleSummary,
  type VerifiedPersonalAccessToken,
} from '@fasrun/plugin-identity-common';
import type { AuthzService, PersonalSettingsService } from '@fasrun/plugin-identity-node';
import type { IdentityDirectoryRepository } from '../infrastructure/directory-repository.js';
import type { PersonalSettingsRepository } from '../infrastructure/personal-and-platform-repository.js';
import type { RbacRepository } from '../infrastructure/rbac-repository.js';

export const PAT_TOKEN_PREFIX = 'fas_pat_';
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const ORG_ID_PATTERN = /^org_[0-9A-HJKMNP-TV-Z]{26}$/;
const DEFAULT_TIMEZONE = 'Asia/Shanghai';
const DEFAULT_API_ENDPOINT = 'https://api.fasrun.dev';
const DEFAULT_KEYCLOAK_ISSUER = 'https://auth.fasrun.dev/realms/fasrun';

export function hashPersonalAccessToken(plaintextToken: string): string {
  return createHash('sha256').update(plaintextToken, 'utf8').digest('hex');
}

export function generatePersonalAccessToken(orgId: string): {
  readonly plaintextToken: string;
  readonly tokenPrefix: string;
  readonly tokenHash: string;
} {
  const secretPart = randomBytes(24).toString('hex');
  const plaintextToken = `${PAT_TOKEN_PREFIX}${orgId}_${secretPart}`;
  const tokenPrefix = `${PAT_TOKEN_PREFIX}${secretPart.slice(0, 8)}`;
  const tokenHash = hashPersonalAccessToken(plaintextToken);
  return { plaintextToken, tokenPrefix, tokenHash };
}

export function parseOrgIdFromPat(plaintextToken: string): string | undefined {
  if (!plaintextToken.startsWith(PAT_TOKEN_PREFIX)) return undefined;
  const rest = plaintextToken.slice(PAT_TOKEN_PREFIX.length);
  const underscoreIdx = rest.indexOf('_', 4);
  if (underscoreIdx <= 0) return undefined;
  const orgId = rest.slice(0, underscoreIdx);
  if (!ORG_ID_PATTERN.test(orgId)) return undefined;
  const secretPart = rest.slice(underscoreIdx + 1);
  if (secretPart.length < 16) return undefined;
  return orgId;
}

export interface CreatePersonalSettingsServiceOptions {
  readonly repository: PersonalSettingsRepository;
  readonly directoryRepository: IdentityDirectoryRepository;
  readonly rbacRepository: RbacRepository;
  readonly authzService: AuthzService;
  readonly audit: AuditService;
  readonly apiEndpoint?: string;
  readonly oidcIssuer?: string;
  readonly listMemberMachines?: (orgId: string, memberId: string) => Promise<readonly MemberProfileMachineSummary[]>;
  readonly listNotificationPreferences?: (
    orgId: string,
    memberId: string,
  ) => Promise<readonly MemberNotificationChannelPreference[]>;
  readonly clock?: () => Date;
}

export function createPersonalSettingsService(options: CreatePersonalSettingsServiceOptions): PersonalSettingsService {
  const clock = options.clock ?? (() => new Date());
  const apiEndpoint = (options.apiEndpoint ?? DEFAULT_API_ENDPOINT).replace(/\/+$/, '');
  const oidcIssuer = (options.oidcIssuer ?? DEFAULT_KEYCLOAK_ISSUER).replace(/\/+$/, '');
  // Claims are used for retention only, after authentication. Opaque tokens have a bounded retention window.
  function lifetime(token: string, now: Date) {
    const fallback = new Date(now.getTime() + 90 * 86400000);
    try {
      const { exp, iat } = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString()) as {
        exp?: number;
        iat?: number;
      };
      return {
        expiresAt:
          typeof exp === 'number' && exp * 1000 > now.getTime() && exp * 1000 < 8640000000000000
            ? new Date(exp * 1000)
            : fallback,
        issuedAt: typeof iat === 'number' ? iat * 1000 : undefined,
      };
    } catch {
      return { expiresAt: fallback, issuedAt: undefined };
    }
  }

  const requireMember = async (orgId: string, memberId: string) => {
    const member = await options.directoryRepository.getMemberById(orgId, memberId);
    if (!member) {
      throw new FasrunError(ErrorCodes.NOT_FOUND, `Member "${memberId}" not found`, {
        memberId,
        problemCode: 'identity.member_not_found',
      });
    }
    return member;
  };

  return {
    async getProfile(input): Promise<MemberProfileResponse> {
      const member = await requireMember(input.orgId, input.memberId);
      const [org, teams, machines] = await Promise.all([
        options.directoryRepository.getOrganization(input.orgId),
        options.directoryRepository.listTeamsForMember(input.orgId, input.memberId),
        options.listMemberMachines ? options.listMemberMachines(input.orgId, input.memberId) : Promise.resolve([]),
      ]);

      return {
        readOnly: true,
        syncedFromIdp: member.source === 'idp',
        member: {
          id: member.id,
          orgId: member.orgId,
          name: member.name,
          email: member.email,
          avatarUrl: null,
          source: member.source,
          externalSubject: member.externalSubject,
          createdAt: member.createdAt,
        },
        organizations: org ? [{ id: org.id, name: org.name, slug: org.slug }] : [],
        teams: teams.map((t) => ({ id: t.id, name: t.name, slug: t.slug })),
        machines,
      };
    },

    async getPermissions(input): Promise<MemberPermissionsResponse> {
      await requireMember(input.orgId, input.memberId);
      const [assignments, effective] = await Promise.all([
        options.rbacRepository.listActiveRoleAssignments(input.orgId, input.memberId),
        options.authzService.getEffectivePermissions({
          orgId: input.orgId,
          principalId: input.memberId,
          principalKind: 'member',
          scopeType: input.teamId ? 'team' : 'organization',
          scopeRefId: input.teamId ?? input.orgId,
          ...(input.teamId ? { teamId: input.teamId } : {}),
          ...(input.projectId ? { projectId: input.projectId } : {}),
        }),
      ]);

      const grouped = new Map<string, ScopedRoleSummary>();
      for (const a of assignments) {
        const key = `${a.scopeType}:${a.scopeRefId}`;
        const existing = grouped.get(key);
        if (existing) {
          if (!existing.roles.includes(a.roleCode)) {
            grouped.set(key, { ...existing, roles: [...existing.roles, a.roleCode] });
          }
        } else {
          grouped.set(key, {
            scopeType: a.scopeType,
            scopeRefId: a.scopeRefId,
            roles: [a.roleCode],
          });
        }
      }

      return {
        readOnly: true,
        memberId: input.memberId,
        orgId: input.orgId,
        rolesByScope: [...grouped.values()],
        effective,
      };
    },

    async getPreferences(orgId, memberId): Promise<MemberPreference> {
      const existing = await options.repository.getMemberPreference(orgId, memberId);
      const organizationTimezone =
        (await options.directoryRepository.getOrganization(orgId))?.timezone ?? DEFAULT_TIMEZONE;
      if (existing) return effectivePreference(existing, organizationTimezone);
      const nowIso = clock().toISOString();
      return {
        id: newId('mpr'),
        orgId,
        memberId,
        timezone: organizationTimezone,
        organizationTimezone,
        timezoneSource: 'organization',
        timezoneExplicit: false,
        navigateOnNotificationClick: true,
        theme: 'system',
        defaultOrgId: orgId,
        defaultTeamId: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        version: 1,
      };
    },

    async updatePreferences(input): Promise<MemberPreference> {
      await requireMember(input.orgId, input.memberId);
      const parsed = UpdateMemberPreferenceInputSchema.parse(input.payload);
      const existing = await options.repository.getMemberPreference(input.orgId, input.memberId);
      const organizationTimezone =
        (await options.directoryRepository.getOrganization(input.orgId))?.timezone ?? DEFAULT_TIMEZONE;
      const timezoneExplicit =
        parsed.useOrganizationTimezone || parsed.timezone === null
          ? false
          : parsed.timezone !== undefined || (existing ? explicitZone(existing, organizationTimezone) : false);
      const saved = await options.repository.upsertMemberPreference({
        orgId: input.orgId,
        memberId: input.memberId,
        options: {
          mail: parsed.mail,
          onboarding: parsed.onboarding,
          navigateOnNotificationClick: parsed.navigateOnNotificationClick,
          timezoneExplicit,
        },
        timezone: timezoneExplicit
          ? (parsed.timezone ?? existing?.timezone ?? organizationTimezone)
          : organizationTimezone,
        theme: parsed.theme ?? existing?.theme ?? 'system',
        defaultOrgId: parsed.defaultOrgId !== undefined ? parsed.defaultOrgId : (existing?.defaultOrgId ?? input.orgId),
        defaultTeamId: parsed.defaultTeamId !== undefined ? parsed.defaultTeamId : (existing?.defaultTeamId ?? null),
        createdBy: input.memberId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.memberId, requestId: input.requestId },
        'identity.member_preferences_updated',
        {
          memberId: input.memberId,
          timezone: saved.timezone,
          theme: saved.theme,
          defaultOrgId: saved.defaultOrgId,
          defaultTeamId: saved.defaultTeamId,
        },
      );

      return effectivePreference(saved, organizationTimezone);
    },

    async getConnections(orgId, memberId): Promise<MemberConnectionsResponse> {
      await requireMember(orgId, memberId);
      const [org, externalLinks, notificationPreferences, personalAccessTokens, authorizedClients] = await Promise.all([
        options.directoryRepository.getOrganization(orgId),
        options.directoryRepository.listExternalAccountLinksForMember(orgId, memberId),
        options.listNotificationPreferences
          ? options.listNotificationPreferences(orgId, memberId)
          : Promise.resolve([]),
        options.repository.listPersonalAccessTokens(orgId, memberId),
        options.repository.listAuthorizedClients(orgId, memberId),
      ]);

      return {
        externalLinks,
        notificationPreferences,
        personalAccessTokens,
        authorizedClients,
        orgMaxPatDays: Math.min(
          MAX_PAT_TTL_DAYS,
          org?.maxPatDays ?? MAX_PAT_TTL_DAYS,
          org?.memberPatDays ?? MAX_PAT_TTL_DAYS,
        ),
      };
    },

    listPats(orgId, memberId): Promise<readonly PersonalAccessToken[]> {
      return options.repository.listPersonalAccessTokens(orgId, memberId);
    },

    async createPat(input): Promise<IssuedPersonalAccessToken> {
      const member = await requireMember(input.orgId, input.memberId);
      if (member.deactivatedAt !== null) {
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'Deactivated members cannot create personal access tokens', {
          memberId: member.id,
          problemCode: 'identity.member_deactivated',
        });
      }

      const parsed = CreatePatInputSchema.parse(input.payload);
      const org = await options.directoryRepository.getOrganization(input.orgId);
      const maxAllowedDays = Math.min(
        MAX_PAT_TTL_DAYS,
        org?.maxPatDays ?? MAX_PAT_TTL_DAYS,
        org?.memberPatDays ?? MAX_PAT_TTL_DAYS,
      );

      if (parsed.expiresInDays > maxAllowedDays) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Personal access token lifetime (${parsed.expiresInDays} days) exceeds maximum allowed ${maxAllowedDays} days`,
          {
            requestedDays: parsed.expiresInDays,
            maxAllowedDays,
            problemCode: 'identity.pat_ttl_exceeded',
          },
        );
      }

      const scopes = [...new Set(parsed.scopes.map((s) => s.trim()).filter(Boolean))];
      const now = clock();
      const expiresAt = new Date(now.getTime() + parsed.expiresInDays * MS_PER_DAY);
      const generated = generatePersonalAccessToken(input.orgId);

      const token = await options.repository.insertPersonalAccessToken({
        orgId: input.orgId,
        memberId: member.id,
        name: parsed.name,
        tokenPrefix: generated.tokenPrefix,
        tokenHash: generated.tokenHash,
        scopes,
        expiresAt,
        createdBy: member.id,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: member.id, requestId: input.requestId },
        'identity.pat_created',
        {
          tokenId: token.id,
          memberId: member.id,
          name: token.name,
          tokenPrefix: token.tokenPrefix,
          scopes: token.scopes,
          expiresAt: token.expiresAt,
        },
      );

      return {
        token,
        plaintextToken: generated.plaintextToken,
        cliUsage: {
          endpointEnv: `FASRUN_ENDPOINT=${apiEndpoint}`,
          apiKeyEnv: `FASRUN_API_KEY=${generated.plaintextToken}`,
          exampleCommand: `FASRUN_ENDPOINT=${apiEndpoint} FASRUN_API_KEY=${generated.plaintextToken} fasrun work status --json`,
          recommendedLoginHint:
            '交互式开发请优先使用 `fasrun login`（OAuth 设备授权，短时令牌自动续期），仅在无头脚本或 CI 场景使用个人访问令牌。',
        },
      };
    },

    async revokePat(input): Promise<PersonalAccessToken> {
      const now = clock();
      const revoked = await options.repository.revokePersonalAccessToken(
        input.orgId,
        input.memberId,
        input.tokenId,
        now,
      );
      if (!revoked) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Personal access token "${input.tokenId}" not found`, {
          tokenId: input.tokenId,
          problemCode: 'identity.pat_not_found',
        });
      }

      await options.audit.record(
        { orgId: input.orgId, actorId: input.memberId, requestId: input.requestId },
        'identity.pat_revoked',
        {
          tokenId: revoked.id,
          memberId: input.memberId,
        },
      );

      return revoked;
    },

    async verifyPat(plaintextToken, verifyOptions): Promise<VerifiedPersonalAccessToken> {
      const orgId = parseOrgIdFromPat(plaintextToken);
      if (!orgId) {
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Invalid personal access token format', {
          problemCode: 'identity.pat_invalid',
        });
      }

      const tokenHash = hashPersonalAccessToken(plaintextToken);
      const token = await options.repository.findPersonalAccessTokenByHash(orgId, tokenHash);
      if (!token) {
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Unknown personal access token', {
          problemCode: 'identity.pat_invalid',
        });
      }
      if (token.revokedAt !== null) {
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Personal access token has been revoked', {
          tokenId: token.id,
          problemCode: 'identity.pat_revoked',
        });
      }

      const now = verifyOptions?.now ?? clock();
      if (new Date(token.expiresAt).getTime() <= now.getTime()) {
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Personal access token has expired', {
          tokenId: token.id,
          problemCode: 'identity.pat_expired',
        });
      }

      const member = await options.directoryRepository.getMemberById(orgId, token.memberId);
      if (!member || member.deactivatedAt !== null) {
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Personal access token owner is deactivated', {
          memberId: token.memberId,
          problemCode: 'identity.member_deactivated',
        });
      }

      if (verifyOptions?.requiredScope && !token.scopes.includes(verifyOptions.requiredScope)) {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          `Personal access token lacks required scope "${verifyOptions.requiredScope}"`,
          {
            tokenId: token.id,
            requiredScope: verifyOptions.requiredScope,
            problemCode: 'identity.pat_scope_denied',
          },
        );
      }

      await options.repository.touchPersonalAccessTokenLastUsed(orgId, token.id, now);
      return {
        token: { ...token, lastUsedAt: now.toISOString() },
        memberId: member.id,
        orgId,
        scopes: token.scopes,
      };
    },

    recordAuthorizedClient(input): Promise<AuthorizedClient> {
      return options.repository.upsertAuthorizedClient({
        orgId: input.orgId,
        memberId: input.memberId,
        clientId: input.clientId,
        clientName: input.clientName,
        scopes: input.scopes,
        createdBy: input.actorId,
        now: clock(),
      });
    },

    listAuthorizedClients(orgId, memberId): Promise<readonly AuthorizedClient[]> {
      return options.repository.listAuthorizedClients(orgId, memberId);
    },

    async revokeAuthorizedClient(input): Promise<AuthorizedClient> {
      const revoked = await options.repository.revokeAuthorizedClient(
        input.orgId,
        input.memberId,
        input.clientId,
        clock(),
      );
      if (!revoked) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Authorized client "${input.clientId}" not found`, {
          clientId: input.clientId,
          problemCode: 'identity.authorized_client_not_found',
        });
      }
      await options.audit.record(
        { orgId: input.orgId, actorId: input.memberId, requestId: input.requestId },
        'identity.authorized_client_revoked',
        {
          clientId: revoked.clientId,
          memberId: input.memberId,
        },
      );
      return revoked;
    },

    async logoutSession(input): Promise<LogoutResponse> {
      const now = clock();
      const sessionHash = hashPersonalAccessToken(input.sessionToken);
      await options.repository.revokeSessions(input.orgId, input.memberId, now, {
        hash: sessionHash,
        expiresAt: lifetime(input.sessionToken, now).expiresAt,
      });

      // Logout strictly invalidates the interactive session only; PATs & authorized OAuth/MCP clients MUST remain valid (R-identity-008.S2).
      await options.audit.record(
        { orgId: input.orgId, actorId: input.memberId, requestId: input.requestId },
        'identity.session_logged_out',
        {
          memberId: input.memberId,
          patUnaffected: true,
          authorizedClientsUnaffected: true,
        },
      );

      return {
        sessionRevoked: true,
        revokedAt: now.toISOString(),
        keycloakLogoutUrl: `${oidcIssuer}/protocol/openid-connect/logout`,
        patUnaffected: true,
        authorizedClientsUnaffected: true,
      };
    },

    async isSessionRevoked(orgId, memberId, sessionToken) {
      if (!sessionToken) return false;
      const now = clock();
      const { expiresAt, issuedAt } = lifetime(sessionToken, now);
      return options.repository.checkSession(
        orgId,
        memberId,
        hashPersonalAccessToken(sessionToken),
        expiresAt,
        issuedAt,
        now,
      );
    },

    async revokeAllMemberCredentialsForOffboarding(input) {
      const now = clock();
      const [revokedSessionCount, revokedPatCount, revokedClientCount] = await Promise.all([
        options.repository.revokeSessions(input.orgId, input.memberId, now),
        options.repository.revokeAllPersonalAccessTokensForMember(input.orgId, input.memberId, now),
        options.repository.revokeAllAuthorizedClientsForMember(input.orgId, input.memberId, now),
      ]);
      return {
        revokedSessionCount,
        revokedPatCount,
        revokedClientCount,
      };
    },
  };
}

function explicitZone(pref: MemberPreference, orgZone: string) {
  return pref.timezoneExplicit ?? pref.timezone !== orgZone;
}
function effectivePreference(pref: MemberPreference, organizationTimezone: string): MemberPreference {
  const timezoneExplicit = explicitZone(pref, organizationTimezone);
  const timezone = timezoneExplicit ? pref.timezone : organizationTimezone;
  return {
    ...pref,
    navigateOnNotificationClick: pref.navigateOnNotificationClick ?? true,
    timezoneExplicit,
    timezone,
    organizationTimezone,
    timezoneSource: timezoneExplicit ? 'personal' : 'organization',
    ...(pref.mail ? { mail: { ...pref.mail, timezone } } : {}),
  };
}
