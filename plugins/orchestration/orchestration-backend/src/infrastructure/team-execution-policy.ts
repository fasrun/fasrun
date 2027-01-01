import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { and, eq, sql } from 'drizzle-orm';
import { newId } from '@fasrun/contracts-core';
import { teamExecutionPolicy as policies } from './schema/index.js';
type Row = typeof policies.$inferSelect;
type Input = Omit<Row, 'updatedAt' | 'id' | 'createdBy' | 'version' | 'createdAt' | 'autopilot'> & {
  autopilot?: Row['autopilot'] | undefined;
};
export function createTeamExecutionPolicyRepository(db: OrgScopedDatabaseService) {
  return {
    getTeamExecutionPolicy: (orgId: string, teamId: string) =>
      db.withOrg(
        orgId,
        async (tx) =>
          (
            await tx
              .select()
              .from(policies)
              .where(and(eq(policies.orgId, orgId), eq(policies.teamId, teamId)))
          )[0],
      ),
    listTeamExecutionPolicies: (orgId: string) =>
      db.withOrg(orgId, (tx) => tx.select().from(policies).where(eq(policies.orgId, orgId))),
    upsertTeamExecutionPolicy: ({ orgId, teamId, ...values }: Input) =>
      db.withOrg(
        orgId,
        async (tx) =>
          (
            await tx
              .insert(policies)
              .values({ id: newId('tep'), createdBy: values.updatedByMemberId ?? 'system', orgId, teamId, ...values })
              .onConflictDoUpdate({
                target: [policies.orgId, policies.teamId],
                set: { ...values, version: sql`${policies.version}+1`, updatedAt: new Date() },
              })
              .returning()
          )[0]!,
      ),
  };
}

export function createMemoryTeamExecutionPolicyRepository(): ReturnType<typeof createTeamExecutionPolicyRepository> {
  const rows = new Map<string, Row>();
  const key = (org: string, team: string) => JSON.stringify([org, team]);
  return {
    getTeamExecutionPolicy(org, team) {
      return Promise.resolve(structuredClone(rows.get(key(org, team))));
    },
    listTeamExecutionPolicies(org) {
      return Promise.resolve(structuredClone([...rows.values()].filter((r) => r.orgId === org)));
    },
    upsertTeamExecutionPolicy(input) {
      const previous = rows.get(key(input.orgId, input.teamId));
      const row = {
        ...input,
        autopilot: input.autopilot ?? previous?.autopilot ?? {},
        defaultEnvTemplateId: input.defaultEnvTemplateId ?? null,
        id: previous?.id ?? newId('tep'),
        createdAt: previous?.createdAt ?? new Date(),
        createdBy: previous?.createdBy ?? input.updatedByMemberId ?? 'system',
        version: (previous?.version ?? 0) + 1,
        updatedAt: new Date(),
      };
      rows.set(key(input.orgId, input.teamId), structuredClone(row));
      return Promise.resolve(row);
    },
  };
}
