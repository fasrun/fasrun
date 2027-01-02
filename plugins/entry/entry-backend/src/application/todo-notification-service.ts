import type { registerNotificationRouting } from './notification-routing.js';
// Separated todo & notification orchestration service: 3-way atomic sync, reminder & L1/L2 escalation, 5-min coalescing outbox, and team pending limits (SF-7 T004, D-4, R-entry-004).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { detectUntrustedInjectionAttempt } from '@fasrun/plugin-entry-common';
import { redactSecretString, ErrorCodes, FasrunError, formatWorkKey, parseDisplayCode } from '@fasrun/contracts-core';
import {
  entryTitle,
  defaultNotificationChannels,
  mandatoryNotification,
  optionalFeishuDelivery,
  mandatoryDelivery,
  NotificationActionUrlSchema,
  normalizeNotificationEventType,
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

export function deliveryFailure(message: string | null) {
  if (!message) return { errorKind: null, lastError: null };
  const kind = /\b(401|403|535)\b|未配置|权限|绑定不可用|configuration|forbidden|unauthorized/i.test(message)
    ? ('config' as const)
    : /\b(408|429|50[0234])\b|timeout|timed out|etimedout|econnrefused|econnreset|connection failed|超时|网络/i.test(
          message,
        )
      ? ('transient' as const)
      : ('unknown' as const);
  const code = message.match(/^(?:Mail |Feishu )?(?:HTTP|SMTP) (\d{3})(?: code -?\d+)?$/)?.[1];
  return {
    errorKind: kind,
    lastError: code
      ? '投递失败（' + code + '）'
      : kind === 'config'
        ? '渠道配置或权限异常'
        : kind === 'transient'
          ? '临时网络或网关异常'
          : '投递失败，请检查渠道状态',
  };
}
export interface OutboxChannelDeliveryAdapter {
  deliver(entry: NotificationOutboxEntry): Promise<void | 'skipped'>;
}

export type CanResolveTodo = (orgId: string, todo: TodoItem, actorId: string) => Promise<boolean | undefined>;

function assignedTo(todo: TodoItem, actorId: string) {
  return todo.assigneeMemberIds.includes(actorId) || !!todo.escalatedToMemberIds?.includes(actorId);
}

export async function canHandleTodo(orgId: string, todo: TodoItem, actorId: string, canResolveTodo?: CanResolveTodo) {
  // Live approval policy supersedes stale persisted assignments. Other todos use normal ownership.
  return (await canResolveTodo?.(orgId, todo, actorId)) ?? assignedTo(todo, actorId);
}

export interface CreateTodoNotificationServiceOptions {
  readonly organizationBudgetApprover?: (orgId: string, memberId: string) => Promise<boolean>;
  readonly organizationPolicy?: (orgId: string) => Promise<{
    defaultL1EscalationMinutes: number;
    defaultL2EscalationMinutes: number;
    maxL1EscalationMinutes: number;
    maxL2EscalationMinutes: number;
    maxPendingDecisionsCap: number | null;
  }>;
  readonly defaultL1GraceMs?: number;
  readonly escalationPolicies?: (
    orgId: string,
  ) => Promise<readonly { teamId: string; l1EscalationMinutes: number; l2EscalationMinutes: number }[]>;
  readonly activeTeamSize?: (orgId: string, teamId: string) => Promise<number>;
  readonly expandAssignees?: (input: CreateTodoInput) => Promise<readonly string[]>;
  readonly canResolveTodo?: CanResolveTodo;
  /** Resolve current gate owners in one batch without rewriting the persisted assignment history. */
  readonly currentApprovers?: (
    orgId: string,
    todos: readonly TodoItem[],
  ) => Promise<ReadonlyMap<string, readonly string[]>>;
  readonly resolveWorkflowGate?: CreateTodoNotificationServiceOptions['resolveReleaseGate'];
  readonly resolveExperimentGate?: CreateTodoNotificationServiceOptions['resolveReleaseGate'];
  readonly resolveReleaseGate?: (
    todo: TodoItem,
    input: ResolveTodoInput,
    claim: Parameters<EntryTodoNotificationRepository['resolveGateTodosAtomically']>[0],
  ) => ReturnType<EntryTodoNotificationRepository['resolveGateTodosAtomically']>;
  readonly timeline?: (todo: TodoItem, decision?: string) => Promise<void>;
  readonly beforeResolve?: (input: ResolveTodoInput, gateId: string) => Promise<void>;
  readonly onTodoResolved?: (
    event: Pick<
      ResolveTodoInput,
      | 'orgId'
      | 'decision'
      | 'targetNodeId'
      | 'additionalContext'
      | 'selectedOptionId'
      | 'answerText'
      | 'actorId'
      | 'requestId'
    > & { todo: TodoItem },
  ) => Promise<void>;
  readonly repository: EntryTodoNotificationRepository;
  readonly audit: AuditService;
  readonly routing?: ReturnType<typeof registerNotificationRouting>;
  readonly notificationTeam?: (orgId: string, workId: string) => Promise<string | null | undefined>;
  readonly eventHub?: EntryEventStreamHub;
  readonly afterCommit?: (fn: () => void) => void;
  readonly channelSync?: ExternalChannelSyncAdapter;
  readonly mailPreference?: (orgId: string, memberId: string) => Promise<DeliveryTiming | undefined>;
  readonly outboxDelivery?: OutboxChannelDeliveryAdapter;
  readonly coalesceWindowMs?: number;
  readonly maxOutboxAttempts?: number;
  readonly backoffMs?: readonly number[];
  readonly emailAvailable?: (orgId: string, topic: string) => Promise<boolean>;
  readonly feishuAvailable?: (org: string, member: string) => Promise<boolean>;
  readonly visibleTeams?: (org: string, member: string) => Promise<readonly string[] | undefined>;
  readonly defaultReminderLeadMs?: number;
  readonly defaultL2GraceMs?: number;
  readonly clock?: () => Date;
}

const DEFAULT_REMINDER_LEAD_MS = 30 * 60 * 1000;
const DEFAULT_L2_GRACE_MS = 60 * 60 * 1000;
const DEFAULT_MAX_OUTBOX_ATTEMPTS = 4;

function eventPublisher(options: Pick<CreateTodoNotificationServiceOptions, 'eventHub' | 'afterCommit'>) {
  function publish(...args: Parameters<EntryEventStreamHub['publish']>) {
    const send = () => {
      options.eventHub?.publish(...args);
      if (args[1] === 'todo.updated') options.eventHub?.publish(args[0], 'inbox.item_updated', args[2]);
    };
    if (options.afterCommit) options.afterCommit(send);
    else send();
  }
  return publish;
}

/** Publish only committed, winning resolutions. Never run the workflow hooks a second time. */
export async function publishTodoResolution(
  options: Pick<CreateTodoNotificationServiceOptions, 'audit' | 'channelSync' | 'eventHub' | 'afterCommit'>,
  input: Pick<ResolveTodoInput, 'orgId' | 'requestId' | 'actorId' | 'actorName' | 'channel'>,
  todos: readonly TodoItem[],
  resolutionPayload: Readonly<Record<string, unknown>>,
) {
  const primary = todos[0]!;
  const publish = eventPublisher(options);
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
  for (const todo of todos) {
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
      resolvedTodoIds: todos.map((t) => t.id),
      actorName: input.actorName,
      channel: input.channel,
      syncResults,
    },
  );

  // One gate may close multiple todos with different audiences.
  for (const row of todos) {
    const route = { teamId: row.teamId, assigneeMemberIds: row.assigneeMemberIds };
    publish(input.orgId, 'todo.updated', {
      ...route,
      action: 'resolved',
      gateId: row.gateId,
      workId: row.workId,
      resolvedBy: input.actorId,
      resolvedByName: input.actorName,
      resolvedChannel: input.channel,
      todoIds: [row.id],
    });
    publish(input.orgId, 'todo.count_changed', { ...route, delta: -1 });
  }
  return syncResults;
}

const todoActions = {
  spec_review: ['待确认规格', '前往评审规格'],
  merge_approval: ['待确认合并', '前往确认合并'],
  code_review: ['待评审代码', '前往评审代码'],
  acceptance: ['待验收', '前往验收'],
  waiting_input: ['执行器向你提问', '回复澄清'],
  needs_human: ['执行异常需介入', '前往处理'],
  release_approval: ['待审批超预算放行', '前往审批'],
  ci_release: ['待确认 CI 放行', '前往确认放行'],
  plugin_review: ['待评审插件', '前往评审'],
  policy_confirm: ['待确认策略', '前往确认'],
  work_transfer: ['待转交工作', '前往转交'],
} as const;

export function createTodoNotificationService(options: CreateTodoNotificationServiceOptions): TodoNotificationService {
  const clock = options.clock ?? (() => new Date());
  const publish = eventPublisher(options);
  const coalesceWindowMs = options.coalesceWindowMs ?? DEFAULT_NOTIFICATION_COALESCE_WINDOW_MS;
  const maxOutboxAttempts = options.maxOutboxAttempts ?? DEFAULT_MAX_OUTBOX_ATTEMPTS;
  const defaultReminderLeadMs = options.defaultReminderLeadMs ?? DEFAULT_REMINDER_LEAD_MS;
  const defaultL2GraceMs = options.defaultL2GraceMs ?? DEFAULT_L2_GRACE_MS;

  async function deliveryChannels(
    orgId: string,
    memberId: string,
    topic: string,
    defaultFeishu: boolean,
    requested?: readonly string[],
    route?: { channels: readonly string[]; chat?: string | undefined },
  ) {
    const eventType = normalizeNotificationEventType(topic);
    // Keep existing per-event organization policy ahead of the personal grouping.
    const specific = topic === eventType ? undefined : await options.repository.getPreference(orgId, memberId, topic);
    const pref = specific?.mandatory
      ? specific
      : ((await options.repository.getPreference(orgId, memberId, eventType)) ?? specific);
    const feishu = await options.feishuAvailable?.(orgId, memberId);
    const mandatory = mandatoryDelivery(topic);
    const defaults = defaultNotificationChannels(mandatory ? topic : eventType, feishu && defaultFeishu);
    const chosen = mandatory
      ? optionalFeishuDelivery(topic) && pref?.channels.includes('feishu')
        ? [...defaults, 'feishu']
        : defaults
      : (pref?.channels ?? route?.channels ?? requested ?? defaults);
    const email = chosen.includes('email') && (await options.emailAvailable?.(orgId, topic));
    return [
      ...new Set(
        chosen.filter(
          (c) =>
            c !== 'workbench' &&
            c !== 'in_app' &&
            (c !== 'email' || email !== false) &&
            (c !== 'feishu' || feishu !== false || !!route?.chat) &&
            (mandatory || ((!route || route.channels.includes(c)) && (!requested || requested.includes(c)))),
        ),
      ),
    ];
  }

  async function deliverTodo(
    topic: string,
    todo: TodoItem,
    recipientMemberId: string,
    actorId: string,
    kind: string,
    level?: number,
    transferReason?: string,
  ) {
    const [subject, actionLabel] =
      topic === 'todo.work_transfer'
        ? todoActions.work_transfer
        : todo.gateId.startsWith('intake:') && todo.kind === 'waiting_input'
          ? ['待确认受理', '前往确认受理']
          : todoActions[todo.kind];
    const title =
      topic === 'todo.reminder'
        ? subject + ' · 即将到期'
        : topic === 'todo.escalated'
          ? subject + ' · 已升级'
          : subject;
    const code = todo.todoCode ? parseDisplayCode(todo.todoCode) : undefined;
    const workKey = todo.workKey ?? (code?.kind === 'todo' && code.workSeq ? formatWorkKey(code.workSeq) : undefined);
    const reason = todo.decisionCard.blockingReason.trim();
    const summary = [
      workKey,
      todo.title,
      transferReason?.trim() ? '交接原因：' + Array.from(transferReason.trim()).slice(0, 200).join('') : '',
      reason && reason !== todo.title ? Array.from(reason).slice(0, 300).join('') : '',
    ]
      .filter(Boolean)
      .join(' · ');
    // Organization budget approvers can review a release without membership in its team.
    // Keep their notification in organization scope and link directly to the authorized release.
    const orgRelease =
      todo.kind === 'release_approval' &&
      todo.gateId.startsWith('brl_') &&
      (await options.organizationBudgetApprover?.(todo.orgId, recipientMemberId));
    await createNotification(
      {
        orgId: todo.orgId,
        recipientMemberId,
        ...(orgRelease ? {} : { teamId: todo.teamId, workId: todo.workId }),
        topic,
        actorId,
        title: entryTitle(title),
        summary,
        actionLabel,
        severity: level || topic === 'todo.needs_human' || topic === 'todo.release_approval' ? 'warning' : 'info',
        urgent: true,
        actionUrl: orgRelease
          ? '/todos?filter=budget_release&release=' + encodeURIComponent(todo.gateId)
          : '/todos?todo=' + encodeURIComponent(todo.id),
      },
      { kind, todoId: todo.id, gateId: todo.gateId, deadlineAt: todo.deadlineAt, escalationLevel: level },
    );
  }

  async function updateNotification(
    scope: Parameters<TodoNotificationService['updateNotification']>[0],
    id: string,
    change: Parameters<TodoNotificationService['updateNotification']>[2],
  ) {
    const updated = await options.repository.updateNotification(scope, id, change, clock());
    if (!updated)
      throw new FasrunError(ErrorCodes.NOT_FOUND, '通知不存在', { problemCode: 'entry.notification_not_found' });
    publish(scope.orgId, 'notification.updated', {
      recipientMemberId: scope.recipientMemberId,
      ...(updated.teamId ? { teamId: updated.teamId } : {}),
    });
    return updated;
  }
  async function createNotification(input: CreateNotificationInput, extra?: Record<string, unknown>) {
    const now = clock();
    const teamId =
      input.teamId ?? (input.workId ? await options.notificationTeam?.(input.orgId, input.workId) : null) ?? null;
    const route = mandatoryDelivery(input.topic)
      ? undefined
      : await options.routing?.(input.orgId, teamId, input.topic, input.severity, now);
    const channels = await deliveryChannels(
      input.orgId,
      input.recipientMemberId,
      input.topic,
      input.defaultFeishu ?? true,
      input.externalChannels,
      route,
    );
    const deliveryStatus: Record<string, 'delivered' | 'pending' | 'failed'> = { workbench: 'delivered' };
    for (const ch of channels) {
      if (ch !== 'workbench') deliveryStatus[ch] = 'pending';
    }

    const actionUrl =
      input.actionUrl ??
      (input.workId
        ? '/works/detail?work=' + encodeURIComponent(input.workId)
        : input.nodeCode
          ? '/machines?node=' + encodeURIComponent(input.nodeCode)
          : input.topic === 'security.account'
            ? '/?profile=pat'
            : null);
    if (actionUrl !== null && !NotificationActionUrlSchema.safeParse(actionUrl).success)
      throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '无效通知链接');
    const created = await options.repository.insertNotification({
      teamId,
      actionUrl,
      ...(input.actionLabel ? { actionLabel: input.actionLabel } : {}),
      ...(input.warningKey ? { warningKey: input.warningKey } : {}),
      orgId: input.orgId,
      recipientMemberId: input.recipientMemberId,
      topic: input.topic,
      severity: input.severity,
      title: entryTitle(input.title),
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
      const bypass = channel === 'email' && mandatoryDelivery(input.topic);
      const timing = channel === 'email' ? preference : undefined;
      const nextAttemptAt = bypass ? now : deliveryTime(now, urgent, coalesceWindowMs, timing);
      const coalesceKey =
        urgent || bypass || timing?.frequency === 'immediate'
          ? null
          : [
              input.recipientMemberId,
              teamId ?? 'org',
              channel,
              ...(route?.chat ? [route.chat] : []),
              ...(channel === 'email' ? [normalizeNotificationEventType(input.topic)] : []),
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
          ...extra,
          ...(route?.chat && channel === 'feishu' ? { dutyChatId: route.chat } : {}),
          teamId,
          actionUrl,
          ...(input.actionLabel ? { actionLabel: input.actionLabel } : {}),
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

    publish(input.orgId, 'notification.created', {
      ...(teamId ? { teamId } : {}),
      notificationId: created.id,
      recipientMemberId: created.recipientMemberId,
      topic: created.topic,
      severity: created.severity,
      title: created.title,
    });

    return created;
  }
  const service: TodoNotificationService = {
    async createTodo(input: CreateTodoInput): Promise<TodoItem> {
      const assigneeMemberIds = input.assigneeGroupIds?.length
        ? await options.expandAssignees?.(input)
        : input.assigneeMemberIds;
      if (!assigneeMemberIds || (input.assigneeGroupIds?.length && !assigneeMemberIds.length))
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '用户组没有符合条件的待办接收人');
      const created = await options.repository.insertTodo({
        orgId: input.orgId,
        workId: input.workId,
        gateId: input.gateId,
        teamId: input.teamId,
        kind: input.kind,
        title: entryTitle(input.title),
        assigneeMemberIds: [...new Set(assigneeMemberIds)],
        decisionCard: input.decisionCard,
        changeSummarySinceLastView: input.changeSummarySinceLastView ?? [],
        deadlineAt: input.deadlineAt ? new Date(input.deadlineAt) : null,
        externalCardRefs: input.externalCardRefs ?? [],
        createdBy: input.actorId,
      });

      // Todos are urgent and NEVER coalesced in external outbox delivery (R-entry-004.S2).
      for (const assigneeId of new Set(created.assigneeMemberIds)) {
        await deliverTodo('todo.' + created.kind, created, assigneeId, input.actorId, 'todo_created');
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

      publish(input.orgId, 'todo.updated', {
        action: 'created',
        teamId: created.teamId,
        assigneeMemberIds: created.assigneeMemberIds,
        todoId: created.id,
        workId: created.workId,
        gateId: created.gateId,
        status: created.status,
      });
      publish(input.orgId, 'todo.count_changed', {
        teamId: created.teamId,
        delta: 1,
        assigneeMemberIds: created.assigneeMemberIds,
      });

      await options.timeline?.(created);
      return created;
    },

    async listTodos(input) {
      const all = await options.repository.listTodos({
        orgId: input.orgId,
        ...(input.teamId ? { teamId: input.teamId } : {}),
        ...(input.status ? { status: input.status } : {}),
        ...(input.workId ? { workId: input.workId } : {}),
      });
      const owners = await options.currentApprovers?.(input.orgId, all);
      const items = owners?.size
        ? all.map((item) => {
            const ids = owners.get(item.id);
            return ids
              ? {
                  ...item,
                  assigneeMemberIds: ids,
                  escalatedToMemberIds: item.escalatedToMemberIds.filter((id) => ids.includes(id)),
                }
              : item;
          })
        : all;
      const { memberId } = input;
      return memberId ? items.filter((item) => assignedTo(item, memberId)) : items;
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
      let todo: TodoItem | undefined;
      for (const candidate of candidates) {
        if (candidate && (await canHandleTodo(input.orgId, candidate, input.actorId, options.canResolveTodo))) {
          todo = candidate;
          break;
        }
      }
      if (!candidates[0])
        throw new FasrunError(ErrorCodes.NOT_FOUND, 'Todo not found', { problemCode: 'entry.todo_not_found' });
      if (!todo || (input.gateId && todo.gateId !== input.gateId))
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'Todo not assigned', { problemCode: 'identity.scope_forbidden' });
      const targetGateId = todo.gateId;
      if (input.decision === 'add_context_rerun' || input.decision === 'route_back') {
        if (!input.interactiveMember || input.actorKind !== 'member')
          throw new FasrunError(ErrorCodes.FORBIDDEN, '需要人工决策');
        const text = input.additionalContext ?? input.answerText ?? '';
        if (
          input.selectedOptionId ||
          (input.additionalContext !== undefined && typeof input.additionalContext !== 'string') ||
          (input.targetNodeId !== undefined &&
            (typeof input.targetNodeId !== 'string' ||
              input.targetNodeId.length > 128 ||
              !input.targetNodeId.trim() ||
              input.targetNodeId.includes('\0') ||
              redactSecretString(input.targetNodeId) !== input.targetNodeId ||
              detectUntrustedInjectionAttempt(input.targetNodeId))) ||
          typeof text !== 'string' ||
          (targetGateId.startsWith('workflow-wait:') && !text.trim()) ||
          text.length > 2000 ||
          text.includes('\0') ||
          detectUntrustedInjectionAttempt(text) ||
          (input.decision === 'add_context_rerun'
            ? !todo.decisionCard.supportsContextRerun || !text.trim() || input.targetNodeId !== undefined
            : !todo.decisionCard.reworkTargets?.some((t) => t.id === input.targetNodeId))
        )
          throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '补充上下文或退回节点无效');
        input = {
          ...input,
          additionalContext: redactSecretString(text.trim()),
          answerText: redactSecretString(text.trim()),
        };
      } else if (input.additionalContext !== undefined || input.targetNodeId !== undefined)
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '仅返工可指定补充上下文或节点');

      const now = clock();
      const resolutionPayload: Record<string, unknown> = {
        ...(input.additionalContext ? { additionalContext: input.additionalContext } : {}),
        ...(input.targetNodeId ? { targetNodeId: input.targetNodeId } : {}),
        ...(input.confirmedRisk ? { confirmedRisk: true } : {}),
        ...(input.decision ? { decision: input.decision } : {}),
        ...(input.selectedOptionId ? { selectedOptionId: input.selectedOptionId } : {}),
        ...(input.answerText !== undefined ? { answerText: input.answerText } : {}),
      };

      await options.beforeResolve?.(input, targetGateId);
      const claim = {
        orgId: input.orgId,
        gateId: targetGateId,
        resolvedBy: input.actorId,
        resolvedByName: input.actorName,
        resolvedChannel: input.channel,
        resolutionPayload,
        now,
      };
      const workflow = targetGateId.startsWith('workflow-wait:');
      if (workflow && !options.resolveWorkflowGate)
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'Workflow approval unavailable');
      const outcome = workflow
        ? await options.resolveWorkflowGate!(todo, input, claim)
        : todo.kind === 'code_review' && targetGateId.startsWith('experiment-review:') && options.resolveExperimentGate
          ? await options.resolveExperimentGate(todo, input, claim)
          : todo.kind === 'release_approval' && options.resolveReleaseGate
            ? await options.resolveReleaseGate(todo, input, claim)
            : await options.repository.resolveGateTodosAtomically(claim);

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
      await options.timeline?.(primary, input.decision ?? input.selectedOptionId ?? 'answer');
      await options.onTodoResolved?.({ ...input, todo: primary });
      const syncResults = await publishTodoResolution(options, input, outcome.todos, resolutionPayload);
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
          publish(input.orgId, 'todo.updated', {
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
      const org = await options.organizationPolicy?.(input.orgId);
      const policies = new Map(((await options.escalationPolicies?.(input.orgId)) ?? []).map((p) => [p.teamId, p]));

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
            for (const memberId of new Set(todo.assigneeMemberIds)) {
              await deliverTodo('todo.reminder', todo, memberId, 'system:entry-escalation', 'todo_deadline_reminder');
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
        const policy = policies.get(todo.teamId);
        const l1GraceMs = org
          ? Math.min(policy?.l1EscalationMinutes ?? org.defaultL1EscalationMinutes, org.maxL1EscalationMinutes) * 60_000
          : policy
            ? policy.l1EscalationMinutes * 60_000
            : (options.defaultL1GraceMs ?? 0);
        const l2GraceMs = org
          ? Math.max(
              l1GraceMs + 60000,
              Math.min(policy?.l2EscalationMinutes ?? org.defaultL2EscalationMinutes, org.maxL2EscalationMinutes) *
                60_000,
            )
          : policy
            ? policy.l2EscalationMinutes * 60_000
            : (input.l2GraceMs ?? defaultL2GraceMs);
        if (nowMs >= deadlineMs + l1GraceMs && todo.escalationLevel === 0) {
          const teamLeads = [...new Set(await input.resolveTeamLeadIds(todo.teamId, todo))];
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
              await deliverTodo('todo.escalated', escalated, leadId, 'system:entry-escalation', 'todo_escalated_l1', 1);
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
            publish(input.orgId, 'todo.count_changed', {
              teamId: escalated.teamId,
              assigneeMemberIds: escalated.escalatedToMemberIds,
            });
            publish(input.orgId, 'todo.updated', {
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
          const orgAdmins = [...new Set(await input.resolveOrgAdminIds(todo))];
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
              await deliverTodo(
                'todo.escalated',
                escalated,
                adminId,
                'system:entry-escalation',
                'todo_escalated_l2',
                2,
              );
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
            publish(input.orgId, 'todo.count_changed', {
              teamId: escalated.teamId,
              assigneeMemberIds: escalated.escalatedToMemberIds,
            });
            publish(input.orgId, 'todo.updated', {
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

    createNotification,
    async listNotifications(input) {
      const visibleTeams =
        'visibleTeams' in input
          ? input.visibleTeams
          : await options.visibleTeams?.(input.orgId, input.recipientMemberId);
      return options.repository.listNotifications({ ...input, visibleTeams });
    },
    notificationCounts(input) {
      return options.repository.notificationCounts(input);
    },
    async readAll(input) {
      const updatedIds = await options.repository.readAll(input, clock());
      const { orgId, recipientMemberId, teamId, visibleTeams, includeOrgWide } = input;
      // A batch can also update org-wide notices. Invalidate without exposing any IDs.
      if (updatedIds.length) publish(orgId, 'notification.updated', { recipientMemberId });
      const counts = await options.repository.notificationCounts({
        orgId,
        recipientMemberId,
        teamId,
        visibleTeams,
        includeOrgWide,
      });
      return { updatedCount: updatedIds.length, updatedIds, unreadCount: counts.all };
    },
    updateNotification,
    async markNotificationRead(orgId, recipientMemberId, id) {
      return updateNotification(
        { orgId, recipientMemberId, visibleTeams: await options.visibleTeams?.(orgId, recipientMemberId) },
        id,
        { read: true },
      );
    },
    async toggleNotificationSaved(orgId, recipientMemberId, id, saved) {
      return updateNotification(
        { orgId, recipientMemberId, visibleTeams: await options.visibleTeams?.(orgId, recipientMemberId) },
        id,
        { saved },
      );
    },

    listPreferences(orgId, memberId) {
      return options.repository.listPreferences(orgId, memberId);
    },

    async upsertPreference(input) {
      const existing = await options.repository.getPreference(input.orgId, input.memberId, input.eventType);
      if (
        (mandatoryNotification(input.eventType) &&
          !input.mandatory &&
          !(
            optionalFeishuDelivery(input.eventType) &&
            input.channels.includes('workbench') &&
            input.channels.includes('email')
          )) ||
        (existing?.mandatory &&
          (input.channels.length === 0 || existing.channels.some((c) => !input.channels.includes(c))))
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

    listOutboxEntries(orgId, status, limit, channel) {
      return options.repository.listOutboxEntries(orgId, status, limit, channel);
    },

    summarizeOutbox: (orgId, channel) => options.repository.summarizeOutbox(orgId, channel),
    async retryFailedBatch(orgId, channel, limit, actorId, requestId) {
      const count = await options.repository.retryFailedBatch(
        orgId,
        channel,
        Math.max(0, Math.min(50, limit)),
        clock(),
      );
      await options.audit.record({ orgId, actorId, requestId }, 'entry.outbox_batch_retried', {
        count,
        channel: channel ?? 'all',
      });
      return count;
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
          const { topic, items } = entry.payload;
          const bypass =
            mandatoryDelivery(topic) ||
            (Array.isArray(items) &&
              items.some(
                (item: unknown) =>
                  !!item && typeof item === 'object' && 'topic' in item && mandatoryDelivery(item.topic),
              ));
          if (entry.channel === 'email' && !bypass) {
            const pref = await options.mailPreference?.(orgId, entry.recipientMemberId);
            if (pref?.quietStart) {
              const current = clock();
              const sendAt = deliveryTime(current, entry.urgent, coalesceWindowMs, { ...pref, frequency: 'immediate' });
              if (sendAt > current) {
                await options.repository.deferOutbox(orgId, entry.id, sendAt, entry.version);
                continue;
              }
            }
          }

          outcome = options.outboxDelivery ? await options.outboxDelivery.deliver(entry) : 'skipped';
        } catch (error) {
          const nextAttempts = entry.attempts + 1;
          const terminal = nextAttempts >= maxOutboxAttempts;
          const delays = options.backoffMs ?? [30000, 120000, 600000];
          const backoffMs = delays[Math.min(nextAttempts - 1, delays.length - 1)] ?? 600000;
          const errorMessage =
            error instanceof Error &&
            /^(?:Feishu HTTP \d{3}(?: code -?\d+)?|Mail (HTTP \d{3}|SMTP \d{3}|timeout|host forbidden|configuration invalid|connection failed))$/.test(
              error.message,
            )
              ? error.message
              : error instanceof Error && error.message === 'Feishu unavailable'
                ? '飞书连接器或成员绑定不可用'
                : (deliveryFailure(error instanceof Error ? error.message : String(error)).lastError ??
                  'Delivery failed');
          const marked = await options.repository.markOutboxFailed({
            version: entry.version,
            orgId,
            outboxId: entry.id,
            errorMessage,
            terminal,
            nextAttemptAt: new Date(clock().getTime() + backoffMs),
            now,
          });
          if (!marked) continue;
          await options.repository.updateNotificationChannelStatus(
            orgId,
            entry.notificationIds,
            entry.channel,
            terminal ? 'failed' : 'pending',
            now,
          );
          if (terminal)
            await options.audit.record({ orgId, actorId: 'system', requestId: entry.id }, 'entry.outbox_failed', {
              outboxId: entry.id,
              channel: entry.channel,
              attempts: nextAttempts,
              errorMessage,
            });
          failedIds.push(entry.id);
          continue;
        }
        // A status-write failure must never schedule a second delivery.
        if (!(await options.repository.markOutboxSent(orgId, entry.id, now, entry.version))) continue;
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
      const cap = (await options.organizationPolicy?.(input.orgId))?.maxPendingDecisionsCap;
      if (cap != null && input.maxPendingDecisions !== undefined && input.maxPendingDecisions > cap)
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '待决定事项上限不得超过组织硬顶');
      const saved = await options.repository.upsertTeamPendingLimit({
        orgId: input.orgId,
        teamId: input.teamId,
        memberCount: Math.max(1, (await options.activeTeamSize?.(input.orgId, input.teamId)) ?? input.memberCount),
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

    async listTeamPendingLimits(orgId) {
      const rows = await options.repository.listTeamPendingLimits(orgId);
      const cap = (await options.organizationPolicy?.(orgId))?.maxPendingDecisionsCap;
      return cap == null
        ? rows
        : rows.map((row) => ({ ...row, maxPendingDecisions: Math.min(row.maxPendingDecisions, cap) }));
    },

    async checkTeamPendingDecisionCapacity(orgId, teamId, triggerSource) {
      const [org, pendingCount, limitRecord] = await Promise.all([
        options.organizationPolicy?.(orgId),
        options.repository.countPendingTodosForTeam(orgId, teamId),
        options.repository.getTeamPendingLimit(orgId, teamId),
      ]);
      const maxPendingDecisions = Math.min(
        org?.maxPendingDecisionsCap ?? Infinity,
        limitRecord?.maxPendingDecisions ??
          Math.max(1, (await options.activeTeamSize?.(orgId, teamId)) ?? 0) * DEFAULT_PENDING_DECISIONS_PER_MEMBER,
      );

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
      const result = await options.repository.reassignTodo({
        orgId: input.orgId,
        todoId: input.todoId,
        assigneeMemberIds: [...new Set(input.assigneeMemberIds)],
        ...(input.escalatedToMemberIds !== undefined ? { escalatedToMemberIds: input.escalatedToMemberIds } : {}),
        ...(input.escalationLevel !== undefined ? { escalationLevel: input.escalationLevel } : {}),
        changeSummaryEntry: {
          timestamp: now.toISOString(),
          summary: input.reason,
          actor: input.actorId,
        },
        now,
      });
      if (!result) return undefined;
      const { todo: updated, previousAssigneeMemberIds } = result;
      const prior = new Set(previousAssigneeMemberIds);
      for (const member of new Set(updated.assigneeMemberIds)) {
        if (prior.has(member) || member === input.actorId) continue;
        await deliverTodo(
          'todo.work_transfer',
          updated,
          member,
          input.actorId,
          'todo_reassigned',
          input.escalationLevel,
          input.reason,
        );
      }
      publish(input.orgId, 'todo.count_changed', {
        teamId: updated.teamId,
        assigneeMemberIds: updated.assigneeMemberIds,
      });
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
      publish(input.orgId, 'todo.updated', {
        action: 'reassigned',
        teamId: updated.teamId,
        todoId: updated.id,
        workId: updated.workId,
        gateId: updated.gateId,
        assigneeMemberIds: updated.assigneeMemberIds,
        escalationLevel: updated.escalationLevel,
      });
      return updated;
    },
  };
  return service;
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
  // Jump to the next wall-clock boundary and re-evaluate after timezone offset changes.
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const jump = (delta: number) => new Date((Math.floor(at.getTime() / 60000) + delta) * 60000);
  if (daily) {
    const delta = (540 - minutes(format.format(at)) + 1440) % 1440 || 1440;
    at = jump(delta);
    const correction = 540 - minutes(format.format(at));
    if (Math.abs(correction) <= 180 && jump(correction) > now) at = jump(correction);
  }
  if (start && end && start !== end)
    for (let attempt = 0; attempt < 4; attempt++) {
      const local = format.format(at);
      if (!(start < end ? local >= start && local < end : local >= start || local < end)) break;
      at = jump((minutes(end) - minutes(local) + 1440) % 1440);
    }
  return at;
}
