// PostgreSQL repository for atomic webhook inbox deduplication, work_item, discussion, and discussion_message (SF-5 T008, D-8).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type {
  DiscussionMessageKind,
  IntegrationProvider,
  PullRequestReviewState,
  UnifiedDiscussion,
  UnifiedDiscussionMessage,
  UnifiedWorkItem,
  WorkItemKind,
  WorkItemState,
} from '@fasrun/plugin-connect-common';
import { and, asc, desc, gte, eq, sql } from 'drizzle-orm';
import { discussion, discussionMessage, webhookInbox, workItem } from './schema/index.js';

import { externalTicketFields } from '@fasrun/contracts-core';
function toWorkItem(row: typeof workItem.$inferSelect): UnifiedWorkItem {
  return {
    ...(row.provider === 'custom' && row.metadata?.['sourcePlugin'] === 'linear'
      ? {
          externalTicketKey: row.externalId,
          externalTicketLabel: row.externalId.slice(7),
          externalTicketProvider: 'linear' as const,
        }
      : externalTicketFields(row)),
    ...(row.metadata ? { metadata: row.metadata } : {}),
    id: row.id,
    orgId: row.orgId,
    integrationId: row.integrationId,
    provider: row.provider as IntegrationProvider,
    repo: row.repo,
    externalId: row.externalId,
    externalNumber: row.externalNumber,
    kind: row.kind as WorkItemKind,
    title: row.title,
    bodyDataRef: row.bodyDataRef,
    authorExternalId: row.authorExternalId,
    state: row.state as WorkItemState,
    assignees: [...row.assignees],
    labels: [...row.labels],
    headBranch: row.headBranch,
    baseBranch: row.baseBranch,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toDiscussion(row: typeof discussion.$inferSelect): UnifiedDiscussion {
  return {
    id: row.id,
    orgId: row.orgId,
    integrationId: row.integrationId,
    workItemId: row.workItemId,
    externalThreadId: row.externalThreadId,
    topic: row.topic,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toDiscussionMessage(row: typeof discussionMessage.$inferSelect): UnifiedDiscussionMessage {
  return {
    id: row.id,
    orgId: row.orgId,
    discussionId: row.discussionId,
    externalMessageId: row.externalMessageId,
    authorExternalId: row.authorExternalId,
    messageKind: row.messageKind as DiscussionMessageKind,
    reviewState: (row.reviewState as PullRequestReviewState | null) ?? null,
    bodyDataRef: row.bodyDataRef,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface ConnectInboxRepository {
  listFailed?(org: string, limit: number, provider?: string): Promise<(typeof webhookInbox.$inferSelect)[]>;
  markFailed?(org: string, id: string, envelope?: unknown): Promise<void>;
  claimFailed?(org: string, id: string): Promise<typeof webhookInbox.$inferSelect | undefined>;

  recordProactiveSample?(
    orgId: string,
    integrationId: string,
    deliveryId: string,
    event: object,
    teamId?: string,
  ): Promise<void>;
  proactiveSamples?(orgId: string, teamId: string, since: Date): Promise<{ at: string; event: unknown }[]>;
  /** Atomically inserts a delivery into webhook_inbox (`ON CONFLICT DO NOTHING`); returns `{ inserted: false }` on duplicate. */
  tryInsertInboxDelivery(input: {
    readonly orgId: string;
    readonly integrationId: string;
    readonly provider: IntegrationProvider;
    readonly deliveryId: string;
    readonly eventType: string;
    readonly payloadSummary: Readonly<Record<string, unknown>>;
    readonly createdBy: string;
  }): Promise<
    | { readonly inserted: true; readonly inboxId: string }
    | { readonly inserted: false; readonly pending?: { inboxId: string; discussionId: string } }
  >;

  releaseFeishuClaim(orgId: string, integrationId: string, inboxId: string): Promise<void>;
  markInboxProcessed(
    orgId: string,
    inboxId: string,
    processedAt: Date,
    issue?: { discussionId: string; intake: string },
  ): Promise<void>;

  upsertWorkItem(input: {
    metadata?: Record<string, unknown>;
    readonly orgId: string;
    readonly integrationId: string;
    readonly provider: IntegrationProvider;
    readonly repo: string;
    readonly externalId: string;
    readonly externalNumber: number;
    readonly kind: WorkItemKind;
    readonly title: string;
    readonly bodyDataRef: string;
    readonly authorExternalId: string;
    readonly state: WorkItemState;
    readonly assignees: readonly string[];
    readonly labels: readonly string[];
    readonly headBranch?: string | null;
    readonly baseBranch?: string | null;
    readonly createdBy: string;
  }): Promise<UnifiedWorkItem>;

  upsertDiscussion(input: {
    readonly orgId: string;
    readonly integrationId: string;
    readonly workItemId: string;
    readonly externalThreadId: string;
    readonly topic: string;
    readonly createdBy: string;
  }): Promise<UnifiedDiscussion>;

  upsertDiscussionMessage(input: {
    readonly orgId: string;
    readonly discussionId: string;
    readonly externalMessageId: string;
    readonly authorExternalId: string;
    readonly messageKind: DiscussionMessageKind;
    readonly reviewState?: PullRequestReviewState | null;
    readonly bodyDataRef: string;
    readonly createdBy: string;
  }): Promise<UnifiedDiscussionMessage>;

  listWorkItems(orgId: string): Promise<readonly UnifiedWorkItem[]>;
  listDiscussionMessages(orgId: string, discussionId: string): Promise<readonly UnifiedDiscussionMessage[]>;
}

export function createConnectInboxRepository(database: OrgScopedDatabaseService): ConnectInboxRepository {
  return {
    async recordProactiveSample(orgId, integrationId, deliveryId, event, teamId) {
      await database.withOrg(orgId, async (tx) => {
        await tx
          .update(webhookInbox)
          .set({
            // A single Feishu delivery can feed several teams. Keep each replay sample isolated.
            payloadSummary: teamId
              ? sql`jsonb_set(${webhookInbox.payloadSummary}, '{proactiveTeams}',
              coalesce(${webhookInbox.payloadSummary}->'proactiveTeams','{}'::jsonb) || ${JSON.stringify({ [teamId]: event })}::jsonb)`
              : sql`${webhookInbox.payloadSummary} || ${JSON.stringify({ proactive: event })}::jsonb`,
          })
          .where(
            and(
              eq(webhookInbox.orgId, orgId),
              eq(webhookInbox.integrationId, integrationId),
              eq(webhookInbox.deliveryId, deliveryId),
            ),
          );
      });
    },
    proactiveSamples(orgId, teamId, since) {
      const sample = sql<unknown>`coalesce(${webhookInbox.payloadSummary}->'proactiveTeams'->${teamId}::text, ${webhookInbox.payloadSummary}->'proactive')`;
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select({ at: webhookInbox.receivedAt, event: sample })
          .from(webhookInbox)
          .where(
            and(
              eq(webhookInbox.orgId, orgId),
              gte(webhookInbox.receivedAt, since),
              sql`${sample}->>'teamId' = ${teamId}`,
            ),
          )
          .orderBy(desc(webhookInbox.receivedAt))
          .limit(200);
        return rows.map(({ at, event }) => ({ at: at.toISOString(), event }));
      });
    },
    async listFailed(org, limit, provider) {
      return database.withOrg(org, (tx) =>
        tx
          .select()
          .from(webhookInbox)
          .where(
            and(
              eq(webhookInbox.orgId, org),
              eq(webhookInbox.status, 'failed'),
              provider ? eq(webhookInbox.provider, provider) : undefined,
            ),
          )
          .orderBy(desc(webhookInbox.receivedAt))
          .limit(limit),
      );
    },
    async markFailed(org, id, envelope) {
      await database.withOrg(org, (tx) =>
        tx
          .update(webhookInbox)
          .set({
            status: 'failed',
            processedAt: null,
            updatedAt: new Date(),
            version: sql`${webhookInbox.version}+1`,
            ...(envelope
              ? {
                  payloadSummary: sql`${webhookInbox.payloadSummary} || ${JSON.stringify({ replayEnvelope: envelope })}::jsonb`,
                }
              : {}),
          })
          .where(
            and(
              eq(webhookInbox.orgId, org),
              eq(webhookInbox.id, id),
              sql`(${webhookInbox.status}='received' or ${webhookInbox.payloadSummary}->>'intake'='pending')`,
            ),
          ),
      );
    },
    async claimFailed(org, id) {
      return (
        await database.withOrg(org, (tx) =>
          tx
            .update(webhookInbox)
            .set({ status: 'received', updatedAt: new Date(), version: sql`${webhookInbox.version}+1` })
            .where(and(eq(webhookInbox.orgId, org), eq(webhookInbox.id, id), eq(webhookInbox.status, 'failed')))
            .returning(),
        )
      )[0];
    },
    async tryInsertInboxDelivery(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const inboxId = newId('ibx');
        const inserted = await tx
          .insert(webhookInbox)
          .values({
            id: inboxId,
            orgId: input.orgId,
            integrationId: input.integrationId,
            provider: input.provider,
            deliveryId: input.deliveryId,
            eventType: input.eventType,
            status: 'received',
            payloadSummary: { ...input.payloadSummary },
            createdBy: input.createdBy,
          })
          .onConflictDoNothing({
            target: [webhookInbox.orgId, webhookInbox.integrationId, webhookInbox.deliveryId],
          })
          .returning({ id: webhookInbox.id });

        if (inserted.length === 0) {
          // Only resume a pending issue for the original immutable GitHub author and repository.
          if (
            (input.provider === 'github' && input.eventType === 'issues') ||
            input.payloadSummary.proactiveSignal === true ||
            input.provider === 'jira'
          ) {
            const [prior] = await tx
              .select()
              .from(webhookInbox)
              .where(
                and(
                  eq(webhookInbox.orgId, input.orgId),
                  eq(webhookInbox.integrationId, input.integrationId),
                  eq(webhookInbox.deliveryId, input.deliveryId),
                ),
              );
            const original = prior?.payloadSummary;
            if (
              prior?.status === 'processed' &&
              original?.intake === 'pending' &&
              typeof original.discussionId === 'string' &&
              prior.provider === input.provider &&
              prior.eventType === input.eventType &&
              original.fingerprint === input.payloadSummary.fingerprint &&
              original.issueKey === input.payloadSummary.issueKey &&
              original.assignedBy === input.payloadSummary.assignedBy &&
              original.githubUserId === input.payloadSummary.githubUserId &&
              original.number === input.payloadSummary.number &&
              original.repo === input.payloadSummary.repo
            )
              return { inserted: false, pending: { inboxId: prior.id, discussionId: original.discussionId } };
          }
          return { inserted: false };
        }
        return { inserted: true, inboxId: inserted[0]!.id };
      });
    },

    async releaseFeishuClaim(orgId, integrationId, inboxId) {
      await database.withOrg(orgId, async (tx) => {
        await tx
          .delete(webhookInbox)
          .where(
            and(
              eq(webhookInbox.orgId, orgId),
              eq(webhookInbox.integrationId, integrationId),
              eq(webhookInbox.provider, 'feishu'),
              eq(webhookInbox.id, inboxId),
            ),
          );
      });
    },
    async markInboxProcessed(orgId, inboxId, processedAt, issue) {
      await database.withOrg(orgId, async (tx) => {
        await tx
          .update(webhookInbox)
          .set({
            status: 'processed',
            payloadSummary: sql`(${webhookInbox.payloadSummary} - 'replayEnvelope') || ${JSON.stringify(issue ?? {})}::jsonb`,
            processedAt,
            updatedAt: processedAt,
            version: sql`${webhookInbox.version} + 1`,
          })
          .where(and(eq(webhookInbox.orgId, orgId), eq(webhookInbox.id, inboxId)));
      });
    },

    async upsertWorkItem(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [created] = await tx
          .insert(workItem)
          .values({
            id: newId('itm'),
            orgId: input.orgId,
            integrationId: input.integrationId,
            provider: input.provider,
            repo: input.repo,
            externalId: input.externalId,
            externalNumber: input.externalNumber,
            kind: input.kind,
            title: input.title,
            metadata: input.metadata,
            bodyDataRef: input.bodyDataRef,
            authorExternalId: input.authorExternalId,
            state: input.state,
            assignees: [...input.assignees],
            labels: [...input.labels],
            headBranch: input.headBranch ?? null,
            baseBranch: input.baseBranch ?? null,
            createdBy: input.createdBy,
          })
          .onConflictDoUpdate({
            target: [workItem.orgId, workItem.integrationId, workItem.repo, workItem.kind, workItem.externalId],
            set: {
              title: input.title,
              metadata: input.metadata,
              bodyDataRef: input.bodyDataRef,
              state: input.state,
              assignees: [...input.assignees],
              labels: [...input.labels],
              headBranch: input.headBranch ?? sql`${workItem.headBranch}`,
              baseBranch: input.baseBranch ?? sql`${workItem.baseBranch}`,
              updatedAt: new Date(),
              version: sql`${workItem.version} + 1`,
            },
          })
          .returning();
        return toWorkItem(created!);
      });
    },

    async upsertDiscussion(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [created] = await tx
          .insert(discussion)
          .values({
            id: newId('dsc'),
            orgId: input.orgId,
            integrationId: input.integrationId,
            workItemId: input.workItemId,
            externalThreadId: input.externalThreadId,
            topic: input.topic,
            createdBy: input.createdBy,
          })
          .onConflictDoUpdate({
            target: [discussion.orgId, discussion.workItemId, discussion.externalThreadId],
            set: { topic: input.topic, updatedAt: new Date(), version: sql`${discussion.version} + 1` },
          })
          .returning();
        return toDiscussion(created!);
      });
    },

    async upsertDiscussionMessage(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(discussionMessage)
          .where(
            and(
              eq(discussionMessage.orgId, input.orgId),
              eq(discussionMessage.discussionId, input.discussionId),
              eq(discussionMessage.externalMessageId, input.externalMessageId),
            ),
          );
        if (existing) {
          const [updated] = await tx
            .update(discussionMessage)
            .set({
              bodyDataRef: input.bodyDataRef,
              reviewState: input.reviewState ?? existing.reviewState,
              updatedAt: new Date(),
              version: existing.version + 1,
            })
            .where(eq(discussionMessage.id, existing.id))
            .returning();
          return toDiscussionMessage(updated!);
        }

        const [created] = await tx
          .insert(discussionMessage)
          .values({
            id: newId('msg'),
            orgId: input.orgId,
            discussionId: input.discussionId,
            externalMessageId: input.externalMessageId,
            authorExternalId: input.authorExternalId,
            messageKind: input.messageKind,
            reviewState: input.reviewState ?? null,
            bodyDataRef: input.bodyDataRef,
            createdBy: input.createdBy,
          })
          .returning();
        return toDiscussionMessage(created!);
      });
    },

    async listWorkItems(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(workItem)
          .where(eq(workItem.orgId, orgId))
          .orderBy(asc(workItem.createdAt), asc(workItem.id));
        return rows.map(toWorkItem);
      });
    },

    async listDiscussionMessages(orgId, discussionId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(discussionMessage)
          .where(and(eq(discussionMessage.orgId, orgId), eq(discussionMessage.discussionId, discussionId)))
          .orderBy(asc(discussionMessage.createdAt), asc(discussionMessage.id));
        return rows.map(toDiscussionMessage);
      });
    },
  };
}
