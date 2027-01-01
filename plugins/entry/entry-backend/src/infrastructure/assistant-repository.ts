// PostgreSQL Drizzle repository for context-aware assistant conversations and messages under mandatory org RLS (SF-8 T009, D-9, R-entry-008).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type {
  AssistantContextRef,
  AssistantConversationRecord,
  AssistantMessageRecord,
  AssistantMessageRole,
  AssistantPendingActionCard,
  AssistantSourceLink,
  AssistantSurface,
} from '@fasrun/plugin-entry-common';
import { and, asc, desc, eq, gt, lte, sql } from 'drizzle-orm';
import { assistantConversation, assistantMessage } from './schema/assistant.js';

export interface AssistantRepository {
  createConversation(input: {
    readonly orgId: string;
    readonly ownerMemberId: string;
    readonly surface: AssistantSurface;
    readonly title: string;
    readonly contextRef: AssistantContextRef;
    readonly retentionExpiresAt: Date;
    readonly createdBy: string;
  }): Promise<AssistantConversationRecord>;
  getConversationById(orgId: string, conversationId: string): Promise<AssistantConversationRecord | undefined>;
  listConversationsForOwner(
    orgId: string,
    ownerMemberId: string,
    now: Date,
  ): Promise<readonly AssistantConversationRecord[]>;
  insertMessage(input: {
    readonly orgId: string;
    readonly conversationId: string;
    readonly ownerMemberId: string;
    readonly role: AssistantMessageRole;
    readonly content: string;
    readonly sources: readonly AssistantSourceLink[];
    readonly pendingActionCard: AssistantPendingActionCard | null;
    readonly untrustedContextBlocked: boolean;
    readonly modelProvider: string | null;
    readonly modelId: string | null;
    readonly promptTokens: number;
    readonly completionTokens: number;
    readonly estimatedCostUsd: number;
    readonly createdBy: string;
  }): Promise<AssistantMessageRecord>;
  listMessagesByConversation(orgId: string, conversationId: string): Promise<readonly AssistantMessageRecord[]>;
  findMessageByActionCardId(orgId: string, actionId: string): Promise<AssistantMessageRecord | undefined>;
  claimAction?(orgId: string, actionId: string, token: string): Promise<boolean>;
  updateMessageActionCard(
    orgId: string,
    messageId: string,
    card: AssistantPendingActionCard,
  ): Promise<AssistantMessageRecord | undefined>;
  purgeExpiredConversations(orgId: string, now: Date): Promise<number>;
}

function toConversationRecord(row: typeof assistantConversation.$inferSelect): AssistantConversationRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    ownerMemberId: row.ownerMemberId,
    surface: row.surface as AssistantSurface,
    title: row.title,
    contextRef: row.contextRef,
    retentionExpiresAt: row.retentionExpiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toMessageRecord(row: typeof assistantMessage.$inferSelect): AssistantMessageRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    conversationId: row.conversationId,
    ownerMemberId: row.ownerMemberId,
    role: row.role as AssistantMessageRole,
    content: row.content,
    sources: row.sources ?? [],
    pendingActionCard: row.pendingActionCard ?? null,
    untrustedContextBlocked: row.untrustedContextBlocked,
    modelProvider: row.modelProvider,
    modelId: row.modelId,
    promptTokens: row.promptTokens,
    completionTokens: row.completionTokens,
    estimatedCostUsd: Number(row.estimatedCostUsd),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export function createEntryAssistantRepository(db: OrgScopedDatabaseService): AssistantRepository {
  return {
    async createConversation(input): Promise<AssistantConversationRecord> {
      return db.withOrg(input.orgId, async (tx) => {
        const [inserted] = await tx
          .insert(assistantConversation)
          .values({
            id: newId('asc'),
            orgId: input.orgId,
            ownerMemberId: input.ownerMemberId,
            surface: input.surface,
            title: input.title.slice(0, 300),
            contextRef: input.contextRef,
            retentionExpiresAt: input.retentionExpiresAt,
            createdBy: input.createdBy,
          })
          .returning();
        return toConversationRecord(inserted!);
      });
    },

    async getConversationById(orgId, conversationId): Promise<AssistantConversationRecord | undefined> {
      return db.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(assistantConversation)
          .where(and(eq(assistantConversation.orgId, orgId), eq(assistantConversation.id, conversationId)))
          .limit(1);
        return rows[0] ? toConversationRecord(rows[0]) : undefined;
      });
    },

    async listConversationsForOwner(orgId, ownerMemberId, now): Promise<readonly AssistantConversationRecord[]> {
      return db.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select({
            conversation: assistantConversation,
            hasPendingAction: sql<boolean>`exists (
          select 1 from ${assistantMessage} where ${assistantMessage.conversationId} = ${assistantConversation.id}
            and ${assistantMessage.ownerMemberId} = ${assistantConversation.ownerMemberId}
            and ${assistantMessage.pendingActionCard}->>'status' = 'pending'
          )`,
          })
          .from(assistantConversation)
          .where(
            and(
              eq(assistantConversation.orgId, orgId),
              eq(assistantConversation.ownerMemberId, ownerMemberId),
              gt(assistantConversation.retentionExpiresAt, now),
            ),
          )
          .orderBy(desc(assistantConversation.updatedAt));
        return rows.map(({ conversation, hasPendingAction }) => ({
          ...toConversationRecord(conversation),
          hasPendingAction,
        }));
      });
    },

    async insertMessage(input): Promise<AssistantMessageRecord> {
      return db.withOrg(input.orgId, async (tx) => {
        const [inserted] = await tx
          .insert(assistantMessage)
          .values({
            id: newId('asm'),
            orgId: input.orgId,
            conversationId: input.conversationId,
            ownerMemberId: input.ownerMemberId,
            role: input.role,
            content: input.content,
            sources: [...input.sources],
            pendingActionCard: input.pendingActionCard,
            untrustedContextBlocked: input.untrustedContextBlocked,
            modelProvider: input.modelProvider,
            modelId: input.modelId,
            promptTokens: input.promptTokens,
            completionTokens: input.completionTokens,
            estimatedCostUsd: input.estimatedCostUsd.toFixed(6),
            createdBy: input.createdBy,
          })
          .returning();
        await tx
          .update(assistantConversation)
          .set({ updatedAt: new Date(), version: sql`${assistantConversation.version} + 1` })
          .where(and(eq(assistantConversation.orgId, input.orgId), eq(assistantConversation.id, input.conversationId)));
        return toMessageRecord(inserted!);
      });
    },

    async listMessagesByConversation(orgId, conversationId): Promise<readonly AssistantMessageRecord[]> {
      return db.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(assistantMessage)
          .where(and(eq(assistantMessage.orgId, orgId), eq(assistantMessage.conversationId, conversationId)))
          .orderBy(asc(assistantMessage.createdAt));
        return rows.map(toMessageRecord);
      });
    },

    async findMessageByActionCardId(orgId, actionId): Promise<AssistantMessageRecord | undefined> {
      return db.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(assistantMessage)
          .where(
            and(eq(assistantMessage.orgId, orgId), sql`${assistantMessage.pendingActionCard}->>'id' = ${actionId}`),
          )
          .limit(1);
        return rows[0] ? toMessageRecord(rows[0]) : undefined;
      });
    },

    async claimAction(orgId, actionId, token) {
      return db.withOrg(orgId, async (tx) => {
        const t = assistantMessage;
        // Fail closed on an interrupted execution: a consumed card cannot be submitted again.
        const rows = await tx
          .update(t)
          .set({
            pendingActionCard: sql`jsonb_set(${t.pendingActionCard},'{status}','"rejected"'::jsonb)`,
            updatedAt: new Date(),
            version: sql`${t.version}+1`,
          })
          .where(
            and(
              eq(t.orgId, orgId),
              sql`${t.pendingActionCard}->>'id'=${actionId} and ${t.pendingActionCard}->>'status'='pending' and ${t.pendingActionCard}->>'confirmationToken'=${token}`,
            ),
          )
          .returning({ id: t.id });
        return rows.length === 1;
      });
    },
    async updateMessageActionCard(orgId, messageId, card): Promise<AssistantMessageRecord | undefined> {
      return db.withOrg(orgId, async (tx) => {
        const [updated] = await tx
          .update(assistantMessage)
          .set({
            pendingActionCard: card,
            updatedAt: new Date(),
            version: sql`${assistantMessage.version} + 1`,
          })
          .where(and(eq(assistantMessage.orgId, orgId), eq(assistantMessage.id, messageId)))
          .returning();
        return updated ? toMessageRecord(updated) : undefined;
      });
    },

    async purgeExpiredConversations(orgId, now): Promise<number> {
      return db.withOrg(orgId, async (tx) => {
        const deleted = await tx
          .delete(assistantConversation)
          .where(and(eq(assistantConversation.orgId, orgId), lte(assistantConversation.retentionExpiresAt, now)))
          .returning({ id: assistantConversation.id });
        return deleted.length;
      });
    },
  };
}
