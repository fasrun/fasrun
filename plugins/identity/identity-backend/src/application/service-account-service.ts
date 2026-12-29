// Service account lifecycle, SHA-256 token issuance/rotation/revocation, and security boundaries (SF-8 T002, D-2, R-identity-007.S1, TC-ID-001).
import { createHash, randomBytes } from 'node:crypto';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  TEAM_SERVICE_SCOPES,
  PLATFORM_ONLY_PERMISSIONS,
  APPROVAL_PERMISSIONS,
  CreateServiceAccountInputSchema,
  isHumanOnlyRole,
  IssueServiceAccountTokenInputSchema,
  RotateServiceAccountTokenInputSchema,
  type IssuedServiceAccountToken,
  type ServiceAccount,
  type ServiceAccountToken,
  type VerifiedServiceAccountToken,
} from '@fasrun/plugin-identity-common';
import type { ServiceAccountService } from '@fasrun/plugin-identity-node';
import type { ServiceAccountRepository } from '../infrastructure/service-account-repository.js';

export const SERVICE_ACCOUNT_TOKEN_PREFIX = 'fas_sat_';
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const ORG_ID_PATTERN = /^org_[0-9A-HJKMNP-TV-Z]{26}$/;

export function hashServiceAccountToken(plaintextToken: string): string {
  return createHash('sha256').update(plaintextToken, 'utf8').digest('hex');
}

export function generateServiceAccountPlaintextToken(orgId: string): {
  readonly plaintextToken: string;
  readonly tokenPrefix: string;
  readonly tokenHash: string;
} {
  const secretPart = randomBytes(24).toString('hex');
  const plaintextToken = `${SERVICE_ACCOUNT_TOKEN_PREFIX}${orgId}_${secretPart}`;
  const tokenPrefix = `${SERVICE_ACCOUNT_TOKEN_PREFIX}${secretPart.slice(0, 8)}`;
  const tokenHash = hashServiceAccountToken(plaintextToken);
  return { plaintextToken, tokenPrefix, tokenHash };
}

export function parseOrgIdFromServiceAccountToken(plaintextToken: string): string | undefined {
  if (!plaintextToken.startsWith(SERVICE_ACCOUNT_TOKEN_PREFIX)) return undefined;
  const rest = plaintextToken.slice(SERVICE_ACCOUNT_TOKEN_PREFIX.length);
  // Format: org_<26chars>_<48hex>
  const underscoreIdx = rest.indexOf('_', 4);
  if (underscoreIdx <= 0) return undefined;
  const orgId = rest.slice(0, underscoreIdx);
  if (!ORG_ID_PATTERN.test(orgId)) return undefined;
  const secretPart = rest.slice(underscoreIdx + 1);
  if (secretPart.length < 16) return undefined;
  return orgId;
}

function validateServiceAccountScopes(scopes: readonly string[], account: ServiceAccount): readonly string[] {
  const unique = [...new Set(scopes.map((s) => s.trim()).filter(Boolean))];
  if (account.createdBy === 'system:scim' && (unique.length !== 1 || unique[0] !== 'directory.sync'))
    throw new FasrunError(ErrorCodes.FORBIDDEN, 'SCIM 专用服务账号仅支持 directory.sync');
  if (unique.some((scope) => scope === '*' || PLATFORM_ONLY_PERMISSIONS.has(scope)))
    throw new FasrunError(
      ErrorCodes.VALIDATION_FAILED,
      'Wildcard and platform scopes cannot be issued to service accounts',
      { problemCode: 'identity.service_account_scope_forbidden' },
    );
  const forbidden = unique.filter((scope) => APPROVAL_PERMISSIONS.has(scope));
  if (forbidden.length > 0) {
    throw new FasrunError(
      ErrorCodes.VALIDATION_FAILED,
      `Service account tokens cannot include human approval permissions: ${forbidden.join(', ')}`,
      {
        forbiddenScopes: forbidden,
        problemCode: 'identity.service_account_approval_scope_forbidden',
      },
    );
  }
  if (account.scopeType === 'team' && unique.some((s) => !TEAM_SERVICE_SCOPES.has(s)))
    throw new FasrunError(ErrorCodes.FORBIDDEN, '团队服务账号不能持有组织管理权限', {
      problemCode: 'identity.scope_forbidden',
    });
  return unique;
}

export interface CreateServiceAccountServiceOptions {
  readonly canDelegate?: (actorId: string, account: ServiceAccount, permission: string) => Promise<boolean>;
  readonly isActiveTeam?: (orgId: string, teamId: string) => Promise<boolean>;
  readonly repository: ServiceAccountRepository;
  readonly audit: AuditService;
  readonly clock?: () => Date;
}

export function createServiceAccountService(options: CreateServiceAccountServiceOptions): ServiceAccountService {
  const clock = options.clock ?? (() => new Date());
  async function delegatedScopes(actorId: string, account: ServiceAccount, requested: readonly string[]) {
    const scopes = validateServiceAccountScopes(requested, account);
    for (const permission of scopes)
      if (!(await options.canDelegate?.(actorId, account, permission)))
        throw new FasrunError(ErrorCodes.FORBIDDEN, '签发人无权授予该权限', {
          problemCode: 'identity.scope_forbidden',
          permission,
        });
    return scopes;
  }

  return {
    async createServiceAccount(input): Promise<ServiceAccount> {
      const parsed = CreateServiceAccountInputSchema.parse(input.payload);
      if (
        parsed.scopeType === 'team' &&
        options.isActiveTeam &&
        !(await options.isActiveTeam(input.orgId, parsed.scopeRefId))
      )
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'Invalid service account team', {
          problemCode: 'identity.scope_forbidden',
        });
      if (parsed.scopeType === 'organization' && parsed.scopeRefId !== input.orgId) {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          'Organization-scoped service account scopeRefId must match the caller organization',
          {
            orgId: input.orgId,
            scopeRefId: parsed.scopeRefId,
            problemCode: 'identity.service_account_scope_mismatch',
          },
        );
      }

      const created = await options.repository.createServiceAccount({
        orgId: input.orgId,
        scopeType: parsed.scopeType,
        scopeRefId: parsed.scopeRefId,
        name: parsed.name,
        description: parsed.description,
        createdBy: input.actorId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.service_account_created',
        {
          serviceAccountId: created.id,
          scopeType: created.scopeType,
          scopeRefId: created.scopeRefId,
          name: created.name,
        },
      );

      return created;
    },

    getServiceAccount(orgId, serviceAccountId) {
      return options.repository.getServiceAccountById(orgId, serviceAccountId);
    },

    listServiceAccounts(orgId, filter) {
      return options.repository.listServiceAccounts(orgId, filter);
    },

    async deactivateServiceAccount(input): Promise<ServiceAccount> {
      const existing = await options.repository.getServiceAccountById(input.orgId, input.serviceAccountId);
      if (!existing) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Service account "${input.serviceAccountId}" not found`, {
          serviceAccountId: input.serviceAccountId,
          problemCode: 'identity.service_account_not_found',
        });
      }
      const now = clock();
      const updated = (await options.repository.deactivateServiceAccount(input.orgId, existing.id, now)) ?? existing;
      const revokedTokenCount = await options.repository.revokeAllTokensForServiceAccount(
        input.orgId,
        existing.id,
        now,
      );

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.service_account_deactivated',
        {
          serviceAccountId: existing.id,
          revokedTokenCount,
        },
      );

      return updated;
    },

    async issueToken(input): Promise<IssuedServiceAccountToken> {
      const account = await options.repository.getServiceAccountById(input.orgId, input.serviceAccountId);
      if (!account) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Service account "${input.serviceAccountId}" not found`, {
          serviceAccountId: input.serviceAccountId,
          problemCode: 'identity.service_account_not_found',
        });
      }
      if (account.deactivatedAt !== null) {
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          `Service account "${account.id}" is deactivated and cannot issue tokens`,
          {
            serviceAccountId: account.id,
            problemCode: 'identity.service_account_deactivated',
          },
        );
      }

      const parsed = IssueServiceAccountTokenInputSchema.parse(input.payload);
      const scopes = await delegatedScopes(input.actorId, account, parsed.scopes);
      const now = clock();
      const expiresAt = new Date(now.getTime() + parsed.expiresInDays * MS_PER_DAY);
      const generated = generateServiceAccountPlaintextToken(input.orgId);

      const token = await options.repository.insertServiceAccountToken({
        orgId: input.orgId,
        serviceAccountId: account.id,
        tokenPrefix: generated.tokenPrefix,
        tokenHash: generated.tokenHash,
        scopes,
        expiresAt,
        createdBy: input.actorId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.service_account_token_issued',
        {
          serviceAccountId: account.id,
          tokenId: token.id,
          tokenPrefix: token.tokenPrefix,
          scopes: token.scopes,
          expiresAt: token.expiresAt,
        },
      );

      return { token, plaintextToken: generated.plaintextToken };
    },

    listTokens(orgId, serviceAccountId) {
      return options.repository.listServiceAccountTokens(orgId, serviceAccountId);
    },

    async rotateToken(input): Promise<IssuedServiceAccountToken> {
      const account = await options.repository.getServiceAccountById(input.orgId, input.serviceAccountId);
      if (!account) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Service account "${input.serviceAccountId}" not found`, {
          serviceAccountId: input.serviceAccountId,
          problemCode: 'identity.service_account_not_found',
        });
      }
      if (account.deactivatedAt !== null) {
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          `Service account "${account.id}" is deactivated and cannot rotate tokens`,
          {
            serviceAccountId: account.id,
            problemCode: 'identity.service_account_deactivated',
          },
        );
      }

      const existing = await options.repository.getServiceAccountTokenById(input.orgId, input.tokenId);
      if (!existing || existing.serviceAccountId !== account.id) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Service account token "${input.tokenId}" not found`, {
          tokenId: input.tokenId,
          problemCode: 'identity.service_account_token_not_found',
        });
      }

      const parsed = RotateServiceAccountTokenInputSchema.parse(input.payload ?? {});
      const scopes = await delegatedScopes(input.actorId, account, parsed.scopes ?? existing.scopes);
      const now = clock();
      const expiresInDays =
        parsed.expiresInDays ??
        Math.max(1, Math.ceil((new Date(existing.expiresAt).getTime() - now.getTime()) / MS_PER_DAY));
      const expiresAt = new Date(now.getTime() + expiresInDays * MS_PER_DAY);
      const generated = generateServiceAccountPlaintextToken(input.orgId);

      const newToken = await options.repository.insertServiceAccountToken({
        orgId: input.orgId,
        serviceAccountId: account.id,
        tokenPrefix: generated.tokenPrefix,
        tokenHash: generated.tokenHash,
        scopes,
        expiresAt,
        createdBy: input.actorId,
      });

      if (parsed.revokeOldToken && existing.revokedAt === null) {
        await options.repository.revokeServiceAccountToken(input.orgId, existing.id, now);
      }

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.service_account_token_rotated',
        {
          serviceAccountId: account.id,
          oldTokenId: existing.id,
          newTokenId: newToken.id,
          revokedOldToken: parsed.revokeOldToken,
          scopes: newToken.scopes,
        },
      );

      return { token: newToken, plaintextToken: generated.plaintextToken };
    },

    async revokeToken(input): Promise<ServiceAccountToken> {
      const existing = await options.repository.getServiceAccountTokenById(input.orgId, input.tokenId);
      if (!existing || existing.serviceAccountId !== input.serviceAccountId) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Service account token "${input.tokenId}" not found`, {
          tokenId: input.tokenId,
          problemCode: 'identity.service_account_token_not_found',
        });
      }

      const now = clock();
      const updated = (await options.repository.revokeServiceAccountToken(input.orgId, existing.id, now)) ?? existing;

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.service_account_token_revoked',
        {
          serviceAccountId: input.serviceAccountId,
          tokenId: existing.id,
          reason: input.reason ?? 'revoked_by_admin',
        },
      );

      return updated;
    },

    async verifyToken(plaintextToken, verifyOptions): Promise<VerifiedServiceAccountToken> {
      const orgId = parseOrgIdFromServiceAccountToken(plaintextToken);
      if (!orgId) {
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Invalid service account token format', {
          problemCode: 'identity.service_account_token_invalid',
        });
      }
      const tokenHash = hashServiceAccountToken(plaintextToken);
      const token = await options.repository.findServiceAccountTokenByHash(orgId, tokenHash);
      if (!token) {
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Unknown service account token', {
          problemCode: 'identity.service_account_token_invalid',
        });
      }
      if (token.revokedAt !== null) {
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Service account token has been revoked', {
          tokenId: token.id,
          problemCode: 'identity.service_account_token_revoked',
        });
      }
      const now = verifyOptions?.now ?? clock();
      if (new Date(token.expiresAt).getTime() <= now.getTime()) {
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Service account token has expired', {
          tokenId: token.id,
          problemCode: 'identity.service_account_token_expired',
        });
      }

      const account = await options.repository.getServiceAccountById(orgId, token.serviceAccountId);
      if (!account || account.deactivatedAt !== null) {
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Service account is deactivated', {
          serviceAccountId: token.serviceAccountId,
          problemCode: 'identity.service_account_deactivated',
        });
      }

      validateServiceAccountScopes(token.scopes, account);
      if (verifyOptions?.requiredScope) {
        if (verifyOptions.requiredScope === '*' || PLATFORM_ONLY_PERMISSIONS.has(verifyOptions.requiredScope))
          throw new FasrunError(ErrorCodes.FORBIDDEN, 'Invalid service account scope', {
            problemCode: 'identity.service_account_scope_denied',
          });
        if (APPROVAL_PERMISSIONS.has(verifyOptions.requiredScope)) {
          throw new FasrunError(
            ErrorCodes.FORBIDDEN,
            `Service accounts are forbidden from approval permission "${verifyOptions.requiredScope}"`,
            {
              serviceAccountId: account.id,
              requiredScope: verifyOptions.requiredScope,
              problemCode: 'identity.service_account_approval_scope_forbidden',
            },
          );
        }
        if (!token.scopes.includes(verifyOptions.requiredScope)) {
          throw new FasrunError(
            ErrorCodes.FORBIDDEN,
            `Service account token lacks required scope "${verifyOptions.requiredScope}"`,
            {
              serviceAccountId: account.id,
              tokenId: token.id,
              requiredScope: verifyOptions.requiredScope,
              problemCode: 'identity.service_account_scope_denied',
            },
          );
        }
      }

      await options.repository.touchServiceAccountTokenLastUsed(orgId, token.id, now);
      return {
        serviceAccount: account,
        token: { ...token, lastUsedAt: now.toISOString() },
        scopes: token.scopes,
      };
    },

    async rejectInteractiveLogin(input): Promise<never> {
      await options.audit.record(
        { orgId: input.orgId, actorId: input.serviceAccountId, requestId: input.requestId },
        'identity.service_account_interactive_login_denied',
        {
          serviceAccountId: input.serviceAccountId,
          channel: input.channel,
        },
      );
      throw new FasrunError(
        ErrorCodes.FORBIDDEN,
        `Service account "${input.serviceAccountId}" is forbidden from interactive login via "${input.channel}"`,
        {
          serviceAccountId: input.serviceAccountId,
          channel: input.channel,
          problemCode: 'identity.service_account_interactive_login_forbidden',
        },
      );
    },

    async assertAssignableRole(input): Promise<void> {
      if (isHumanOnlyRole(input.roleCode)) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'identity.service_account_human_role_denied',
          {
            serviceAccountId: input.serviceAccountId,
            attemptedRole: input.roleCode,
          },
        );
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Service account "${input.serviceAccountId}" cannot be assigned human-judgment role "${input.roleCode}"`,
          {
            serviceAccountId: input.serviceAccountId,
            roleCode: input.roleCode,
            problemCode: 'identity.service_account_human_role_forbidden',
          },
        );
      }
    },
  };
}
