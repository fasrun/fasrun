import { and, eq, sql } from 'drizzle-orm';
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { invitation, member } from './schema/index.js';
import { createIdentityDirectoryRepository } from './directory-repository.js';
import { createRbacRepository } from './rbac-repository.js';
export type InviteRow = typeof invitation.$inferSelect;
// Only expose the onboarding fact, never the organization's directory or tokens.
export function hasInvitationProgress(db: OrgScopedDatabaseService, orgId: string) {
  return db.withOrg(orgId, async (tx) => {
    const members = await tx.select({ id: member.id }).from(member).where(eq(member.orgId, orgId)).limit(2);
    if (members.length > 1) return true;
    const pending = await tx
      .select({ id: invitation.id })
      .from(invitation)
      .where(
        and(
          eq(invitation.orgId, orgId),
          eq(invitation.status, 'pending'),
          sql`${invitation.parentId} is null and ${invitation.expiresAt} > now()`,
        ),
      )
      .limit(1);
    return pending.length > 0;
  });
}
export function invitationStore(db: OrgScopedDatabaseService, org: string) {
  const inOrg = eq(invitation.orgId, org);
  return {
    db,
    directory: createIdentityDirectoryRepository(db),
    roles: createRbacRepository(db),
    list: () => db.withOrg(org, (tx) => tx.select().from(invitation).where(inOrg).orderBy(invitation.createdAt)),
    pendingLinks: (teamId: string) =>
      db.withOrg(org, (tx) =>
        tx
          .select()
          .from(invitation)
          .where(
            and(
              inOrg,
              eq(invitation.teamIds, [teamId]),
              eq(invitation.source, 'link'),
              eq(invitation.status, 'pending'),
            ),
          ),
      ),
    // A slower delivery must not start a cooldown on a newer token.
    markSent: (row: InviteRow, lastSentAt: Date) =>
      db.withOrg(org, async (tx) => {
        await tx
          .update(invitation)
          .set({ lastSentAt, updatedAt: lastSentAt, version: sql`${invitation.version} + 1` })
          .where(and(inOrg, eq(invitation.id, row.id), eq(invitation.tokenHash, row.tokenHash)));
      }),
    hasAcceptedInvitation: (id: string) =>
      db.withOrg(org, async (tx) => {
        const [row] = await tx
          .select({ id: invitation.id })
          .from(invitation)
          .where(and(inOrg, eq(invitation.acceptedMemberId, id), sql`${invitation.usedCount} > 0`))
          .limit(1);
        return !!row;
      }),
    findReadOnly: (field: 'tokenHash' | 'id', value: string) =>
      db.withOrg(
        org,
        async (tx) =>
          (
            await tx
              .select()
              .from(invitation)
              .where(and(inOrg, eq(invitation[field], value)))
              .limit(1)
          )[0],
      ),
    find: (field: 'tokenHash' | 'id', value: string) =>
      db.withOrg(
        org,
        async (tx) =>
          (
            await tx
              .select()
              .from(invitation)
              .where(and(inOrg, eq(invitation[field], value)))
              .for('update')
          )[0],
      ),
    insert: (values: typeof invitation.$inferInsert) =>
      db.withOrg(org, async (tx) => (await tx.insert(invitation).values(values).returning())[0]!),
    update: (id: string, values: Partial<InviteRow>) =>
      db.withOrg(
        org,
        async (tx) =>
          (
            await tx
              .update(invitation)
              .set({ ...values, updatedAt: new Date(), version: sql`${invitation.version} + 1` })
              .where(and(inOrg, eq(invitation.id, id)))
              .returning()
          )[0]!,
      ),
  };
}
export type InvitationStore = ReturnType<typeof invitationStore>;
export function invitationTransaction<T>(
  database: OrgScopedDatabaseService,
  orgId: string,
  fn: (store: InvitationStore) => Promise<T>,
) {
  return database.withOrg(orgId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${orgId + ':membership'},0))`);
    return fn(
      invitationStore(
        {
          ...database,
          withOrg: (org, run) => {
            if (org !== orgId) throw Error('Organization mismatch');
            return run(tx);
          },
        },
        orgId,
      ),
    );
  });
}
