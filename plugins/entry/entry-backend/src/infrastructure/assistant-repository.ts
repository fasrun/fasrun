// PostgreSQL Drizzle repository for context-aware assistant conversations and messages under mandatory org RLS (SF-8 T009, D-9, R-entry-008).
import { createHash } from 'node:crypto';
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
import { and, asc, desc, eq, gt, lte, sql, or } from 'drizzle-orm';
import { assistantConversation, assistantMessage, assistantPendingAction as action } from './schema/assistant.js';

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
    readonly authorKind?: string | undefined;
    readonly authorMemberId?: string | undefined;
    readonly authorPersonaId?: string | undefined;
    readonly authorEmployeeId?: string | undefined;
    readonly messageKind?: string | undefined;
    readonly visibility?: 'session' | 'private_only';
    readonly toolCalls?: unknown[] | undefined;
    readonly mentions?: unknown[] | undefined;
    readonly attachments?: unknown[] | undefined;
    readonly linkedTodoId?: string | undefined;
    readonly linkedGateId?: string | undefined;
    readonly linkedStepRunId?: string | undefined;
    readonly replyToMessageId?: string | undefined;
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
  recentChat?(orgId: string, conversationId: string, memberId: string): Promise<readonly AssistantMessageRecord[]>;
  listMessagesByConversation(orgId: string, conversationId: string): Promise<readonly AssistantMessageRecord[]>;
  findMessageByActionCardId(orgId: string, actionId: string): Promise<AssistantMessageRecord | undefined>;
  claimAction?(orgId: string, actionId: string, token: string, actorId: string): Promise<boolean>;
  updateMessageActionCard(
    orgId: string,
    messageId: string,
    card: AssistantPendingActionCard,
  ): Promise<AssistantMessageRecord | undefined>;
  purgeExpiredConversations(orgId: string, now: Date): Promise<number>;
}

export function toConversationRecord(row: typeof assistantConversation.$inferSelect): AssistantConversationRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    ownerMemberId: row.ownerMemberId,
    scopeKind: row.scopeKind,
    status: row.status,
    teamId: row.teamId ?? undefined,
    workId: row.workId ?? undefined,
    pinnedGateId: row.pinnedGateId ?? undefined,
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

export function toMessageRecord(row: typeof assistantMessage.$inferSelect): AssistantMessageRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    conversationId: row.conversationId,
    ownerMemberId: row.ownerMemberId,
    authorKind: row.authorKind ?? undefined,
    authorMemberId: row.authorMemberId ?? undefined,
    authorPersonaId: row.authorPersonaId ?? undefined,
    authorEmployeeId: row.authorEmployeeId ?? undefined,
    messageKind: row.messageKind ?? undefined,
    toolCalls: row.toolCalls ?? undefined,
    mentions: row.mentions ?? undefined,
    attachments: row.attachments ?? undefined,
    linkedTodoId: row.linkedTodoId ?? undefined,
    linkedGateId: row.linkedGateId ?? undefined,
    linkedStepRunId: row.linkedStepRunId ?? undefined,
    replyToMessageId: row.replyToMessageId ?? undefined,
    visibility: row.visibility === 'session' ? 'session' : 'private_only',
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
              eq(assistantConversation.scopeKind, 'personal'),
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
            authorKind: input.authorKind,
            authorMemberId: input.authorMemberId,
            authorPersonaId: input.authorPersonaId,
            authorEmployeeId: input.authorEmployeeId,
            messageKind: input.messageKind,
            visibility: input.visibility,
            toolCalls: input.toolCalls,
            mentions: input.mentions,
            attachments: input.attachments,
            linkedTodoId: input.linkedTodoId,
            linkedGateId: input.linkedGateId,
            linkedStepRunId: input.linkedStepRunId,
            replyToMessageId: input.replyToMessageId,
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
        const [conversation] = await tx
          .update(assistantConversation)
          .set({ updatedAt: new Date(), version: sql`${assistantConversation.version} + 1` })
          .where(and(eq(assistantConversation.orgId, input.orgId), eq(assistantConversation.id, input.conversationId)))
          .returning();
        const card = input.pendingActionCard;
        if (card?.id.startsWith('apa_'))
          await tx.insert(action).values({
            id: card.id,
            orgId: input.orgId,
            conversationId: input.conversationId,
            messageId: inserted!.id,
            workId: conversation?.workId ?? conversation?.contextRef.workId,
            teamId: conversation?.teamId ?? conversation?.contextRef.teamId,
            initiatedByMemberId: input.ownerMemberId,
            confirmerPolicy: card.toolName === 'entry.resolve_todo' ? 'eligible_gate_approver' : 'initiator_only',
            kind: card.kind,
            source: card.source ?? 'builtin',
            toolName: card.toolName,
            toolVersion: typeof card.parameters['version'] === 'string' ? card.parameters['version'] : '1',
            personaId: card.personaId,
            employeeId: card.employeeId,
            targetObject: card.targetObject,
            parameters: card.parameters,
            confirmationTokenHash: createHash('sha256').update(card.confirmationToken).digest('hex'),
            requiresSecondApprover: card.requiresSecondApprover,
            expiresAt: new Date(Date.now() + 900000),
            createdBy: input.createdBy,
          });
        return toMessageRecord(inserted!);
      });
    },

    async recentChat(orgId, conversationId, memberId) {
      const m = assistantMessage;
      return db.withOrg(orgId, async (tx) =>
        (
          await tx
            .select()
            .from(m)
            .where(
              and(
                eq(m.orgId, orgId),
                eq(m.conversationId, conversationId),
                eq(m.messageKind, 'chat'),
                or(eq(m.visibility, 'session'), eq(m.ownerMemberId, memberId)),
              ),
            )
            .orderBy(desc(m.createdAt), desc(m.id))
            .limit(24)
        )
          .reverse()
          .map(toMessageRecord),
      );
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
        if (actionId.startsWith('apa_')) {
          const [row] = await tx
            .select({ message: assistantMessage, action })
            .from(action)
            .innerJoin(assistantMessage, eq(action.messageId, assistantMessage.id))
            .where(and(eq(action.orgId, orgId), eq(action.id, actionId)));
          if (!row || row.message.pendingActionCard?.id !== actionId) return;
          const card = row.message.pendingActionCard;
          return {
            ...toMessageRecord(row.message),
            ownerMemberId: row.action.initiatedByMemberId,
            pendingActionCard: {
              ...card,
              parameters: row.action.parameters,
              targetObject: row.action.targetObject,
              toolName: row.action.toolName,
              requiresSecondApprover: row.action.requiresSecondApprover,
            },
          };
        }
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

    async claimAction(orgId, actionId, token, actorId) {
      return db.withOrg(orgId, async (tx) => {
        if (actionId.startsWith('apa_')) {
          const [claimed] = await tx
            .update(action)
            .set({
              status: 'claimed',
              resolvedByMemberId: actorId,
              version: sql`${action.version}+1`,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(action.orgId, orgId),
                eq(action.id, actionId),
                eq(action.status, 'pending'),
                gt(action.expiresAt, new Date()),
                // Private cards always require their owner. Gate actions additionally recheck
                // current assignment and separation of duties in the host before this CAS.
                or(
                  eq(action.confirmerPolicy, 'initiator_only'),
                  and(eq(action.confirmerPolicy, 'eligible_gate_approver'), eq(action.toolName, 'entry.resolve_todo')),
                ),
                eq(action.initiatedByMemberId, actorId),
                eq(action.confirmationTokenHash, createHash('sha256').update(token).digest('hex')),
              ),
            )
            .returning();
          if (!claimed) return false;
          await tx
            .update(assistantMessage)
            .set({
              pendingActionCard: sql`jsonb_set(${assistantMessage.pendingActionCard},'{status}','"rejected"'::jsonb)`,
            })
            .where(eq(assistantMessage.id, claimed.messageId));
          return true;
        }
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
        if (card.id.startsWith('apa_'))
          await tx
            .update(action)
            .set({
              status: card.status,
              proposalId: card.proposalId,
              auditActorDisplay: card.auditActorDisplay,
              result: { status: card.status, executedAt: card.executedAt },
              updatedAt: new Date(),
              version: sql`${action.version}+1`,
            })
            .where(
              and(
                eq(action.orgId, orgId),
                eq(action.id, card.id),
                eq(action.messageId, messageId),
                eq(action.status, 'claimed'),
              ),
            );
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
          .where(
            and(
              eq(assistantConversation.orgId, orgId),
              eq(assistantConversation.scopeKind, 'personal'),
              lte(assistantConversation.retentionExpiresAt, now),
            ),
          )
          .returning({ id: assistantConversation.id });
        return deleted.length;
      });
    },
  };
}
