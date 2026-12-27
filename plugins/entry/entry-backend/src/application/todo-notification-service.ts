// Separated todo & notification orchestration service: 3-way atomic sync, reminder & L1/L2 escalation, 5-min coalescing outbox, and team pending limits (SF-7 T004, D-4, R-entry-004).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  defaultNotificationChannels,
  DEFAULT_NOTIFICATION_COALESCE_WINDOW_MS,
  DEFAULT_PENDING_DECISIONS_PER_MEMBER,
  TODO_CHANNEL_LABELS,
  type NotificationOutboxEntry,
  type TodoExternalCardRef,
  type TodoItem,
  type TodoResolutionChannel,
} from '@fasrun/plugin-entry-common';
import type {
  CreateNotificationInput,
  CreateTodoInput,
  EntryEventStreamHub,
  EscalationScanResult,
  OutboxDispatchResult,
  ResolveTodoInput,
  TodoNotificationService,
} from '@fasrun/plugin-entry-node';
import type { EntryTodoNotificationRepository } from '../infrastructure/entry-repository.js';

export interface ExternalChannelSyncAdapter {
  syncFeishuCardResolved?(input: {
    readonly orgId: string;
    readonly todo: TodoItem;
    readonly cardRef: TodoExternalCardRef;
    readonly actorName: string;
    readonly channel: TodoResolutionChannel;
  }): Promise<void>;
  syncGithubWorkItemResolved?(input: {
    readonly orgId: string;
    readonly todo: TodoItem;
    readonly cardRef: TodoExternalCardRef;
    readonly actorName: string;
    readonly channel: TodoResolutionChannel;
  }): Promise<void>;
  onGateResolved?(input: {
    readonly orgId: string;
    readonly gateId: string;
    readonly workId: string;
    readonly actorId: string;
    readonly actorName: string;
    readonly channel: TodoResolutionChannel;
    readonly resolutionPayload: Readonly<Record<string, unknown>>;
  }): Promise<void>;
}

export interface OutboxChannelDeliveryAdapter {
  deliver(entry: NotificationOutboxEntry): Promise<void | 'skipped'>;
}

export interface CreateTodoNotificationServiceOptions {
  readonly beforeResolve?: (input: ResolveTodoInput, gateId: string) => Promise<void>;
  readonly onTodoResolved?: (
    event: Pick<
      ResolveTodoInput,
      'orgId' | 'decision' | 'selectedOptionId' | 'answerText' | 'actorId' | 'requestId'
    > & { todo: TodoItem },
  ) => Promise<void>;
  readonly repository: EntryTodoNotificationRepository;
  readonly audit: AuditService;
  readonly notificationTeam?: (orgId: string, workId: string) => Promise<string | null | undefined>;
  readonly eventHub?: EntryEventStreamHub;
  readonly channelSync?: ExternalChannelSyncAdapter;
  readonly mailPreference?: (orgId: string, memberId: string) => Promise<DeliveryTiming | undefined>;
  readonly outboxDelivery?: OutboxChannelDeliveryAdapter;
  readonly coalesceWindowMs?: number;
  readonly maxOutboxAttempts?: number;
  readonly defaultReminderLeadMs?: number;
  readonly defaultL2GraceMs?: number;
  readonly clock?: () => Date;
}

const DEFAULT_REMINDER_LEAD_MS = 30 * 60 * 1000;
const DEFAULT_L2_GRACE_MS = 60 * 60 * 1000;
const DEFAULT_MAX_OUTBOX_ATTEMPTS = 3;

export function createTodoNotificationService(options: CreateTodoNotificationServiceOptions): TodoNotificationService {
  const clock = options.clock ?? (() => new Date());
  const coalesceWindowMs = options.coalesceWindowMs ?? DEFAULT_NOTIFICATION_COALESCE_WINDOW_MS;
  const maxOutboxAttempts = options.maxOutboxAttempts ?? DEFAULT_MAX_OUTBOX_ATTEMPTS;
  const defaultReminderLeadMs = options.defaultReminderLeadMs ?? DEFAULT_REMINDER_LEAD_MS;
  const defaultL2GraceMs = options.defaultL2GraceMs ?? DEFAULT_L2_GRACE_MS;

  async function deliveryChannels(orgId: string, memberId: string, topic: string, requested?: readonly string[]) {
    const category = topic.split('.').slice(0, 2).join('.');
    const eventType =
      category === 'todo.release_approval'
        ? 'governance.budget'
        : category.includes('ci_repair')
          ? 'todo.needs_human'
          : category.startsWith('intake.')
            ? 'todo.waiting_input'
            : [
                  'todo.spec_review',
                  'todo.code_review',
                  'todo.acceptance',
                  'todo.plugin_review',
                  'spec.pr_opened',
                  'todo.merge_approval',
                  'todo.policy_confirm',
                ].includes(category)
              ? 'todo.review'
              : ['todo.escalated', 'todo.overdue', 'todo.reminder'].includes(category)
                ? 'todo.due'
                : category;
    // Keep existing per-event organization policy ahead of the personal grouping.
    const specific = topic === eventType ? undefined : await options.repository.getPreference(orgId, memberId, topic);
    const pref = specific ?? (await options.repository.getPreference(orgId, memberId, eventType));
    const chosen = ['security.account', 'member.welcome', 'todo.escalated'].includes(topic)
      ? ['workbench', 'feishu', 'email']
      : (pref?.channels ?? requested ?? defaultNotificationChannels(eventType));
    return [...new Set(chosen.filter((c) => c !== 'workbench' && (!requested || requested.includes(c))))];
  }

  async function deliverTodo(
    topic: string,
    item: Omit<Parameters<EntryTodoNotificationRepository['enqueueOutbox']>[0], 'channel'>,
  ) {
    for (const channel of await deliveryChannels(item.orgId, item.recipientMemberId, topic)) {
      const preference =
        channel === 'email' ? await options.mailPreference?.(item.orgId, item.recipientMemberId) : undefined;
      await options.repository.enqueueOutbox({
        ...item,
        channel,
        itemPayload: { ...item.itemPayload, topic },
        nextAttemptAt: deliveryTime(
          item.nextAttemptAt,
          true,
          coalesceWindowMs,
          ['todo.escalated', 'todo.release_approval'].includes(topic) ? undefined : preference,
        ),
      });
    }
  }

  return {
    async createTodo(input: CreateTodoInput): Promise<TodoItem> {
      const created = await options.repository.insertTodo({
        orgId: input.orgId,
        workId: input.workId,
        gateId: input.gateId,
        teamId: input.teamId,
        kind: input.kind,
        title: input.title,
        assigneeMemberIds: input.assigneeMemberIds,
        decisionCard: input.decisionCard,
        changeSummarySinceLastView: input.changeSummarySinceLastView ?? [],
        deadlineAt: input.deadlineAt ? new Date(input.deadlineAt) : null,
        externalCardRefs: input.externalCardRefs ?? [],
        createdBy: input.actorId,
      });

      // Todos are urgent and NEVER coalesced in external outbox delivery (R-entry-004.S2).
      const now = clock();
      for (const assigneeId of created.assigneeMemberIds) {
        await deliverTodo('todo.' + created.kind, {
          orgId: input.orgId,
          recipientMemberId: assigneeId,
          coalesceKey: null,
          urgent: true,
          itemPayload: {
            kind: 'todo_created',
            todoId: created.id,
            workId: created.workId,
            gateId: created.gateId,
            title: created.title,
            deadlineAt: created.deadlineAt,
            blockingReason: created.decisionCard.blockingReason,
          },
          nextAttemptAt: now,
          createdBy: input.actorId,
        });
      }

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'entry.todo_created',
        {
          todoId: created.id,
          workId: created.workId,
          gateId: created.gateId,
          teamId: created.teamId,
          kind: created.kind,
          assigneeCount: created.assigneeMemberIds.length,
        },
      );

      options.eventHub?.publish(input.orgId, 'todo.updated', {
        action: 'created',
        teamId: created.teamId,
        assigneeMemberIds: created.assigneeMemberIds,
        todoId: created.id,
        workId: created.workId,
        gateId: created.gateId,
        status: created.status,
      });
      options.eventHub?.publish(input.orgId, 'todo.count_changed', {
        teamId: created.teamId,
        delta: 1,
        assigneeMemberIds: created.assigneeMemberIds,
      });

      return created;
    },

    async listTodos(input) {
      const all = await options.repository.listTodos({
        orgId: input.orgId,
        ...(input.teamId ? { teamId: input.teamId } : {}),
        ...(input.status ? { status: input.status } : {}),
        ...(input.workId ? { workId: input.workId } : {}),
      });
      if (!input.memberId) return all;
      return all.filter(
        (item) =>
          item.assigneeMemberIds.includes(input.memberId!) || item.escalatedToMemberIds.includes(input.memberId!),
      );
    },

    getTodo(orgId, todoId) {
      return options.repository.getTodoById(orgId, todoId);
    },

    async resolveTodo(input: ResolveTodoInput) {
      if (!input.todoId && !input.gateId)
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Resolving a todo requires todoId or gateId', {
          problemCode: 'entry.todo_identifier_missing',
        });
      const candidates = input.todoId
        ? [await options.repository.getTodoById(input.orgId, input.todoId)]
        : (await options.repository.listTodos({ orgId: input.orgId, gateId: input.gateId! })).filter(
            (t) => t.gateId === input.gateId,
          );
      const todo = candidates.find(
        (t) =>
          t &&
          (!t.assigneeMemberIds.length ||
            t.assigneeMemberIds.includes(input.actorId) ||
            t.escalatedToMemberIds.includes(input.actorId)),
      );
      if (!candidates[0])
        throw new FasrunError(ErrorCodes.NOT_FOUND, 'Todo not found', { problemCode: 'entry.todo_not_found' });
      if (!todo || (input.gateId && todo.gateId !== input.gateId))
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'Todo not assigned', { problemCode: 'identity.scope_forbidden' });
      const targetGateId = todo.gateId;
      const now = clock();
      const resolutionPayload: Record<string, unknown> = {
        ...(input.confirmedRisk ? { confirmedRisk: true } : {}),
        ...(input.decision ? { decision: input.decision } : {}),
        ...(input.selectedOptionId ? { selectedOptionId: input.selectedOptionId } : {}),
        ...(input.answerText !== undefined ? { answerText: input.answerText } : {}),
      };

      await options.beforeResolve?.(input, targetGateId);
      const outcome = await options.repository.resolveGateTodosAtomically({
        orgId: input.orgId,
        gateId: targetGateId,
        resolvedBy: input.actorId,
        resolvedByName: input.actorName,
        resolvedChannel: input.channel,
        resolutionPayload,
        now,
      });

      if (!outcome.won) {
        const existing = outcome.existing;
        const resolverLabel = existing?.resolvedByName ?? existing?.resolvedBy ?? '他人';
        const channelLabel = existing?.resolvedChannel ? TODO_CHANNEL_LABELS[existing.resolvedChannel] : '其他渠道';
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          `已由他人处理：该待办已由 ${resolverLabel} 在 ${channelLabel} 处理`,
          {
            gateId: targetGateId,
            resolvedBy: existing?.resolvedBy ?? null,
            resolvedByName: existing?.resolvedByName ?? null,
            resolvedChannel: existing?.resolvedChannel ?? null,
            problemCode: 'entry.todo_already_resolved',
          },
        );
      }

      const primary = outcome.todos[0]!;
      // Only the winning transaction may drive a work gate.
      await options.onTodoResolved?.({ ...input, todo: primary });
      await options.channelSync?.onGateResolved?.({
        orgId: input.orgId,
        gateId: primary.gateId,
        workId: primary.workId,
        actorId: input.actorId,
        actorName: input.actorName,
        channel: input.channel,
        resolutionPayload,
      });

      const syncResults: Array<{
        readonly channel: 'feishu' | 'github';
        readonly synced: boolean;
        readonly error?: string;
      }> = [];
      const seenRefs = new Set<string>();
      for (const todo of outcome.todos) {
        for (const ref of todo.externalCardRefs) {
          const refKey = `${ref.channel}:${ref.messageId ?? ref.externalObjectId ?? String(ref.issueNumber ?? '')}`;
          if (seenRefs.has(refKey)) continue;
          seenRefs.add(refKey);
          try {
            if (ref.channel === 'feishu' && options.channelSync?.syncFeishuCardResolved) {
              await options.channelSync.syncFeishuCardResolved({
                orgId: input.orgId,
                todo,
                cardRef: ref,
                actorName: input.actorName,
                channel: input.channel,
              });
              syncResults.push({ channel: 'feishu', synced: true });
            } else if (ref.channel === 'github' && options.channelSync?.syncGithubWorkItemResolved) {
              await options.channelSync.syncGithubWorkItemResolved({
                orgId: input.orgId,
                todo,
                cardRef: ref,
                actorName: input.actorName,
                channel: input.channel,
              });
              syncResults.push({ channel: 'github', synced: true });
            }
          } catch (error) {
            syncResults.push({
              channel: ref.channel,
              synced: false,
              error: error instanceof Error ? error.message : String(error),
            });
          }
        }
      }

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'entry.todo_resolved',
        {
          gateId: primary.gateId,
          workId: primary.workId,
          resolvedTodoIds: outcome.todos.map((t) => t.id),
          actorName: input.actorName,
          channel: input.channel,
          syncResults,
        },
      );

      // One gate may close multiple todos with different audiences.
      for (const row of outcome.todos) {
        const route = { teamId: row.teamId, assigneeMemberIds: row.assigneeMemberIds };
        options.eventHub?.publish(input.orgId, 'todo.updated', {
          ...route,
          action: 'resolved',
          gateId: row.gateId,
          workId: row.workId,
          resolvedBy: input.actorId,
          resolvedByName: input.actorName,
          resolvedChannel: input.channel,
          todoIds: [row.id],
        });
        options.eventHub?.publish(input.orgId, 'todo.count_changed', { ...route, delta: -1 });
      }
      return { resolvedTodos: outcome.todos, syncResults };
    },

    async invalidateGateTodos(input) {
      const affected: TodoItem[] = [];
      const count = await options.repository.invalidateGateTodos(input.orgId, input.gateId, clock(), (rows) =>
        affected.push(...rows),
      );
      if (count > 0) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'entry.todo_invalidated',
          { gateId: input.gateId, count, reason: input.reason },
        );
        for (const row of affected)
          options.eventHub?.publish(input.orgId, 'todo.updated', {
            action: 'invalidated',
            teamId: row.teamId,
            assigneeMemberIds: row.assigneeMemberIds,
            gateId: input.gateId,
            count: 1,
          });
      }
      return count;
    },

    async runReminderAndEscalationScan(input): Promise<EscalationScanResult> {
      const now = clock();
      const nowMs = now.getTime();
      const reminderLeadMs = input.reminderLeadMs ?? defaultReminderLeadMs;
      const l2GraceMs = input.l2GraceMs ?? defaultL2GraceMs;

      const pendingTodos = await options.repository.listTodos({ orgId: input.orgId, status: 'pending' });
      const remindedTodoIds: string[] = [];
      const l1EscalatedTodoIds: string[] = [];
      const l2EscalatedTodoIds: string[] = [];

      for (const todo of pendingTodos) {
        if (!todo.deadlineAt) continue;
        const deadlineMs = Date.parse(todo.deadlineAt);

        // 1. Pre-deadline reminder (sent once before deadline when within reminderLeadMs).
        if (todo.remindedAt === null && nowMs >= deadlineMs - reminderLeadMs && nowMs < deadlineMs) {
          const reminded = await options.repository.markTodoReminded(input.orgId, todo.id, now);
          if (reminded) {
            remindedTodoIds.push(todo.id);
            for (const memberId of todo.assigneeMemberIds) {
              await deliverTodo('todo.reminder', {
                orgId: input.orgId,
                recipientMemberId: memberId,
                coalesceKey: null,
                urgent: true,
                itemPayload: {
                  kind: 'todo_deadline_reminder',
                  todoId: todo.id,
                  workId: todo.workId,
                  title: todo.title,
                  deadlineAt: todo.deadlineAt,
                },
                nextAttemptAt: now,
                createdBy: 'system:entry-escalation',
              });
            }
            await options.audit.record(
              { orgId: input.orgId, actorId: 'system:entry-escalation', requestId: input.requestId },
              'entry.todo_reminded',
              { todoId: todo.id, workId: todo.workId, deadlineAt: todo.deadlineAt },
            );
          }
          continue;
        }

        // 2. Overdue L1 escalation (team lead) -> added to team lead's pending todos + urgent non-coalesced outbox + audit.
        if (nowMs >= deadlineMs && todo.escalationLevel === 0) {
          const teamLeads = [...(await input.resolveTeamLeadIds(todo.teamId))];
          const escalated = await options.repository.escalateTodo({
            orgId: input.orgId,
            todoId: todo.id,
            nextLevel: 1,
            addMemberIds: teamLeads,
            now,
          });
          if (escalated) {
            l1EscalatedTodoIds.push(todo.id);
            for (const leadId of teamLeads) {
              await deliverTodo('todo.escalated', {
                orgId: input.orgId,
                recipientMemberId: leadId,
                coalesceKey: null,
                urgent: true,
                itemPayload: {
                  kind: 'todo_escalated_l1',
                  todoId: todo.id,
                  workId: todo.workId,
                  title: todo.title,
                  deadlineAt: todo.deadlineAt,
                  escalationLevel: 1,
                },
                nextAttemptAt: now,
                createdBy: 'system:entry-escalation',
              });
            }
            await options.audit.record(
              { orgId: input.orgId, actorId: 'system:entry-escalation', requestId: input.requestId },
              'entry.todo_escalated',
              {
                todoId: todo.id,
                workId: todo.workId,
                level: 1,
                escalatedToMemberIds: teamLeads,
              },
            );
            options.eventHub?.publish(input.orgId, 'todo.updated', {
              action: 'escalated',
              teamId: escalated.teamId,
              assigneeMemberIds: escalated.assigneeMemberIds,
              level: 1,
              todoId: todo.id,
              escalatedToMemberIds: teamLeads,
            });
          }
          continue;
        }

        // 3. Overdue L2 escalation (org admin) after l2GraceMs past deadline -> added to org admin's pending todos + audit.
        if (nowMs >= deadlineMs + l2GraceMs && todo.escalationLevel === 1) {
          const orgAdmins = [...(await input.resolveOrgAdminIds())];
          const escalated = await options.repository.escalateTodo({
            orgId: input.orgId,
            todoId: todo.id,
            nextLevel: 2,
            addMemberIds: orgAdmins,
            now,
          });
          if (escalated) {
            l2EscalatedTodoIds.push(todo.id);
            for (const adminId of orgAdmins) {
              await deliverTodo('todo.escalated', {
                orgId: input.orgId,
                recipientMemberId: adminId,
                coalesceKey: null,
                urgent: true,
                itemPayload: {
                  kind: 'todo_escalated_l2',
                  todoId: todo.id,
                  workId: todo.workId,
                  title: todo.title,
                  deadlineAt: todo.deadlineAt,
                  escalationLevel: 2,
                },
                nextAttemptAt: now,
                createdBy: 'system:entry-escalation',
              });
            }
            await options.audit.record(
              { orgId: input.orgId, actorId: 'system:entry-escalation', requestId: input.requestId },
              'entry.todo_escalated',
              {
                todoId: todo.id,
                workId: todo.workId,
                level: 2,
                escalatedToMemberIds: orgAdmins,
              },
            );
            options.eventHub?.publish(input.orgId, 'todo.updated', {
              action: 'escalated',
              teamId: escalated.teamId,
              assigneeMemberIds: escalated.assigneeMemberIds,
              level: 2,
              todoId: todo.id,
              escalatedToMemberIds: orgAdmins,
            });
          }
        }
      }

      return { remindedTodoIds, l1EscalatedTodoIds, l2EscalatedTodoIds };
    },

    async createNotification(input: CreateNotificationInput) {
      const now = clock();
      const channels = await deliveryChannels(
        input.orgId,
        input.recipientMemberId,
        input.topic,
        input.externalChannels,
      );
      const deliveryStatus: Record<string, 'delivered' | 'pending' | 'failed'> = { workbench: 'delivered' };
      for (const ch of channels) {
        if (ch !== 'workbench') deliveryStatus[ch] = 'pending';
      }

      const created = await options.repository.insertNotification({
        orgId: input.orgId,
        recipientMemberId: input.recipientMemberId,
        topic: input.topic,
        severity: input.severity,
        title: input.title,
        summary: input.summary,
        workId: input.workId ?? null,
        channelDeliveryStatus: deliveryStatus,
        createdBy: input.actorId,
      });

      const urgent = Boolean(input.urgent);
      const preference = channels.includes('email')
        ? await options.mailPreference?.(input.orgId, input.recipientMemberId)
        : undefined;
      for (const channel of channels) {
        if (channel === 'workbench') continue;
        const timing = channel === 'email' && input.topic !== 'security.account' ? preference : undefined;
        const nextAttemptAt = deliveryTime(now, urgent, coalesceWindowMs, timing);
        const coalesceKey =
          urgent || timing?.frequency === 'immediate'
            ? null
            : [
                input.recipientMemberId,
                channel,
                ...(channel === 'email' ? [input.topic.split('.')[0]] : []),
                nextAttemptAt.getTime(),
              ].join(':');
        await options.repository.enqueueOutbox({
          orgId: input.orgId,
          recipientMemberId: input.recipientMemberId,
          channel,
          coalesceKey,
          urgent,
          notificationId: created.id,
          itemPayload: {
            ...(input.nodeCode ? { nodeCode: input.nodeCode } : {}),
            ...(input.certExpiresAt ? { certExpiresAt: input.certExpiresAt } : {}),
            notificationId: created.id,
            topic: created.topic,
            severity: created.severity,
            title: created.title,
            summary: created.summary,
            workId: created.workId,
          },
          nextAttemptAt,
          createdBy: input.actorId,
        });
      }

      const teamId = created.workId ? await options.notificationTeam?.(input.orgId, created.workId) : undefined;
      options.eventHub?.publish(input.orgId, 'notification.created', {
        ...(teamId ? { teamId } : {}),
        notificationId: created.id,
        recipientMemberId: created.recipientMemberId,
        topic: created.topic,
        severity: created.severity,
        title: created.title,
      });

      return created;
    },

    listNotifications(input) {
      return options.repository.listNotifications(input);
    },

    async markNotificationRead(orgId, recipientMemberId, notificationId) {
      const updated = await options.repository.markNotificationRead(orgId, recipientMemberId, notificationId, clock());
      if (!updated) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Notification "${notificationId}" not found`, {
          notificationId,
          problemCode: 'entry.notification_not_found',
        });
      }
      return updated;
    },

    async toggleNotificationSaved(orgId, recipientMemberId, notificationId, saved) {
      const now = clock();
      const updated = await options.repository.setNotificationSaved(
        orgId,
        recipientMemberId,
        notificationId,
        saved ? now : null,
        now,
      );
      if (!updated) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Notification "${notificationId}" not found`, {
          notificationId,
          problemCode: 'entry.notification_not_found',
        });
      }
      return updated;
    },

    listPreferences(orgId, memberId) {
      return options.repository.listPreferences(orgId, memberId);
    },

    async upsertPreference(input) {
      const existing = await options.repository.getPreference(input.orgId, input.memberId, input.eventType);
      if (
        existing?.mandatory &&
        (input.channels.length === 0 || existing.channels.some((c) => !input.channels.includes(c)))
      ) {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          `Mandatory notification event "${input.eventType}" cannot be disabled`,
          { eventType: input.eventType, problemCode: 'entry.mandatory_notification_cannot_disable' },
        );
      }
      return options.repository.upsertPreference({
        orgId: input.orgId,
        memberId: input.memberId,
        eventType: input.eventType,
        channels: input.channels,
        mandatory: Boolean(input.mandatory ?? existing?.mandatory),
        createdBy: input.actorId,
      });
    },

    listOutboxEntries(orgId) {
      return options.repository.listOutboxEntries(orgId);
    },

    async retryOutbox(orgId, id, actorId, requestId) {
      const entry = await options.repository.retryFailed(orgId, id, clock());
      if (!entry) return false;
      await options.audit.record({ orgId, actorId, requestId }, 'entry.outbox_retried', { id, channel: entry.channel });
      return true;
    },
    async dispatchPendingOutbox(orgId): Promise<OutboxDispatchResult> {
      const now = clock();
      const due = await options.repository.listDueOutboxEntries(orgId, now);
      const sentIds: string[] = [];
      const failedIds: string[] = [];

      for (const entry of due) {
        let outcome: void | 'skipped';
        try {
          // Re-evaluate local quiet hours on retries and after downtime or preference changes.
          if (
            entry.channel === 'email' &&
            !['security.account', 'todo.escalated', 'todo.release_approval'].includes(
              typeof entry.payload['topic'] === 'string' ? entry.payload['topic'] : '',
            )
          ) {
            const pref = await options.mailPreference?.(orgId, entry.recipientMemberId);
            if (pref?.quietStart) {
              const current = clock();
              const sendAt = deliveryTime(current, entry.urgent, coalesceWindowMs, { ...pref, frequency: 'immediate' });
              if (sendAt > current) {
                await options.repository.deferOutbox(orgId, entry.id, sendAt);
                continue;
              }
            }
          }

          outcome = options.outboxDelivery ? await options.outboxDelivery.deliver(entry) : 'skipped';
        } catch (error) {
          const nextAttempts = entry.attempts + 1;
          const terminal = nextAttempts >= maxOutboxAttempts;
          const backoffMs = Math.min(60_000, 1000 * 2 ** (nextAttempts - 1));
          const errorMessage =
            error instanceof Error &&
            /^Mail (HTTP \d{3}|SMTP \d{3}|timeout|configuration invalid|connection failed)$/.test(error.message)
              ? error.message
              : 'Delivery failed';
          await options.repository.markOutboxFailed({
            orgId,
            outboxId: entry.id,
            errorMessage,
            terminal,
            nextAttemptAt: new Date(clock().getTime() + backoffMs),
            now,
          });
          await options.repository.updateNotificationChannelStatus(
            orgId,
            entry.notificationIds,
            entry.channel,
            terminal ? 'failed' : 'pending',
            now,
          );
          failedIds.push(entry.id);
          continue;
        }
        // A status-write failure must never schedule a second delivery.
        await options.repository.markOutboxSent(orgId, entry.id, now);
        await options.repository.updateNotificationChannelStatus(
          orgId,
          entry.notificationIds,
          entry.channel,
          outcome === 'skipped' ? 'skipped' : 'delivered',
          now,
        );
        if (outcome !== 'skipped') sentIds.push(entry.id);
      }

      return {
        dispatchedCount: due.length,
        sentIds,
        failedIds,
      };
    },

    async configureTeamPendingLimit(input) {
      const saved = await options.repository.upsertTeamPendingLimit({
        orgId: input.orgId,
        teamId: input.teamId,
        memberCount: input.memberCount,
        ...(input.maxPendingDecisions !== undefined ? { maxPendingDecisions: input.maxPendingDecisions } : {}),
        createdBy: input.actorId,
      });
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'entry.team_pending_limit_updated',
        {
          teamId: saved.teamId,
          memberCount: saved.memberCount,
          maxPendingDecisions: saved.maxPendingDecisions,
        },
      );
      return saved;
    },

    listTeamPendingLimits(orgId) {
      return options.repository.listTeamPendingLimits(orgId);
    },

    async checkTeamPendingDecisionCapacity(orgId, teamId, triggerSource) {
      const [pendingCount, limitRecord] = await Promise.all([
        options.repository.countPendingTodosForTeam(orgId, teamId),
        options.repository.getTeamPendingLimit(orgId, teamId),
      ]);
      const maxPendingDecisions = limitRecord?.maxPendingDecisions ?? DEFAULT_PENDING_DECISIONS_PER_MEMBER;

      // Human-initiated work is NEVER throttled by the team pending-decision cap (R-entry-004.S2).
      if (triggerSource === 'human') {
        return {
          allowed: true,
          teamId,
          pendingCount,
          maxPendingDecisions,
          triggerSource,
        };
      }

      if (pendingCount >= maxPendingDecisions) {
        return {
          allowed: false,
          status: 'paused_by_pending_limit',
          teamId,
          pendingCount,
          maxPendingDecisions,
          triggerSource,
          reason: `Team "${teamId}" reached pending decision limit (${String(pendingCount)}/${String(maxPendingDecisions)}); proactive and scheduled work is paused until existing decisions are cleared`,
        };
      }

      return {
        allowed: true,
        teamId,
        pendingCount,
        maxPendingDecisions,
        triggerSource,
      };
    },

    async reassignTodo(input) {
      const now = clock();
      const updated = await options.repository.reassignTodo({
        orgId: input.orgId,
        todoId: input.todoId,
        assigneeMemberIds: input.assigneeMemberIds,
        ...(input.escalatedToMemberIds !== undefined ? { escalatedToMemberIds: input.escalatedToMemberIds } : {}),
        ...(input.escalationLevel !== undefined ? { escalationLevel: input.escalationLevel } : {}),
        changeSummaryEntry: {
          timestamp: now.toISOString(),
          summary: input.reason,
          actor: input.actorId,
        },
        now,
      });
      if (updated) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'entry.todo_reassigned',
          {
            todoId: updated.id,
            workId: updated.workId,
            gateId: updated.gateId,
            assigneeMemberIds: updated.assigneeMemberIds,
            escalatedToMemberIds: updated.escalatedToMemberIds,
            escalationLevel: updated.escalationLevel,
            reason: input.reason,
          },
        );
        options.eventHub?.publish(input.orgId, 'todo.updated', {
          action: 'reassigned',
          teamId: updated.teamId,
          todoId: updated.id,
          workId: updated.workId,
          gateId: updated.gateId,
          assigneeMemberIds: updated.assigneeMemberIds,
          escalationLevel: updated.escalationLevel,
        });
      }
      return updated;
    },
  };
}

interface DeliveryTiming {
  frequency: 'daily' | 'batch' | 'immediate';
  quietStart: string | null;
  quietEnd: string | null;
  timezone: string;
  urgentBypass: boolean;
}
export function deliveryTime(now: Date, urgent: boolean, windowMs: number, timing?: DeliveryTiming) {
  if (urgent && (!timing || timing.urgentBypass)) return now;
  const daily = !urgent && timing?.frequency === 'daily';
  let at =
    urgent || timing?.frequency === 'immediate' || daily
      ? now
      : new Date((Math.floor(now.getTime() / windowMs) + 1) * windowMs);
  if (!timing || (!daily && !timing.quietStart)) return at;
  const { quietStart: start, quietEnd: end } = timing;
  const format = new Intl.DateTimeFormat('en-GB', {
    timeZone: timing.timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  // Walk actual instants so daylight-saving gaps and repeated local hours remain valid.
  let waiting = daily;
  for (let minute = 0; minute < 3000; minute++) {
    const time = format.format(at);
    if (waiting && minute > 0 && time === '09:00') waiting = false;
    if (
      !waiting &&
      !(start && end && start !== end && (start < end ? time >= start && time < end : time >= start || time < end))
    )
      break;
    at = new Date(Math.floor(at.getTime() / 60000) * 60000 + 60000);
  }
  return at;
}
