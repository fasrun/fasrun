// Two-layer status badges: 16 Work Statuses + 6 Execution Statuses (SF-7 T001, D-1, 1.3 状态 & 3.6 界面).
import { FASRUN_TONE_META } from './variants.js';
import type { ReactNode } from 'react';
import {
  Ban,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  GitMerge,
  GitPullRequest,
  Inbox,
  MessageCircleQuestion,
  MinusCircle,
  NeedsHumanIcon,
  PauseCircle,
  ShieldCheck,
  Sparkles,
  UserCheck,
  XCircle,
} from './icons.js';

export const WORK_STATUS_CODES = [
  'received',
  'clarifying',
  'specifying',
  'spec_review',
  'executing',
  'checking',
  'pending_review',
  'pending_acceptance',
  'pending_merge',
  'task_pending',
  'merge_queued',
  'completed',
  'waiting_input',
  'needs_human',
  'paused',
  'cancelled',
  'no_action_needed',
] as const;

export type WorkStatusCode = (typeof WORK_STATUS_CODES)[number];

export const EXECUTION_STATUS_CODES = [
  'queued',
  'running',
  'waiting_input',
  'completed',
  'failed',
  'cancelled',
] as const;

export type ExecutionStatusCode = (typeof EXECUTION_STATUS_CODES)[number];

export type StatusSemanticTone =
  'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'waiting' | 'needs_human' | 'cancelled';

export interface StatusVisualMeta {
  readonly code: string;
  readonly label: string;
  readonly tone: StatusSemanticTone;
  readonly iconName: string;
  readonly primaryActionLabel: string | null;
  readonly allowRetry: boolean;
  readonly description: string;
}

export const WORK_STATUS_META: Readonly<Record<WorkStatusCode, StatusVisualMeta>> = {
  received: {
    code: 'received',
    label: '已接收',
    tone: 'neutral',
    iconName: 'inbox',
    primaryActionLabel: '查看详情',
    allowRetry: false,
    description: '已确认接收，尚未开始',
  },
  clarifying: {
    code: 'clarifying',
    label: '澄清中',
    tone: 'info',
    iconName: 'sparkles',
    primaryActionLabel: '查看澄清',
    allowRetry: false,
    description: '正在理解与分级',
  },
  specifying: {
    code: 'specifying',
    label: '规格中',
    tone: 'info',
    iconName: 'file-text',
    primaryActionLabel: '查看规格',
    allowRetry: false,
    description: '正在形成规格',
  },
  spec_review: {
    code: 'spec_review',
    label: '规格待确认',
    tone: 'warning',
    iconName: 'git-pull-request',
    primaryActionLabel: '在 PR 中评审',
    allowRetry: false,
    description: '等待确认人在规格 PR 中评审',
  },
  executing: {
    code: 'executing',
    label: '执行中',
    tone: 'info',
    iconName: 'loader-2',
    primaryActionLabel: '跟踪执行',
    allowRetry: false,
    description: '任务正在执行',
  },
  checking: {
    code: 'checking',
    label: '检查中',
    tone: 'info',
    iconName: 'shield-check',
    primaryActionLabel: '查看检查',
    allowRetry: false,
    description: '正在运行范围核对、CI 与 AI 评审',
  },
  pending_review: {
    code: 'pending_review',
    label: '待评审',
    tone: 'warning',
    iconName: 'eye',
    primaryActionLabel: '评审代码 PR',
    allowRetry: false,
    description: '等待独立评审人评审代码 PR',
  },
  pending_acceptance: {
    code: 'pending_acceptance',
    label: '待验收',
    tone: 'warning',
    iconName: 'user-check',
    primaryActionLabel: '确认验收',
    allowRetry: false,
    description: '等待需求评审人验收交付结果',
  },
  task_pending: {
    code: 'task_pending',
    label: '任务待续',
    tone: 'warning',
    iconName: 'git-pull-request',
    primaryActionLabel: '继续执行',
    allowRetry: false,
    description: '当前交付已合入，等待选择下一项规格任务',
  },
  merge_queued: {
    code: 'merge_queued',
    label: '合并队列中',
    tone: 'info',
    iconName: 'git-merge',
    primaryActionLabel: '查看合并进度',
    allowRetry: false,
    description: '已批准，等待合并队列自动合入',
  },
  pending_merge: {
    code: 'pending_merge',
    label: '待合并',
    tone: 'warning',
    iconName: 'git-merge',
    primaryActionLabel: '批准合并',
    allowRetry: false,
    description: '等待合并审批人批准合并',
  },
  completed: {
    code: 'completed',
    label: '已完成',
    tone: 'success',
    iconName: 'check-circle-2',
    primaryActionLabel: '查看交付',
    allowRetry: false,
    description: '已合并、已归档并写回',
  },
  waiting_input: {
    code: 'waiting_input',
    label: '等待输入',
    tone: 'waiting',
    iconName: 'message-circle-question',
    primaryActionLabel: '回答提问',
    allowRetry: false,
    description: '等待人回答澄清问题，可出现在任何阶段',
  },
  needs_human: {
    code: 'needs_human',
    label: '需人处理',
    tone: 'needs_human',
    iconName: 'needs-human',
    primaryActionLabel: '人工决策',
    allowRetry: true,
    description: '自动处理已用尽，需要人介入决定',
  },
  paused: {
    code: 'paused',
    label: '已暂停',
    tone: 'warning',
    iconName: 'pause-circle',
    primaryActionLabel: '恢复执行',
    allowRetry: false,
    description: '被人暂停，或因预算上限暂停',
  },
  cancelled: {
    code: 'cancelled',
    label: '已取消',
    tone: 'cancelled',
    iconName: 'ban',
    primaryActionLabel: null,
    allowRetry: false,
    description: '工单关闭或被人取消（不提供重试）',
  },
  no_action_needed: {
    code: 'no_action_needed',
    label: '无需处理',
    tone: 'neutral',
    iconName: 'minus-circle',
    primaryActionLabel: null,
    allowRetry: false,
    description: '核实后无需改动，工作结束且不发消息',
  },
};

export const EXECUTION_STATUS_META: Readonly<Record<ExecutionStatusCode, StatusVisualMeta>> = {
  queued: {
    code: 'queued',
    label: '排队',
    tone: 'neutral',
    iconName: 'clock',
    primaryActionLabel: '查看排队原因',
    allowRetry: false,
    description: '等待执行节点或额度',
  },
  running: {
    code: 'running',
    label: '执行中',
    tone: 'info',
    iconName: 'loader-2',
    primaryActionLabel: '查看实时日志',
    allowRetry: false,
    description: '执行器正在工作',
  },
  waiting_input: {
    code: 'waiting_input',
    label: '等待输入',
    tone: 'waiting',
    iconName: 'message-circle-question',
    primaryActionLabel: '回答提问',
    allowRetry: false,
    description: '执行器提出问题，等待回答',
  },
  completed: {
    code: 'completed',
    label: '已完成',
    tone: 'success',
    iconName: 'check-circle-2',
    primaryActionLabel: '查看产出',
    allowRetry: false,
    description: '本次执行完成',
  },
  failed: {
    code: 'failed',
    label: '失败',
    tone: 'danger',
    iconName: 'x-circle',
    primaryActionLabel: '查看失败并续修',
    allowRetry: true,
    description: '本次执行未通过检查或出错',
  },
  cancelled: {
    code: 'cancelled',
    label: '已取消',
    tone: 'cancelled',
    iconName: 'ban',
    primaryActionLabel: null,
    allowRetry: false,
    description: '本次执行被人或系统取消（不提供重试）',
  },
};

type ToneStyle = { readonly fg: string; readonly bg: string; readonly icon: string };
function statusTone({ text, bg, base }: { text: string; bg: string; base: string }): ToneStyle {
  return { fg: text, bg, icon: base };
}
const TONE_STYLE: Readonly<Record<StatusSemanticTone, ToneStyle>> = {
  neutral: {
    fg: 'var(--fasrun-color-neutral)',
    bg: 'var(--fasrun-color-neutral-bg)',
    icon: 'var(--fasrun-color-text-muted)',
  },
  info: statusTone(FASRUN_TONE_META.primary),
  success: statusTone(FASRUN_TONE_META.success),
  warning: statusTone(FASRUN_TONE_META.warning),
  danger: statusTone(FASRUN_TONE_META.danger),
  waiting: {
    fg: 'var(--fasrun-color-waiting)',
    bg: 'var(--fasrun-color-waiting-bg)',
    icon: FASRUN_TONE_META.discovery.base,
  },
  needs_human: {
    fg: 'var(--fasrun-color-needs-human)',
    bg: 'var(--fasrun-color-needs-human-bg)',
    icon: 'var(--fasrun-palette-orange-fill)',
  },
  cancelled: {
    fg: 'var(--fasrun-color-cancelled)',
    bg: 'var(--fasrun-color-cancelled-bg)',
    icon: 'var(--fasrun-palette-gray-fill)',
  },
};

export function ExecutionSpinner({
  size = 13,
  color,
  inline = false,
  className = '',
}: {
  size?: number;
  color?: string;
  inline?: boolean;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      className={('fr-execution-spinner ' + className).trim()}
      color={color}
      width={size}
      height={size}
      style={{ flex: 'none', verticalAlign: '-0.14em', marginInlineEnd: inline ? 4 : undefined }}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <circle cx="10" cy="10" r="9" opacity=".2" />
      <path d="M10 1a9 9 0 0 1 9 9" strokeLinecap="round" />
    </svg>
  );
}

function renderStatusIcon(iconName: string, color: string): ReactNode {
  const props = { size: 14, style: { color }, 'aria-hidden': true as const };
  switch (iconName) {
    case 'inbox':
      return <Inbox {...props} />;
    case 'sparkles':
      return <Sparkles {...props} />;
    case 'file-text':
      return <FileText {...props} />;
    case 'git-pull-request':
      return <GitPullRequest {...props} />;
    case 'loader-2':
      return <ExecutionSpinner size={14} color={color} />;
    case 'shield-check':
      return <ShieldCheck {...props} />;
    case 'eye':
      return <Eye {...props} />;
    case 'user-check':
      return <UserCheck {...props} />;
    case 'git-merge':
      return <GitMerge {...props} />;
    case 'check-circle-2':
      return <CheckCircle2 {...props} />;
    case 'message-circle-question':
      return <MessageCircleQuestion {...props} />;
    case 'needs-human':
      return <NeedsHumanIcon {...props} />;
    case 'pause-circle':
      return <PauseCircle {...props} />;
    case 'ban':
      return <Ban {...props} />;
    case 'minus-circle':
      return <MinusCircle {...props} />;
    case 'clock':
      return <Clock {...props} />;
    case 'x-circle':
      return <XCircle {...props} />;
    default:
      return <Clock {...props} />;
  }
}

export interface WorkStatusBadgeProps {
  readonly status: WorkStatusCode;
  readonly showPrimaryAction?: boolean;
}

export function WorkStatusBadge({ status, showPrimaryAction = false }: WorkStatusBadgeProps) {
  const meta = WORK_STATUS_META[status];
  const colors = TONE_STYLE[meta.tone];
  return (
    <span
      data-fasrun-status-layer="work"
      data-fasrun-status={status}
      data-fasrun-tone={meta.tone}
      data-fasrun-icon={meta.iconName}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '2px 10px',
        borderRadius: 'var(--fasrun-radius-full)',
        fontSize: '12px',
        fontWeight: 600,
        color: colors.fg,
        backgroundColor: colors.bg,
      }}
    >
      {renderStatusIcon(meta.iconName, colors.icon)}
      <span>{meta.label}</span>
      {showPrimaryAction && meta.primaryActionLabel ? (
        <span data-fasrun-primary-action={meta.primaryActionLabel}>· {meta.primaryActionLabel}</span>
      ) : null}
    </span>
  );
}

export interface ExecutionStatusBadgeProps {
  readonly status: ExecutionStatusCode;
  readonly showPrimaryAction?: boolean;
}

export function ExecutionStatusBadge({ status, showPrimaryAction = false }: ExecutionStatusBadgeProps) {
  const meta = EXECUTION_STATUS_META[status];
  const colors = TONE_STYLE[meta.tone];
  return (
    <span
      data-fasrun-status-layer="execution"
      data-fasrun-status={status}
      data-fasrun-tone={meta.tone}
      data-fasrun-icon={meta.iconName}
      data-fasrun-allow-retry={String(meta.allowRetry)}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '2px 10px',
        borderRadius: 'var(--fasrun-radius-full)',
        fontSize: '12px',
        fontWeight: 600,
        color: colors.fg,
        backgroundColor: colors.bg,
      }}
    >
      {renderStatusIcon(meta.iconName, colors.icon)}
      <span>{meta.label}</span>
      {showPrimaryAction && meta.primaryActionLabel ? (
        <span data-fasrun-primary-action={meta.primaryActionLabel}>· {meta.primaryActionLabel}</span>
      ) : null}
    </span>
  );
}
