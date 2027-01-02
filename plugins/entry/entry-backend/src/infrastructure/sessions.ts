import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import { and, eq, ne, or, sql } from 'drizzle-orm';
import { assistantConversation as t, sessionParticipant as p, assistantMessage as m } from './schema/assistant.js';
import { toConversationRecord } from './assistant-repository.js';

export function createSessionStore(db: OrgScopedDatabaseService) {
  return {
    async findActiveId(orgId: string, workId: string, teamId: string) {
      return db.withOrg(
        orgId,
        async (tx) =>
          (
            await tx
              .select({ id: t.id })
              .from(t)
              .where(
                and(
                  eq(t.orgId, orgId),
                  eq(t.workId, workId),
                  eq(t.teamId, teamId),
                  eq(t.scopeKind, 'work_session'),
                  eq(t.status, 'active'),
                ),
              )
              .limit(1)
          )[0]?.id ?? null,
      );
    },
    async open(orgId: string, workId: string, teamId: string, ownerMemberId: string, memberId?: string) {
      return db.withOrg(orgId, async (tx) => {
        // Do not expose a previous team's history or participants after a transfer.
        await tx
          .update(t)
          .set({ status: 'archived', pinnedGateId: null, updatedAt: new Date(), version: sql`${t.version}+1` })
          .where(
            and(
              eq(t.orgId, orgId),
              eq(t.workId, workId),
              ne(t.teamId, teamId),
              eq(t.scopeKind, 'work_session'),
              eq(t.status, 'active'),
            ),
          );
        const retentionExpiresAt = new Date(Date.now() + 30 * 86400000);
        const [row] = await tx
          .insert(t)
          .values({
            id: newId('asc'),
            orgId,
            workId,
            teamId,
            ownerMemberId,
            createdBy: ownerMemberId,
            scopeKind: 'work_session',
            surface: 'workbench',
            title: '工作协同',
            contextRef: { page: '/works/detail', entityType: 'work', entityId: workId, teamId, workId },
            retentionExpiresAt,
          })
          .onConflictDoUpdate({
            target: [t.orgId, t.workId],
            targetWhere: sql`scope_kind='work_session' AND status='active'`,
            set: { retentionExpiresAt },
          })
          .returning();
        if (!row || row.teamId !== teamId) throw new FasrunError(ErrorCodes.FORBIDDEN, '工作团队不匹配');
        if (memberId)
          await tx
            .insert(p)
            .values({
              id: newId('spt'),
              orgId,
              conversationId: row.id,
              memberId,
              role: memberId === ownerMemberId ? 'owner' : 'collaborator',
              lastSeenAt: new Date(),
              createdBy: memberId,
            })
            .onConflictDoUpdate({
              target: [p.orgId, p.conversationId, p.memberId],
              set: { lastSeenAt: new Date(), updatedAt: new Date() },
            });
        return toConversationRecord(row);
      });
    },
    async participants(org: string, id: string, member: string) {
      return db.withOrg(org, async (tx) =>
        (
          await tx
            .select()
            .from(p)
            .where(and(eq(p.orgId, org), eq(p.conversationId, id)))
        ).map((row) =>
          row.memberId === member ? row : { memberId: row.memberId, role: row.role, lastSeenAt: row.lastSeenAt },
        ),
      );
    },
    async read(org: string, id: string, member: string, messageId: string) {
      return db.withOrg(org, async (tx) => {
        const [message] = await tx
          .select({ id: m.id })
          .from(m)
          .where(
            and(
              eq(m.orgId, org),
              eq(m.conversationId, id),
              eq(m.id, messageId),
              or(eq(m.visibility, 'session'), eq(m.ownerMemberId, member)),
            ),
          );
        if (!message) throw new FasrunError(ErrorCodes.NOT_FOUND, '未找到消息');
        await tx
          .update(p)
          .set({
            lastReadMessageId: message.id,
            lastSeenAt: new Date(),
            updatedAt: new Date(),
            version: sql`${p.version}+1`,
          })
          .where(and(eq(p.orgId, org), eq(p.conversationId, id), eq(p.memberId, member)));
      });
    },
    async pin(org: string, id: string, gate: string, clear: boolean) {
      await db.withOrg(org, async (tx) => {
        await tx
          .update(t)
          .set({ pinnedGateId: clear ? null : gate })
          .where(and(eq(t.id, id), eq(t.orgId, org), clear ? eq(t.pinnedGateId, gate) : undefined));
      });
    },
  };
}
