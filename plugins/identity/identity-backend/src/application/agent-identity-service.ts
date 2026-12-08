// Short-lived per-execution Agent identity issuance, HS256 JWT verification, and immediate revocation (SF-5 T006, D-6, R-identity-005, TC-SEC-005).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, isId, newId } from '@fasrun/contracts-core';
import { APPROVAL_PERMISSIONS, computeAgentPermissions, type VerifiedAgentToken } from '@fasrun/plugin-identity-common';
import type { AgentIdentityService } from '@fasrun/plugin-identity-node';
import { jwtVerify, SignJWT } from 'jose';
import type { AuthorizationRepository } from '../infrastructure/authorization-repository.js';

export const DEFAULT_AGENT_TOKEN_ISSUER = 'fasrun-core';
export const DEFAULT_AGENT_TOKEN_AUDIENCE = 'fasrun-agent';
export const DEFAULT_AGENT_MAX_TTL_SECONDS = 3600;
const MIN_SECRET_BYTES = 32;

export interface CreateAgentIdentityServiceOptions {
  readonly repository: AuthorizationRepository;
  readonly audit: AuditService;
  /** Signing key bytes (from `FASRUN_CORE_AGENT_TOKEN_SECRET`, >= 32 bytes). */
  readonly signingSecret: Uint8Array | string;
  readonly maxTtlSeconds?: number;
  readonly issuer?: string;
  readonly audience?: string;
  readonly clock?: () => Date;
}

function normalizeSecret(secret: Uint8Array | string): Uint8Array {
  const bytes = typeof secret === 'string' ? new TextEncoder().encode(secret) : secret;
  if (bytes.byteLength < MIN_SECRET_BYTES) {
    throw new FasrunError(
      ErrorCodes.CONFIG_INVALID,
      `Agent token signing secret must be at least ${String(MIN_SECRET_BYTES)} bytes`,
      { problemCode: 'identity.invalid_agent_secret' },
    );
  }
  return bytes;
}

export function createAgentIdentityService(options: CreateAgentIdentityServiceOptions): AgentIdentityService {
  const key = normalizeSecret(options.signingSecret);
  const maxTtlSeconds = options.maxTtlSeconds ?? DEFAULT_AGENT_MAX_TTL_SECONDS;
  const issuer = options.issuer ?? DEFAULT_AGENT_TOKEN_ISSUER;
  const audience = options.audience ?? DEFAULT_AGENT_TOKEN_AUDIENCE;
  const clock = options.clock ?? (() => new Date());

  return {
    async issueToken(input) {
      const ttlSeconds = input.ttlSeconds ?? maxTtlSeconds;
      if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Agent token ttlSeconds must be a positive number', {
          problemCode: 'identity.invalid_agent_ttl',
        });
      }
      const effectiveTtlSeconds = Math.min(Math.floor(ttlSeconds), maxTtlSeconds);

      const [authRecord, revocation] = await Promise.all([
        options.repository.findAuthorizationRecordById(input.orgId, input.authorizationRecordId),
        options.repository.findRevocationByRecordId(input.orgId, input.authorizationRecordId),
      ]);
      if (!authRecord) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Authorization record "${input.authorizationRecordId}" not found`, {
          authorizationRecordId: input.authorizationRecordId,
          problemCode: 'identity.authorization_record_not_found',
        });
      }
      if (revocation) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'identity.agent_issue_denied_revoked_authorization',
          {
            authorizationRecordId: input.authorizationRecordId,
            revocationId: revocation.id,
            workId: input.workId,
            executionId: input.executionId,
          },
        );
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          `Cannot issue agent token: authorization record "${input.authorizationRecordId}" has been revoked`,
          {
            authorizationRecordId: input.authorizationRecordId,
            problemCode: 'identity.authorization_revoked',
          },
        );
      }

      const grantedPermissions = computeAgentPermissions({
        authRecordPermissions: authRecord.grantedPermissions,
        projectGrantPermissions: input.projectGrantPermissions,
        envTemplatePermissions: input.envTemplatePermissions,
      });

      const issuedAt = clock();
      const expiresAt = new Date(issuedAt.getTime() + effectiveTtlSeconds * 1000);
      const agentId = newId('agt');

      const identity = await options.repository.insertAgentIdentity({
        id: agentId,
        orgId: input.orgId,
        workId: input.workId,
        executionId: input.executionId,
        authorizationRecordId: input.authorizationRecordId,
        triggerMemberId: input.triggerMemberId,
        grantedPermissions,
        expiresAt,
        createdBy: input.actorId,
      });

      const iatSec = Math.floor(issuedAt.getTime() / 1000);
      const expSec = Math.floor(expiresAt.getTime() / 1000);
      const token = await new SignJWT({
        kind: 'agent',
        org_id: identity.orgId,
        work_id: identity.workId,
        execution_id: identity.executionId,
        auth_record_id: identity.authorizationRecordId,
        trigger_member_id: identity.triggerMemberId,
        permissions: identity.grantedPermissions,
      })
        .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
        .setJti(identity.id)
        .setSubject(identity.id)
        .setIssuer(issuer)
        .setAudience(audience)
        .setIssuedAt(iatSec)
        .setExpirationTime(expSec)
        .sign(key);

      // Never include the signed raw JWT in audit events or logs (TC-SEC-005).
      await options.audit.record(
        { orgId: identity.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.agent_identity_issued',
        {
          agentId: identity.id,
          workId: identity.workId,
          executionId: identity.executionId,
          authorizationRecordId: identity.authorizationRecordId,
          triggerMemberId: identity.triggerMemberId,
          grantedPermissions: identity.grantedPermissions,
          expiresAt: identity.expiresAt,
        },
      );

      return { identity, token };
    },

    async verifyToken(token, verifyOptions): Promise<VerifiedAgentToken> {
      const now = verifyOptions?.now ?? clock();
      const requestId = verifyOptions?.requestId ?? 'agent-verify';

      let payload: Record<string, unknown>;
      try {
        const verified = await jwtVerify(token, key, {
          issuer,
          audience,
          algorithms: ['HS256'],
          currentDate: now,
        });
        payload = verified.payload;
      } catch (err) {
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Invalid or expired short-lived agent token', {
          problemCode: 'identity.agent_token_invalid',
          cause: err,
        });
      }

      const agentId = typeof payload.jti === 'string' ? payload.jti : '';
      const orgId = typeof payload.org_id === 'string' ? payload.org_id : '';
      if (!isId('agt', agentId) || !isId('org', orgId)) {
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Malformed agent token claims', {
          problemCode: 'identity.agent_token_malformed',
        });
      }

      const identity = await options.repository.findAgentIdentityById(orgId, agentId);
      if (!identity) {
        await options.audit.record({ orgId, actorId: agentId, requestId }, 'identity.agent_token_rejected', {
          agentId,
          reason: 'agent_identity_not_found',
        });
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, `Agent identity "${agentId}" does not exist`, {
          problemCode: 'identity.agent_token_revoked',
        });
      }

      if (identity.revokedAt !== null) {
        await options.audit.record({ orgId, actorId: agentId, requestId }, 'identity.agent_token_rejected', {
          agentId,
          executionId: identity.executionId,
          reason: 'agent_identity_revoked',
          revokedAt: identity.revokedAt,
        });
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, `Agent identity "${agentId}" has been revoked`, {
          problemCode: 'identity.agent_token_revoked',
        });
      }

      if (new Date(identity.expiresAt).getTime() <= now.getTime()) {
        await options.audit.record({ orgId, actorId: agentId, requestId }, 'identity.agent_token_rejected', {
          agentId,
          executionId: identity.executionId,
          reason: 'agent_identity_expired',
        });
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, `Agent identity "${agentId}" has expired`, {
          problemCode: 'identity.agent_token_expired',
        });
      }

      // Live check on the backing immutable authorization record's append-only revocation table.
      const revocation = await options.repository.findRevocationByRecordId(orgId, identity.authorizationRecordId);
      if (revocation) {
        await options.audit.record({ orgId, actorId: agentId, requestId }, 'identity.agent_token_rejected', {
          agentId,
          authorizationRecordId: identity.authorizationRecordId,
          revocationId: revocation.id,
          reason: 'authorization_record_revoked',
        });
        throw new FasrunError(
          ErrorCodes.UNAUTHORIZED,
          `Authorization record "${identity.authorizationRecordId}" has been revoked`,
          { problemCode: 'identity.authorization_revoked' },
        );
      }

      if (verifyOptions?.requiredPermission) {
        const perm = verifyOptions.requiredPermission;
        const isApproval = APPROVAL_PERMISSIONS.has(perm);
        if (isApproval || !identity.grantedPermissions.includes(perm)) {
          const matchedRule = isApproval ? 'sod.agent_cannot_approve' : 'agent.permission_out_of_scope';
          await options.audit.record({ orgId, actorId: agentId, requestId }, 'authz.denied', {
            agentId,
            permission: perm,
            matchedRule,
            reason: isApproval
              ? `Agent identities are forbidden from approval permission "${perm}"`
              : `Agent identity "${agentId}" does not hold permission "${perm}"`,
          });
          throw new FasrunError(
            ErrorCodes.FORBIDDEN,
            isApproval
              ? `Agent identities are forbidden from approval permission "${perm}"`
              : `Agent identity "${agentId}" lacks permission "${perm}"`,
            { problemCode: 'identity.agent_permission_denied', matchedRule },
          );
        }
      }

      return {
        agentId: identity.id,
        orgId: identity.orgId,
        workId: identity.workId,
        executionId: identity.executionId,
        authorizationRecordId: identity.authorizationRecordId,
        triggerMemberId: identity.triggerMemberId,
        grantedPermissions: identity.grantedPermissions,
        expiresAt: identity.expiresAt,
      };
    },

    async getIdentity(orgId, agentId) {
      return options.repository.findAgentIdentityById(orgId, agentId);
    },

    async revokeByAgentId(input) {
      const revoked = await options.repository.revokeAgentIdentityById(input.orgId, input.agentId, clock());
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.agent_identity_revoked',
        {
          agentId: input.agentId,
          reason: input.reason,
          changed: revoked !== undefined,
        },
      );
    },

    async revokeByExecution(input) {
      const count = await options.repository.revokeAgentIdentitiesByExecution(input.orgId, input.executionId, clock());
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.agent_execution_revoked',
        {
          executionId: input.executionId,
          reason: input.reason,
          revokedCount: count,
        },
      );
      return count;
    },

    async revokeByAuthorizationRecord(input) {
      const count = await options.repository.revokeAgentIdentitiesByAuthorizationRecord(
        input.orgId,
        input.authorizationRecordId,
        clock(),
      );
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.agent_authorization_revoked',
        {
          authorizationRecordId: input.authorizationRecordId,
          reason: input.reason,
          revokedCount: count,
        },
      );
      return count;
    },
  };
}
