import batchCss from './Batch.module.css';
import {
  type DecisionInput,
  canHandle,
  batchOption,
  ApprovalFields,
  approvalData,
  recommended,
  Rework,
  sessionUrl,
} from './SessionGate.js';
import inboxCss from './Inbox.module.css';
import {
  PageHeader,
  Tag as AttributeTag,
  StatusBadge,
  Alert,
  TabBar,
  Radio,
  PullRequestLink,
  Input,
  TicketBadge,
  overflowTooltip,
  useFasrunLocale,
  ArrowDownUp,
  House,
  MessageSquare,
  GitBranch,
  Eye,
  UserCheck,
  CheckCircle2,
  RefreshCw,
  Check,
  ConfirmDialog,
  Drawer,
  Button,
  Textarea,
  Checkbox,
  ChevronDown,
  Clock,
  Search,
  Sparkles,
  X,
} from '@fasrun/ui';
import {
  ProposalDetail,
  ownSecurityProposal,
  proposalKey,
  proposalLabel,
  type GovernanceProposal,
  type DecideGovernanceProposal,
} from './GovernanceInbox.js';
import {
  DecisionEvidence,
  externalLink,
  relatedPr,
  useInboxContext,
  WorkActivity,
  type LoadWorkContext,
} from './DecisionEvidence.js';
import { messages } from './messages.js';
import { useEffect, useRef, useState } from 'react';
import { TODO_CHANNEL_LABELS, type TodoItem, type TodoKind } from '@fasrun/plugin-entry-common';
import type { WorkbenchActions, WorkbenchStateSnapshot, WorkbenchWorkSummary } from './types.js';
import { InboxSplitter } from './InboxSplitter.js';

type TodoWork = Pick<WorkbenchWorkSummary, 'id' | 'key' | 'teamName' | 'repository' | 'triggerMemberName'> & {
  title?: string;
  triggerMemberId?: string | undefined;
  latestExecutionCode?: string | null | undefined;
  latestRun?: { executionCode?: string; attemptNumber: number } | undefined;
  externalTicketKey?: string | null | undefined;
  externalTicketLabel?: string | null | undefined;
  externalTicketProvider?: string | null | undefined;
  externalUrl?: string | null | undefined;
};
type Capacity = { pendingCount: number; maxPendingDecisions: number; pausedByLimit: boolean };
type Conflict = Pick<TodoItem, 'resolvedByName' | 'resolvedChannel'>;
type Receipt = { channel: string; synced: boolean };
type Outcome = { conflict?: Conflict; syncResults?: readonly Receipt[]; resolvedTodos?: readonly TodoItem[] };
interface InboxObservation {
  teamId?: string;
  id: string;
  code: string;
  title: string;
  source: string;
  repo: string;
  ruleName: string;
  summary: string;
  confidence: string;
  estimatedCost: string;
}
import { BudgetDecision, type InboxRelease } from './BudgetDecision.js';
export interface TodoInboxPageProps {
  teamFilter?: React.ReactNode;
  releases?: readonly InboxRelease[];
  initialRelease?: string | null;
  onRelease?: (id: string, decision: 'approved' | 'rejected', reason: string) => Promise<void>;
  readonly governanceForTeam?: (teamId: string) => { onOpenMergeRules?: () => void; onOpenProactiveRules?: () => void };
  readonly onOpenMergeRules?: (() => void) | undefined;
  readonly proposalTarget?: string | null;
  readonly governanceProposals?: readonly GovernanceProposal[];
  readonly actorName?: string;
  readonly onDecideGovernanceProposal?: DecideGovernanceProposal;
  readonly proactiveObservations?: readonly InboxObservation[];
  readonly onConvertObservation?: (id: string) => void;
  readonly onIgnoreObservation?: (id: string) => void;
  readonly onOpenProactiveRules?: () => void;
  readonly observationBusy?: boolean;
  readonly todoTarget?: string | null;
  readonly onDirtyChange?: (dirty: boolean) => void;
  readonly state: Pick<WorkbenchStateSnapshot, 'orgName' | 'teamName' | 'todos'> & { works: readonly TodoWork[] };
  readonly actions: {
    resolveTodo: (input: Parameters<WorkbenchActions['resolveTodo']>[0]) => void | Promise<Outcome | void>;
  };
  readonly teamPendingCapacity?: Capacity | undefined;
  readonly loadWorkContext?: LoadWorkContext | undefined;
  readonly memberId?: string;
  readonly canDecide?: boolean;
  readonly renderContext?: (id: string) => React.ReactNode;
  readonly onNotifications?: () => void;
  readonly onReload?: () => void;
  readonly getExecution?: ((id: string) => string | undefined) | undefined;
  readonly onNavigate?: (path: string) => void;
  readonly onOpenWork?: ((id: string, tab?: 'executions' | 'review' | 'spec') => void) | undefined;
}

const sorts = { urgency: '按紧急', updated: '按最新', wait: '等待最久' } as const;
const soonWindow = 3 * 60 * 60 * 1000;
const week = 7 * 24 * 60 * 60 * 1000;

function resolvedTime(todo: TodoItem) {
  return Date.parse(todo.resolvedAt ?? todo.updatedAt);
}
function historyTime(todo: TodoItem, now: number) {
  const time = resolvedTime(todo);
  if (now - time < 60000) return '刚刚';
  const date = new Date(time);
  const two = (n: number) => String(n).padStart(2, '0');
  return (
    two(date.getMonth() + 1) + '-' + two(date.getDate()) + ' ' + two(date.getHours()) + ':' + two(date.getMinutes())
  );
}
const labels: Record<TodoKind, string> = {
  needs_human: '需人处理',
  waiting_input: '等待输入',
  code_review: '待评审',
  spec_review: '待评审',
  plugin_review: '待评审',
  acceptance: '待验收',
  merge_approval: '合并审批',
  release_approval: '发布审批',
  policy_confirm: '策略确认',
  ci_release: 'CI 放行',
  work_transfer: '工作转交',
};
const reviewPhrases = ['同意按推荐执行，请留意监控', '已同步相关方知悉', '优先保障稳定性，合入后回归观察 15 分钟'];
type Draft = { option?: string; note?: string; fields?: Record<string, string> };
function isWorkflowApproval(item: TodoItem) {
  return item.gateId?.startsWith('workflow-wait:');
}
function deadline(todo: TodoItem) {
  return todo.deadlineAt ? Date.parse(todo.deadlineAt) : Infinity;
}
function duration(ms: number, precise = false) {
  const minutes = Math.max(1, Math.floor(ms / 60000));
  if (minutes >= 1440) return Math.floor(minutes / 1440) + ' 天';
  if (minutes >= 60)
    return Math.floor(minutes / 60) + ' 小时' + (precise && minutes % 60 ? ' ' + (minutes % 60) + ' 分' : '');
  return minutes + ' 分钟';
}
function elapsed(todo: TodoItem, now: number) {
  const ms = now - Date.parse(todo.createdAt);
  return ms < 60000 ? '刚刚' : duration(ms) + '前';
}
function Timing({ todo, now, brief = false }: { todo: TodoItem; now: number; brief?: boolean }) {
  const remaining = deadline(todo) - now;
  const overdue = remaining <= 0;
  const soon = remaining <= soonWindow;
  return (
    <span className={'sla-pill' + (overdue ? ' overdue' : soon ? ' soon' : '')}>
      {(!brief || soon) && <Clock size={12} />}
      {!brief && todo.remindedAt && '已提醒 · '}
      {overdue
        ? '已超时' + (brief ? '' : ' ' + duration(-remaining, true))
        : Number.isFinite(remaining)
          ? (brief ? '剩 ' : '剩余 ') + duration(remaining, true)
          : '等待 ' + duration(now - Date.parse(todo.createdAt))}
      {!brief && todo.escalationLevel > 0 && ' · L' + todo.escalationLevel + ' 升级待办'}
    </span>
  );
}
function Tag({ kind }: { kind: TodoKind }) {
  const Icon =
    kind === 'needs_human'
      ? UserCheck
      : kind === 'waiting_input'
        ? MessageSquare
        : kind === 'acceptance'
          ? CheckCircle2
          : Eye;
  return (
    <span className="ib-tag" data-kind={kind}>
      <Icon size={12} />
      {labels[kind]}
    </span>
  );
}
function SyncReceipts({ items }: { items: readonly Receipt[] }) {
  return (
    <>
      {items.map((r, i) => (
        <strong key={i} className={r.synced ? 'ev-ok' : 'ib-danger'}>
          {r.channel === 'github' ? 'GitHub' : r.channel === 'feishu' ? '飞书' : '其他渠道'}{' '}
          {r.synced ? '已同步' : '同步失败'}
        </strong>
      ))}
    </>
  );
}
function CapacityBar({ capacity }: { capacity: Capacity }) {
  const { pendingCount, maxPendingDecisions, pausedByLimit } = capacity;
  const ratio = maxPendingDecisions > 0 ? pendingCount / maxPendingDecisions : 0;
  const full = pausedByLimit || ratio >= 1;
  return (
    <div className="ib-capacity" data-level={full ? 'full' : ratio >= 0.8 ? 'warning' : 'normal'}>
      <div className="ib-line">
        <strong>
          团队待决定 {pendingCount} / {maxPendingDecisions}
        </strong>
        {ratio >= 0.8 && !full && <span>接近上限</span>}
      </div>
      <div role="progressbar" aria-label="团队待决定水位" aria-valuenow={Math.min(100, Math.round(ratio * 100))}>
        <div style={{ width: Math.min(100, ratio * 100) + '%' }} />
      </div>
      {full && <strong>已暂停定时与主动规则派单，人工发起不受限</strong>}
    </div>
  );
}
// An om_ message ID alone cannot address a chat. Only use a supplied chat ID or a validated Feishu link.
function feishuChatLink(value?: string) {
  if (!value) return;
  if (/^oc_[a-zA-Z0-9_-]+$/.test(value))
    return 'https://applink.feishu.cn/client/chat/open?openChatId=' + encodeURIComponent(value);
  const safe = externalLink(value);
  if (!safe || !/^https:\/\/(?:[\w-]+\.)*feishu\.cn\//i.test(safe)) return;
  if (safe === 'https://applink.feishu.cn/client/chat/open') {
    const chatId = new URL(value).searchParams.get('openChatId');
    return chatId && /^oc_[a-zA-Z0-9_-]+$/.test(chatId)
      ? safe + '?openChatId=' + encodeURIComponent(chatId)
      : undefined;
  }
  if (!value.includes('?')) return safe;
}
function sourceName(t: TodoItem, w?: TodoWork) {
  if (t.kind === 'waiting_input' && w?.latestRun) return '执行 #' + w.latestRun.attemptNumber + ' 提问';
  return t.title.includes(' · ') ? t.title.split(' · ')[0] : t.title && t.title !== w?.title ? t.title : labels[t.kind];
}
export function TodoInboxPage({
  teamFilter,
  releases,
  initialRelease,
  onRelease,
  governanceForTeam,
  onOpenMergeRules: defaultMergeRules,
  proposalTarget,
  governanceProposals = [],
  actorName,
  onDecideGovernanceProposal,
  proactiveObservations = [],
  onConvertObservation,
  onIgnoreObservation,
  onOpenProactiveRules: defaultProactiveRules,
  observationBusy,
  todoTarget,
  state,
  actions,
  teamPendingCapacity,
  loadWorkContext,
  memberId,
  canDecide,
  getExecution,
  renderContext,
  onNotifications,
  onReload,
  onDirtyChange,
  onNavigate,
  onOpenWork,
}: TodoInboxPageProps) {
  const msg = messages(useFasrunLocale());
  const [historyOpen, setHistoryOpen] = useState(true);
  const [olderOpen, setOlderOpen] = useState(false);
  const [historyId, setHistoryId] = useState('');
  const [filter, setFilter] = useState('全部');
  const [observationId, selectObservation] = useState('');
  const discovering = filter === '主动发现';
  const governing = filter === '治理提议';
  const budgeting = filter === '超预算放行' && releases !== undefined;
  const separate = governing || discovering || budgeting;
  const [proposalId, selectProposal] = useState('');
  useEffect(() => {
    if ((discovering && !proactiveObservations.length) || (governing && !governanceProposals.length)) {
      setQuery('');
      setFilter('全部');
      setDetail(false);
    }
  }, [discovering, proactiveObservations.length, governing, governanceProposals.length]);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<keyof typeof sorts>('urgency');

  const targetId = todoTarget === undefined ? new URLSearchParams(window.location.search).get('todo') : todoTarget;
  const [current, setCurrent] = useState(targetId ?? '');
  const [detail, setDetail] = useState(!!current);
  const hasProposal = !!proposalTarget && governanceProposals.some((p) => proposalKey(p) === proposalTarget);
  useEffect(() => {
    if (proposalTarget && hasProposal) {
      setFilter('治理提议');
      setQuery('');
      selectProposal(proposalTarget);
      setDetail(true);
    }
  }, [proposalTarget, hasProposal]);
  const [releaseId, chooseRelease] = useState('');
  const hasReleases = !!releases;
  useEffect(() => {
    if (initialRelease != null && hasReleases) {
      setFilter('超预算放行');
      chooseRelease(initialRelease);
      setDetail(true);
    }
  }, [initialRelease, hasReleases]);
  const approvals = (releases ?? []).filter((b) =>
    [b.teamName, b.workKey, b.workTitle, b.triggerName, b.requestedByName]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const approval = (releaseId ? approvals.find((b) => b.id === releaseId) : undefined) ?? approvals[0];
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [conflict, setConflict] = useState<TodoItem>();
  const [receipts, setReceipts] = useState<Record<string, readonly Receipt[]>>({});
  const [lastReceipt, setLastReceipt] = useState<{ label: string; items: readonly Receipt[] }>();
  const [busy, setBusy] = useState(false);
  const [context, setContext] = useState(false);
  const [confirm, setConfirm] = useState<{ id: string; action: 'submit' | 'replace' }>();
  const search = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const lastPosition = useRef(0);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const hasDraft = Object.entries(drafts).some(
    ([id, d]) =>
      (d.option || d.note?.trim() || Object.values(d.fields ?? {}).some(Boolean)) &&
      state.todos.some((t) => t.id === id && t.status === 'pending'),
  );
  useEffect(() => {
    onDirtyChange?.(hasDraft);
    return () => onDirtyChange?.(false);
  }, [hasDraft, onDirtyChange]);
  const [feedback, setFeedback] = useState('');
  const [now, setNow] = useState(Date.now);
  const list = useRef<HTMLDivElement>(null);
  const submitted = useRef(new Set<string>());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(''), 4000);
    return () => clearTimeout(timer);
  }, [feedback]);
  const urgent = (t: TodoItem) => t.escalationLevel > 0 || deadline(t) <= now;
  const todos = state.todos.filter(
    (t) => t.status !== 'pending' || (!receipts[t.id] && (!releases || t.kind !== 'release_approval')),
  );
  const pending = todos.filter((t) => t.status === 'pending');
  const filtered = urgentOnly || filter !== '全部' || Boolean(query.trim());
  const cleared = pending.length === 0 && !filtered;
  const types = [
    ...new Set([
      '全部',
      ...(releases ? ['超预算放行'] : []),
      ...(proactiveObservations.length ? ['主动发现'] : []),
      ...(governanceProposals.length ? ['治理提议'] : []),
      '待评审',
      '待验收',
      '等待输入',
      '需人处理',
      ...pending.map((t) => labels[t.kind]),
    ]),
  ];
  const works = new Map(state.works.map((w) => [w.id, w]));
  const inExecutor = (item: TodoItem) =>
    !!onOpenWork &&
    item.status === 'pending' &&
    (item.kind === 'waiting_input' || item.kind === 'needs_human') &&
    !item.gateId?.startsWith('intake:') &&
    !!(works.get(item.workId)?.latestRun || item.executionCode || item.gateId?.startsWith('waiting_input:'));

  const keyword = query
    .trim()
    .toLowerCase()
    .replace(/^run-(?=\d)/, 'exe-');
  const discoveries = discovering
    ? proactiveObservations.filter((o) =>
        [o.code, o.title, o.source, o.repo, o.ruleName].some((value) => value.toLowerCase().includes(keyword)),
      )
    : [];
  const proposals = governing
    ? governanceProposals.filter((item) =>
        [item.code, item.title, item.scopeLabel, item.proposedBy, proposalLabel(item)].some((v) =>
          v.toLowerCase().includes(keyword),
        ),
      )
    : [];
  const proposal = proposals.find((item) => proposalKey(item) === proposalId) ?? proposals[0];
  const selected = discoveries.find((o) => o.id === observationId) ?? discoveries[0];
  const matches = todos.filter((t) => {
    if (filter !== '全部' && labels[t.kind] !== filter) return false;
    const work = works.get(t.workId);
    return (
      !keyword ||
      [
        t.title,
        t.workId,
        t.workKey,
        t.executionCode,
        t.todoCode,
        t.externalTicketKey,
        t.externalTicketLabel,
        work?.externalTicketKey,
        work?.externalTicketLabel,
        t.decisionCard.blockingReason,
        work?.key,
        work?.latestExecutionCode,
        work?.latestRun?.executionCode,
        work?.title,
        t.repository,
        work?.repository,
        work?.teamName,
      ].some((s) => s?.toLowerCase().includes(keyword))
    );
  });
  const history = matches.filter((t) => t.status !== 'pending').sort((a, b) => resolvedTime(b) - resolvedTime(a));
  const recent = history.filter((t) => resolvedTime(t) >= now - week);
  const visibleHistory = olderOpen ? history : recent;
  const historyIndex = historyOpen ? visibleHistory.findIndex((t) => t.id === historyId) : -1;
  const isPending = historyIndex < 0 && !conflict;
  const urgentCount = pending.filter(urgent).length;
  const visible = matches
    .filter((t) => t.status === 'pending' && (!urgentOnly || urgent(t)))
    .sort((a, b) => {
      if (sort === 'wait') return Date.parse(a.createdAt) - Date.parse(b.createdAt);
      if (sort === 'urgency') {
        const diff = b.escalationLevel - a.escalationLevel || deadline(a) - deadline(b);
        if (diff) return diff;
      }
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    });
  function resetSelection() {
    selectObservation('');
    selectProposal('');
    setConflict(undefined);
    setHistoryId('');
    setCurrent('');
    lastPosition.current = 0;
  }
  const isExperimentReview = (item: TodoItem) =>
    item.kind === 'code_review' && item.gateId?.startsWith('experiment-review:');
  function allowed(todo: TodoItem) {
    return !!canDecide && canHandle(todo, memberId);
  }
  async function submit(todo: TodoItem, option: string | undefined, note: string) {
    if (
      isExperimentReview(todo) &&
      (!todo.decisionCard.options.some((o) => o.id === option) ||
        (option !== 'reviewed' && (option !== 'reject' || !note.trim())))
    )
      return;
    if (!allowed(todo) || busy || blocked(option) || submitted.current.has(todo.id) || (!option && !note)) return;
    const formData = isWorkflowApproval(todo) ? approvalData(todo, drafts[todo.id]?.fields) : undefined;
    if (formData === null) return;
    const input = {
      ...(formData ? { formData } : {}),
      todoId: todo.id,
      ...(option ? { selectedOptionId: option } : {}),
      ...(note ? { freeTextAnswer: note } : {}),
      ...(todo.decisionCard.options.some((o) => o.id === option && o.danger) ? { confirmedRisk: true } : {}),
      adoptedRecommendation: !!option && option === recommended(todo)?.id,
    };
    await commit(todo, input);
  }
  async function commit(todo: TodoItem, input: DecisionInput) {
    if (!allowed(todo) || busy || submitted.current.has(todo.id)) return;
    submitted.current.add(todo.id);
    setBusy(true);
    setFeedback('');
    setLastReceipt(undefined);
    try {
      const result = await actions.resolveTodo(input);
      const ids = new Set([todo.id, ...(result?.resolvedTodos ?? []).map((t) => t.id)]);
      const items = result?.syncResults ?? [];
      setReceipts((previous) => ({ ...previous, ...Object.fromEntries([...ids].map((id) => [id, items])) }));
      setDrafts((prev) => {
        const next = { ...prev };
        for (const id of ids) delete next[id];
        return next;
      });
      if (result?.conflict) {
        setConflict({ ...todo, ...result.conflict, status: 'completed' });
        return;
      }
      if (items.length) setLastReceipt({ label: todo.todoCode ?? todo.workKey ?? todo.title, items });
      else
        setFeedback('已提交「' + todo.title + '」' + (todo.externalCardRefs?.length ? '，暂无外部渠道同步回执' : ''));
      const next = [...visible.slice(index + 1), ...visible.slice(0, index)].find((t) => !ids.has(t.id));
      setCurrent(next?.id ?? '');
      lastPosition.current = 0;
    } catch {
      submitted.current.delete(todo.id);
      setFeedback('提交失败，草稿已保留，请稍后重试。');
    } finally {
      setBusy(false);
    }
  }

  const position = visible.findIndex((t) => t.id === current);
  const pendingIndex = position >= 0 ? position : Math.max(0, Math.min(visible.length - 1, lastPosition.current));
  const index = isPending ? pendingIndex : historyIndex;
  const activeList = isPending ? visible : visibleHistory;
  const todo = separate ? undefined : (conflict ?? activeList[index]);
  const { data: evidence, notice } = useInboxContext(
    todo && isWorkflowApproval(todo) ? undefined : todo,
    loadWorkContext,
  );
  const work = todo && works.get(todo.workId);
  const teamId = todo?.teamId ?? selected?.teamId;
  const links = teamId && governanceForTeam?.(teamId);
  const onOpenMergeRules = links ? links.onOpenMergeRules : defaultMergeRules;
  const onOpenProactiveRules = links ? links.onOpenProactiveRules : defaultProactiveRules;
  const workTitle = work?.title || todo?.title;
  const routeToChat =
    todo &&
    (inExecutor(todo) ||
      (['waiting_input', 'needs_human'].includes(todo.kind) &&
        !todo.gateId?.startsWith('intake:') &&
        !!evidence?.runs?.length));
  const ticket = todo?.externalCardRefs?.find((ref) => ref.channel === 'github');
  const chat = todo?.externalCardRefs?.find((ref) => ref.channel === 'feishu');
  const feishuUrl = feishuChatLink(chat?.externalObjectId);
  const pr = todo && relatedPr(todo, evidence);
  const issueLink =
    ticket?.issueNumber && ticket.repo && /^[\w.-]+\/[\w.-]+$/.test(ticket.repo)
      ? 'https://github.com/' + ticket.repo + '/issues/' + ticket.issueNumber
      : undefined;
  const ticketLink = issueLink ?? externalLink(todo?.externalUrl ?? work?.externalUrl);
  const ticketKey = ticket?.externalObjectId?.match(/^[A-Z][A-Z0-9_]*-\d+$/i)?.[0];
  const issueNumber = ticket?.issueNumber ?? ticketLink?.match(/\/issues\/(\d+)(?:[/?#]|$)/)?.[1];
  const ticketLabel = ticketKey ? '工单 ' + ticketKey : issueNumber ? '工单 #' + issueNumber : '工单';
  const channels = ['工作台', ...(chat ? ['飞书'] : []), ...(ticket ? ['GitHub'] : [])];
  const selfMerge =
    todo?.kind === 'merge_approval' && !!memberId && (todo.triggerMemberId ?? work?.triggerMemberId) === memberId;
  const blocked = (id?: string) => {
    const option = todo?.decisionCard.options.find((o) => o.id === id);
    return !!(
      selfMerge &&
      option &&
      (['approve', 'merge', 'approve_merge', 'adopt_recommendation'].includes(option.value) ||
        option.id === 'approve' ||
        /批准合并|确认合并/.test(option.label))
    );
  };
  const assignees =
    todo?.assigneeNames?.join('、') || (memberId && todo?.assigneeMemberIds.includes(memberId) ? '你' : '指定处理人');
  const leads = todo?.escalatedToNames?.join('、');
  const draft = todo ? (drafts[todo.id] ?? {}) : {};
  const choice = todo?.decisionCard.options.find((o) => o.id === draft.option);
  const rec = todo && recommended(todo);
  const note = choice?.requireNote || todo?.decisionCard.allowFreeTextAnswer ? (draft.note?.trim() ?? '') : '';
  const update = (patch: Draft) => {
    if (todo) setDrafts((prev) => ({ ...prev, [todo.id]: { ...prev[todo.id], ...patch } }));
  };
  function adopt() {
    if (rec && !blocked(rec.id)) update({ option: rec.id, ...(rec.defaultNote ? { note: rec.defaultNote } : {}) });
  }
  const canSubmit =
    todo &&
    allowed(todo) &&
    !busy &&
    !blocked(choice?.id) &&
    (choice ? !choice.requireNote || !!note : !!note && todo.decisionCard.allowFreeTextAnswer);
  function recommend() {
    if (!todo || !allowed(todo) || !rec || blocked(rec.id) || busy) return;
    if ((choice && choice !== rec) || (draft.note && rec.defaultNote && draft.note !== rec.defaultNote))
      setConfirm({ id: todo.id, action: 'replace' });
    else adopt();
  }
  function viewHistory(n: number) {
    const record = visibleHistory[n];
    if (!record || busy) return;
    setConflict(undefined);
    setDetail(true);
    setHistoryOpen(true);
    setHistoryId(record.id);
    const item = list.current?.querySelectorAll<HTMLButtonElement>('.ib-history-row')[n];
    item?.focus({ preventScroll: true });
    item?.scrollIntoView?.({ block: 'nearest' });
  }
  const choose = (n: number) => {
    if (!isPending) return viewHistory(n);
    choosePending(n);
  };
  function choosePending(n: number) {
    const t = visible[n];
    if (!t || busy) return;
    setConflict(undefined);
    setDetail(true);
    setHistoryId('');
    lastPosition.current = n;
    setCurrent(t.id);
    const item = list.current?.querySelectorAll<HTMLButtonElement>('.ib-row')[n];
    item?.focus({ preventScroll: true });
    item?.scrollIntoView?.({ block: 'nearest' });
  }
  useEffect(() => {
    if (!isPending) return;
    if (todo && todo.id !== current) setCurrent(todo.id);
    lastPosition.current = index;
  }, [todo, current, index, isPending]);
  const target = todos.find((item) => item.id === targetId);
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!target) {
      opened.current = null;
      return;
    }
    if (opened.current === target.id) return;
    opened.current = target.id;
    setQuery('');
    setFilter('全部');
    setUrgentOnly(false);
    setConflict(undefined);
    setConfirm(undefined);
    setContext(false);
    setCurrent(target.id);
    setDetail(true);
    setHistoryOpen(true);
    if (target.status !== 'pending') setOlderOpen(true);
    setHistoryId(target.status === 'pending' ? '' : target.id);
  }, [target]);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (separate && (e.key !== '/' || e.metaKey || e.ctrlKey)) return;
      if (e.defaultPrevented || e.isComposing || e.altKey || document.querySelector('[role=dialog],[role=listbox]'))
        return;
      const narrow = window.matchMedia('(max-width:1023px)').matches;
      if (e.metaKey || e.ctrlKey) {
        if (document.activeElement?.closest('[data-rework]')) return;
        if (
          (!narrow || detail) &&
          !e.repeat &&
          e.key === 'Enter' &&
          document.activeElement !== search.current &&
          submitRef.current &&
          !submitRef.current.disabled
        ) {
          e.preventDefault();
          submitRef.current.click();
        }
        return;
      }
      if (
        document.activeElement?.closest(
          'input:not([type=radio]),textarea,select,[contenteditable=true],[role=separator]',
        )
      )
        return;
      const key = e.key.toLowerCase();
      if (key === '/') {
        if (narrow && detail) {
          setDetail(false);
          requestAnimationFrame(() => search.current?.focus());
          e.preventDefault();
          return;
        }
        e.preventDefault();
        search.current?.focus();
        return;
      }
      if (conflict || busy) return;
      if (todo && !isExperimentReview(todo) && !isWorkflowApproval(todo) && allowed(todo) && (!narrow || detail)) {
        if (key === 'r') {
          e.preventDefault();
          recommend();
          return;
        }
        const n = /^[1-4]$/.test(key) ? Number(key) - 1 : 'abcd'.indexOf(key);
        const option = todo.decisionCard.options[n];
        if (option) {
          e.preventDefault();
          if (!blocked(option.id)) update({ option: option.id });
          return;
        }
      }
      const delta = ['j', 'arrowdown'].includes(key) ? 1 : ['k', 'arrowup'].includes(key) ? -1 : 0;
      if (delta) {
        e.preventDefault();
        choose(index + delta);
      }
    }
    document.addEventListener('keydown', keys);
    return () => document.removeEventListener('keydown', keys);
  });
  const [batch, toggleBatch] = useState(false);
  const [selection, pickBatch] = useState<string[]>([]);
  const [confirmBatch, askBatch] = useState(false);
  const [results, report] = useState<string[]>([]);
  const chosen = visible.filter(
    (t) => selection.includes(t.id) && allowed(t) && batchOption(t, memberId) && !submitted.current.has(t.id),
  );
  const adopting = useRef(false);
  async function adoptAll() {
    if (busy || adopting.current) return;
    adopting.current = true;
    askBatch(false);
    setBusy(true);
    report([]);
    const retry: string[] = [];
    try {
      for (const item of chosen) {
        const option = batchOption(item, memberId);
        if (!option || submitted.current.has(item.id)) {
          report((prev) => [...prev, item.title + ' · 已随关联待办处理']);
          continue;
        }
        submitted.current.add(item.id);
        let receipt = '已采纳';
        try {
          const result = await actions.resolveTodo({
            todoId: item.id,
            selectedOptionId: option.id,
            decision: 'adopt_recommendation',
            adoptedRecommendation: true,
          });
          if (result?.conflict) receipt = '冲突 · 已由其他成员处理';
          const ids = [item.id, ...(result?.resolvedTodos ?? []).map((sibling) => sibling.id)];
          for (const id of ids) submitted.current.add(id);
          setReceipts((prev) => ({ ...prev, ...Object.fromEntries(ids.map((id) => [id, result?.syncResults ?? []])) }));
          setDrafts((prev) => {
            const next = { ...prev };
            for (const id of ids) delete next[id];
            return next;
          });
        } catch {
          submitted.current.delete(item.id);
          receipt = '提交失败，可重试';
          retry.push(item.id);
        }
        report((prev) => [...prev, item.title + ' · ' + receipt]);
      }
      pickBatch(retry);
      toggleBatch(!!retry.length);
    } finally {
      adopting.current = false;
      setBusy(false);
    }
  }
  const queue = (
    <div ref={list} className="ib-list">
      <div className="ib-pending">
        {visible.length > 0 && (
          <div className="ib-line ib-muted">
            <span>需要你行动</span>
            {canDecide && (
              <Button
                size="xs"
                disabled={busy}
                aria-pressed={batch}
                onClick={() => {
                  toggleBatch(!batch);
                  pickBatch([]);
                  report([]);
                }}
              >
                {batch ? '退出多选' : '多选'}
              </Button>
            )}
            <span>{visible.length} 项</span>
          </div>
        )}
        {batch && (
          <Button disabled={busy || !chosen.length} onClick={() => askBatch(true)}>
            批量采纳推荐（{chosen.length}）
          </Button>
        )}
        {confirmBatch && (
          <ConfirmDialog
            closeDisabled={busy}
            title="确认批量采纳推荐？"
            onClose={() => askBatch(false)}
            onConfirm={() => void adoptAll()}
          >
            {chosen.map((t) => (
              <p key={t.id}>
                {t.title} · {batchOption(t, memberId)?.label}
              </p>
            ))}
          </ConfirmDialog>
        )}
        {!!results.length && (
          <div className={batchCss['results']} role="status">
            {results.map((r, i) => (
              <div key={i}>{r}</div>
            ))}
          </div>
        )}
        {visible.map((t, n) => {
          const w = works.get(t.workId);
          const row = (
            <Button
              variant="rimless"
              embedded
              className="ib-row"
              data-kind={t.kind}
              data-testid={'todo-row-' + t.id}
              key={t.id}
              aria-pressed={todo?.id === t.id}
              onClick={() => choosePending(n)}
            >
              <span className="ib-line">
                <span className="ib-clip">
                  <i data-alert={urgent(t)} data-soon={deadline(t) - now <= soonWindow} />{' '}
                  <b title={t.workId}>{[t.workKey ?? w?.key, t.todoCode].filter(Boolean).join(' · ')}</b>{' '}
                  <TicketBadge ticket={w?.externalTicketKey ? w : t} />
                </span>
                <span>{elapsed(t, now)}</span>
              </span>
              <strong className="ib-clip" data-testid={todo?.id === t.id ? undefined : 'todo-card-' + t.id}>
                {w?.title || t.title}
              </strong>
              <span className="ib-clip">{t.decisionCard.blockingReason}</span>
              <span className="ib-line">
                <Tag kind={t.kind} />
                {t.escalationLevel > 0 && <span className="ib-redline">L{t.escalationLevel} 升级</span>}
                {(drafts[t.id]?.option || drafts[t.id]?.note) && <small className="ib-draft">草稿</small>}
                <Timing todo={t} now={now} brief />
              </span>
            </Button>
          );
          return (
            <div key={t.id} className={batchCss['card']}>
              {batch ? (
                <div className={batchCss['row']}>
                  <Checkbox
                    aria-label={'选择 ' + t.title}
                    disabled={busy || !allowed(t) || !batchOption(t, memberId) || submitted.current.has(t.id)}
                    checked={chosen.includes(t)}
                    onChange={(e) =>
                      pickBatch(e.target.checked ? [...selection, t.id] : selection.filter((id) => id !== t.id))
                    }
                  />
                  {row}
                </div>
              ) : (
                row
              )}
              <div className={batchCss['meta']}>
                {urgent(t) && (
                  <StatusBadge tone="danger" dot>
                    紧急
                  </StatusBadge>
                )}
                {w?.teamName && <AttributeTag>{w.teamName}</AttributeTag>}
                {(t.repository || w?.repository) && (
                  <AttributeTag>{(t.repository || w?.repository)?.split('/').at(-1) ?? ''}</AttributeTag>
                )}
                {onNavigate && t.workId && !t.gateId?.startsWith('workflow-wait:') && (
                  <Button size="xs" variant="link" onClick={() => onNavigate(sessionUrl(t))}>
                    进入工作会话
                  </Button>
                )}
              </div>
            </div>
          );
        })}
        {!visible.length && (
          <p role="status" className="ib-empty-list">
            {cleared ? '全部需要你行动的事项已处理完' : '当前筛选条件下没有待处理事项'}
          </p>
        )}
      </div>
      <InboxSplitter orientation="horizontal" />
      <div className="ib-history">
        <Button
          variant="rimless"
          embedded
          type="button"
          className="ib-history-toggle"
          aria-expanded={historyOpen}
          onClick={() => {
            setHistoryOpen(!historyOpen);
            setHistoryId('');
          }}
        >
          <span>
            <ChevronDown size={13} />
            已处理（最近 7 天）<b>{recent.length}</b>
          </span>
          <small>系统自动完成</small>
        </Button>
        {historyOpen && (
          <>
            {visibleHistory.map((record, n) => {
              const invalid = record.status === 'invalidated';
              const key = record.workKey ?? works.get(record.workId)?.key ?? '—';
              const who = memberId && record.resolvedBy === memberId ? '你' : (record.resolvedByName ?? '协作成员');
              const channel =
                record.resolvedChannel === 'workbench'
                  ? '收件箱'
                  : record.resolvedChannel && TODO_CHANNEL_LABELS[record.resolvedChannel];
              const summary = invalid
                ? key + ' ' + labels[record.kind] + ' · 待办失效'
                : key +
                  ' ' +
                  labels[record.kind] +
                  ' · 已由 ' +
                  who +
                  (channel ? ' 在 ' + channel + ' 中' : '') +
                  '处理';
              return (
                <Button
                  variant="rimless"
                  embedded
                  type="button"
                  key={record.id}
                  className="ib-history-row"
                  aria-pressed={historyIndex === n}
                  onClick={() => viewHistory(n)}
                >
                  {invalid ? <X size={13} /> : <Check size={13} />}
                  <span className="ib-clip" title={summary}>
                    {summary}
                  </span>
                  <time dateTime={record.resolvedAt ?? record.updatedAt}>{historyTime(record, now)}</time>
                </Button>
              );
            })}
            {history.length > recent.length && (
              <Button
                variant="rimless"
                embedded
                type="button"
                className="ib-older"
                aria-expanded={olderOpen}
                onClick={() => {
                  if (historyIndex >= recent.length) setHistoryId('');
                  setOlderOpen(!olderOpen);
                }}
              >
                {olderOpen ? '收起更早记录' : '查看更早记录'}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
  return (
    <div className={['todo-inbox', inboxCss['page']].join(' ')} data-detail={detail} data-testid="page-todo-inbox">
      <aside aria-label="收件箱">
        <div className="ib-tools">
          {teamFilter}
          <div className="ib-line">
            <label className="ib-search field-frame field-search">
              <Search size={14} />
              <Input
                variant="embedded"
                ref={search}
                type="search"
                aria-label={governing ? '搜索治理提议' : discovering ? '搜索主动发现' : '搜索待办'}
                placeholder={governing ? '搜索编号、标题或提出人…' : '搜索编号、标题或仓库…'}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  resetSelection();
                }}
              />
              {query ? (
                <Button
                  variant="rimless"
                  embedded
                  aria-label="清除搜索"
                  onClick={() => {
                    setQuery('');
                    resetSelection();
                  }}
                >
                  <X size={12} />
                </Button>
              ) : (
                <kbd>/</kbd>
              )}
            </label>
            {!separate && (
              <Button
                variant="rimless"
                embedded
                className="ib-sort"
                type="button"
                aria-label={'待办排序，' + sorts[sort]}
                onClick={() => setSort(sort === 'urgency' ? 'updated' : sort === 'updated' ? 'wait' : 'urgency')}
              >
                <ArrowDownUp size={12} />
                {sorts[sort]}
              </Button>
            )}
          </div>
          <TabBar label="待办类型" className="ib-filters" variant="page" selectionMode="toggle">
            {types.map((type) => (
              <TabBar.Item
                key={type}
                selected={type === filter}
                onClick={() => {
                  if (
                    type !== filter &&
                    (type === '超预算放行' || separate || type === '主动发现' || type === '治理提议')
                  )
                    setQuery('');
                  setFilter(type);
                  resetSelection();
                }}
              >
                <span>{type}</span>{' '}
                <small>
                  {type === '超预算放行'
                    ? releases?.length
                    : type === '治理提议'
                      ? governanceProposals.length
                      : type === '主动发现'
                        ? proactiveObservations.length
                        : pending.filter((t) => type === '全部' || labels[t.kind] === type).length}
                </small>
              </TabBar.Item>
            ))}
          </TabBar>
          {!separate && (
            <Button
              variant="rimless"
              embedded
              className="ib-urgent"
              aria-pressed={urgentOnly}
              onClick={() => {
                setUrgentOnly(!urgentOnly);
                resetSelection();
              }}
            >
              仅看超时 / 升级 <b>{urgentCount}</b>
            </Button>
          )}
        </div>
        {budgeting ? (
          <div className="ib-list">
            <div className="ib-pending">
              {!approvals.length && <p className="ib-empty">暂无待审批的超预算放行</p>}
              {approvals.map((b) => (
                <Button
                  variant="rimless"
                  embedded
                  type="button"
                  key={b.id}
                  className="ib-row"
                  aria-pressed={approval === b}
                  onClick={() => {
                    chooseRelease(b.id);
                    setDetail(true);
                  }}
                >
                  <span className="ib-line">
                    <span className="ib-tag">超预算放行</span>
                    {b.workKey}
                  </span>
                  <strong className="ib-clip">{b.workTitle}</strong>
                  <span>
                    {b.teamName} · {b.triggerName ?? b.requestedByName}
                  </span>
                </Button>
              ))}
            </div>
          </div>
        ) : governing ? (
          <div className="ib-list">
            <div className="ib-pending">
              {proposals.map((item) => (
                <Button
                  variant="rimless"
                  embedded
                  type="button"
                  key={proposalKey(item)}
                  className="ib-row"
                  aria-pressed={proposal === item}
                  onClick={() => {
                    selectProposal(proposalKey(item));
                    setDetail(true);
                  }}
                >
                  <span className="ib-line">
                    <span className="ib-tag">{proposalLabel(item)}</span>
                    <b>{item.code}</b>
                  </span>
                  <strong className="ib-clip">{item.title}</strong>
                  <span className="ib-clip">
                    {item.scopeLabel} · {item.proposedBy}
                  </span>
                </Button>
              ))}
              {!proposals.length && (
                <p role="status" className="ib-empty-list">
                  暂无匹配提议
                </p>
              )}
            </div>
          </div>
        ) : discovering ? (
          <div className="ib-list">
            <div className="ib-pending">
              {discoveries.map((o) => (
                <Button
                  variant="rimless"
                  embedded
                  type="button"
                  key={o.id}
                  className="ib-row"
                  aria-pressed={o.id === selected?.id}
                  onClick={() => {
                    selectObservation(o.id);
                    setDetail(true);
                  }}
                >
                  <span className="ib-line">
                    <b>{o.code}</b> {o.source}
                  </span>
                  <strong className="ib-clip">{o.title}</strong>
                  <span className="ib-clip">
                    {o.ruleName} · {o.confidence}置信度
                  </span>
                </Button>
              ))}
              {!discoveries.length && (
                <p role="status" className="ib-empty-list">
                  暂无匹配线索
                </p>
              )}
            </div>
          </div>
        ) : (
          queue
        )}
        <div className="ib-line ib-foot">
          {teamPendingCapacity && <CapacityBar capacity={teamPendingCapacity} />}
          <span>
            {budgeting
              ? '超预算放行不计入待决定水位'
              : governing
                ? '治理提议不计入待决定水位'
                : discovering
                  ? '主动发现不计入待决定水位'
                  : '待办在对应事项处理后自动完成'}
          </span>
          {onNotifications && (
            <Button variant="rimless" embedded type="button" onClick={onNotifications}>
              {msg('通知偏好设置')} ↗
            </Button>
          )}
        </div>
      </aside>
      <InboxSplitter orientation="vertical" />
      <div className="ib-main">
        <Button variant="rimless" embedded className="ib-back" onClick={() => setDetail(false)}>
          ← 返回
        </Button>
        {!separate && lastReceipt && (
          <Alert className="ib-notice" role="status" density="compact" tone="info">
            <strong>{lastReceipt.label} 已处理</strong>
            <SyncReceipts items={lastReceipt.items} />
            <Button variant="rimless" embedded aria-label="关闭回执" onClick={() => setLastReceipt(undefined)}>
              <X size={13} />
            </Button>
          </Alert>
        )}
        {!separate && feedback && (
          <Alert role="status" className="ib-notice" data-testid="todo-feedback-banner" density="compact" tone="info">
            {feedback}
          </Alert>
        )}
        {budgeting ? (
          approval ? (
            <BudgetDecision key={approval.id} item={approval} decide={onRelease} />
          ) : (
            <p>暂无匹配的超预算放行申请</p>
          )
        ) : separate && !proposal && !selected ? (
          <div className="ib-blank">
            <PageHeader.Title>没有匹配的{governing ? '治理提议' : '主动发现线索'}</PageHeader.Title>
            {keyword && (
              <div className="ib-blank-actions">
                <Button
                  size="sm"
                  className={inboxCss['emptyAction']}
                  onClick={() => {
                    setQuery('');
                    resetSelection();
                    search.current?.focus();
                  }}
                >
                  清除搜索
                </Button>
              </div>
            )}
          </div>
        ) : governing ? (
          proposal && (
            <ProposalDetail
              key={proposalKey(proposal)}
              item={proposal}
              own={ownSecurityProposal(proposal, memberId, actorName)}
              decide={onDecideGovernanceProposal}
              navigate={onNavigate}
            />
          )
        ) : discovering ? (
          <div className="ib-scroll">
            <article>
              {selected && (
                <>
                  <small>
                    {selected.code} · {selected.source} · {selected.repo}
                  </small>
                  <PageHeader.Title>{selected.title}</PageHeader.Title>
                  <span>命中规则 · {selected.ruleName}</span>
                  <div className="ib-block">
                    <strong>AI 研判理由</strong>
                    <p className="ib-block-reason">{selected.summary}</p>
                    <small>
                      置信度 · {selected.confidence} · 预计费用 · {selected.estimatedCost}
                    </small>
                  </div>
                  <div className="ib-line">
                    {onConvertObservation && (
                      <Button
                        variant="primary"
                        disabled={observationBusy}
                        onClick={() => onConvertObservation(selected.id)}
                      >
                        转为工作
                      </Button>
                    )}
                    {onIgnoreObservation && (
                      <Button disabled={observationBusy} onClick={() => onIgnoreObservation(selected.id)}>
                        忽略
                      </Button>
                    )}
                  </div>
                </>
              )}
              <div className="ib-line">
                {onNavigate && (
                  <Button size="sm" onClick={() => onNavigate('/works?tab=proactive')}>
                    查看全部主动发现 →
                  </Button>
                )}
                {onOpenProactiveRules && (
                  <Button size="sm" onClick={onOpenProactiveRules}>
                    配置主动规则 ↗
                  </Button>
                )}
              </div>
            </article>
          </div>
        ) : todo ? (
          <>
            <header className="ib-line">
              <span className="ib-crumb">
                <code className="ib-clip" title={todo.repository ?? work?.repository}>
                  {todo.repository ?? work?.repository ?? '—'}
                </code>
                <span>/</span>
                <b title={todo.workId}>
                  {[
                    todo.workKey ?? work?.key,
                    todo.todoCode,
                    todo.executionCode ??
                      work?.latestExecutionCode ??
                      work?.latestRun?.executionCode ??
                      evidence?.latestExecutionCode,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </b>
                <TicketBadge ticket={work?.externalTicketKey ? work : todo} />
              </span>
              <div className="ib-buttons">
                <Button variant="rimless" embedded onClick={() => setContext(true)} title="工作上下文">
                  <House size={12} />
                  工作上下文
                </Button>
                {pr?.url && <PullRequestLink href={pr.url}>PR {pr.number ? '#' + pr.number : ''} ↗</PullRequestLink>}
                {feishuUrl ? (
                  <a href={feishuUrl} target="_blank" rel="noreferrer">
                    飞书 ↗
                  </a>
                ) : (
                  chat && (
                    <Button variant="rimless" embedded onClick={() => setContext(true)} title="查看关联的飞书渠道">
                      <MessageSquare size={12} />
                      飞书
                    </Button>
                  )
                )}
                {ticketLink ? (
                  <a href={ticketLink} target="_blank" rel="noreferrer">
                    <GitBranch size={12} />
                    {ticketLabel}
                  </a>
                ) : (
                  ticket && (
                    <Button variant="rimless" embedded onClick={() => setContext(true)} title="查看关联工单">
                      <GitBranch size={12} />
                      {ticketLabel}
                    </Button>
                  )
                )}
                <span className="ib-nav">
                  <Button
                    variant="rimless"
                    embedded
                    aria-label="上一项"
                    disabled={busy || !!conflict || !index}
                    onClick={() => choose(index - 1)}
                  >
                    <ChevronDown size={14} style={{ transform: 'rotate(180deg)' }} />
                  </Button>
                  <Button
                    variant="rimless"
                    embedded
                    aria-label="下一项"
                    disabled={busy || !!conflict || index === activeList.length - 1}
                    onClick={() => choose(index + 1)}
                  >
                    <ChevronDown size={14} />
                  </Button>
                </span>
              </div>
            </header>
            <div className="ib-scroll" key={todo.id}>
              <article data-testid={'todo-card-' + todo.id}>
                {conflict && (
                  <Alert className="ib-notice ib-conflict" role="alert" density="compact" tone="warning">
                    该待办已由 {conflict.resolvedByName ?? '其他成员'}{' '}
                    {conflict.resolvedChannel ? '在 ' + TODO_CHANNEL_LABELS[conflict.resolvedChannel] + ' ' : ''}
                    处理，已切换为只读
                    <Button
                      variant="rimless"
                      embedded
                      onClick={() => {
                        if (visible.length) choosePending(lastPosition.current % visible.length);
                        else resetSelection();
                      }}
                    >
                      {visible.length ? '下一条待办 →' : '返回收件箱'}
                    </Button>
                  </Alert>
                )}
                <div className="ib-line ib-title">
                  <PageHeader.Title ref={overflowTooltip}>{workTitle}</PageHeader.Title>
                  <Tag kind={todo.kind} />
                  <span className="ib-role">
                    {memberId && todo.escalatedToMemberIds?.includes(memberId)
                      ? '升级负责人'
                      : memberId && todo.assigneeMemberIds.includes(memberId)
                        ? '指派给你'
                        : '只读查看'}
                  </span>
                </div>
                {isPending ? (
                  <div
                    className="ib-time ib-line"
                    data-alert={urgent(todo)}
                    data-soon={deadline(todo) - now <= soonWindow}
                  >
                    <Timing todo={todo} now={now} />
                    <span>
                      来源：{sourceName(todo, work)} · {elapsed(todo, now)}
                      {leads && ' · 升级负责人 ' + leads}
                    </span>
                  </div>
                ) : (
                  !conflict && (
                    <>
                      <Resolution todo={todo} />
                      <SyncReceipts items={receipts[todo.id] ?? []} />
                    </>
                  )
                )}
                <section className="ib-block">
                  <div className="ib-line">
                    <small>卡在哪里</small>
                    {todo.workId && onNavigate && !todo.gateId?.startsWith('workflow-wait:') && (
                      <Button variant="link" size="xs" onClick={() => onNavigate(sessionUrl(todo))}>
                        进入工作会话
                      </Button>
                    )}
                    <small>{sourceName(todo, work)}</small>
                  </div>
                  <p className="ib-block-reason">{todo.decisionCard.blockingReason || todo.title}</p>
                  {!!todo.changeSummarySinceLastView.length && (
                    <details>
                      <summary>自上次查看以来的变化摘要（{todo.changeSummarySinceLastView.length}）</summary>
                      {todo.changeSummarySinceLastView.map((item, n) => (
                        <p key={n}>
                          {item.actor} {item.summary}
                        </p>
                      ))}
                    </details>
                  )}
                </section>
                {notice}
                <DecisionEvidence
                  onOpenMergeRules={onOpenMergeRules}
                  onNavigate={onNavigate}
                  todo={todo}
                  data={evidence}
                  open={onOpenWork}
                />
                {isPending && selfMerge && (
                  <Alert className="ib-notice ib-danger" role="alert" density="compact" tone="danger">
                    职责分离红线：工作触发人不能单独批准自己的合并请求，请由独立审批人处理。
                  </Alert>
                )}
                {isPending && rec && !blocked(rec.id) && (
                  <section className="ib-rec ib-line">
                    <span className="ib-star">
                      <Sparkles size={14} />
                    </span>
                    <div>
                      <strong>推荐做法：{rec.label}</strong>
                      <div>{todo.decisionCard.recommendationReason}</div>
                    </div>
                    {allowed(todo) && (
                      <Button size="xs" data-testid={'todo-adopt-btn-' + todo.id} disabled={busy} onClick={recommend}>
                        采纳推荐
                      </Button>
                    )}
                  </section>
                )}
                {isPending && isWorkflowApproval(todo) ? (
                  <section className="ib-choice">
                    <strong>工作流审批</strong>
                    {allowed(todo) ? (
                      <>
                        <ApprovalFields
                          todo={todo}
                          fields={draft.fields}
                          busy={busy}
                          onChange={(fields) => update({ fields })}
                        />
                        <Button
                          variant="primary"
                          disabled={busy || !approvalData(todo, draft.fields)}
                          onClick={() => void submit(todo, 'approve', '')}
                        >
                          提交审批
                        </Button>
                      </>
                    ) : (
                      <p>等待 {assignees} 审批，你处于只读查看模式。</p>
                    )}
                  </section>
                ) : isPending && isExperimentReview(todo) ? (
                  <section className="ib-choice">
                    <strong>自动探索人工合入核验</strong>
                    {allowed(todo) ? (
                      <>
                        <Textarea
                          aria-label="退回理由"
                          value={draft.note ?? ''}
                          onChange={(ev) => update({ note: ev.target.value })}
                          disabled={busy}
                          placeholder="退回请填写理由"
                        />
                        <div className="ib-decision-actions">
                          <Button
                            variant="primary"
                            disabled={busy || !todo.decisionCard.options.some((o) => o.id === 'reviewed')}
                            onClick={() => void submit(todo, 'reviewed', '')}
                          >
                            已核验
                          </Button>
                          <Button
                            disabled={
                              busy || !draft.note?.trim() || !todo.decisionCard.options.some((o) => o.id === 'reject')
                            }
                            onClick={() => void submit(todo, 'reject', draft.note?.trim() ?? '')}
                          >
                            退回
                          </Button>
                        </div>
                      </>
                    ) : (
                      <p>等待 {assignees} 核验，你处于只读查看模式。</p>
                    )}
                    {onOpenWork && (
                      <Button variant="ghost" onClick={() => onOpenWork(todo.workId, 'executions')}>
                        查看工作详情 ↗
                      </Button>
                    )}
                  </section>
                ) : (
                  isPending && (
                    <section className="ib-choice">
                      <div className="ib-line">
                        <strong>你的决定</strong>
                        <small>J/K 切换 · A–D 选方案 · R 采纳 · ⌘↵ 提交</small>
                      </div>
                      <Choices
                        todo={todo}
                        draft={draft}
                        selected={choice?.id}
                        update={update}
                        editable={allowed(todo) && !busy}
                        blocked={blocked}
                        inDrawer={false}
                      />
                      {allowed(todo) ? (
                        <div className="ib-decision-actions">
                          <Button
                            variant="primary"
                            ref={submitRef}
                            className="ib-submit"
                            disabled={!canSubmit}
                            data-testid={'todo-submit-btn-' + todo.id}
                            onClick={() => {
                              if (
                                choice?.danger ||
                                choice?.id === 'cancel' ||
                                choice?.id === 'reject' ||
                                /终止|取消工作|删除|清空|销毁|强制|永久|撤销授权/.test([choice?.label, note].join(' '))
                              )
                                setConfirm({ id: todo.id, action: 'submit' });
                              else void submit(todo, choice?.id, note);
                            }}
                          >
                            {busy ? '正在提交…' : choice?.value === 'approve' ? '批准并继续' : '↑ 提交回答并继续'}{' '}
                            <kbd>⌘↵</kbd>
                          </Button>
                          {onOpenWork && (work || evidence || routeToChat) && (
                            <Button
                              variant="rimless"
                              embedded
                              className="ib-detail-link"
                              onClick={() => onOpenWork(todo.workId, routeToChat ? 'executions' : undefined)}
                            >
                              {routeToChat ? '打开执行终端对话 ↗' : '查看工作详情 ↗'}
                            </Button>
                          )}
                        </div>
                      ) : (
                        <Alert className="ib-notice" density="compact" tone="info">
                          当前待办指派给 {assignees} 处理{leads && '，升级负责人 ' + leads}，你处于只读查看模式。
                        </Alert>
                      )}
                      <div className="ib-sync">
                        <RefreshCw size={14} />
                        关联渠道 {channels.join(' · ')}
                        {channels.length > 1 && '，提交后同步处理结果'}
                      </div>
                    </section>
                  )
                )}
                {isPending && allowed(todo) && !selfMerge && (
                  <div data-rework="">
                    <Rework key={todo.id} todo={todo} busy={busy} submit={(input) => void commit(todo, input)} />
                  </div>
                )}
              </article>
            </div>
            {context && (
              <Drawer mask footer={null} size="preview" title="工作上下文" onClose={() => setContext(false)}>
                <section className="ib-block">
                  <strong>{todo.title}</strong>
                  <p>{[todo.repository ?? work?.repository, work?.triggerMemberName].filter(Boolean).join(' · ')}</p>
                  <p>关联渠道 {channels.join(' · ')}</p>
                  {chat && !feishuUrl && <small>飞书卡片已关联，当前记录未提供可直达的会话链接。</small>}
                  <span>
                    处理人 {assignees}
                    {leads && ' · 升级负责人 ' + leads}
                  </span>
                  {notice}
                  <DecisionEvidence
                    onOpenMergeRules={onOpenMergeRules}
                    onNavigate={onNavigate}
                    todo={todo}
                    data={evidence}
                  />
                  {evidence && <WorkActivity data={evidence} />}
                  {getExecution?.(todo.workId)}
                  {renderContext?.(todo.workId)}
                  {onOpenWork && (work || evidence) && (
                    <Button onClick={() => onOpenWork(todo.workId)}>查看工作详情</Button>
                  )}
                </section>
              </Drawer>
            )}
            {confirm?.id === todo.id && (
              <ConfirmDialog
                title={confirm.action === 'replace' ? '替换当前草稿？' : '确认提交决定？'}
                onClose={() => setConfirm(undefined)}
                onConfirm={() => {
                  if (confirm.action === 'replace') adopt();
                  else if (canSubmit) void submit(todo, choice?.id, note);
                  setConfirm(undefined);
                }}
              >
                {confirm.action === 'replace' ? rec?.label : [choice?.label, note].filter(Boolean).join(' · ')}
              </ConfirmDialog>
            )}
          </>
        ) : (
          <div className="ib-blank">
            {cleared && (
              <span className="ib-clear-icon" aria-hidden="true">
                <Check size={12} />
              </span>
            )}
            <PageHeader.Title>{cleared ? '收件箱已清空' : '当前筛选条件下没有匹配事项'}</PageHeader.Title>
            {cleared && (
              <p>
                当前团队范围内需要你本人行动的评审、验收、澄清与异常事项均已处理完毕。系统会自动向关联渠道同步处理结果。
              </p>
            )}
            <div className="ib-blank-actions">
              {filtered && (
                <Button
                  size="sm"
                  className={inboxCss['emptyAction']}
                  onClick={() => {
                    setFilter('全部');
                    setUrgentOnly(false);
                    setQuery('');
                    resetSelection();
                  }}
                >
                  清除筛选
                </Button>
              )}
              {cleared && recent.length > 0 && (
                <Button size="sm" className={inboxCss['emptyAction']} onClick={() => viewHistory(0)}>
                  查看最近已处理记录
                </Button>
              )}
              {cleared && onReload && (
                <Button size="sm" className={inboxCss['emptyAction']} variant="primary" onClick={onReload}>
                  重新加载待办
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
function Resolution({ todo, drawer = false }: { todo: TodoItem; drawer?: boolean }) {
  const payload = todo.resolutionPayload;
  const answer = payload?.answerText ?? payload?.freeTextAnswer;
  const decision =
    payload?.selectedLabel ?? todo.decisionCard.options.find((opt) => opt.id === payload?.selectedOptionId)?.label;
  const when = todo.resolvedAt ? new Date(todo.resolvedAt).toLocaleString('zh-CN', { hour12: false }) : '';
  if (todo.status === 'invalidated')
    return (
      <Alert
        className="blocker-strip"
        data-testid={drawer ? undefined : 'todo-invalidated-info-' + todo.id}
        density="compact"
        tone="warning"
      >
        <strong>失效原因</strong>
        {todo.decisionCard.blockingReason || '待办已失效，无需操作。'} {when}
      </Alert>
    );
  return (
    <Alert
      className="blocker-strip resolution"
      data-testid={drawer ? undefined : 'todo-resolved-info-' + todo.id}
      density="compact"
      tone="warning"
    >
      <div>
        <strong>处理结论 </strong>
        已由 {todo.resolvedByName ?? '协作成员'}
        {todo.resolvedChannel ? ' 在 ' + TODO_CHANNEL_LABELS[todo.resolvedChannel] : ''} 处理{when && ' · ' + when}
      </div>
      {typeof decision === 'string' && <strong>{decision}</strong>}
      {typeof answer === 'string' && <div>补充说明 {answer}</div>}
    </Alert>
  );
}

function Choices({
  todo,
  draft,
  update,
  editable,
  blocked,
  selected,
  inDrawer,
}: {
  todo: TodoItem;
  draft: Draft;
  update: (patch: Draft) => void;
  editable: boolean;
  blocked: (id: string) => boolean;
  selected: string | undefined;
  inDrawer: boolean;
}) {
  const phrases = ['spec_review', 'code_review', 'merge_approval', 'acceptance', 'plugin_review'].includes(todo.kind)
    ? reviewPhrases
    : ['请补充复现步骤', '保留当前进度，等待进一步确认', '请先排查失败原因'];
  const card = todo.decisionCard;
  const rec = recommended(todo);
  const input = useRef<HTMLTextAreaElement>(null);
  // Keep the footer in place between pointerdown and click when the input loses focus.
  const [showPhrases, setShowPhrases] = useState(false);
  return (
    <>
      {card.options.length > 0 && (
        <div role="radiogroup" aria-label="可选处理方案" className="opt-group">
          {card.options.map((option, n) => (
            <label
              data-alert={!!option.danger}
              key={option.id}
              className={'opt-card' + (option.id === selected ? ' selected' : '')}
            >
              <Radio
                labelled

                name={(inDrawer ? 'drawer-opt-' : 'todo-opt-') + todo.id}
                value={option.id}
                checked={option.id === selected}
                disabled={!editable || blocked(option.id)}
                onChange={() => update({ option: option.id })}
              />
              <span className="ib-letter" aria-hidden="true">
                {String.fromCharCode(65 + n)}
              </span>
              <span className="opt-body">
                <span className="opt-top">
                  <span className="opt-label">{option.label}</span>
                  {!blocked(option.id) && option.id === rec?.id && (
                    <span className="rec-badge" aria-label="Agent 推荐">
                      ● 推荐
                    </span>
                  )}
                </span>
              </span>
            </label>
          ))}
        </div>
      )}
      {editable && (card.allowFreeTextAnswer || card.options.find((o) => o.id === selected)?.requireNote) && (
        <div className="note-wrap">
          <Textarea
            embedded
            rows={3}
            ref={input}
            onFocus={() => setShowPhrases(true)}
            className="note-input"
            aria-label="补充说明或自由回答"
            placeholder={
              card.options.find((o) => o.id === selected)?.requireNote ? '请填写说明（必填）' : '补充说明或自由回答'
            }
            data-testid={(inDrawer ? 'drawer-reply-' : 'todo-reply-input-') + todo.id}
            value={draft.note ?? ''}
            onChange={(event) => update({ note: event.target.value })}
          />
          {showPhrases && (
            <div className="quick-phrases">
              {phrases.map((text) => (
                <Button
                  variant="rimless"
                  embedded
                  key={text}
                  className="qp-chip"
                  onClick={() => {
                    update({ note: [draft.note?.trim(), text].filter(Boolean).join(' ') });
                    input.current?.focus();
                  }}
                >
                  {text}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
