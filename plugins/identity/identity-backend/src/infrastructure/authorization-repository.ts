// Infrastructure repository for authorization_record, authorization_revocation, and agent_identity (SF-5 T006, D-5, D-6).
// Row types stay strictly inside infrastructure/; methods return @fasrun/plugin-identity-common contracts.
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type {
  AgentIdentity,
  AuthorizationRecord,
  AuthorizationRequestStrength,
  AuthorizationRevocation,
  RoleScopeType,
} from '@fasrun/plugin-identity-common';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { agentIdentity, authorizationRecord, authorizationRevocation } from './schema/index.js';

function toAuthorizationRecord(row: typeof authorizationRecord.$inferSelect): AuthorizationRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    policyVersion: row.policyVersion,
    scopeType: row.scopeType as RoleScopeType,
    scopeRefId: row.scopeRefId,
    requestStrength: row.requestStrength as AuthorizationRequestStrength,
    matchedRule: row.matchedRule,
    principalId: row.principalId,
    source: row.source,
    grantedPermissions: [...row.grantedPermissions],
    receiveScope: [...row.receiveScope],
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy,
  };
}

function toAuthorizationRevocation(row: typeof authorizationRevocation.$inferSelect): AuthorizationRevocation {
  return {
    id: row.id,
    orgId: row.orgId,
    authorizationRecordId: row.authorizationRecordId,
    reason: row.reason,
    revokedBy: row.revokedBy,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy,
  };
}

function toAgentIdentity(row: typeof agentIdentity.$inferSelect): AgentIdentity {
  return {
    id: row.id,
    orgId: row.orgId,
    workId: row.workId,
    executionId: row.executionId,
    authorizationRecordId: row.authorizationRecordId,
    triggerMemberId: row.triggerMemberId,
    grantedPermissions: [...row.grantedPermissions],
    expiresAt: row.expiresAt.toISOString(),
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface AuthorizationRepository {
  insertAuthorizationRecord(input: {
    orgId: string;
    policyVersion: string;
    scopeType: RoleScopeType;
    scopeRefId: string;
    requestStrength: AuthorizationRequestStrength;
    matchedRule: string;
    principalId: string;
    source: string;
    grantedPermissions: readonly string[];
    receiveScope: readonly string[];
    createdBy: string;
  }): Promise<AuthorizationRecord>;
  findAuthorizationRecordById(orgId: string, authorizationRecordId: string): Promise<AuthorizationRecord | undefined>;
  insertAuthorizationRevocation(input: {
    orgId: string;
    authorizationRecordId: string;
    reason: string;
    revokedBy: string;
    createdBy: string;
  }): Promise<AuthorizationRevocation>;
  findRevocationByRecordId(orgId: string, authorizationRecordId: string): Promise<AuthorizationRevocation | undefined>;
  insertAgentIdentity(input: {
    id?: string;
    orgId: string;
    workId: string;
    executionId: string;
    authorizationRecordId: string;
    triggerMemberId: string;
    grantedPermissions: readonly string[];
    expiresAt: Date;
    createdBy: string;
  }): Promise<AgentIdentity>;
  findAgentIdentityById(orgId: string, agentId: string): Promise<AgentIdentity | undefined>;
  revokeAgentIdentityById(orgId: string, agentId: string, revokedAt: Date): Promise<AgentIdentity | undefined>;
  revokeAgentIdentitiesByExecution(orgId: string, executionId: string, revokedAt: Date): Promise<number>;
  revokeAgentIdentitiesByAuthorizationRecord(
    orgId: string,
    authorizationRecordId: string,
    revokedAt: Date,
  ): Promise<number>;
}

export function createAuthorizationRepository(database: OrgScopedDatabaseService): AuthorizationRepository {
  return {
    async insertAuthorizationRecord(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [inserted] = await tx
          .insert(authorizationRecord)
          .values({
            id: newId('auth'),
            orgId: input.orgId,
            policyVersion: input.policyVersion,
            scopeType: input.scopeType,
            scopeRefId: input.scopeRefId,
            requestStrength: input.requestStrength,
            matchedRule: input.matchedRule,
            principalId: input.principalId,
            source: input.source,
            grantedPermissions: [...input.grantedPermissions],
            receiveScope: [...input.receiveScope],
            createdBy: input.createdBy,
          })
          .returning();
        return toAuthorizationRecord(inserted!);
      });
    },

    async findAuthorizationRecordById(orgId, authorizationRecordId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(authorizationRecord)
          .where(and(eq(authorizationRecord.orgId, orgId), eq(authorizationRecord.id, authorizationRecordId)));
        return row ? toAuthorizationRecord(row) : undefined;
      });
    },

    async insertAuthorizationRevocation(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(authorizationRevocation)
          .where(
            and(
              eq(authorizationRevocation.orgId, input.orgId),
              eq(authorizationRevocation.authorizationRecordId, input.authorizationRecordId),
            ),
          );
        if (existing) {
          return toAuthorizationRevocation(existing);
        }
        const [inserted] = await tx
          .insert(authorizationRevocation)
          .values({
            id: newId('arv'),
            orgId: input.orgId,
            authorizationRecordId: input.authorizationRecordId,
            reason: input.reason,
            revokedBy: input.revokedBy,
            createdBy: input.createdBy,
          })
          .returning();
        return toAuthorizationRevocation(inserted!);
      });
    },

    async findRevocationByRecordId(orgId, authorizationRecordId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(authorizationRevocation)
          .where(
            and(
              eq(authorizationRevocation.orgId, orgId),
              eq(authorizationRevocation.authorizationRecordId, authorizationRecordId),
            ),
          );
        return row ? toAuthorizationRevocation(row) : undefined;
      });
    },

    async insertAgentIdentity(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [inserted] = await tx
          .insert(agentIdentity)
          .values({
            id: input.id ?? newId('agt'),
            orgId: input.orgId,
            workId: input.workId,
            executionId: input.executionId,
            authorizationRecordId: input.authorizationRecordId,
            triggerMemberId: input.triggerMemberId,
            grantedPermissions: [...input.grantedPermissions],
            expiresAt: input.expiresAt,
            createdBy: input.createdBy,
          })
          .returning();
        return toAgentIdentity(inserted!);
      });
    },

    async findAgentIdentityById(orgId, agentId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(agentIdentity)
          .where(and(eq(agentIdentity.orgId, orgId), eq(agentIdentity.id, agentId)));
        return row ? toAgentIdentity(row) : undefined;
      });
    },

    async revokeAgentIdentityById(orgId, agentId, revokedAt) {
      return database.withOrg(orgId, async (tx) => {
        const [updated] = await tx
          .update(agentIdentity)
          .set({
            revokedAt,
            updatedAt: revokedAt,
            version: sql`${agentIdentity.version} + 1`,
          })
          .where(and(eq(agentIdentity.orgId, orgId), eq(agentIdentity.id, agentId), isNull(agentIdentity.revokedAt)))
          .returning();
        return updated ? toAgentIdentity(updated) : undefined;
      });
    },

    async revokeAgentIdentitiesByExecution(orgId, executionId, revokedAt) {
      return database.withOrg(orgId, async (tx) => {
        const updated = await tx
          .update(agentIdentity)
          .set({
            revokedAt,
            updatedAt: revokedAt,
            version: sql`${agentIdentity.version} + 1`,
          })
          .where(
            and(
              eq(agentIdentity.orgId, orgId),
              eq(agentIdentity.executionId, executionId),
              isNull(agentIdentity.revokedAt),
            ),
          )
          .returning({ id: agentIdentity.id });
        return updated.length;
      });
    },

    async revokeAgentIdentitiesByAuthorizationRecord(orgId, authorizationRecordId, revokedAt) {
      return database.withOrg(orgId, async (tx) => {
        const updated = await tx
          .update(agentIdentity)
          .set({
            revokedAt,
            updatedAt: revokedAt,
            version: sql`${agentIdentity.version} + 1`,
          })
          .where(
            and(
              eq(agentIdentity.orgId, orgId),
              eq(agentIdentity.authorizationRecordId, authorizationRecordId),
              isNull(agentIdentity.revokedAt),
            ),
          )
          .returning({ id: agentIdentity.id });
        return updated.length;
      });
    },
  };
}
