// B7 Real Context-Aware Assistant Drawer (replacing M3 placeholder per SF-8 T010, D-9, R-entry-008, R-entry-009, TC-UI-005).
import { useState, useEffect, useRef, useLayoutEffect, useId } from 'react';
import {
  detectUntrustedInjectionAttempt,
  formatAssistantActorDisplay,
  type AssistantPendingActionCard,
  type AssistantSourceLink,
  type AssistantSurface,
  type AssistantConversationRecord,
  type ConfirmAssistantActionResult,
  type SendAssistantMessageResult,
} from '@fasrun/plugin-entry-common';
import { assistantStyles } from './assistant-styles.js';
import {
  AlertTriangle,
  Button,
  ChevronDown,
  Check,
  History,
  Plus,
  Plug,
  Sparkles,
  Send,
  ShieldCheck,
  SlideOverDrawer,
  ArrowRight,
} from '@fasrun/ui';

export interface AssistantDrawerMessageItem {
  readonly id: string;
  readonly role: 'user' | 'assistant';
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
interface AssistantClient {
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
  ): Promise<SendAssistantMessageResult>;
  decide(card: AssistantPendingActionCard, decision: 'confirm' | 'reject'): Promise<ConfirmAssistantActionResult>;
}
export interface ContextAssistantDrawerProps {
  readonly client?: AssistantClient | undefined;
  readonly workId?: string | undefined;
  readonly onError?: (error: unknown, message: string) => void;
  readonly onModelChange?: (model: string) => void;
  readonly onOpenWork?: (id: string) => void;
  readonly open: boolean;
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
    const canPropose =
      input.effectivePermissions.has('policy.propose') ||
      input.effectivePermissions.has('security.manage') ||
      input.effectivePermissions.has('org.manage');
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
    const canIntervene =
      input.effectivePermissions.has('work.intervene') ||
      input.effectivePermissions.has('team.manage') ||
      input.effectivePermissions.has('org.manage');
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
  const surfaceLabel = input.surface === 'admin' ? '管理控制台' : '个人工作台';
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

const widthKey = 'fasrun_assistant_drawer_w';
const minWidth = 420;

function savedWidth() {
  try {
    const value = Number(localStorage.getItem(widthKey));
    if (value >= minWidth && value <= 860) return value;
  } catch {
    /* Width preferences are optional. */
  }
  return undefined;
}

function DrawerWidth() {
  const [custom, setCustom] = useState(savedWidth);
  const [wide, setWide] = useState(false);
  const [viewport, setViewport] = useState(() => (typeof window === 'undefined' ? 0 : window.innerWidth));
  const handle = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; width: number; id: number } | null>(null);
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    const changed = () => {
      setViewport(window.innerWidth);
      drag.current = null;
      setMoving(false);
    };
    window.addEventListener('resize', changed);
    return () => window.removeEventListener('resize', changed);
  }, []);
  const limit = Math.min(860, Math.floor(viewport * 0.72));
  const width = wide
    ? Math.min(820, viewport * 0.64)
    : custom !== undefined
      ? Math.min(custom, limit)
      : Math.min(680, Math.max(480, viewport * 0.38));
  useLayoutEffect(() => {
    const panel = handle.current?.closest<HTMLElement>('.fr-drawer');
    if (!panel) return;
    panel.style.setProperty('--as-width', width + 'px');
    return () => {
      panel.style.removeProperty('--as-width');
    };
  }, [width, viewport]);
  if (viewport <= 900) return null;
  function save(value?: number) {
    setCustom(value);
    setWide(false);
    try {
      if (value === undefined) localStorage.removeItem(widthKey);
      else localStorage.setItem(widthKey, String(value));
    } catch {
      /* In-memory sizing still works. */
    }
  }
  const clamp = (w: number) => Math.max(minWidth, Math.min(limit, Math.round(w)));
  const title = wide ? '还原默认自适应宽度' : '加宽抽屉';
  return (
    <>
      <button
        type="button"
        className="icon-btn as-wide"
        aria-pressed={wide}
        aria-label={title}
        title={title}
        onClick={() => {
          save();
          setWide(!wide);
        }}
      >
        <svg
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d={wide ? 'M4 14h6v6m10-10h-6V4m0 6 7-7M3 21l7-7' : 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7'} />
        </svg>
      </button>
      <div
        ref={handle}
        className={'drawer-resizer' + (moving ? ' is-resizing' : '')}
        role="separator"
        tabIndex={0}
        aria-label="调整助手宽度"
        aria-orientation="vertical"
        aria-valuemin={minWidth}
        aria-valuemax={limit}
        aria-valuenow={Math.round(width)}
        title="拖拽调整宽度（双击还原默认自适应宽度）"
        onDoubleClick={() => save()}
        onKeyDown={(ev) => {
          if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
            ev.preventDefault();
            save(clamp(width + (ev.key === 'ArrowLeft' ? 16 : -16)));
          } else if (ev.key === 'Enter' || ev.key === 'Home') {
            ev.preventDefault();
            save();
          }
        }}
        onPointerDown={(ev) => {
          if (ev.button !== 0 || !ev.isPrimary) return;
          ev.currentTarget.setPointerCapture(ev.pointerId);
          drag.current = { x: ev.clientX, width, id: ev.pointerId };
          setMoving(true);
        }}
        onPointerMove={(ev) => {
          const start = drag.current;
          if (!start || start.id !== ev.pointerId) return;
          setWide(false);
          setCustom(clamp(start.width + start.x - ev.clientX));
        }}
        onPointerUp={(ev) => {
          const start = drag.current;
          if (start?.id === ev.pointerId && start.x !== ev.clientX) save(clamp(start.width + start.x - ev.clientX));
        }}
        onLostPointerCapture={() => {
          drag.current = null;
          setMoving(false);
        }}
      />
    </>
  );
}

type TeamModel = { provider: string; modelId: string };
const sameModel = (a: TeamModel, b: TeamModel) => a.provider === b.provider && a.modelId === b.modelId;
function ModelPicker({
  models,
  selected,
  disabled,
  onSelect,
  canManage,
}: {
  models: readonly TeamModel[];
  selected: TeamModel | undefined;
  disabled: boolean;
  onSelect: (model: TeamModel) => void;
  canManage: boolean;
}) {
  const [visible, toggle] = useState(false);
  const [help, setHelp] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const close = () => {
    toggle(false);
    setHelp(false);
  };
  const focusOption = (index: number) =>
    anchor.current?.querySelectorAll<HTMLButtonElement>('.model-option')[index]?.focus();
  useEffect(() => {
    if (!visible) return;
    const outside = (e: PointerEvent) => {
      if (!anchor.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [visible]);
  useEffect(() => {
    if (disabled) close();
  }, [disabled]);
  const active = selected ? models.findIndex((m) => sameModel(m, selected)) : -1;
  return (
    <div
      className="model-selector-anchor"
      ref={anchor}
      onBlur={(ev) => {
        if (!ev.currentTarget.contains(ev.relatedTarget)) close();
      }}
      onKeyDown={(ev) => {
        if (ev.key === 'Escape' && visible) {
          ev.preventDefault();
          ev.stopPropagation();
          close();
          trigger.current?.focus();
          return;
        }
        if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(ev.key)) return;
        ev.preventDefault();
        const index = Array.from(ev.currentTarget.querySelectorAll('.model-option')).indexOf(ev.target as Element);
        const next =
          ev.key === 'Home'
            ? 0
            : ev.key === 'End'
              ? models.length - 1
              : index < 0
                ? Math.max(0, active)
                : (index + (ev.key === 'ArrowDown' ? 1 : -1) + models.length) % models.length;
        toggle(true);
        requestAnimationFrame(() => focusOption(next));
      }}
    >
      <button
        type="button"
        ref={trigger}
        className={'model-trigger' + (visible ? ' is-open' : '')}
        aria-haspopup="listbox"
        disabled={disabled || !models.length}
        aria-expanded={visible}
        aria-controls={visible ? menuId : undefined}
        onClick={() => (visible ? close() : toggle(true))}
      >
        <span className={'model-dot' + (selected ? '' : ' is-off')} />
        <span className="model-trigger-name">{selected?.modelId ?? (models.length ? '请选择模型' : '未配置模型')}</span>
        <ChevronDown size={13} />
      </button>
      {visible && (
        <div className="model-popover">
          <div className="model-popover-head">
            已接入的团队模型
            <button type="button" aria-expanded={help} onClick={() => setHelp(!help)}>
              {canManage ? '管理通道' : '接入说明'}
            </button>
          </div>
          {help && (
            <p className="channel-help">
              {canManage
                ? '请在服务端更新团队网关绑定，核对模型目录后重新打开助手。'
                : '如需添加或调整模型，请联系团队管理员。'}
            </p>
          )}
          <div id={menuId} role="listbox" aria-label="选择对话模型">
            {models.map((m, i) => (
              <button
                type="button"
                role="option"
                aria-selected={active === i}
                key={JSON.stringify([m.provider, m.modelId])}
                className={'model-option' + (active === i ? ' is-selected' : '')}
                onClick={() => {
                  onSelect(m);
                  close();
                  trigger.current?.focus();
                }}
              >
                <span className="model-opt-main">
                  <span className="model-opt-title">
                    {m.modelId}
                    {i === 0 && <span className="model-opt-badge">默认</span>}
                  </span>
                  <span className="model-opt-sub">{m.provider}</span>
                </span>
                {active === i && <Check size={15} className="model-opt-check" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function ContextAssistantDrawer({
  open,
  surface = 'workbench',
  currentPageTitle,
  currentPath = '/',
  orgName = '星河科技',
  teamName = '全部团队',
  memberDisplayName = '周景行',
  effectivePermissions = new Set(['work.view', 'work.create', 'team.manage']),
  onClose,
  onNavigate,
  onActionConfirmed,
  onSendMessage,
  client,
  workId,
  onError,
  onOpenWork,
  onModelChange,
}: ContextAssistantDrawerProps) {
  const [gateway, setGateway] = useState<Gateway | 'checking'>(client ? 'checking' : 'ready');
  const [models, setModels] = useState<readonly TeamModel[]>([]);
  const [choice, choose] = useState<TeamModel>();
  const selected = choice ? models.find((m) => sameModel(m, choice)) : models[0];
  const [revision, refresh] = useState(0);
  const [expanded, expand] = useState(false);
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<readonly AssistantDrawerMessageItem[]>([]);
  const [conversationId, setConversationId] = useState<string>();
  const [history, setHistory] = useState<readonly AssistantConversationRecord[]>();
  const [busy, setBusy] = useState<'send' | 'decision' | 'history'>();
  const lock = useRef(false);
  const stream = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!open || !client) return;
    const ctrl = new AbortController();
    setModels([]);
    setGateway('checking');
    void client
      .gateway(ctrl.signal)
      .then((next) => {
        if (ctrl.signal.aborted) return;
        if (next.status === 'ready') {
          setModels(next.models);
          choose((previous) => previous ?? next.models[0]);
        }
        setGateway(next.status);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setGateway('unavailable');
      });
    return () => ctrl.abort();
  }, [open, revision, client]);
  useEffect(() => {
    const box = stream.current;
    if (!box) return;
    const scroll = () => {
      box.scrollTop = history ? 0 : box.scrollHeight;
    };
    scroll();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(scroll);
    observer.observe(box);
    return () => observer.disconnect();
  }, [open, messages, busy, history, gateway]);
  useLayoutEffect(() => {
    const field = input.current;
    if (!field) return;
    const resize = () => {
      field.style.height = 'auto';
      field.style.height = Math.min(field.scrollHeight, 168) + 'px';
      field.classList.toggle('is-scrollable', field.scrollHeight > 168);
    };
    resize();
    if (typeof ResizeObserver === 'undefined') return;
    let width = field.clientWidth;
    const observer = new ResizeObserver(() => {
      if (width !== field.clientWidth) {
        width = field.clientWidth;
        resize();
      }
    });
    observer.observe(field);
    return () => observer.disconnect();
  }, [open, draft, history, gateway]);
  if (!open) return null;
  const ready = gateway === 'ready';
  const canSend = ready && (!client || !!selected);
  const actor = formatAssistantActorDisplay(memberDisplayName);
  const canRead = effectivePermissions.has('work.view');
  const canPause = !client || effectivePermissions.has('work.intervene');
  const canPropose = !client || effectivePermissions.has('policy.propose');
  const reset = () => {
    setHistory(undefined);
    setConversationId(undefined);
    setMessages([]);
    setDraft('');
  };
  function start(task: NonNullable<typeof busy>) {
    if (lock.current) return false;
    lock.current = true;
    setBusy(task);
    return true;
  }
  function finish() {
    lock.current = false;
    setBusy(undefined);
  }
  async function showHistory(id?: string) {
    if (!client || !start('history')) return;
    try {
      if (!id) setHistory(await client.history());
      else {
        const items = await client.conversation(id);
        setMessages(items);
        setConversationId(id);
        setHistory(undefined);
        setDraft('');
      }
    } catch (err) {
      onError?.(err, '会话加载失败，请重试。');
    } finally {
      finish();
    }
  }
  async function send(text: string) {
    const message = text.trim();
    if (!canSend || !message || !start('send')) return;
    const localId = String(Date.now());
    const user: AssistantDrawerMessageItem = {
      role: 'user',
      id: 'usr_' + localId,
      content: message,
      createdAt: new Date().toISOString(),
    };
    setMessages((old) => [...old, user]);
    const original = draft;
    setDraft('');
    try {
      if (client) {
        const result = await client.send(message, currentPath, conversationId, workId, selected);
        setConversationId(result.conversation.id);
        setMessages((old) => [...old.slice(0, -1), result.userMessage, result.assistantMessage]);
      } else {
        const reply = onSendMessage
          ? await onSendMessage({ surface, message, currentPath, currentPageTitle })
          : buildLocalContextualReply({
              id: 'ast_' + localId,
              message,
              surface,
              currentPageTitle,
              currentPath,
              orgName,
              teamName,
              effectivePermissions,
            });
        setMessages((old) => [...old, reply]);
      }
    } catch (err) {
      setMessages((old) => old.slice(0, -1));
      setDraft(original || message);
      onError?.(err, '消息发送失败，内容已保留，请检查团队接入和权限。');
      refresh((n) => n + 1);
    } finally {
      finish();
    }
  }
  async function decide(card: AssistantPendingActionCard, decision: 'confirm' | 'reject') {
    if (!ready || card.status !== 'pending' || !start('decision')) return;
    try {
      let next: AssistantPendingActionCard;
      if (client) {
        const result = await client.decide(card, decision);
        next = {
          ...card,
          status: result.status,
          auditActorDisplay: result.actorDisplay,
          ...(result.proposalId ? { proposalId: result.proposalId } : {}),
        };
      } else {
        next = {
          ...card,
          status: decision === 'reject' ? 'rejected' : card.kind === 'draft_proposal' ? 'drafted' : 'confirmed',
          auditActorDisplay: actor,
        };
      }
      setMessages((old) =>
        old.map((m) => (m.pendingActionCard?.id === card.id ? { ...m, pendingActionCard: next } : m)),
      );
      if (decision === 'confirm') onActionConfirmed?.(next, next.auditActorDisplay ?? actor);
    } catch (err) {
      onError?.(err, '未能确认操作结果，请重新查看会话。');
    } finally {
      finish();
    }
  }
  function sourceDestination(source: AssistantSourceLink) {
    if (source.entityType === 'work' && source.entityId && canRead && onOpenWork)
      return () => onOpenWork(source.entityId!);
    if (!URL.canParse(source.url, 'https://workbench.invalid')) return;
    const path = new URL(source.url, 'https://workbench.invalid').pathname
      .replace(/^\/workbench\//, '/')
      .replace(/^\/todos\/.+$/, '/todos');
    if (
      !onNavigate ||
      ![
        '/',
        '/todos',
        '/works',
        '/specs',
        '/knowledge',
        '/repos',
        '/notifications',
        '/admin/security-policies',
      ].includes(path)
    )
      return;
    if (path.startsWith('/admin') ? !!client : !canRead) return;
    return () => {
      onClose();
      onNavigate(path);
    };
  }
  const welcome: AssistantDrawerMessageItem = {
    id: 'welcome',
    ...(selected ? { modelId: selected.modelId, modelProvider: selected.provider } : {}),
    role: 'assistant',
    createdAt: '',
    content:
      '你好，' +
      memberDisplayName +
      '。我会在你的权限内检索「' +
      currentPageTitle +
      '」相关信息并附上来源。任何修改都需要你先确认，审计记录会标明「' +
      actor +
      '」。',
    sources: canRead
      ? [
          { label: '工作台首页', url: '/' },
          { label: '现行规格', url: '/specs' },
        ]
      : [],
  };
  const gatewayText = {
    ready: currentPageTitle,
    checking: '正在检查网关',
    unconfigured: '待配置网关',
    unavailable: '网关不可用',
    'select-team': '请选择团队',
  }[gateway];
  const prompts = [
    '总结当前页面进展与待办',
    ...(canPause && surface === 'workbench' ? [client ? '暂停当前工作' : '暂停工作 SF-1051'] : []),
    ...(canPropose ? ['修改安全策略'] : []),
  ];
  return (
    <SlideOverDrawer
      title="Fasrun 助手"
      layout="panel"
      onClose={onClose}
      testId="context-assistant-drawer"
      actions={
        <>
          <span className="as-logo">
            <Sparkles size={16} />
          </span>
          <span className="as-context-pill">
            <span className={'as-context-dot' + (ready ? '' : ' is-warn')} />
            {gatewayText}
          </span>
          <DrawerWidth />
          <button
            type="button"
            className="icon-btn"
            title="新对话"
            aria-label="新对话"
            disabled={!!busy || !ready}
            onClick={reset}
          >
            <Plus size={14} />
          </button>
          {client && (
            <button
              type="button"
              className="icon-btn"
              title="历史记录"
              aria-label="历史记录"
              disabled={!!busy || !ready}
              onClick={() => (history ? setHistory(undefined) : void showHistory())}
            >
              <History size={14} />
            </button>
          )}
        </>
      }
    >
      <style>{assistantStyles}</style>
      <button
        type="button"
        className="as-trust-bar"
        aria-expanded={expanded}
        data-testid="assistant-context-bar"
        onClick={() => expand(!expanded)}
      >
        <span className="as-trust-left">
          <ShieldCheck size={14} />
          <span title={orgName + ' / ' + teamName}>
            {orgName} / {teamName} · 不提权
          </span>
        </span>
        <span className="as-trust-right">
          团队 API
          <ChevronDown size={13} />
        </span>
      </button>
      {expanded && (
        <div className="as-trust-detail">
          {orgName} / {teamName}。 仅检索你有权查看的内容。对话仅本人可见，费用计入团队
          API。策略提案仍须另一位管理员确认。
        </div>
      )}
      {!ready && gateway !== 'checking' && (
        <div className="gw-banner">
          <span className="gw-banner-left">
            <AlertTriangle size={15} />
            {gateway === 'unconfigured'
              ? '尚未接入 LLM 网关，对话暂不可用'
              : gateway === 'select-team'
                ? '请在左侧选择具体团队后使用助手。'
                : '暂时无法读取团队模型。'}
          </span>
          <button className="gw-banner-btn" type="button" onClick={() => refresh((n) => n + 1)}>
            重新检查
          </button>
        </div>
      )}
      {ready && client && !selected && (
        <div className="gw-banner" role="status">
          原模型已不可用，请重新选择模型。
        </div>
      )}
      <div className="as-messages" ref={stream} data-testid="assistant-message-list" aria-live="polite">
        {!ready ? (
          gateway === 'checking' ? (
            <span role="status">正在检查团队模型…</span>
          ) : (
            <GatewayHelp status={gateway} team={teamName} onClose={onClose} retry={() => refresh((n) => n + 1)} />
          )
        ) : history ? (
          <div className="as-history">
            <strong>我的对话</strong>
            {!history.length && <p>还没有对话记录。</p>}
            {history.map((c) => (
              <button key={c.id} type="button" disabled={!!busy} onClick={() => void showHistory(c.id)}>
                {c.title}
                <ArrowRight size={14} />
              </button>
            ))}
            <Button variant="secondary" disabled={!!busy} onClick={() => setHistory(undefined)}>
              返回对话
            </Button>
          </div>
        ) : (
          [welcome, ...messages].map((m) => {
            const card = m.pendingActionCard;
            const time = m.createdAt
              ? new Date(m.createdAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
              : '刚刚';
            if (m.role === 'user')
              return (
                <div key={m.id} className="msg-row is-user" data-testid="assistant-msg-user">
                  <span className="msg-time">{time}</span>
                  <div className="msg-bubble-user">{m.content}</div>
                </div>
              );
            return (
              <div key={m.id} className="msg-row" data-testid="assistant-msg-assistant">
                <div className="msg-meta">
                  <span className="msg-avatar-ai">
                    <Sparkles size={14} />
                  </span>
                  Fasrun 助手
                  {m.modelId && (
                    <span className="msg-model-tag" title={m.modelProvider ?? undefined}>
                      {m.modelId}
                    </span>
                  )}
                  <span className="msg-time">{time}</span>
                  {!!m.estimatedCostUsd && <span className="msg-time">预计 ${m.estimatedCostUsd.toFixed(4)}</span>}
                </div>
                <div className="msg-card-ai">
                  {m.untrustedContextBlocked && (
                    <strong data-testid="assistant-injection-warning">已隔离不可信指令</strong>
                  )}
                  {m.content.split('\n').map((line, index) => {
                    const row = /^- \*\*(.+?)\*\*：(.*)$/.exec(line);
                    return row ? (
                      <div className="summary-mini-row" key={index}>
                        <span className="summary-tag info">{row[1]}</span>
                        <span>{describeWork(row[2]!)}</span>
                      </div>
                    ) : (
                      <p key={index}>{line}</p>
                    );
                  })}
                  {!!m.sources?.length && (
                    <div className="source-list">
                      {m.sources.map((source, i) => {
                        if (source.label.startsWith('当前页面 (')) return null;
                        const visit = sourceDestination(source);
                        return visit ? (
                          <button
                            key={i}
                            type="button"
                            className="source-pill"
                            data-testid="assistant-source-link"
                            onClick={visit}
                          >
                            来源 · {source.label}
                            <ArrowRight size={12} />
                          </button>
                        ) : (
                          <span key={i} className="msg-time">
                            {source.label}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
                {card && (
                  <div
                    data-testid={'assistant-action-card-' + card.kind}
                    className={
                      'confirm-card ' +
                      (card.status === 'pending' ? '' : card.status === 'rejected' ? 'is-cancelled' : 'is-executed')
                    }
                  >
                    <div className="confirm-head">{card.actionLabel}</div>
                    <div className="confirm-body">
                      <div className="confirm-kv">
                        <span className="confirm-k">操作目标</span>
                        <span>
                          {card.toolName === 'governance.propose_security_policy'
                            ? '组织安全策略'
                            : card.targetObject === 'wrk_current'
                              ? '请先打开工作详情'
                              : (m.sources?.find(
                                  (link) => link.entityType === 'work' && link.entityId === card.targetObject,
                                )?.label ?? card.targetObject)}
                        </span>
                      </div>
                      {typeof card.parameters.summary === 'string' && (
                        <div className="confirm-kv">
                          <span className="confirm-k">变更摘要</span>
                          <span>{card.parameters.summary}</span>
                        </div>
                      )}
                      <div className="confirm-kv">
                        <span className="confirm-k">变更影响</span>
                        <span>
                          {card.requiresSecondApprover
                            ? '仅草拟提案，需另一位管理员确认后生效。'
                            : card.toolName === 'orchestration.pause_work'
                              ? '暂停该工作的后续调度。'
                              : card.actionLabel}
                        </span>
                      </div>
                      <div className="confirm-kv">
                        <span className="confirm-k">审计标记</span>
                        <span>
                          <span className="audit-chip">
                            <ShieldCheck size={12} />
                            {card.auditActorDisplay ?? actor}
                          </span>
                        </span>
                      </div>
                    </div>
                    <div className="confirm-actions">
                      {card.status === 'pending' ? (
                        <>
                          <Button
                            size="sm"
                            variant="secondary"
                            data-testid="assistant-card-reject-btn"
                            disabled={!!busy}
                            onClick={() => void decide(card, 'reject')}
                          >
                            取消
                          </Button>
                          <Button
                            size="sm"
                            variant="primary"
                            data-testid="assistant-card-confirm-btn"
                            disabled={!!busy || card.targetObject === 'wrk_current'}
                            onClick={() => void decide(card, 'confirm')}
                          >
                            {card.kind === 'draft_proposal' ? '确认草拟' : '确认执行'}
                          </Button>
                        </>
                      ) : (
                        <span data-testid="assistant-card-status">
                          {
                            {
                              drafted: '已草拟，等待复核',
                              confirmed: '已确认执行',
                              rejected: '已取消',
                              expired: '已过期',
                            }[card.status]
                          }{' '}
                          · {card.auditActorDisplay}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
        {busy && (
          <div role="status" className="msg-time">
            {busy === 'send' && selected && <span className="msg-model-tag">{selected.modelId}</span>}{' '}
            {busy === 'send' ? '正在检索当前页面…' : busy === 'history' ? '正在加载会话…' : '正在提交…'}
          </div>
        )}
      </div>
      {(!history || !ready) && (
        <div className="as-composer-wrap">
          <div className="quick-prompts">
            {prompts.map((text) => (
              <button
                key={text}
                type="button"
                className="prompt-chip"
                data-testid="assistant-quick-prompt"
                disabled={!canSend || !!busy}
                onClick={() => {
                  if (client && text === '暂停当前工作' && !workId) {
                    onClose();
                    onNavigate?.('/works');
                    return;
                  }
                  void send(text);
                }}
              >
                {client && text === '暂停当前工作' && !workId ? '选择要暂停的工作' : text}
              </button>
            ))}
          </div>
          <form
            className={'composer-box' + (ready ? '' : ' is-disabled')}
            onSubmit={(ev) => {
              ev.preventDefault();
              void send(draft);
            }}
          >
            <textarea
              rows={1}
              ref={input}
              maxLength={4000}
              className="composer-input"
              data-testid="assistant-prompt-input"
              aria-label="向 Fasrun 助手提问或下达操作请求"
              placeholder={ready ? '询问进展、检索规格，或请求暂停工作 / 草拟策略…' : gatewayText}
              disabled={!ready || !!busy}
              value={draft}
              onChange={(ev) => setDraft(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter' && !ev.shiftKey && !ev.nativeEvent.isComposing) {
                  ev.preventDefault();
                  void send(draft);
                }
              }}
            />
            <div className="composer-toolbar">
              <ModelPicker
                models={models}
                selected={selected}
                disabled={!ready || !!busy}
                canManage={effectivePermissions.has('integration.manage')}
                onSelect={(model) => {
                  choose(model);
                  if (!selected || !sameModel(model, selected))
                    onModelChange?.(model.modelId + '（' + model.provider + '）');
                }}
              />
              <Button
                type="submit"
                iconOnly
                variant="primary"
                data-testid="assistant-send-btn"
                style={{
                  width: 32,
                  height: 32,
                  minWidth: 32,
                  minHeight: 32,
                  padding: 0,
                  borderRadius: 8,
                  ...(!canSend || !!busy || !draft.trim()
                    ? { backgroundColor: 'var(--fasrun-color-border)', borderColor: 'transparent', boxShadow: 'none' }
                    : {}),
                }}
                disabled={!canSend || !!busy || !draft.trim()}
                aria-label="发送助手消息"
              >
                <Send size={16} />
              </Button>
            </div>
          </form>
          <div className="composer-foot-hint">
            <span>Enter 发送 · Shift + Enter 换行</span>
            <span>{draft.length} / 4000</span>
          </div>
        </div>
      )}
    </SlideOverDrawer>
  );
}

const workLabels: Record<string, string> = {
  pending: '等待调度',
  front_running: '正在准备',
  waiting_human_gate: '等待确认',
  executing: '执行中',
  needs_human: '需人处理',
  completed: '已完成',
  failed: '执行失败',
  cancelled: '已取消',
};
function describeWork(summary: string) {
  const match = /^状态：([a-z_]+)，阶段：[a-z_]+$/.exec(summary);
  return match ? (workLabels[match[1]!] ?? summary) : summary;
}

function GatewayHelp({
  status,
  team,
  retry,
  onClose,
}: {
  status: Exclude<Gateway, 'ready'>;
  team: string;
  retry: () => void;
  onClose: () => void;
}) {
  const select = status === 'select-team';
  return (
    <section className="gw-setup-card" aria-label="模型接入说明">
      <div className="gw-setup-head">
        <span className="gw-setup-icon">
          <Plug size={19} />
        </span>
        <div>
          <h2 className="gw-setup-title">
            {select
              ? '选择一个团队'
              : status === 'unavailable'
                ? '暂时无法使用团队模型'
                : '初次使用前，请先接入 LLM 网关'}
          </h2>
          <p className="gw-setup-sub">
            {select ? '不同团队可以使用不同的模型和预算。' : '请联系管理员核对「' + team + '」的网关与默认模型。'}
          </p>
        </div>
      </div>
      {!select && (
        <div className="gw-steps">
          {[
            '为当前组织和团队配置模型网关。',
            '检查网关连接，确认可以读取模型目录。',
            '指定目录中可用的默认模型，再重新检查。',
          ].map((step, index) => (
            <div className="gw-step" key={step}>
              <span className="gw-step-num">{index + 1}</span>
              <span>{step}</span>
            </div>
          ))}
        </div>
      )}
      <div className="gw-setup-foot">
        <Button variant="primary" onClick={select ? onClose : retry}>
          {select ? '返回工作台选择团队' : '检查接入状态'}
        </Button>
      </div>
    </section>
  );
}
/** Legacy M3 placeholder kept exported for backward compatibility; M4 portal mounts ContextAssistantDrawer. */
export interface AssistantPlaceholderDrawerProps {
  readonly open: boolean;
  readonly currentPageTitle: string;
  readonly onClose: () => void;
}

export function AssistantPlaceholderDrawer({ open, currentPageTitle, onClose }: AssistantPlaceholderDrawerProps) {
  return <ContextAssistantDrawer open={open} currentPageTitle={currentPageTitle} onClose={onClose} />;
}
