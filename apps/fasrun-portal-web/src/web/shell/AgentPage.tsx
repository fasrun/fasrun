import roomCss from './WorkSession.module.css';
import { RoomContext, WorkThreads, WorkPanel, WorkConversation, useWorkRoom } from './WorkSession.js';
import { useContext } from 'react';
import { Progress } from '@fasrun/ui';
import { useEffect, useId, useLayoutEffect, useRef, useState, useMemo, type ReactNode } from 'react';
import {
  Input,
  ExecutionSpinner,
  Search,
  GitBranch,
  Workflow,
  PenLine,
  ListChecks,
  BookOpen,
  Info,
  ChevronDown,
  MessageSquare,
  WORK_STATUS_META,
  PanelLeft,
  Plus,
  Sparkles,
  Button,
  useFasrunLocale,
  createMessages,
} from '@fasrun/ui';
import {
  AssistantProvider,
  AssistantCore,
  AssistantMessageStream,
  AssistantComposer,
  GatewayHelp,
  type WorkbenchStateSnapshot,
  AssistantTrustBar,
  AttachmentBar,
  useAssistant,
  useLocalGreeting,
  type AssistantHost,
  type AssistantCatalog,
  type ContextAssistantDrawerProps,
  type AssistantAttachment,
} from '@fasrun/plugin-entry-web';
import { AgentSkillCenter, skillCount } from './AgentSkillCenter.js';
import { statusOf } from '../TenantHome.js';
import type { PortalAuthSession } from '../../auth.js';
import { portalApi, specSource, type TenantData, type WorkbenchSummary } from '../api/portal-api.js';

const labels = createMessages({
  最近更新的工作: ['Recently updated work', '最近更新的工作'],
  工作流: ['Workflows', '工作流'],
  暂无工作: ['No work yet', '暫無工作'],
  暂无工作流: ['No workflows yet', '暫無工作流'],
  '未能加载最近的工作与工作流。': ['Could not load recent work and workflows.', '無法載入最近的工作與工作流。'],
  在线: ['Online', '線上'],
  离线: ['Offline', '離線'],
  运行中: ['Running', '執行中'],
  待确认: ['Awaiting confirmation', '待確認'],
  新建对话: ['New chat', '新增對話'],
  历史对话: ['Chat history', '歷史對話'],
  搜索历史对话: ['Search chats', '搜尋歷史對話'],
  '结合现行规格、工作和执行记录，协助你推进研发任务。': [
    'Get help with work, specs and execution history.',
    '結合現行規格、工作和執行記錄，協助你推進研發任務。',
  ],
  '向 Fasrun Agent 提问…': ['Ask Fasrun Agent…', '向 Fasrun Agent 提問…'],
  拆解工作计划: ['Plan work', '拆解工作計畫'],
  总结当前进展: ['Summarize progress', '總結目前進展'],
  查找相关规格: ['Find specs', '尋找相關規格'],
  网关已连接: ['Gateway connected', '閘道已連線'],
  正在连接: ['Connecting', '正在連線'],
  请选择具体团队: ['Select a team', '請選擇團隊'],
  团队尚未接入模型网关: ['No model gateway configured for this team', '團隊尚未接入模型閘道'],
  网关不可用: ['Gateway unavailable', '閘道無法使用'],
  重试: ['Retry', '重試'],
  选择模型: ['Choose model', '選擇模型'],
  发送: ['Send', '傳送'],
  拒绝: ['Reject', '拒絕'],
  确认: ['Confirm', '確認'],
  已拒绝: ['Rejected', '已拒絕'],
  已确认: ['Confirmed', '已確認'],
  已起草: ['Drafted', '已起草'],
  最近对话: ['Recent chats', '最近對話'],
  '无法加载对话，请重试。': ['Could not load conversations. Try again.', '無法載入對話，請重試。'],
  '操作失败，请重试。': ['Request failed. Try again.', '操作失敗，請重試。'],
  需要另一位管理员确认: ['Another administrator must confirm', '需要另一位管理員確認'],
});
export type AgentState = '在线' | '运行中' | '待确认' | '离线';
export function AgentEntry({ active, status, visit }: { active: boolean; status: AgentState; visit: () => void }) {
  const msg = labels(useFasrunLocale());
  const gradient = useId();
  const title = 'AI工作台 · ' + msg(status);
  return (
    <Button
      variant="rimless"
      embedded
      type="button"
      data-testid="agent-entry"
      className={'nav-item' + (active ? ' active' : '')}
      onClick={visit}
      aria-current={active ? 'page' : undefined}
      data-shell-tip={title}
      aria-label={title}
    >
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none">
        <defs>
          <linearGradient id={gradient}>
            <stop stopColor="var(--fasrun-color-primary)" />
            <stop offset="1" stopColor="var(--fasrun-color-success)" />
          </linearGradient>
        </defs>
        <path
          d="M12 12C9.5 8.4 8.2 7 6 7a5 5 0 0 0 0 10c2.2 0 3.5-1.4 6-5s3.8-5 6-5a5 5 0 0 1 0 10c-2.2 0-3.5-1.4-6-5Z"
          stroke={`url(#${gradient})`}
          strokeWidth="3"
        />
      </svg>
      <span className="nav-item-label">AI工作台</span>
      <span className="fr-agent-dot" data-state={status} aria-hidden="true" />
    </Button>
  );
}

type BridgeProps = ContextAssistantDrawerProps & {
  entryEvents?: EventTarget;
  preview?: Pick<WorkbenchStateSnapshot, 'works' | 'searchCorpus' | 'teamId'> | undefined;
  children: ReactNode;
  session: PortalAuthSession | undefined;
  query: string;
  revision: number;
  onSummary: (summary: WorkbenchSummary | undefined) => void;
};
export function AssistantBridge({
  children,
  session,
  preview,
  query,
  onSummary,
  revision,
  entryEvents,
  ...props
}: BridgeProps) {
  const {
    open,
    pageMode,
    currentPath = '/',
    currentPageTitle,
    workId: detailId,
    effectivePermissions: permissions,
  } = props;
  const [data, setData] = useState<TenantData>();
  const [recent, setRecent] = useState<AssistantAttachment[]>([]);
  useEffect(() => {
    if (!session || !pageMode || !permissions?.has('work.view')) return;
    const controller = new AbortController();
    void portalApi
      .recent(controller.signal)
      .then(({ targets }) => {
        if (controller.signal.aborted) return;
        const next: AssistantAttachment[] = [];
        for (const target of targets) {
          if (
            target.contentExcluded ||
            (target.orgId && target.orgId !== session.orgId) ||
            (session.teamId && target.teamId && target.teamId !== session.teamId)
          )
            continue;
          if (target.entityType === 'spec' && target.repo)
            next.push({
              label: target.code + ' · ' + target.title,
              ref: { entityType: 'spec', repo: target.repo, entityId: target.code },
            });
          if (target.entityType === 'work')
            next.push({
              label: target.code + ' · ' + target.title,
              executing: statusOf(target.status) === 'executing',
              statusLabel: WORK_STATUS_META[statusOf(target.status)].label,
              ref: { entityType: 'work', workId: target.entityId, entityId: target.entityId },
            });
        }
        setRecent(next);
      })
      .catch(() => {
        if (!controller.signal.aborted) setRecent([]);
      });
    return () => controller.abort();
  }, [session, pageMode, permissions?.has('work.view')]);
  const [workRevision, refreshWorks] = useState(0);
  useEffect(() => {
    if (!pageMode || !entryEvents || !permissions?.has('work.view')) return;
    // A gate or status transition can reorder other works in the rail, too.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reload = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        refreshWorks((n) => n + 1);
      }, 450);
    };
    const names = ['work.gate_created', 'execution.status', 'inbox.item_updated'];
    for (const name of names) entryEvents.addEventListener(name, reload);
    return () => {
      clearTimeout(timer);
      for (const name of names) entryEvents.removeEventListener(name, reload);
    };
  }, [pageMode, entryEvents, permissions?.has('work.view')]);
  const [budget, setBudget] = useState<AssistantCatalog['budget']>();
  const [failed, setFailed] = useState(false);
  const costs = permissions?.has('cost.view') && permissions.has('insight.usage_view');
  useEffect(() => {
    if (!open || !session) return;
    const ctrl = new AbortController();
    const { signal } = ctrl;
    setFailed(false);
    void portalApi
      .load(session, '/agent', null, signal)
      .then((next) => {
        if (signal.aborted) return;
        setData(next);
        if (pageMode) onSummary(next.summary);
      })
      .catch(() => {
        if (!signal.aborted) setFailed(true);
      });
    if (costs)
      void portalApi
        .quota(session, signal)
        .then((row) => {
          if (!signal.aborted)
            setBudget(row ? { monthlyLimit: row.policy.monthlyLimit, usagePct: row.usagePct } : undefined);
        })
        .catch(() => {
          if (!signal.aborted) setBudget(undefined);
        });
    return () => ctrl.abort();
  }, [session, open, pageMode, revision, workRevision, onSummary, costs]);
  const catalog = useMemo<AssistantCatalog>(() => {
    const items: AssistantAttachment[] = (preview?.works ?? []).map((w) => ({
      label: w.key + ' · ' + w.title,
      executing: w.status === 'executing',
      statusLabel: WORK_STATUS_META[w.status].label,
      ref: { entityType: 'work', workId: w.id, entityId: w.id },
    }));
    for (const item of preview?.searchCorpus ?? []) {
      if (
        item.entityType === 'spec' &&
        !item.contentExcluded &&
        (!preview?.teamId || !item.teamId || preview.teamId === item.teamId)
      )
        items.push({ label: item.code + ' · ' + item.title, ref: { entityType: 'spec', entityId: item.code } });
    }
    if (data) {
      for (const w of data.workList.slice().sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')))
        items.push({
          label: (w.workKey ?? w.id) + ' · ' + w.title,
          executing: statusOf(w.status) === 'executing',
          statusLabel: WORK_STATUS_META[statusOf(w.status)].label,
          ref: { entityType: 'work', workId: w.id, entityId: w.id, repo: w.repo ?? undefined },
        });
      for (const r of data.repos)
        items.push({ label: r.repo, ref: { entityType: 'repo', entityId: r.repo, repo: r.repo } });
      for (const flow of data.processes)
        items.push({ label: '工作流 · ' + flow.name, ref: { entityId: 'workflow:' + flow.id } });
    }
    return {
      items,
      recent,
      budget: costs ? budget : undefined,
      async searchSpecs(q, signal) {
        if (!q || !data?.permissions.has('work.view')) return [];
        const result = await specSource.search(q, 0, signal);
        return result.items
          .filter((s) => data.repos.some((r) => r.repo === s.repo))
          .map((s) => ({
            label: s.requirementId + ' · ' + s.title,
            ref: { entityType: 'spec' as const, entityId: s.requirementId, repo: s.repo },
          }));
      },
    };
  }, [data, costs, budget, preview, recent]);
  const companion = useRef<AssistantHost>({ title: '助手工作区', path: '/agent' });
  const params = new URLSearchParams(query);
  const workId = pageMode ? params.get('work') || undefined : detailId;
  const threadId = pageMode ? params.get('thread') || undefined : undefined;
  const room = useWorkRoom(
    session,
    pageMode ? workId : undefined,
    params.get('todo'),
    data?.workList ?? [],
    permissions,
    !!pageMode,
    entryEvents,
  );

  const repo = ['/specs', '/repos'].includes(currentPath) ? params.get('repo') : undefined;
  const work = catalog.items.find(
    (i) => i.ref.workId && (i.ref.workId === workId || i.label.startsWith(workId + ' · ')),
  );
  // Keep navigation state local: the assistant API receives only the page and selected entity.
  const back = new URLSearchParams();
  for (const key of ['tab', 'run', 'repo', 'todo', 'capability', 'template', 'node']) {
    const value = params.get(key);
    if (value) back.set(key, value);
  }
  if (workId) back.set('work', workId);
  const todo = currentPath === '/todos' ? params.get('todo') : null;
  const current: AssistantHost = {
    path: currentPath,
    returnUrl: currentPath + (back.size ? '?' + back.toString() : ''),
    title: workId
      ? '工作详情'
      : currentPath === '/specs'
        ? '现行规格'
        : currentPath === '/admin/security-policies'
          ? '安全策略治理'
          : currentPageTitle,
    attachment: workId
      ? (work ?? { label: workId, ref: { entityType: 'work', workId, entityId: workId } })
      : repo
        ? { label: repo, ref: { entityType: 'repo', repo, entityId: repo } }
        : todo
          ? { label: todo, ref: { entityType: 'todo', entityId: todo } }
          : undefined,
  };
  useLayoutEffect(() => {
    if (!pageMode && open) companion.current = current;
  });
  return (
    <RoomContext.Provider value={room}>
      <AssistantProvider
        sessionWorkId={room.workId}
        {...props}
        initialThreadId={workId ? undefined : threadId}
        collaboration={room.collaboration}
        host={pageMode && !workId && !threadId ? companion.current : current}
        catalog={catalog}
      >
        {children}
        {failed && open && (
          <span className="sr-only" role="status">
            未能加载最近的工作与工作流。
          </span>
        )}
      </AssistantProvider>
    </RoomContext.Provider>
  );
}

function timeInfo(value: string) {
  const d = new Date(value),
    now = new Date();
  const days =
    (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) -
      Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) /
    86400000;
  const mins = Math.max(0, Math.floor((+now - +d) / 60000));
  return {
    group: days < 1 ? '今天' : days === 1 ? '昨天' : days < 7 ? '近 7 天' : '更早',
    time:
      mins < 1
        ? '刚刚'
        : mins < 60
          ? mins + ' 分钟前'
          : mins < 1440
            ? Math.floor(mins / 60) + ' 小时前'
            : Math.floor(mins / 1440) + ' 天前',
  };
}
function History({
  collapsed,
  show,
  hide,
  skillsOpen,
  onSkills,
}: {
  collapsed: boolean;
  show: () => void;
  hide: () => void;
  skillsOpen: boolean;
  onSkills: (open: boolean) => void;
}) {
  const { history, historyError, retry, thread, pending, reset, busy, select, props } = useAssistant();
  const room = useContext(RoomContext);
  function switchView(skills: boolean) {
    onSkills(skills);
    if (window.innerWidth < 1200) hide();
  }
  const [query, filter] = useState('');
  const [only, toggle] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const focus = useRef(false);
  useLayoutEffect(() => {
    if (!collapsed && focus.current) {
      search.current?.focus();
      focus.current = false;
    }
  }, [collapsed]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.key !== '/' ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.isComposing ||
        e.defaultPrevented ||
        (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable], [role=dialog]'))
      )
        return;
      e.preventDefault();
      if (collapsed) {
        focus.current = true;
        show();
      } else search.current?.focus();
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [collapsed, show]);
  const rows = history
    .map((c) => ({ c, ...timeInfo(c.updatedAt), waiting: c.id === thread?.id ? pending : c.hasPendingAction }))
    .filter(({ c, waiting }) => (!only || waiting) && c.title.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <aside hidden={collapsed} className="agent-history" data-testid="agent-history">
      <header>
        <strong>Fasrun AI 助手</strong>
        <Button type="button" aria-label="收起历史对话" onClick={hide}>
          <PanelLeft size={15} />
        </Button>
      </header>
      <Button
        variant="rimless"
        embedded
        type="button"
        className="agent-new"
        data-testid="agent-new"
        aria-current={!skillsOpen && !thread && !room?.workId}
        disabled={!!busy}
        onClick={() => {
          reset();
          if (room?.workId || props.initialThreadId) props.onNavigate?.('/agent');
          switchView(false);
        }}
      >
        <PenLine size={14} /> 新建对话
      </Button>
      <Button
        variant="rimless"
        embedded
        type="button"
        className="agent-skills"
        data-testid="agent-skills"
        aria-pressed={skillsOpen}
        onClick={() => switchView(!skillsOpen)}
      >
        <Workflow size={14} /> 技能中心 <span>{skillCount}</span>
      </Button>

      <label className="field-frame">
        <Search size={14} />
        <Input
          variant="embedded"
          type="search"
          aria-label="搜索历史对话"
          placeholder="搜索工作会话或历史…"
          ref={search}
          value={query}
          onChange={(e) => filter(e.target.value)}
        />
        <kbd>/</kbd>
      </label>
      {(only || room?.allowed || history.some((c) => c.hasPendingAction)) && (
        <Button variant="rimless" embedded className="agent-pending" aria-pressed={only} onClick={() => toggle(!only)}>
          {only ? '显示全部对话' : '仅看待我处理'}
        </Button>
      )}
      <WorkThreads onPick={() => switchView(false)} query={query} only={only} />
      <h3 className={roomCss['railTitle']}>自由对话</h3>
      <div className="agent-threads">
        {historyError && <Button onClick={retry}>重新加载会话</Button>}
        {['今天', '昨天', '近 7 天', '更早'].map((group) => {
          const list = rows.filter((r) => r.group === group);
          return (
            list.length > 0 && (
              <section key={group}>
                <h3>{group}</h3>
                {list.map(({ c, time, waiting }) => (
                  <Button
                    type="button"
                    key={c.id}
                    aria-current={!skillsOpen && thread?.id === c.id}
                    disabled={!!busy}
                    onClick={() => {
                      if (room?.workId || props.initialThreadId)
                        props.onNavigate?.('/agent?thread=' + encodeURIComponent(c.id));
                      else void select(c);
                      switchView(false);
                    }}
                  >
                    <strong>
                      {waiting && <span aria-label="待确认">● </span>}
                      {c.title}
                    </strong>
                    <small>
                      {c.surface === 'admin' ? '管理台' : '工作台'} ·{' '}
                      {c.contextRef.repo ?? c.contextRef.entityId ?? c.contextRef.page} · {time}
                    </small>
                  </Button>
                ))}
              </section>
            )
          );
        })}
      </div>
    </aside>
  );
}
const shortcuts = [
  ['快速上手 Fasrun', '介绍如何使用 Fasrun 从需求开始推进一次工作。', Sparkles],
  ['拆解工作项计划', '请把当前工作拆解为可执行的任务，并列出验收标准。', ListChecks],
  ['新建工作项', '帮我起草一个新工作项，需求是：', Plus],
  ['生成执行排期', '请根据工作依赖和阻塞情况生成执行排期。', Workflow],
  ['总结当前进展', '汇总当前工作进度', GitBranch],
  ['查找相关规格', '查找当前工作相关的现行规格。', BookOpen],
  ['分析阻塞原因', '列出待办与阻塞原因', ListChecks],
  ['草拟安全策略', '草拟变更安全策略', PenLine],
] as const;
function Welcome() {
  const { composerRef, catalog, setDraft, mount, busy, memberDisplayName, gateway, context } = useAssistant();
  const [spec, toggle] = useState(false);
  const [more, expand] = useState(false);
  const items = catalog?.items ?? [];
  const works = items.filter((i) => i.ref.workId);
  const flows = items.filter((i) => i.ref.entityId?.startsWith('workflow:'));
  const recent = catalog?.recent ?? [];
  const specs = [...recent, ...items].filter((i) => i.ref.entityType === 'spec');
  const visits = recent.filter((i) => i.ref.workId);
  const cards = spec ? specs : visits.length ? visits : works;
  const msg = labels(useFasrunLocale());
  const greeting = useLocalGreeting(memberDisplayName);
  function attach(item: AssistantAttachment) {
    mount(item);
    composerRef.current?.focus();
  }
  return (
    <div className="agent-welcome">
      <h2>
        <Sparkles size={17} />
        {greeting}
      </h2>
      <p>{msg('结合现行规格、工作和执行记录，协助你推进研发任务。')}</p>
      {gateway !== 'ready' && <GatewayHelp />}
      <AssistantComposer landing />
      <div className="agent-shortcuts">
        {shortcuts.slice(0, more ? shortcuts.length : 4).map(([label, prompt, Icon]) => (
          <Button
            type="button"
            key={label}
            disabled={!!busy}
            onClick={() => {
              setDraft(prompt);
              composerRef.current?.focus();
            }}
          >
            <Icon size={13} />
            {label}
          </Button>
        ))}
        <Button aria-expanded={more} onClick={() => expand(!more)}>
          {more ? '收起工具' : '更多工具'}
          <ChevronDown size={13} />
        </Button>
      </div>
      <AssistantTrustBar />
      <div className="agent-recent">
        <h3>{spec || visits.length ? '最近查看' : '最近更新'}</h3>
        <div>
          {['工作项', '现行规格'].map((label, i) => (
            <Button variant="rimless" embedded key={label} aria-pressed={spec === !!i} onClick={() => toggle(!!i)}>
              {label}
            </Button>
          ))}
        </div>
      </div>
      <div className="agent-cards">
        {!cards.length && <small>{spec ? '暂无近期查看的规格' : '暂无工作'}</small>}
        {cards.slice(0, 3).map((item) => {
          const [code, ...title] = item.label.split(' · ');
          return (
            <Button key={item.ref.entityId} disabled={!!busy} onClick={() => attach(item)} title={item.label}>
              <span>
                <b>{code}</b>
                {item.statusLabel && (
                  <em>
                    {item.executing && <ExecutionSpinner inline />}
                    {item.statusLabel}
                  </em>
                )}
              </span>
              <strong>{title.join(' · ')}</strong>
              <small>{context?.ref.entityId === item.ref.entityId ? '已挂载' : '点击挂载上下文'}</small>
            </Button>
          );
        })}
      </div>
      <div className="agent-lists">
        {[works, [...specs, ...flows]].map((list, i) => (
          <section key={i}>
            <h3>{i ? '现行规格与工作流' : '最近更新的工作'}</h3>
            <div>
              {!list.length && <small>{i ? '暂无规格与工作流' : '暂无工作'}</small>}
              {list.slice(0, 5).map((item) => (
                <Button key={item.ref.entityId} title={item.label} disabled={!!busy} onClick={() => attach(item)}>
                  {i === 1 && <BookOpen size={13} />}
                  <span>{item.label}</span>
                  {item.statusLabel && (
                    <em>
                      {item.executing && <ExecutionSpinner inline />}
                      {item.statusLabel}
                    </em>
                  )}
                </Button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
function SessionInfo() {
  const { messages, thread, canCost, catalog, context, external, conflicts } = useAssistant();
  const tokens = messages.reduce((n, m) => n + (m.promptTokens ?? 0) + (m.completionTokens ?? 0), 0);
  const cost = messages.reduce((n, m) => n + (m.estimatedCostUsd ?? 0), 0);
  const budget = catalog?.budget;
  const cards = messages.flatMap((m) =>
    m.pendingActionCard && !m.untrustedContextBlocked ? [m.pendingActionCard] : [],
  );
  return (
    <aside data-testid="agent-info" className="agent-info">
      <section>
        <h3>挂载情境</h3>
        {!context && !external.length && <small>输入 # 挂载情境</small>}
        <AttachmentBar />
      </section>
      <section>
        <h3>TokenHub · 团队 API</h3>
        <strong>{tokens.toLocaleString()} tokens</strong>
        {canCost && <p>本会话预计费用 ${cost.toFixed(4)}</p>}
        {canCost && budget && (
          <label>
            月度预算 ${budget.monthlyLimit} · {Math.round(budget.usagePct)}%
            <Progress max={100} value={budget.usagePct} />
          </label>
        )}
      </section>
      <section>
        <h3>操作与提案 · {cards.length}</h3>
        {cards.map((card) => (
          <Button
            type="button"
            key={card.id}
            onClick={() =>
              document.getElementById('assistant-action-' + card.id)?.scrollIntoView?.({ block: 'center' })
            }
          >
            {card.actionLabel} ·{' '}
            {conflicts[card.id] ??
              { pending: '待确认', confirmed: '已确认', rejected: '已取消', drafted: '已草拟' }[card.status]}
          </Button>
        ))}
      </section>
      <small>
        仅本人可见 ·{' '}
        {thread
          ? '剩余 ' + Math.max(0, Math.ceil((Date.parse(thread.retentionExpiresAt) - Date.now()) / 86400000)) + ' 天'
          : '默认保留 30 天'}
        <br />
        飞书 @Fasrun 仅支持只读问答。
      </small>
    </aside>
  );
}
export function AgentPage({ onSearch }: { onSearch: () => void }) {
  const { composerRef, client, visit, host, thread, gateway, messages, busy, draft, setDraft } = useAssistant();
  const [skillsOpen, setSkillsOpen] = useState(false);
  const room = useContext(RoomContext);
  const focusDraft = useRef(false);
  useLayoutEffect(() => {
    if (!skillsOpen && focusDraft.current) {
      focusDraft.current = false;
      composerRef.current?.focus();
    }
  }, [skillsOpen]);
  function applySkill(prompt: string) {
    setDraft(draft.trim() ? draft + '\n' + prompt : prompt);
    focusDraft.current = true;
    setSkillsOpen(false);
  }
  const [left, collapse] = useState(() => typeof window !== 'undefined' && window.innerWidth < 1200);
  const [narrow, compact] = useState(() => typeof window !== 'undefined' && window.innerWidth < 1200);
  const [right, hide] = useState(!room?.workId || narrow);
  const inWork = !!room?.workId;
  useEffect(() => hide(!inWork || narrow), [inWork, narrow]);
  useEffect(() => {
    function resize() {
      compact(window.innerWidth < 1200);
      if (window.innerWidth < 1200) hide(true);
      if (window.innerWidth < 1200) collapse(true);
    }
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const dest = host.path === '/agent' ? '/' : (host.returnUrl ?? host.path);
  return (
    <section data-testid="agent-page" className="fr-agent">
      <History
        collapsed={left}
        show={() => collapse(false)}
        hide={() => collapse(true)}
        skillsOpen={skillsOpen}
        onSkills={setSkillsOpen}
      />
      <div className="agent-main">
        <div className="agent-top">
          {left && (
            <Button
              type="button"
              aria-expanded={!left}
              aria-label="切换历史对话"
              onClick={() => {
                collapse(false);
                hide(true);
              }}
            >
              <PanelLeft size={16} />
            </Button>
          )}
          <strong>
            {skillsOpen
              ? '技能中心'
              : room?.workId
                ? [
                    room.work?.workKey ?? room.detail?.workKey,
                    room.work?.title ?? room.detail?.title ?? room.room?.session.title ?? '工作会话',
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : (thread?.title ?? '新对话')}
          </strong>
          <span className="agent-gateway" data-ready={gateway === 'ready'}>
            {
              {
                ready: client ? 'LLM 网关在线' : '预览模式',
                checking: '正在连接',
                unavailable: '网关不可用',
                unconfigured: '未配置网关',
                'select-team': '请选择团队',
              }[gateway]
            }
          </span>
          {skillsOpen ? (
            <Button
              variant="rimless"
              embedded
              type="button"
              className="agent-command"
              aria-label="打开命令面板"
              onClick={onSearch}
            >
              ⌘K
            </Button>
          ) : (
            <>
              <Button
                variant="rimless"
                embedded
                type="button"
                aria-label="伴随抽屉模式"
                title="伴随抽屉模式"
                data-testid="agent-companion"
                onClick={() => visit(dest)}
              >
                <MessageSquare size={15} />
              </Button>
              <Button
                type="button"
                aria-expanded={!right}
                aria-label={room?.workId ? '右侧上下文面板' : '会话信息'}
                title={room?.workId ? '右侧上下文面板' : '会话信息'}
                onClick={() => hide(!right)}
              >
                <Info size={15} />
              </Button>
            </>
          )}
        </div>
        {skillsOpen ? (
          <AgentSkillCenter busy={!!busy} onApply={applySkill} />
        ) : room?.workId ? (
          <WorkConversation />
        ) : messages.length ? (
          <>
            <AssistantTrustBar />
            <AssistantCore />
          </>
        ) : (
          <AssistantMessageStream gatewayInWelcome welcome={<Welcome />} />
        )}
      </div>
      {!skillsOpen &&
        !right &&
        (room?.workId ? <WorkPanel narrow={narrow} close={() => hide(true)} /> : <SessionInfo />)}
    </section>
  );
}
