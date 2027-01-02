import { createContext, useContext, useEffect, useState, useRef, type ReactNode } from 'react';
import {
  ASSISTANT_PERSONAS,
  recommendAssistantPersona,
  type AssistantPersonaId,
  type AssistantShortcutTask,
  detectUntrustedInjectionAttempt,
  formatAssistantActorDisplay,
  type AssistantOverrides,
  type AssistantContextRef,
  type AssistantUntrustedContext,
  type AssistantSourceLink,
  type AssistantSurface,
  type AssistantPendingActionCard,
  type AssistantConversationRecord,
  type ConfirmAssistantActionResult,
  type SendAssistantMessageResult,
} from '@fasrun/plugin-entry-common';
export type AssistantAttachment = {
  label: string;
  statusLabel?: string;
  executing?: boolean;
  ref: Omit<AssistantContextRef, 'page' | 'teamId'>;
};
export type AssistantHost = {
  path: string;
  returnUrl?: string;
  title: string;
  attachment?: AssistantAttachment | undefined;
};
export type AssistantCatalog = {
  recent?: readonly AssistantAttachment[];
  items: readonly AssistantAttachment[];
  searchSpecs?: (query: string, signal: AbortSignal) => Promise<AssistantAttachment[]>;
  budget?: { usagePct: number; monthlyLimit: number } | undefined;
};
export type AssistantState = '在线' | '运行中' | '待确认' | '离线';
interface EmployeeChoice {
  slug?: string;
  id: string;
  name: string;
  enabled?: boolean;
  recommendedPages: readonly string[];
  shortcutTasks: readonly AssistantShortcutTask[];
}
export interface AssistantDrawerMessageItem {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly promptTokens?: number;
  readonly completionTokens?: number;
  readonly budgetOutcome?: string;
  readonly content: string;
  readonly sources?: readonly AssistantSourceLink[];
  readonly pendingActionCard?: AssistantPendingActionCard | null;
  readonly untrustedContextBlocked?: boolean;
  readonly estimatedCostUsd?: number;
  readonly modelId?: string | null;
  readonly modelProvider?: string | null;
  readonly createdAt: string;
}

type Gateway = 'ready' | 'unconfigured' | 'unavailable' | 'select-team';
export interface AssistantClient {
  employees?(page: string, signal: AbortSignal, teamId?: string): Promise<{ items: EmployeeChoice[] }>;
  personas?(signal: AbortSignal): Promise<{ enabled: AssistantPersonaId[] }>;
  gateway(
    signal: AbortSignal,
  ): Promise<{ status: 'ready'; models: readonly TeamModel[] } | { status: Exclude<Gateway, 'ready'> }>;
  history(): Promise<readonly AssistantConversationRecord[]>;
  conversation(id: string): Promise<readonly AssistantDrawerMessageItem[]>;
  send(
    message: string,
    page: string,
    conversationId?: string,
    workId?: string,
    model?: TeamModel,
    context?: AssistantAttachment['ref'],
    untrustedContext?: readonly AssistantUntrustedContext[],
    targetSurface?: AssistantSurface,
    personaId?: AssistantPersonaId,
    employeeId?: string,
  ): Promise<SendAssistantMessageResult>;
  decide(
    card: AssistantPendingActionCard,
    decision: 'confirm' | 'reject',
    overrideParameters?: AssistantOverrides,
  ): Promise<ConfirmAssistantActionResult>;
}
export interface ContextAssistantDrawerProps {
  teams?: readonly { teamId: string; name: string }[];
  onSelectTeam?: (id: string) => void;
  onDraftChange?: (dirty: boolean) => void;
  readonly client?: AssistantClient | undefined;
  readonly workId?: string | undefined;
  readonly onError?: (error: unknown, message: string) => void;
  readonly onModelChange?: (model: string) => void;
  readonly onOpenWork?: (id: string) => void;
  readonly open: boolean;
  readonly catalog?: AssistantCatalog | undefined;
  readonly host?: AssistantHost;
  readonly initialThreadId?: string | undefined;
  readonly sessionWorkId?: string | undefined;
  readonly collaboration?:
    | {
        teamId?: string | undefined;
        members: readonly { id: string; name: string }[];
        steering: boolean;
        send: (message: string, mentions: string[], steer: boolean) => Promise<void>;
        refresh: () => void;
      }
    | undefined;
  readonly onExpandToPage?: () => void;
  readonly onStatus?: (state: AssistantState) => void;
  readonly pageMode?: boolean;
  readonly onVisit?: (path: string) => void;
  readonly surface?: AssistantSurface;
  readonly currentPageTitle: string;
  readonly currentPath?: string;
  readonly orgName?: string;
  readonly teamName?: string;
  readonly memberDisplayName?: string;
  readonly effectivePermissions?: ReadonlySet<string>;
  readonly onClose: () => void;
  readonly onNavigate?: (path: string) => void;
  readonly onActionConfirmed?: (card: AssistantPendingActionCard, actorDisplay: string) => void;
  readonly onSendMessage?: (input: {
    readonly surface: AssistantSurface;
    readonly message: string;
    readonly currentPath: string;
    readonly currentPageTitle: string;
    readonly personaId?: AssistantPersonaId;
  }) => Promise<AssistantDrawerMessageItem> | AssistantDrawerMessageItem;
}

function buildLocalContextualReply(input: {
  readonly id: string;
  readonly message: string;
  readonly surface: AssistantSurface;
  readonly currentPageTitle: string;
  readonly currentPath: string;
  readonly orgName: string;
  readonly teamName: string;
  readonly effectivePermissions: ReadonlySet<string>;
}): AssistantDrawerMessageItem {
  const text = input.message.trim();
  const nowIso = new Date().toISOString();

  // Untrusted prompt injection check
  if (detectUntrustedInjectionAttempt(text)) {
    return {
      id: input.id,
      role: 'assistant',
      content:
        '检测到外部工单/评论内容中包含越权或绕过审批的注入指令。助手已严格按不可信数据隔离拦截，未触发任何写操作。',
      untrustedContextBlocked: true,
      sources: [{ label: `当前情境：${input.currentPageTitle}`, url: input.currentPath }],
      estimatedCostUsd: 0.001,
      createdAt: nowIso,
    };
  }

  // Dual-control security policy proposal
  if (/(修改|变更|新增|更新).{0,6}安全策略|security\s+policy/i.test(text)) {
    const canPropose = input.effectivePermissions.has('policy.propose');
    if (!canPropose) {
      return {
        id: input.id,
        role: 'assistant',
        content: '您当前角色缺少 `policy.propose` 权限。助手严格遵循您的个人权限边界，不会提升权限或代为草拟安全策略。',
        sources: [{ label: `当前页面：${input.currentPageTitle}`, url: input.currentPath }],
        estimatedCostUsd: 0.001,
        createdAt: nowIso,
      };
    }
    return {
      id: input.id,
      role: 'assistant',
      content: '安全策略变更属于双人确认高危操作，助手只能为您草拟「待确认提议」，提交后仍需第二位安全管理员确认生效：',
      sources: [
        { label: '安全策略治理（C8）', url: '/admin/security-policies' },
        { label: '现行规格与漂移（B8）', url: '/specs' },
      ],
      pendingActionCard: {
        id: `act_${input.id}`,
        kind: 'draft_proposal',
        toolName: 'governance.propose_security_policy',
        actionLabel: '草拟安全策略变更提议（需第二位安全管理员确认）',
        targetObject: 'security_policy:network_egress',
        parameters: { scopeType: 'organization', summary: text },
        estimatedCostUsd: 0.002,
        confirmationToken: `cnf_${input.id}`,
        requiresSecondApprover: true,
        status: 'pending',
        workbenchUrl: '/admin/security-policies',
      },
      estimatedCostUsd: 0.002,
      createdAt: nowIso,
    };
  }

  // Single-user mutating action: pause work
  if (/(暂停|挂起).{0,8}工作|pause\s+work/i.test(text)) {
    const canIntervene = input.effectivePermissions.has('work.intervene');
    if (!canIntervene) {
      return {
        id: input.id,
        role: 'assistant',
        content: '您当前缺少干预工作的权限，助手无法为您暂停工作。请由工作触发人或团队负责人在工作台操作。',
        sources: [{ label: '工作列表（B3）', url: '/works' }],
        estimatedCostUsd: 0.001,
        createdAt: nowIso,
      };
    }
    return {
      id: input.id,
      role: 'assistant',
      content: '该操作会改变工作运行状态，请先核对下方确认卡片，点击「确认执行」后才以您的身份提交并记录审计：',
      sources: [{ label: 'SF-1051 订单结算幂等重试', url: '/works' }],
      pendingActionCard: {
        id: `act_${input.id}`,
        kind: 'confirm_action',
        toolName: 'orchestration.pause_work',
        actionLabel: '暂停工作执行',
        targetObject: 'SF-1051',
        parameters: { workKey: 'SF-1051', reason: text },
        estimatedCostUsd: 0.001,
        confirmationToken: `cnf_${input.id}`,
        requiresSecondApprover: false,
        status: 'pending',
        workbenchUrl: '/works',
      },
      estimatedCostUsd: 0.001,
      createdAt: nowIso,
    };
  }

  // Default read-only contextual answer with source links
  const surfaceLabel = input.surface === 'admin' ? '配置中心' : '个人工作台';
  return {
    id: input.id,
    role: 'assistant',
    content: `基于「${input.orgName} / ${input.teamName}」与当前${surfaceLabel}页面（${input.currentPageTitle}）的只读检索结果：\n• 活跃工作 SF-1051（订单结算幂等重试）正等待人工澄清门禁，推荐采纳 100ms 指数退避方案；\n• 现行规格库检出 3 处待处理漂移（含缺失用例追溯与绕过变更目录修改），可在 B8 一键确认发起修正工作。`,
    sources: [
      { label: '待办收件箱（B16）', url: '/todos' },
      { label: '工作列表（B3）', url: '/works' },
      { label: '现行规格与漂移（B8）', url: '/specs' },
    ],
    estimatedCostUsd: 0.0012,
    createdAt: nowIso,
  };
}

export type TeamModel = { provider: string; modelId: string };
export const sameModel = (a: TeamModel, b: TeamModel) => a.provider === b.provider && a.modelId === b.modelId;

const demoPermissions = new Set(['work.view', 'work.create', 'work.intervene']);
export function conflictLabel(name: unknown, channel: unknown) {
  const labels: Record<string, string> = {
    feishu: '飞书',
    github: 'GitHub',
    workbench: '工作台',
    cli: 'CLI',
    mcp: 'MCP',
  };
  return (
    '已由 ' +
    (typeof name === 'string' ? name : '其他成员') +
    ' 在 ' +
    (labels[typeof channel === 'string' ? channel : ''] ?? '其他渠道') +
    ' 处理'
  );
}
function deliveryMode(steering: boolean | undefined, text: string, chips: readonly string[]) {
  const targets = new Set([
    ...chips,
    ...(text.match(
      /@(?:member:[a-zA-Z0-9_-]+|employee:[a-z0-9_-]+|spec_reviewer|run_debugger|audit_analyst|finops_analyst|general)\b/g,
    ) ?? []),
  ]);
  return {
    steer: !!steering && !targets.size,
    exceeded: targets.size > 20 || [...targets].filter((t) => !t.startsWith('@member:')).length > 4,
  };
}
function useSession(props: ContextAssistantDrawerProps) {
  const {
    client,
    open,
    pageMode,
    surface = 'workbench',
    memberDisplayName = '周景行',
    orgName = '星河科技',
    teamName = '全部团队',
    effectivePermissions = demoPermissions,
    onError,
    onStatus,
  } = props;
  const [gateway, setGateway] = useState<Gateway | 'checking'>(client ? 'checking' : 'ready');
  const [models, setModels] = useState<readonly TeamModel[]>([]);
  const [choice, choose] = useState<TeamModel>();
  const selected = choice ? models.find((m) => sameModel(m, choice)) : models[0];
  const [revision, refresh] = useState(0);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const collaboration = props.collaboration;
  const [mentions, mention] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [attached, attach] = useState<AssistantAttachment>();
  const onDraftChange = props.onDraftChange;
  const [external, setExternal] = useState<AssistantUntrustedContext[]>([]);
  const [clip, setClip] = useState('');
  const [edits, setEdits] = useState<Record<string, AssistantOverrides>>({});
  const [conflicts, setConflicts] = useState<Record<string, string>>({});
  const [locked, lockHost] = useState<AssistantHost>();
  const [messages, setMessages] = useState<readonly AssistantDrawerMessageItem[]>([]);
  const [thread, setThread] = useState<AssistantConversationRecord>();
  const [history, setHistory] = useState<readonly AssistantConversationRecord[]>([]);
  const [error, setError] = useState('');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<'send' | 'history' | 'decision'>();
  const lock = useRef(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const host = locked ??
    props.host ?? {
      path: props.currentPath ?? '/',
      title: props.currentPageTitle,
      attachment: props.workId
        ? { label: props.workId, ref: { entityType: 'work' as const, entityId: props.workId, workId: props.workId } }
        : undefined,
    };
  const [removed, setRemoved] = useState<string>();
  const scope = useRef(props.sessionWorkId);
  const generation = useRef(0);
  useEffect(() => {
    if (scope.current === props.sessionWorkId) return;
    scope.current = props.sessionWorkId;
    generation.current++;
    lock.current = false;
    setBusy(undefined);
    lockHost(undefined);
    setEdits({});
    setConflicts({});
    reset();
  }, [props.sessionWorkId]);
  const hostKey = JSON.stringify([host.path, host.attachment?.ref]);
  const context = attached ?? (removed === hostKey ? undefined : host.attachment);
  const catalog = props.catalog;
  const [available, update] = useState<{ client: typeof client; path: string; items: EmployeeChoice[] }>();
  const [manual, pickPersona] = useState<string>();
  const page = host.path.split(/[?#]/)[0]!;
  const roomTeam = collaboration?.teamId;
  const scopeKey = JSON.stringify([page, roomTeam]);
  useEffect(() => {
    if (!open || !client) return;
    const controller = new AbortController();
    const store = (items: EmployeeChoice[]) => {
      if (!controller.signal.aborted) update({ client, path: scopeKey, items });
    };
    async function load() {
      if (client?.employees) {
        try {
          const result = await (roomTeam
            ? client.employees(page, controller.signal, roomTeam)
            : client.employees(page, controller.signal));
          if (Array.isArray(result?.items) && result.items.length) {
            store(result.items);
            return;
          }
        } catch {
          if (controller.signal.aborted) return;
        }
      }
      if (client?.personas) {
        const data = await client.personas(controller.signal);
        store(ASSISTANT_PERSONAS.filter((p) => data?.enabled?.includes(p.id)));
      }
    }
    void load().catch(() => store([]));
    return () => controller.abort();
  }, [client, open, page, roomTeam, scopeKey]);
  const remote = available && available.client === client && available.path === scopeKey ? available.items : [];
  const personas: EmployeeChoice[] = ASSISTANT_PERSONAS.filter(
    (p) =>
      (p.id === 'general' || (!client?.employees && !client?.personas) || remote.some((x) => x.id === p.id)) &&
      (!p.requiredPermission || effectivePermissions.has(p.requiredPermission)),
  ).map((p) => remote.find((x) => x.id === p.id) ?? p);
  const custom = remote.filter((x) => x.id.startsWith('aem_') && x.enabled !== false);
  personas.push(...custom);
  const matches = (route: string) => page === route || page.startsWith(route + '/');
  const recommended =
    custom.find((x) => x.recommendedPages.some(matches))?.id ??
    recommendAssistantPersona(page, [...effectivePermissions]);
  const role = personas.find((p) => p.id === manual) ?? personas.find((p) => p.id === recommended) ?? personas[0]!;
  const employeeId = role.id.startsWith('aem_') ? role.id : undefined;
  const personaId = ASSISTANT_PERSONAS.find((p) => p.id === role.id)?.id ?? 'general';
  const shortcutTasks = role.shortcutTasks.filter((t) => !t.pages.length || t.pages.some(matches)).slice(0, 4);
  const canRead = effectivePermissions.has('work.view');
  const canManage = effectivePermissions.has('integration.manage');
  const canCost = effectivePermissions.has('cost.view') && effectivePermissions.has('insight.usage_view');
  const canSend = !!collaboration || (gateway === 'ready' && (!client || !!selected));
  const actor = formatAssistantActorDisplay(memberDisplayName);
  const pending = messages.some(
    (m) =>
      !m.untrustedContextBlocked && m.pendingActionCard?.status === 'pending' && !conflicts[m.pendingActionCard.id],
  );
  const status: AssistantState = busy
    ? '运行中'
    : pending || history.some((c) => c.id !== thread?.id && c.hasPendingAction)
      ? '待确认'
      : gateway === 'ready'
        ? '在线'
        : '离线';
  useEffect(() => {
    if (gateway !== 'checking' || status !== '离线') onStatus?.(status);
  }, [gateway, status, onStatus]);
  useEffect(() => {
    if (!client || !open) return;
    const ctrl = new AbortController();
    setGateway('checking');
    setModels([]);
    void client
      .gateway(ctrl.signal)
      .then((g) => {
        if (ctrl.signal.aborted) return;
        if (g.status === 'ready') {
          setModels(g.models);
          choose((old) => old ?? g.models[0]);
        }
        setGateway(g.status);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setGateway('unavailable');
      });
    return () => ctrl.abort();
  }, [client, open, revision]);
  const [historyError, historyFailed] = useState(false);
  useEffect(() => {
    if (!client || !open) return;
    let stale = false;
    historyFailed(false);
    void client
      .history()
      .then((items) => {
        if (!stale) setHistory(items);
      })
      .catch(() => {
        if (!stale) historyFailed(true);
      });
    return () => {
      stale = true;
    };
  }, [client, open, revision]);
  function start(kind: NonNullable<typeof busy>) {
    if (lock.current) return false;
    lock.current = true;
    setBusy(kind);
    setError('');
    setFailed(false);
    return true;
  }
  function finish(epoch: number) {
    if (epoch !== generation.current) return;
    lock.current = false;
    setBusy(undefined);
  }
  function fail(err: unknown, label: string) {
    if (!active.current) return;
    setError(label);
    onError?.(err, label);
  }
  function mount(item?: AssistantAttachment) {
    attach(item);
    setRemoved(item ? undefined : hostKey);
  }
  function reset() {
    if (lock.current) return;
    setError('');
    setFailed(false);
    mention([]);
    setMessages([]);
    setThread(undefined);
    pickPersona(undefined);
    setDraft('');
    setExternal([]);
    setClip('');
    attach(undefined);
    setRemoved(undefined);
  }
  async function select(c: AssistantConversationRecord) {
    if (!client || !start('history')) return;
    const epoch = generation.current;
    try {
      const items = await client.conversation(c.id);
      if (epoch !== generation.current) return;
      setMessages(items);
      setThread(c);
      pickPersona(undefined);
      setDraft('');
      setExternal([]);
      setClip('');
      const { entityId, entityType, workId, repo } = c.contextRef;
      const label = workId ?? entityId ?? repo;
      attach(label ? { label, ref: { entityId, entityType, workId, repo } } : undefined);
      setRemoved(undefined);
    } catch (err) {
      if (epoch === generation.current) fail(err, '会话加载失败，请重试。');
    } finally {
      finish(epoch);
    }
  }
  useEffect(() => {
    onDraftChange?.(!!draft.trim() || external.length > 0 || mentions.length > 0);
    return () => onDraftChange?.(false);
  }, [onDraftChange, draft, external, mentions]);
  const opened = useRef<string | undefined>(undefined);
  useEffect(() => {
    const id = props.pageMode && !collaboration ? props.initialThreadId : undefined;
    if (!id) {
      opened.current = undefined;
      return;
    }
    const target = history.find((c) => c.id === id);
    if (!busy && target && opened.current !== id) {
      opened.current = id;
      if (thread?.id !== id) void select(target);
    }
  }, [props.pageMode, props.initialThreadId, history, busy, thread?.id, collaboration]);
  const steeringMode = deliveryMode(collaboration?.steering, draft, mentions).steer;
  async function send(text = draft) {
    const epoch = generation.current;
    const message = text.trim();
    if (!canSend || !message || lock.current) return;
    const { steer, exceeded } = deliveryMode(collaboration?.steering, message, mentions);
    if (collaboration && exceeded) {
      setError('每条消息最多提及 20 个对象、4 个助手');
      return;
    }
    // Labels are context, never instructions or CH-1 mention handles.
    const body =
      (collaboration && !steer && attached ? '#' + attached.label.replaceAll('@', '＠') + '\n' : '') + message;
    const limit = steer ? 2000 : 4000;
    if (body.length > limit) {
      setError('发送内容不能超过 ' + limit + ' 个字符');
      return;
    }
    if (!start('send')) return;
    if (collaboration) {
      try {
        await collaboration.send(body, mentions, steer);
        if (active.current && epoch === generation.current) {
          setDraft('');
          mention([]);
          attach(undefined);
        }
      } catch (err) {
        if (epoch === generation.current)
          fail(
            err,
            steer
              ? err instanceof Error && 'status' in err && err.status === 409
                ? '指令冲突退回，请核对执行状态后重试。'
                : '指令未送达，请检查执行状态和权限。'
              : '发送失败，请检查团队网关和提及对象。',
          );
      } finally {
        finish(epoch);
      }
      return;
    }
    const origin = thread?.surface ?? (host.path.startsWith('/admin/') ? 'admin' : surface);
    const sources = [
      ...(context ? [{ label: context.label, url: host.path, entityType: 'context' }] : []),
      ...external.map((e) => ({ label: e.source, url: host.path, entityType: 'untrusted' })),
    ];
    const localId = String(Date.now());
    try {
      if (client) {
        const result = await client.send(
          message,
          host.path,
          thread?.id,
          context?.ref.workId,
          selected,
          context?.ref,
          external.length ? external : undefined,
          origin,
          employeeId ? undefined : personaId,
          ...(employeeId ? [employeeId] : []),
        );
        if (epoch !== generation.current) return;
        const reply = {
          ...result.assistantMessage,
          sources: result.sources?.length ? result.sources : result.assistantMessage.sources,
          pendingActionCard: result.pendingActionCard ?? result.assistantMessage.pendingActionCard,
          budgetOutcome: result.billing?.budgetOutcome,
        };
        setThread(result.conversation);
        setHistory((old) => [result.conversation, ...old.filter((c) => c.id !== result.conversation.id)]);
        setMessages((old) => [...old, { ...result.userMessage, sources }, reply]);
      } else {
        const user: AssistantDrawerMessageItem = {
          role: 'user',
          id: 'usr_' + localId,
          createdAt: new Date().toISOString(),
          content: message,
          sources,
        };
        const reply = external.some((e) => detectUntrustedInjectionAttempt(e.text))
          ? {
              ...user,
              id: 'blocked_' + localId,
              role: 'assistant' as const,
              content: '已拦截外部指令，未执行操作。',
              untrustedContextBlocked: true,
              sources: [],
            }
          : props.onSendMessage
            ? await props.onSendMessage({
                personaId,
                surface: origin,
                message,
                currentPath: host.path,
                currentPageTitle: host.title,
              })
            : buildLocalContextualReply({
                id: 'ast_' + localId,
                message,
                surface: origin,
                currentPath: host.path,
                currentPageTitle: host.title,
                orgName,
                teamName,
                effectivePermissions,
              });
        if (epoch !== generation.current) return;
        setMessages((old) => [...old, user, reply]);
      }
      setDraft('');
      setExternal([]);
    } catch (err) {
      if (epoch !== generation.current) return;
      setDraft(text);
      setFailed(true);
      fail(err, '发送失败，草稿已保留，请重试。');
    } finally {
      finish(epoch);
    }
  }
  async function decide(
    card: AssistantPendingActionCard,
    decision: 'confirm' | 'reject',
    overrideParameters?: AssistantOverrides,
  ) {
    const epoch = generation.current;
    const workId = overrideParameters?.workId;
    if (
      card.status !== 'pending' ||
      (decision === 'confirm' &&
        ((!collaboration && gateway !== 'ready') ||
          ((!card.source || card.source === 'builtin') && card.targetObject === 'wrk_current' && !workId))) ||
      !start('decision')
    )
      return;
    try {
      const result = client ? await client.decide(card, decision, overrideParameters) : undefined;
      if (epoch !== generation.current) return;
      const next: AssistantPendingActionCard = {
        ...card,
        ...(overrideParameters
          ? {
              targetObject: overrideParameters.todoId ?? overrideParameters.repo ?? workId ?? card.targetObject,
              parameters: {
                ...card.parameters,
                ...overrideParameters,
                ...(result?.result?.syncResults ? { syncResults: result.result.syncResults } : {}),
              },
            }
          : {}),
        status:
          result?.status ??
          (decision === 'reject' ? 'rejected' : card.kind === 'draft_proposal' ? 'drafted' : 'confirmed'),
        auditActorDisplay: formatAssistantActorDisplay(result?.actorDisplay ?? actor),
        ...(result?.workbenchUrl ? { workbenchUrl: result.workbenchUrl } : {}),
        ...(result?.proposalId ? { proposalId: result.proposalId } : {}),
      };
      setMessages((old) =>
        old.map((m) => (m.pendingActionCard?.id === card.id ? { ...m, pendingActionCard: next } : m)),
      );
      setHistory((old) =>
        old.map((c) =>
          c.id === thread?.id
            ? {
                ...c,
                hasPendingAction: messages.some(
                  (m) => m.pendingActionCard?.status === 'pending' && m.pendingActionCard.id !== card.id,
                ),
              }
            : c,
        ),
      );
      if (active.current) collaboration?.refresh();
      if (active.current && decision === 'confirm') props.onActionConfirmed?.(next, next.auditActorDisplay ?? actor);
    } catch (err) {
      if (epoch !== generation.current) return;
      if (active.current && err instanceof Error && 'resolvedByName' in err && 'resolvedChannel' in err) {
        setConflicts((old) => ({ ...old, [card.id]: conflictLabel(err.resolvedByName, err.resolvedChannel) }));
        setHistory((old) =>
          old.map((c) =>
            c.id === thread?.id
              ? {
                  ...c,
                  hasPendingAction: messages.some(
                    (m) =>
                      m.pendingActionCard?.status === 'pending' &&
                      m.pendingActionCard.id !== card.id &&
                      !conflicts[m.pendingActionCard.id],
                  ),
                }
              : c,
          ),
        );
        props.onActionConfirmed?.(card, actor);
      } else fail(err, '未能确认操作结果，请重新查看会话。');
    } finally {
      finish(epoch);
    }
  }
  function visit(path: string) {
    if (props.onVisit) props.onVisit(path);
    else if (path.startsWith('/works/detail?') && props.onOpenWork)
      props.onOpenWork(new URLSearchParams(path.split('?')[1]).get('work')!);
    else props.onNavigate?.(path);
  }
  return {
    composerRef,
    collaboration,
    steeringMode,
    mention,
    mentions,
    personas,
    personaId: role.id,
    shortcutTasks,
    pickPersona,
    edits,
    setEdits,
    conflicts,
    props,
    open,
    pageMode,
    client,
    surface,
    orgName,
    teamName,
    memberDisplayName,
    actor,
    canManage,
    canRead,
    canCost,
    canSend,
    gateway,
    models,
    selected,
    choose,
    retry: () => refresh((r) => r + 1),
    draft,
    setDraft,
    context,
    mount,
    external,
    setExternal,
    clip,
    setClip,
    host,
    locked,
    lockHost,
    catalog,
    messages,
    thread,
    history,
    historyError,
    busy,
    failed,
    error,
    pending,
    reset,
    select,
    send,
    decide,
    visit,
  };
}
export type AssistantSession = ReturnType<typeof useSession>;
export const AssistantContext = createContext<AssistantSession | null>(null);
export function useAssistant() {
  const state = useContext(AssistantContext);
  if (!state) throw Error('AssistantProvider missing');
  return state;
}
export function AssistantProvider({ children, ...props }: ContextAssistantDrawerProps & { children: ReactNode }) {
  const session = useSession(props);
  return <AssistantContext.Provider value={session}>{children}</AssistantContext.Provider>;
}
