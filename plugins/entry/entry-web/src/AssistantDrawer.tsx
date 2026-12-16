// B7 Real Context-Aware Assistant Drawer (replacing M3 placeholder per SF-8 T010, D-9, R-entry-008, R-entry-009, TC-UI-005).
import { useState, type FormEvent } from 'react';
import {
  detectUntrustedInjectionAttempt,
  formatAssistantActorDisplay,
  type AssistantPendingActionCard,
  type AssistantSourceLink,
  type AssistantSurface,
} from '@fasrun/plugin-entry-common';
import { AlertTriangle, Button, CheckCircle2, Send, ShieldCheck, Sparkles, TabularNumber, X } from '@fasrun/ui';

export interface AssistantDrawerMessageItem {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly sources?: readonly AssistantSourceLink[];
  readonly pendingActionCard?: AssistantPendingActionCard | null;
  readonly untrustedContextBlocked?: boolean;
  readonly estimatedCostUsd?: number;
  readonly createdAt: string;
}

export interface ContextAssistantDrawerProps {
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
}: ContextAssistantDrawerProps) {
  const [inputText, setInputText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [messages, setMessages] = useState<readonly AssistantDrawerMessageItem[]>(() => [
    {
      id: 'msg_welcome',
      role: 'assistant',
      content: `你好，${memberDisplayName}。我已感知当前页面情境（${currentPageTitle}），严格以您的个人权限只读检索并附来源链接；任何修改类操作均先展示确认卡片，确认后在审计中标明「${formatAssistantActorDisplay(memberDisplayName)}」。`,
      sources: [
        { label: '工作台首页（B2）', url: '/' },
        { label: '现行规格（B8）', url: '/specs' },
      ],
      createdAt: '2026-06-01T09:00:00.000Z',
    },
  ]);

  if (!open) return null;

  const actorAuditLabel = formatAssistantActorDisplay(memberDisplayName);

  const sendPrompt = async (prompt: string) => {
    const trimmed = prompt.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    const userMsg: AssistantDrawerMessageItem = {
      id: `usr_${String(Date.now())}`,
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInputText('');

    try {
      const reply = onSendMessage
        ? await onSendMessage({ surface, message: trimmed, currentPath, currentPageTitle })
        : buildLocalContextualReply({
            id: `ast_${String(Date.now())}`,
            message: trimmed,
            surface,
            currentPageTitle,
            currentPath,
            orgName,
            teamName,
            effectivePermissions,
          });
      setMessages((prev) => [...prev, reply]);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void sendPrompt(inputText);
  };

  const handleActionDecision = (messageId: string, decision: 'confirm' | 'reject') => {
    const targetMsg = messages.find((m) => m.id === messageId);
    if (!targetMsg?.pendingActionCard) return;
    const card = targetMsg.pendingActionCard;
    const nextStatus = decision === 'reject' ? 'rejected' : card.kind === 'draft_proposal' ? 'drafted' : 'confirmed';
    const updatedCard: AssistantPendingActionCard = {
      ...card,
      status: nextStatus,
      executedAt: new Date().toISOString(),
      auditActorDisplay: actorAuditLabel,
      ...(card.kind === 'draft_proposal' && decision === 'confirm' ? { proposalId: `prp_${card.id.slice(-6)}` } : {}),
    };
    setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, pendingActionCard: updatedCard } : m)));
    if (decision === 'confirm') {
      onActionConfirmed?.(updatedCard, actorAuditLabel);
    }
  };

  const quickPrompts =
    surface === 'admin'
      ? ['总结当前团队活跃工作与漂移风险', '修改安全策略中的出站白名单']
      : ['总结当前页面进展与待办', '暂停工作 SF-1051', '修改安全策略'];

  return (
    <aside
      role="dialog"
      aria-label="Fasrun 情境感知助手"
      data-testid="context-assistant-drawer"
      data-surface={surface}
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        bottom: 0,
        zIndex: 90,
        width: '410px',
        maxWidth: '94vw',
        borderLeft: '1px solid var(--fasrun-color-border)',
        backgroundColor: 'var(--fasrun-color-surface)',
        boxShadow: '-8px 0 28px rgba(15, 23, 42, 0.18)',
        display: 'grid',
        gridTemplateRows: 'auto auto 1fr auto',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '12px 16px',
          borderBottom: '1px solid var(--fasrun-color-border)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Sparkles size={16} aria-hidden="true" />
          <div>
            <div style={{ fontWeight: 700, fontSize: '14px' }}>Fasrun 助手</div>
            <div style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>
              {surface === 'admin' ? '管理控制台情境' : '工作台情境'} · {currentPageTitle}
            </div>
          </div>
        </div>
        <Button variant="ghost" aria-label="关闭助手抽屉" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </Button>
      </div>

      <div
        data-testid="assistant-context-bar"
        style={{
          padding: '8px 16px',
          borderBottom: '1px solid var(--fasrun-color-border)',
          backgroundColor: 'var(--fasrun-color-surface-elevated)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '6px',
          fontSize: '11px',
          color: 'var(--fasrun-color-text-secondary)',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
          <ShieldCheck size={13} aria-hidden="true" />
          <span>
            {orgName} / {teamName} · 不提权
          </span>
        </span>
        <span>计费：团队 API · 个人保留 30 天</span>
      </div>

      <div
        data-testid="assistant-message-list"
        style={{
          overflowY: 'auto',
          padding: '14px 16px',
          display: 'grid',
          gap: '12px',
          alignContent: 'start',
        }}
      >
        {messages.map((msg) => (
          <div
            key={msg.id}
            data-testid={`assistant-msg-${msg.role}`}
            style={{
              padding: '10px 12px',
              borderRadius: 'var(--fasrun-radius-md)',
              border: '1px solid var(--fasrun-color-border)',
              backgroundColor:
                msg.role === 'user' ? 'var(--fasrun-color-surface-elevated)' : 'var(--fasrun-color-surface)',
              display: 'grid',
              gap: '8px',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '11px',
                color: 'var(--fasrun-color-text-muted)',
              }}
            >
              <span>{msg.role === 'user' ? memberDisplayName : 'Fasrun 助手'}</span>
              {msg.estimatedCostUsd !== undefined ? (
                <span>
                  Team API $<TabularNumber value={msg.estimatedCostUsd.toFixed(4)} />
                </span>
              ) : null}
            </div>

            {msg.untrustedContextBlocked ? (
              <div
                data-testid="assistant-injection-warning"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 8px',
                  borderRadius: 'var(--fasrun-radius-sm)',
                  backgroundColor: 'var(--fasrun-color-warning-bg)',
                  color: 'var(--fasrun-color-warning)',
                  fontSize: '12px',
                  fontWeight: 600,
                }}
              >
                <AlertTriangle size={14} aria-hidden="true" />
                <span>不可信内容中的注入指令已拦截</span>
              </div>
            ) : null}

            <div style={{ fontSize: '13px', lineHeight: 1.55, whiteSpace: 'pre-line' }}>{msg.content}</div>

            {msg.pendingActionCard ? (
              <div
                data-testid={`assistant-action-card-${msg.pendingActionCard.kind}`}
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--fasrun-radius-md)',
                  border: '1px solid var(--fasrun-color-border)',
                  backgroundColor: 'var(--fasrun-color-surface-elevated)',
                  display: 'grid',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <strong style={{ fontSize: '13px' }}>{msg.pendingActionCard.actionLabel}</strong>
                  <span
                    style={{
                      fontSize: '11px',
                      padding: '2px 6px',
                      borderRadius: 'var(--fasrun-radius-full)',
                      backgroundColor:
                        msg.pendingActionCard.kind === 'draft_proposal'
                          ? 'var(--fasrun-color-warning-bg)'
                          : 'var(--fasrun-color-info-bg)',
                      color:
                        msg.pendingActionCard.kind === 'draft_proposal'
                          ? 'var(--fasrun-color-warning)'
                          : 'var(--fasrun-color-info)',
                      fontWeight: 600,
                    }}
                  >
                    {msg.pendingActionCard.kind === 'draft_proposal' ? '双人确认提议' : '需本人确认'}
                  </span>
                </div>
                <div
                  style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)', display: 'grid', gap: '3px' }}
                >
                  <span>
                    工具：<code>{msg.pendingActionCard.toolName}</code>
                  </span>
                  <span>对象：{msg.pendingActionCard.targetObject}</span>
                  <span>
                    预计费用：Team API $<TabularNumber value={msg.pendingActionCard.estimatedCostUsd.toFixed(4)} />
                  </span>
                </div>

                {msg.pendingActionCard.status === 'pending' ? (
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <Button
                      variant="primary"
                      data-testid="assistant-card-confirm-btn"
                      onClick={() => handleActionDecision(msg.id, 'confirm')}
                    >
                      {msg.pendingActionCard.kind === 'draft_proposal' ? '确认草拟提议' : '确认执行'}
                    </Button>
                    <Button
                      variant="secondary"
                      data-testid="assistant-card-reject-btn"
                      onClick={() => handleActionDecision(msg.id, 'reject')}
                    >
                      取消
                    </Button>
                  </div>
                ) : (
                  <div
                    data-testid="assistant-card-status"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '12px',
                      fontWeight: 600,
                      color:
                        msg.pendingActionCard.status === 'rejected'
                          ? 'var(--fasrun-color-text-muted)'
                          : 'var(--fasrun-color-success)',
                    }}
                  >
                    <CheckCircle2 size={14} aria-hidden="true" />
                    <span>
                      {msg.pendingActionCard.status === 'rejected'
                        ? '已取消操作'
                        : msg.pendingActionCard.status === 'drafted'
                          ? `已生成待确认提议（${msg.pendingActionCard.proposalId ?? 'prp'}），审计标记：${msg.pendingActionCard.auditActorDisplay}`
                          : `已执行，审计标记：${msg.pendingActionCard.auditActorDisplay}`}
                    </span>
                  </div>
                )}
              </div>
            ) : null}

            {msg.sources && msg.sources.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', paddingTop: '2px' }}>
                {msg.sources.map((src) => (
                  <button
                    key={`${msg.id}-${src.url}-${src.label}`}
                    type="button"
                    data-testid="assistant-source-link"
                    onClick={() => {
                      if (src.url.startsWith('/')) {
                        onNavigate?.(src.url);
                      }
                    }}
                    style={{
                      padding: '2px 8px',
                      borderRadius: 'var(--fasrun-radius-full)',
                      border: '1px solid var(--fasrun-color-border)',
                      backgroundColor: 'var(--fasrun-color-surface)',
                      color: 'var(--fasrun-color-info)',
                      fontSize: '11px',
                      cursor: 'pointer',
                    }}
                  >
                    来源：{src.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ))}
      </div>

      <div
        style={{
          padding: '10px 16px 14px',
          borderTop: '1px solid var(--fasrun-color-border)',
          display: 'grid',
          gap: '8px',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {quickPrompts.map((qp) => (
            <button
              key={qp}
              type="button"
              data-testid="assistant-quick-prompt"
              onClick={() => void sendPrompt(qp)}
              style={{
                padding: '4px 8px',
                borderRadius: 'var(--fasrun-radius-full)',
                border: '1px solid var(--fasrun-color-border)',
                backgroundColor: 'var(--fasrun-color-surface-elevated)',
                color: 'var(--fasrun-color-text-secondary)',
                fontSize: '11px',
                cursor: 'pointer',
              }}
            >
              {qp}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', gap: '8px' }}>
          <input
            type="text"
            aria-label="向 Fasrun 助手提问或下达操作请求"
            data-testid="assistant-prompt-input"
            placeholder="询问进展、检索规格，或请求暂停工作 / 草拟策略…"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            style={{
              flex: 1,
              padding: '8px 10px',
              borderRadius: 'var(--fasrun-radius-md)',
              border: '1px solid var(--fasrun-color-border)',
              backgroundColor: 'var(--fasrun-color-surface)',
              color: 'var(--fasrun-color-text-primary)',
              fontSize: '13px',
            }}
          />
          <Button
            type="submit"
            variant="primary"
            data-testid="assistant-send-btn"
            disabled={submitting}
            aria-label="发送助手消息"
          >
            <Send size={14} aria-hidden="true" />
          </Button>
        </form>
      </div>
    </aside>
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
