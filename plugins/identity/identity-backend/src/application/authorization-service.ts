// Append-only authorization record service with instant revocation checkpoints (SF-5 T006, D-5, R-identity-004).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { AuthorizationService } from '@fasrun/plugin-identity-node';
import type { AuthorizationRepository } from '../infrastructure/authorization-repository.js';

export interface CreateAuthorizationServiceOptions {
  readonly repository: AuthorizationRepository;
  readonly audit: AuditService;
  readonly clock?: () => Date;
}

export function createAuthorizationService(options: CreateAuthorizationServiceOptions): AuthorizationService {
  const now = options.clock ?? (() => new Date());

  return {
    async createRecord(input) {
      const record = await options.repository.insertAuthorizationRecord({
        orgId: input.orgId,
        policyVersion: input.policyVersion,
        scopeType: input.scopeType,
        scopeRefId: input.scopeRefId,
        requestStrength: input.requestStrength,
        matchedRule: input.matchedRule,
        principalId: input.principalId,
        source: input.source,
        grantedPermissions: [...new Set(input.grantedPermissions)].sort(),
        receiveScope: [...new Set(input.receiveScope)].sort(),
        createdBy: input.actorId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.authorization_record_created',
        {
          authorizationRecordId: record.id,
          policyVersion: record.policyVersion,
          scopeType: record.scopeType,
          scopeRefId: record.scopeRefId,
          requestStrength: record.requestStrength,
          matchedRule: record.matchedRule,
          principalId: record.principalId,
          source: record.source,
          grantedPermissions: record.grantedPermissions,
        },
      );
      return record;
    },

    async getRecord(orgId, authorizationRecordId) {
      return options.repository.findAuthorizationRecordById(orgId, authorizationRecordId);
    },

    async revokeRecord(input) {
      const reason = input.reason.trim();
      if (!reason) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Revocation reason must be non-empty', {
          problemCode: 'identity.revocation_reason_required',
        });
      }
      const existing = await options.repository.findAuthorizationRecordById(input.orgId, input.authorizationRecordId);
      if (!existing) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Authorization record "${input.authorizationRecordId}" not found`, {
          authorizationRecordId: input.authorizationRecordId,
          problemCode: 'identity.authorization_record_not_found',
        });
      }

      const revocation = await options.repository.insertAuthorizationRevocation({
        orgId: input.orgId,
        authorizationRecordId: input.authorizationRecordId,
        reason,
        revokedBy: input.actorId,
        createdBy: input.actorId,
      });

      // Cascade instant invalidation to any short-lived agent tokens tied to this authorization record (R-identity-005.S2).
      const revokedAgentCount = await options.repository.revokeAgentIdentitiesByAuthorizationRecord(
        input.orgId,
        input.authorizationRecordId,
        now(),
      );

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.authorization_record_revoked',
        {
          authorizationRecordId: input.authorizationRecordId,
          revocationId: revocation.id,
          reason: revocation.reason,
          revokedAgentCount,
        },
      );
      return revocation;
    },

    async isRevoked(orgId, authorizationRecordId) {
      const revocation = await options.repository.findRevocationByRecordId(orgId, authorizationRecordId);
      return revocation !== undefined;
    },

    async verifyCheckpoint(input) {
      const [record, revocation] = await Promise.all([
        options.repository.findAuthorizationRecordById(input.orgId, input.authorizationRecordId),
        options.repository.findRevocationByRecordId(input.orgId, input.authorizationRecordId),
      ]);

      if (!record) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'authz.checkpoint_denied',
          {
            authorizationRecordId: input.authorizationRecordId,
            matchedRule: 'authorization.record_not_found',
            ...(input.requiredPermission ? { permission: input.requiredPermission } : {}),
          },
        );
        return {
          valid: false,
          matchedRule: 'authorization.record_not_found',
          reason: `Authorization record "${input.authorizationRecordId}" not found`,
        };
      }

      if (revocation) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'authz.checkpoint_denied',
          {
            authorizationRecordId: record.id,
            revocationId: revocation.id,
            revocationReason: revocation.reason,
            matchedRule: 'authorization.revoked',
            ...(input.requiredPermission ? { permission: input.requiredPermission } : {}),
          },
        );
        return {
          valid: false,
          record,
          revocation,
          matchedRule: 'authorization.revoked',
          reason: `Authorization record "${record.id}" was revoked: ${revocation.reason}`,
        };
      }

      if (input.requiredPermission && !record.grantedPermissions.includes(input.requiredPermission)) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'authz.checkpoint_denied',
          {
            authorizationRecordId: record.id,
            permission: input.requiredPermission,
            matchedRule: 'authorization.permission_not_granted',
          },
        );
        return {
          valid: false,
          record,
          matchedRule: 'authorization.permission_not_granted',
          reason: `Authorization record "${record.id}" does not grant "${input.requiredPermission}"`,
        };
      }

      return { valid: true, record, matchedRule: record.matchedRule };
    },
  };
}
