import { assistantConversation } from './schema/assistant.js';
import type { OutboxSummary } from '@fasrun/plugin-entry-common';
import { formatTodoCode } from '@fasrun/contracts-core';
// PostgreSQL repository for entry separated todos, notifications, preferences, coalescing outbox, and team pending limits (SF-7 T004, D-4, R-entry-004).
// Every query runs inside `database.withOrg(orgId, ...)` so RLS is strictly enforced; Drizzle row types never escape infrastructure/.
import type { OrgScopedDatabaseService, DatabaseTransaction } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import {
  DEFAULT_PENDING_DECISIONS_PER_MEMBER,
  type NotificationChannelDeliveryStatus,
  type NotificationDeliveryState,
  type NotificationItem,
  type NotificationOutboxEntry,
  type NotificationPreference,
  type NotificationSeverity,
  type OutboxDeliveryStatus,
  type TeamPendingLimit,
  type TodoChangeSummaryEntry,
  type TodoDecisionCard,
  type TodoExternalCardRef,
  type TodoItem,
  type TodoKind,
  type TodoResolutionChannel,
  type TodoStatus,
} from '@fasrun/plugin-entry-common';
import type { NotificationQuery, NotificationScope } from '@fasrun/plugin-entry-node';
import { notificationPatterns, type NotificationCounts } from '@fasrun/plugin-entry-common';
import { ne, isNotNull, or, and, inArray, desc, eq, isNull, lt, lte, sql } from 'drizzle-orm';
import {
  notification,
  notificationOutbox,
  notificationPreference,
  teamPendingLimit,
  todoItem,
} from './schema/index.js';

export async function invalidateWorkflowTodos(tx: DatabaseTransaction, orgId: string, runId: string) {
  await tx
    .update(todoItem)
    .set({ status: 'invalidated', updatedAt: new Date(), version: sql`${todoItem.version}+1` })
    .where(
      and(
        eq(todoItem.orgId, orgId),
        eq(todoItem.workId, runId),
        eq(todoItem.status, 'pending'),
        sql`starts_with(${todoItem.gateId},${'workflow-wait:' + runId + ':'})`,
      ),
    );
}
function toTodo(row: typeof todoItem.$inferSelect): TodoItem {
  return {
    todoCode: row.todoCode,
    id: row.id,
    orgId: row.orgId,
    workId: row.workId,
    gateId: row.gateId,
    teamId: row.teamId,
    kind: row.kind as TodoKind,
    title: row.title,
    assigneeMemberIds: row.assigneeMemberIds,
    decisionCard: row.decisionCard,
    changeSummarySinceLastView: row.changeSummarySinceLastView,
    status: row.status as TodoStatus,
    resolvedBy: row.resolvedBy,
    resolvedByName: row.resolvedByName,
    resolvedChannel: row.resolvedChannel as TodoResolutionChannel | null,
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    resolutionPayload: row.resolutionPayload,
    deadlineAt: row.deadlineAt ? row.deadlineAt.toISOString() : null,
    remindedAt: row.remindedAt ? row.remindedAt.toISOString() : null,
    escalationLevel: row.escalationLevel as 0 | 1 | 2,
    escalatedToMemberIds: row.escalatedToMemberIds,
    externalCardRefs: row.externalCardRefs,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toNotification(row: typeof notification.$inferSelect): NotificationItem {
  return {
    id: row.id,
    orgId: row.orgId,
    recipientMemberId: row.recipientMemberId,
    topic: row.topic,
    severity: row.severity as NotificationSeverity,
    title: row.title,
    summary: row.summary,
    workId: row.workId,
    teamId: row.teamId,
    actionUrl: row.actionUrl,
    actionLabel: row.actionLabel,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    readAt: row.readAt ? row.readAt.toISOString() : null,
    savedAt: row.savedAt ? row.savedAt.toISOString() : null,
    channelDeliveryStatus: row.channelDeliveryStatus,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toPreference(row: typeof notificationPreference.$inferSelect): NotificationPreference {
  return {
    id: row.id,
    orgId: row.orgId,
    memberId: row.memberId,
    eventType: row.eventType,
    channels: row.channels,
    mandatory: row.mandatory,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    version: row.version,
  };
}

function toOutbox(row: typeof notificationOutbox.$inferSelect): NotificationOutboxEntry {
  return {
    id: row.id,
    orgId: row.orgId,
    recipientMemberId: row.recipientMemberId,
    channel: row.channel,
    coalesceKey: row.coalesceKey,
    urgent: row.urgent,
    payload: row.payload,
    notificationIds: row.notificationIds,
    status: row.status as OutboxDeliveryStatus,
    attempts: row.attempts,
    nextAttemptAt: row.nextAttemptAt.toISOString(),
    lastError: row.lastError,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    version: row.version,
  };
}

function toTeamPendingLimit(row: typeof teamPendingLimit.$inferSelect): TeamPendingLimit {
  return {
    id: row.id,
    orgId: row.orgId,
    teamId: row.teamId,
    memberCount: row.memberCount,
    maxPendingDecisions: row.maxPendingDecisions,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export type AtomicGateResolutionOutcome =
  { readonly won: true; readonly todos: readonly TodoItem[] } | { readonly won: false; readonly existing?: TodoItem };

export interface EntryTodoNotificationRepository {
  insertTodo(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly gateId: string;
    readonly teamId: string;
    readonly kind: TodoKind;
    readonly title: string;
    readonly assigneeMemberIds: readonly string[];
    readonly decisionCard: TodoDecisionCard;
    readonly changeSummarySinceLastView: readonly TodoChangeSummaryEntry[];
    readonly deadlineAt: Date | null;
    readonly externalCardRefs: readonly TodoExternalCardRef[];
    readonly createdBy: string;
  }): Promise<TodoItem>;
  appendCardRef?(orgId: string, todoId: string, ref: TodoExternalCardRef): Promise<TodoItem | undefined>;
  getTodoById(orgId: string, todoId: string): Promise<TodoItem | undefined>;
  listTodos(input: {
    readonly gateId?: string;
    readonly orgId: string;
    readonly teamId?: string;
    readonly status?: TodoStatus;
    readonly workId?: string;
    readonly workIds?: readonly string[];
  }): Promise<readonly TodoItem[]>;
  resolveGateTodosAtomically(input: {
    readonly orgId: string;
    readonly gateId: string;
    readonly resolvedBy: string;
    readonly resolvedByName: string;
    readonly resolvedChannel: TodoResolutionChannel;
    readonly resolutionPayload: Readonly<Record<string, unknown>>;
    readonly now: Date;
  }): Promise<AtomicGateResolutionOutcome>;
  invalidateGateTodos(orgId: string, gateId: string, now: Date, collect?: (rows: TodoItem[]) => void): Promise<number>;
  markTodoReminded(orgId: string, todoId: string, now: Date): Promise<TodoItem | undefined>;
  escalateTodo(input: {
    readonly orgId: string;
    readonly todoId: string;
    readonly nextLevel: 1 | 2;
    readonly addMemberIds: readonly string[];
    readonly now: Date;
  }): Promise<TodoItem | undefined>;
  reassignTodo(input: {
    readonly orgId: string;
    readonly todoId: string;
    readonly assigneeMemberIds: readonly string[];
    readonly escalatedToMemberIds?: readonly string[];
    readonly escalationLevel?: 0 | 1 | 2;
    readonly changeSummaryEntry?: TodoChangeSummaryEntry;
    readonly now: Date;
  }): Promise<{ todo: TodoItem; previousAssigneeMemberIds: readonly string[] } | undefined>;
  countPendingTodosForTeam(orgId: string, teamId: string): Promise<number>;

  hasWarningSince(input: {
    orgId: string;
    recipientMemberId: string;
    topic: string;
    warningKey: string;
    since: Date;
    legacy?: { actionUrl: string; title: string };
  }): Promise<boolean>;
  insertNotification(input: {
    readonly orgId: string;
    readonly recipientMemberId: string;
    readonly topic: string;
    readonly severity: NotificationSeverity;
    readonly title: string;
    readonly summary: string;
    readonly workId: string | null;
    readonly teamId?: string | null;
    readonly actionUrl?: string | null;
    readonly actionLabel?: string;
    readonly warningKey?: string;
    readonly channelDeliveryStatus: NotificationChannelDeliveryStatus;
    readonly createdBy: string;
  }): Promise<NotificationItem>;
  listNotifications(input: NotificationQuery): Promise<readonly NotificationItem[]>;
  notificationCounts(input: NotificationScope): Promise<NotificationCounts>;
  readAll(input: NotificationQuery & { undo?: boolean; ids?: string[] | undefined }, now: Date): Promise<string[]>;
  updateNotification(
    scope: NotificationScope,
    id: string,
    change: { read?: boolean; saved?: boolean; archived?: boolean },
    now: Date,
  ): Promise<NotificationItem | undefined>;
  updateNotificationChannelStatus(
    orgId: string,
    notificationIds: readonly string[],
    channel: string,
    state: NotificationDeliveryState,
    now: Date,
  ): Promise<void>;

  listPreferences(orgId: string, memberId: string): Promise<readonly NotificationPreference[]>;
  getPreference(orgId: string, memberId: string, eventType: string): Promise<NotificationPreference | undefined>;
  upsertPreference(input: {
    readonly orgId: string;
    readonly memberId: string;
    readonly eventType: string;
    readonly channels: readonly string[];
    readonly mandatory: boolean;
    readonly createdBy: string;
  }): Promise<NotificationPreference>;

  enqueueOutbox(input: {
    readonly orgId: string;
    readonly recipientMemberId: string;
    readonly channel: string;
    readonly coalesceKey: string | null;
    readonly urgent: boolean;
    readonly itemPayload: Readonly<Record<string, unknown>>;
    readonly notificationId?: string;
    readonly nextAttemptAt: Date;
    readonly createdBy: string;
  }): Promise<NotificationOutboxEntry>;
  summarizeOutbox(orgId: string, channel?: 'email' | 'feishu'): Promise<OutboxSummary>;
  retryFailedBatch(orgId: string, channel: 'email' | 'feishu' | undefined, limit: number, now: Date): Promise<number>;
  listOutboxEntries(
    orgId: string,
    status?: string,
    limit?: number,
    channel?: 'feishu' | 'email',
  ): Promise<readonly NotificationOutboxEntry[]>;
  deferOutbox(orgId: string, id: string, until: Date, version?: number): Promise<void>;
  retryFailed(orgId: string, id: string, now: Date): Promise<NotificationOutboxEntry | undefined>;
  listDueOutboxEntries(orgId: string, now: Date): Promise<readonly NotificationOutboxEntry[]>;
  markOutboxSent(
    orgId: string,
    outboxId: string,
    now: Date,
    version?: number,
  ): Promise<NotificationOutboxEntry | undefined>;
  markOutboxFailed(input: {
    readonly version?: number;
    readonly orgId: string;
    readonly outboxId: string;
    readonly errorMessage: string;
    readonly terminal: boolean;
    readonly nextAttemptAt: Date;
    readonly now: Date;
  }): Promise<NotificationOutboxEntry | undefined>;

  upsertTeamPendingLimit(input: {
    readonly orgId: string;
    readonly teamId: string;
    readonly memberCount: number;
    readonly maxPendingDecisions?: number;
    readonly createdBy: string;
  }): Promise<TeamPendingLimit>;
  getTeamPendingLimit(orgId: string, teamId: string): Promise<TeamPendingLimit | undefined>;
  listTeamPendingLimits(orgId: string): Promise<readonly TeamPendingLimit[]>;
}

// Older work notifications predate team_id. Resolve those from the tenant's RLS-protected work projection.
const team = sql<
  string | null
>`coalesce(${notification.teamId}, (select d.team_id from entry.search_document d where d.org_id=${notification.orgId} and d.entity_type='work' and d.entity_id=${notification.workId} limit 1))`;
const category = sql<keyof NotificationCounts>`case ${sql.join(
  notificationPatterns.map(([key, re]) => sql`when ${notification.topic} ~ ${re} then ${key}::text`),
  sql` `,
)} when ${notification.workId} is not null then 'work' else 'account' end`;
function scopeWhere(s: NotificationScope) {
  return and(
    eq(notification.orgId, s.orgId),
    eq(notification.recipientMemberId, s.recipientMemberId),
    s.visibleTeams ? or(isNull(team), inArray(team, [...s.visibleTeams])) : undefined,
    s.teamId ? or(eq(team, s.teamId), s.includeOrgWide ? isNull(team) : undefined) : undefined,
  );
}
function filterWhere(q: NotificationQuery) {
  return and(
    scopeWhere(q),
    q.archivedOnly
      ? isNotNull(notification.archivedAt)
      : q.includeArchived
        ? undefined
        : isNull(notification.archivedAt),
    q.unreadOnly ? isNull(notification.readAt) : undefined,
    q.savedOnly ? isNotNull(notification.savedAt) : undefined,
    q.severeOnly ? eq(notification.severity, 'error') : undefined,
    q.alertsOnly ? inArray(notification.severity, ['warning', 'error']) : undefined,
    q.category && q.category !== 'all' ? eq(category, q.category) : undefined,
  );
}

export function createEntryTodoNotificationRepository(
  database: OrgScopedDatabaseService,
  resolveWorkSeq?: (orgId: string, workId: string) => Promise<number | undefined>,
): EntryTodoNotificationRepository {
  async function resetFailed(orgId: string, now: Date, limit: number, channel?: 'email' | 'feishu', id?: string) {
    const out = notificationOutbox;
    return database.withOrg(orgId, async (tx) => {
      const selected = await tx
        .select({ id: out.id })
        .from(out)
        .where(
          and(
            eq(out.orgId, orgId),
            eq(out.status, 'failed'),
            channel ? eq(out.channel, channel) : undefined,
            id !== undefined ? eq(out.id, id) : undefined,
          ),
        )
        .orderBy(out.updatedAt, out.id)
        .limit(limit)
        .for('update', { skipLocked: true });
      if (!selected.length) return [];
      const rows = await tx
        .update(notificationOutbox)
        .set({
          status: 'pending',
          attempts: 0,
          lastError: null,
          nextAttemptAt: now,
          updatedAt: now,
          version: sql`${notificationOutbox.version}+1`,
        })
        .where(
          and(
            eq(notificationOutbox.orgId, orgId),
            inArray(
              out.id,
              selected.map((r) => r.id),
            ),
            eq(notificationOutbox.status, 'failed'),
          ),
        )
        .returning();
      for (const row of rows)
        if (row.notificationIds.length)
          await tx
            .update(notification)
            .set({
              channelDeliveryStatus: sql`${notification.channelDeliveryStatus} || jsonb_build_object(${row.channel}::text,'pending')`,
              updatedAt: now,
            })
            .where(and(eq(notification.orgId, orgId), inArray(notification.id, row.notificationIds)));
      return rows.map(toOutbox);
    });
  }
  return {
    async insertTodo(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const workSeq = await resolveWorkSeq?.(input.orgId, input.workId);
        const prefix = formatTodoCode(workSeq, 1).replace(/1$/, '');
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${input.orgId + prefix},0))`);
        const [next] = await tx
          .select({ gate: sql<number>`coalesce(max(split_part(${todoItem.todoCode},'-',3)::integer),0)+1` })
          .from(todoItem)
          .where(and(eq(todoItem.orgId, input.orgId), sql`${todoItem.todoCode} LIKE ${prefix + '%'}`));
        const [inserted] = await tx
          .insert(todoItem)
          .values({
            todoCode: formatTodoCode(workSeq, next!.gate),
            id: newId('tod'),
            orgId: input.orgId,
            workId: input.workId,
            gateId: input.gateId,
            teamId: input.teamId,
            kind: input.kind,
            title: input.title,
            assigneeMemberIds: [...new Set(input.assigneeMemberIds)],
            decisionCard: input.decisionCard,
            changeSummarySinceLastView: [...input.changeSummarySinceLastView],
            status: 'pending',
            deadlineAt: input.deadlineAt,
            externalCardRefs: [...input.externalCardRefs],
            createdBy: input.createdBy,
          })
          .returning();
        return toTodo(inserted!);
      });
    },

    async appendCardRef(orgId, todoId, ref) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .update(todoItem)
          .set({
            externalCardRefs: sql`case when ${todoItem.externalCardRefs} @> ${JSON.stringify([{ channel: ref.channel, messageId: ref.messageId }])}::jsonb then ${todoItem.externalCardRefs} else ${todoItem.externalCardRefs} || ${JSON.stringify([ref])}::jsonb end`,
            updatedAt: new Date(),
            version: sql`${todoItem.version}+1`,
          })
          .where(and(eq(todoItem.orgId, orgId), eq(todoItem.id, todoId)))
          .returning();
        return row ? toTodo(row) : undefined;
      });
    },
    async getTodoById(orgId, todoId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(todoItem)
          .where(and(eq(todoItem.orgId, orgId), eq(todoItem.id, todoId)));
        return row ? toTodo(row) : undefined;
      });
    },

    async listTodos(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const conditions = [eq(todoItem.orgId, input.orgId)];
        if (input.teamId) conditions.push(eq(todoItem.teamId, input.teamId));
        if (input.status) conditions.push(eq(todoItem.status, input.status));
        if (input.gateId) conditions.push(eq(todoItem.gateId, input.gateId));
        if (input.workId) conditions.push(eq(todoItem.workId, input.workId));
        if (input.workIds) conditions.push(inArray(todoItem.workId, [...input.workIds]));
        const rows = await tx
          .select()
          .from(todoItem)
          .where(and(...conditions))
          .orderBy(desc(todoItem.createdAt));
        return rows.map(toTodo);
      });
    },

    async resolveGateTodosAtomically(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const updated = await tx
          .update(todoItem)
          .set({
            status: 'completed',
            resolvedBy: input.resolvedBy,
            resolvedByName: input.resolvedByName,
            resolvedChannel: input.resolvedChannel,
            resolvedAt: input.now,
            resolutionPayload: { ...input.resolutionPayload },
            updatedAt: input.now,
            version: sql`${todoItem.version} + 1`,
          })
          .where(
            and(eq(todoItem.orgId, input.orgId), eq(todoItem.gateId, input.gateId), eq(todoItem.status, 'pending')),
          )
          .returning();

        if (updated.length > 0) {
          return { won: true, todos: updated.map(toTodo) };
        }

        const [existing] = await tx
          .select()
          .from(todoItem)
          .where(and(eq(todoItem.orgId, input.orgId), eq(todoItem.gateId, input.gateId)))
          .limit(1);
        return { won: false, ...(existing ? { existing: toTodo(existing) } : {}) };
      });
    },

    async invalidateGateTodos(orgId, gateId, now, collect) {
      return database.withOrg(orgId, async (tx) => {
        const updated = await tx
          .update(todoItem)
          .set({
            status: 'invalidated',
            updatedAt: now,
            version: sql`${todoItem.version} + 1`,
          })
          .where(and(eq(todoItem.orgId, orgId), eq(todoItem.gateId, gateId), eq(todoItem.status, 'pending')))
          .returning();
        await tx
          .update(assistantConversation)
          .set({ pinnedGateId: null, updatedAt: now, version: sql`${assistantConversation.version}+1` })
          .where(and(eq(assistantConversation.orgId, orgId), eq(assistantConversation.pinnedGateId, gateId)));
        collect?.(updated.map(toTodo));
        return updated.length;
      });
    },

    async markTodoReminded(orgId, todoId, now) {
      return database.withOrg(orgId, async (tx) => {
        const [updated] = await tx
          .update(todoItem)
          .set({
            remindedAt: now,
            updatedAt: now,
            version: sql`${todoItem.version} + 1`,
          })
          .where(
            and(
              eq(todoItem.orgId, orgId),
              eq(todoItem.id, todoId),
              eq(todoItem.status, 'pending'),
              isNull(todoItem.remindedAt),
            ),
          )
          .returning();
        return updated ? toTodo(updated) : undefined;
      });
    },

    async escalateTodo(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(todoItem)
          .where(and(eq(todoItem.orgId, input.orgId), eq(todoItem.id, input.todoId), eq(todoItem.status, 'pending')))
          .for('update');
        if (!existing || existing.escalationLevel >= input.nextLevel) return undefined;

        const nextAssignees = [...new Set([...existing.assigneeMemberIds, ...input.addMemberIds])];
        const nextEscalatedTo = [...new Set([...existing.escalatedToMemberIds, ...input.addMemberIds])];
        const [updated] = await tx
          .update(todoItem)
          .set({
            escalationLevel: input.nextLevel,
            assigneeMemberIds: nextAssignees,
            escalatedToMemberIds: nextEscalatedTo,
            updatedAt: input.now,
            version: existing.version + 1,
          })
          .where(
            and(
              eq(todoItem.orgId, input.orgId),
              eq(todoItem.id, input.todoId),
              eq(todoItem.status, 'pending'),
              lt(todoItem.escalationLevel, input.nextLevel),
            ),
          )
          .returning();
        return updated ? toTodo(updated) : undefined;
      });
    },

    async reassignTodo(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(todoItem)
          .where(and(eq(todoItem.orgId, input.orgId), eq(todoItem.id, input.todoId), eq(todoItem.status, 'pending')))
          .for('update');
        if (!existing) return undefined;
        const nextSummary = input.changeSummaryEntry
          ? [...existing.changeSummarySinceLastView, input.changeSummaryEntry]
          : existing.changeSummarySinceLastView;
        const [updated] = await tx
          .update(todoItem)
          .set({
            assigneeMemberIds: [...new Set(input.assigneeMemberIds)],
            ...(input.escalatedToMemberIds !== undefined
              ? { escalatedToMemberIds: [...new Set(input.escalatedToMemberIds)] }
              : {}),
            ...(input.escalationLevel !== undefined ? { escalationLevel: input.escalationLevel } : {}),
            changeSummarySinceLastView: nextSummary,
            updatedAt: input.now,
            version: sql`${todoItem.version} + 1`,
          })
          .where(and(eq(todoItem.orgId, input.orgId), eq(todoItem.id, input.todoId), eq(todoItem.status, 'pending')))
          .returning();
        return updated ? { todo: toTodo(updated), previousAssigneeMemberIds: existing.assigneeMemberIds } : undefined;
      });
    },

    async countPendingTodosForTeam(orgId, teamId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select({ id: todoItem.id })
          .from(todoItem)
          .where(
            and(
              eq(todoItem.orgId, orgId),
              eq(todoItem.teamId, teamId),
              eq(todoItem.status, 'pending'),
              ne(todoItem.kind, 'release_approval'),
            ),
          );
        return rows.length;
      });
    },

    async hasWarningSince(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const { legacy } = input;
        const rows = await tx
          .select({ id: notification.id })
          .from(notification)
          .where(
            and(
              eq(notification.orgId, input.orgId),
              eq(notification.recipientMemberId, input.recipientMemberId),
              eq(notification.topic, input.topic),
              sql`${notification.createdAt} >= ${input.since.toISOString()}::timestamptz`,
              or(
                eq(notification.warningKey, input.warningKey),
                legacy &&
                  and(
                    isNull(notification.warningKey),
                    eq(notification.actionUrl, legacy.actionUrl),
                    inArray(notification.title, [legacy.title, '节点离线或证书即将过期']),
                  ),
              ),
            ),
          )
          .limit(1);
        return rows.length > 0;
      });
    },
    async insertNotification(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [inserted] = await tx
          .insert(notification)
          .values({
            id: newId('ntf'),
            orgId: input.orgId,
            recipientMemberId: input.recipientMemberId,
            teamId: input.teamId,
            actionUrl: input.actionUrl,
            actionLabel: input.actionLabel,
            warningKey: input.warningKey,
            topic: input.topic,
            severity: input.severity,
            title: input.title,
            summary: input.summary,
            workId: input.workId,
            channelDeliveryStatus: { ...input.channelDeliveryStatus },
            createdBy: input.createdBy,
          })
          .returning();
        return toNotification(inserted!);
      });
    },

    async listNotifications(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [at, id] = input.cursor?.split('|') ?? [];
        // Keep PostgreSQL microseconds at the page boundary, even for equal millisecond timestamps.
        const rows = await tx
          .select({
            row: notification,
            team,
            created: sql<string>`to_char(${notification.createdAt} at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
          })
          .from(notification)
          .where(
            and(
              filterWhere(input),
              at && id ? sql`(${notification.createdAt},${notification.id}) < (${at}::timestamptz,${id})` : undefined,
            ),
          )
          .orderBy(desc(notification.createdAt), desc(notification.id))
          .limit(input.limit ?? 2147483647);
        return rows.map(({ row, created, team }) => ({ ...toNotification(row), createdAt: created, teamId: team }));
      });
    },
    async notificationCounts(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const rows = await tx
          .select({ category: category.as('category'), n: sql<number>`count(*)::int` })
          .from(notification)
          .where(filterWhere({ ...input, unreadOnly: true }))
          .groupBy(sql`1`);
        const counts = { all: 0, work: 0, todo: 0, resource: 0, account: 0 };
        for (const row of rows) {
          counts[row.category] = row.n;
          counts.all += row.n;
        }
        return counts;
      });
    },
    async readAll(input, now) {
      return database.withOrg(input.orgId, async (tx) =>
        (
          await tx
            .update(notification)
            .set({ readAt: input.undo ? null : now, updatedAt: now, version: sql`${notification.version}+1` })
            .where(
              and(
                filterWhere({ ...input, unreadOnly: !input.undo }),
                input.undo ? isNotNull(notification.readAt) : undefined,
                input.ids ? inArray(notification.id, input.ids) : undefined,
              ),
            )
            .returning({ id: notification.id })
        ).map((r) => r.id),
      );
    },
    async updateNotification(scope, id, change, now) {
      return database.withOrg(scope.orgId, async (tx) => {
        const [row] = await tx
          .update(notification)
          .set({
            ...(change.read !== undefined ? { readAt: change.read ? now : null } : {}),
            ...(change.saved !== undefined ? { savedAt: change.saved ? now : null } : {}),
            ...(change.archived !== undefined ? { archivedAt: change.archived ? now : null } : {}),
            updatedAt: now,
            version: sql`${notification.version}+1`,
          })
          .where(and(scopeWhere(scope), eq(notification.id, id)))
          .returning();
        return row ? toNotification(row) : undefined;
      });
    },
    async updateNotificationChannelStatus(orgId, notificationIds, channel, state, now) {
      if (notificationIds.length === 0) return;
      await database.withOrg(orgId, async (tx) => {
        for (const id of notificationIds) {
          const [existing] = await tx
            .select()
            .from(notification)
            .where(and(eq(notification.orgId, orgId), eq(notification.id, id)))
            .for('update');
          if (!existing) continue;
          const nextStatus: NotificationChannelDeliveryStatus = {
            ...existing.channelDeliveryStatus,
            [channel]: state,
          };
          await tx
            .update(notification)
            .set({
              channelDeliveryStatus: nextStatus,
              updatedAt: now,
              version: existing.version + 1,
            })
            .where(and(eq(notification.orgId, orgId), eq(notification.id, id)));
        }
      });
    },

    async listPreferences(orgId, memberId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(notificationPreference)
          .where(and(eq(notificationPreference.orgId, orgId), eq(notificationPreference.memberId, memberId)));
        return rows.map(toPreference);
      });
    },

    async getPreference(orgId, memberId, eventType) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(notificationPreference)
          .where(
            and(
              eq(notificationPreference.orgId, orgId),
              eq(notificationPreference.memberId, memberId),
              eq(notificationPreference.eventType, eventType),
            ),
          );
        return row ? toPreference(row) : undefined;
      });
    },

    async upsertPreference(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(notificationPreference)
          .where(
            and(
              eq(notificationPreference.orgId, input.orgId),
              eq(notificationPreference.memberId, input.memberId),
              eq(notificationPreference.eventType, input.eventType),
            ),
          );
        if (existing) {
          const [updated] = await tx
            .update(notificationPreference)
            .set({
              channels: [...new Set(input.channels)],
              mandatory: input.mandatory || existing.mandatory,
              updatedAt: new Date(),
              version: existing.version + 1,
            })
            .where(eq(notificationPreference.id, existing.id))
            .returning();
          return toPreference(updated!);
        }
        const [inserted] = await tx
          .insert(notificationPreference)
          .values({
            id: newId('npr'),
            orgId: input.orgId,
            memberId: input.memberId,
            eventType: input.eventType,
            channels: [...new Set(input.channels)],
            mandatory: input.mandatory,
            createdBy: input.createdBy,
          })
          .returning();
        return toPreference(inserted!);
      });
    },

    async enqueueOutbox(input) {
      return database.withOrg(input.orgId, async (tx) => {
        if (!input.urgent && input.coalesceKey) {
          await tx.execute(
            sql`select pg_advisory_xact_lock(hashtextextended(${input.orgId + ':' + input.coalesceKey}, 0))`,
          );

          const [existing] = await tx
            .select()
            .from(notificationOutbox)
            .where(
              and(
                eq(notificationOutbox.orgId, input.orgId),
                eq(notificationOutbox.coalesceKey, input.coalesceKey),
                eq(notificationOutbox.nextAttemptAt, input.nextAttemptAt),
                eq(notificationOutbox.status, 'pending'),
              ),
            )
            .limit(1)
            .for('update');
          if (existing) {
            const currentItems = Array.isArray(existing.payload['items'])
              ? (existing.payload['items'] as Record<string, unknown>[])
              : [];
            const nextPayload: Record<string, unknown> = {
              ...existing.payload,
              coalesced: true,
              items: [...currentItems, input.itemPayload],
            };
            const nextNotificationIds = input.notificationId
              ? [...new Set([...existing.notificationIds, input.notificationId])]
              : existing.notificationIds;
            const [updated] = await tx
              .update(notificationOutbox)
              .set({
                payload: nextPayload,
                notificationIds: nextNotificationIds,
                updatedAt: new Date(),
                version: existing.version + 1,
              })
              .where(eq(notificationOutbox.id, existing.id))
              .returning();
            return toOutbox(updated!);
          }
        }

        const [inserted] = await tx
          .insert(notificationOutbox)
          .values({
            id: newId('nob'),
            orgId: input.orgId,
            recipientMemberId: input.recipientMemberId,
            channel: input.channel,
            coalesceKey: input.urgent ? null : input.coalesceKey,
            urgent: input.urgent,
            payload: input.urgent
              ? { ...input.itemPayload, coalesced: false }
              : { coalesced: false, items: [input.itemPayload] },
            notificationIds: input.notificationId ? [input.notificationId] : [],
            status: 'pending',
            attempts: 0,
            nextAttemptAt: input.nextAttemptAt,
            createdBy: input.createdBy,
          })
          .returning();
        return toOutbox(inserted!);
      });
    },

    async listOutboxEntries(orgId, status, limit, channel) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(notificationOutbox)
          .where(
            and(
              eq(notificationOutbox.orgId, orgId),
              channel ? eq(notificationOutbox.channel, channel) : undefined,
              status ? eq(notificationOutbox.status, status) : undefined,
            ),
          )
          .orderBy(desc(notificationOutbox.createdAt))
          .limit(limit ?? 2147483647);
        return rows.map(toOutbox);
      });
    },

    async deferOutbox(orgId, id, until, version) {
      await database.withOrg(orgId, async (tx) => {
        await tx
          .update(notificationOutbox)
          .set({ nextAttemptAt: until })
          .where(
            and(
              eq(notificationOutbox.orgId, orgId),
              eq(notificationOutbox.id, id),
              eq(notificationOutbox.status, 'pending'),
              version === undefined ? undefined : eq(notificationOutbox.version, version),
            ),
          );
      });
    },
    async summarizeOutbox(orgId, channel) {
      return database.withOrg(orgId, async (tx) => {
        const out = notificationOutbox;
        const rows = await tx
          .select({ status: out.status, n: sql<number>`count(*)::int` })
          .from(out)
          .where(and(eq(out.orgId, orgId), channel ? eq(out.channel, channel) : undefined))
          .groupBy(out.status);
        const result = { total: 0, failed: 0, pending: 0, sent: 0 };
        for (const { status, n } of rows)
          if (status === 'failed' || status === 'sent' || status === 'pending') {
            result[status] = n;
            result.total += n;
          }
        return result;
      });
    },
    async retryFailedBatch(orgId, channel, limit, now) {
      return (await resetFailed(orgId, now, limit, channel)).length;
    },
    async retryFailed(orgId, id, now) {
      return (await resetFailed(orgId, now, 1, undefined, id))[0];
    },
    async listDueOutboxEntries(orgId, now) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(notificationOutbox)
          .where(
            and(
              eq(notificationOutbox.orgId, orgId),
              eq(notificationOutbox.status, 'pending'),
              lte(notificationOutbox.nextAttemptAt, now),
            ),
          )
          .orderBy(desc(notificationOutbox.urgent), notificationOutbox.nextAttemptAt)
          .limit(10)
          .for('update', { skipLocked: true });
        // Persist a bounded lease before releasing row locks. A crashed sender is recoverable.
        if (rows.length)
          await tx
            .update(notificationOutbox)
            .set({ nextAttemptAt: new Date(now.getTime() + 180000), version: sql`${notificationOutbox.version}+1` })
            .where(
              and(
                eq(notificationOutbox.orgId, orgId),
                inArray(
                  notificationOutbox.id,
                  rows.map((r) => r.id),
                ),
              ),
            );

        return rows.map((row) => toOutbox({ ...row, version: row.version + 1 }));
      });
    },

    async markOutboxSent(orgId, outboxId, now, version) {
      return database.withOrg(orgId, async (tx) => {
        const [updated] = await tx
          .update(notificationOutbox)
          .set({
            status: 'sent',
            attempts: sql`${notificationOutbox.attempts} + 1`,
            lastError: null,
            updatedAt: now,
            version: sql`${notificationOutbox.version} + 1`,
          })
          .where(
            and(
              eq(notificationOutbox.orgId, orgId),
              eq(notificationOutbox.id, outboxId),
              eq(notificationOutbox.status, 'pending'),
              version === undefined ? undefined : eq(notificationOutbox.version, version),
            ),
          )
          .returning();
        return updated ? toOutbox(updated) : undefined;
      });
    },

    async markOutboxFailed(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [updated] = await tx
          .update(notificationOutbox)
          .set({
            status: input.terminal ? 'failed' : 'pending',
            attempts: sql`${notificationOutbox.attempts} + 1`,
            nextAttemptAt: input.nextAttemptAt,
            lastError: input.errorMessage,
            updatedAt: input.now,
            version: sql`${notificationOutbox.version} + 1`,
          })
          .where(
            and(
              eq(notificationOutbox.orgId, input.orgId),
              eq(notificationOutbox.id, input.outboxId),
              eq(notificationOutbox.status, 'pending'),
              input.version === undefined ? undefined : eq(notificationOutbox.version, input.version),
            ),
          )
          .returning();
        return updated ? toOutbox(updated) : undefined;
      });
    },

    async upsertTeamPendingLimit(input) {
      const computedMax = input.maxPendingDecisions ?? input.memberCount * DEFAULT_PENDING_DECISIONS_PER_MEMBER;
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(teamPendingLimit)
          .where(and(eq(teamPendingLimit.orgId, input.orgId), eq(teamPendingLimit.teamId, input.teamId)));
        if (existing) {
          const [updated] = await tx
            .update(teamPendingLimit)
            .set({
              memberCount: input.memberCount,
              maxPendingDecisions: computedMax,
              updatedAt: new Date(),
              version: existing.version + 1,
            })
            .where(eq(teamPendingLimit.id, existing.id))
            .returning();
          return toTeamPendingLimit(updated!);
        }
        const [inserted] = await tx
          .insert(teamPendingLimit)
          .values({
            id: newId('tpl'),
            orgId: input.orgId,
            teamId: input.teamId,
            memberCount: input.memberCount,
            maxPendingDecisions: computedMax,
            createdBy: input.createdBy,
          })
          .returning();
        return toTeamPendingLimit(inserted!);
      });
    },

    async getTeamPendingLimit(orgId, teamId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(teamPendingLimit)
          .where(and(eq(teamPendingLimit.orgId, orgId), eq(teamPendingLimit.teamId, teamId)));
        return row ? toTeamPendingLimit(row) : undefined;
      });
    },

    async listTeamPendingLimits(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx.select().from(teamPendingLimit).where(eq(teamPendingLimit.orgId, orgId));
        return rows.map(toTeamPendingLimit);
      });
    },
  };
}
