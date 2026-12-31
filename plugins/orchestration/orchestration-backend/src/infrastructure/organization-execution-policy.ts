import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type { OrganizationExecutionPolicy } from '@fasrun/plugin-orchestration-common';
import { eq, sql } from 'drizzle-orm';
import { newId } from '@fasrun/contracts-core';
import { organizationExecutionPolicy as table } from './schema/index.js';

export function createOrganizationExecutionPolicyRepository(db: OrgScopedDatabaseService) {
  return {
    getOrganizationExecutionPolicy: (orgId: string) =>
      db.withOrg(orgId, async (tx) => (await tx.select().from(table).where(eq(table.orgId, orgId)))[0]),
    upsertOrganizationExecutionPolicy: (orgId: string, actorId: string, policy: OrganizationExecutionPolicy) =>
      db.withOrg(orgId, async (tx) => {
        const values = { ...policy, updatedByMemberId: actorId };
        return (
          await tx
            .insert(table)
            .values({ ...values, orgId, createdBy: actorId, id: newId('oep') })
            .onConflictDoUpdate({
              target: table.orgId,
              set: { ...values, updatedAt: new Date(), version: sql`${table.version}+1` },
            })
            .returning()
        )[0]!;
      }),
  };
}
