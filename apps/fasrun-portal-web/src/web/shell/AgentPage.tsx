import { useEffect, useId, useLayoutEffect, useRef, useState, useMemo, type ReactNode } from 'react';
import { PanelLeft, Plus, Sparkles, Button, useFasrunLocale, createMessages } from '@fasrun/ui';
import {
  AssistantProvider,
  AssistantCore,
  AssistantTrustBar,
  AttachmentBar,
  useAssistant,
  type AssistantHost,
  type AssistantCatalog,
  type ContextAssistantDrawerProps,
  type AssistantAttachment,
} from '@fasrun/plugin-entry-web';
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
  暂无对话: ['No conversations', '暫無對話'],
  上午好: ['Good morning', '早安'],
  下午好: ['Good afternoon', '午安'],
  晚上好: ['Good evening', '晚安'],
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
  const title = 'Fasrun Agent · ' + msg(status);
  return (
    <button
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
            <stop stopColor="#1677ff" />
            <stop offset="1" stopColor="#00c997" />
          </linearGradient>
        </defs>
        <path
          d="M12 12C9.5 8.4 8.2 7 6 7a5 5 0 0 0 0 10c2.2 0 3.5-1.4 6-5s3.8-5 6-5a5 5 0 0 1 0 10c-2.2 0-3.5-1.4-6-5Z"
          stroke={`url(#${gradient})`}
          strokeWidth="3"
        />
      </svg>
      <span className="nav-item-label">Agent</span>
      <span className="fr-agent-dot" data-state={status} aria-hidden="true" />
    </button>
  );
}

type BridgeProps = ContextAssistantDrawerProps & {
  children: ReactNode;
  session: PortalAuthSession | undefined;
  query: string;
  revision: number;
  onSummary: (summary: WorkbenchSummary | undefined) => void;
};
export function AssistantBridge({ children, session, query, onSummary, revision, ...props }: BridgeProps) {
  const [data, setData] = useState<TenantData>();
  const [budget, setBudget] = useState<AssistantCatalog['budget']>();
  const [failed, setFailed] = useState(false);
  const { open, pageMode, currentPath = '/', currentPageTitle, workId, effectivePermissions: permissions } = props;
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
  }, [session, open, pageMode, revision, onSummary, costs]);
  const catalog = useMemo<AssistantCatalog>(() => {
    const items: AssistantAttachment[] = [];
    if (data) {
      for (const w of data.workList.slice().sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')))
        items.push({
          label: (w.workKey ?? w.id) + ' · ' + w.title,
          ref: { entityType: 'work', workId: w.id, entityId: w.id, repo: w.repo ?? undefined },
        });
      for (const r of data.repos)
        items.push({ label: r.repo, ref: { entityType: 'repo', entityId: r.repo, repo: r.repo } });
      for (const flow of data.processes)
        items.push({ label: '工作流 · ' + flow.name, ref: { entityId: 'workflow:' + flow.id } });
    }
    return {
      items,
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
  }, [data, costs, budget]);
  const last = useRef<AssistantHost>({ title: '助手工作区', path: '/agent' });
  const params = new URLSearchParams(query || (typeof window === 'undefined' ? '' : window.location.search));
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
    if (!pageMode && open) last.current = current;
  });
  return (
    <AssistantProvider {...props} host={pageMode ? last.current : current} catalog={catalog}>
      {children}
      {failed && open && (
        <span className="sr-only" role="status">
          未能加载最近的工作与工作流。
        </span>
      )}
    </AssistantProvider>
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
function History({ collapsed, show }: { collapsed: boolean; show: () => void }) {
  const { history, historyError, retry, thread, pending, reset, busy, select } = useAssistant();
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
      <Button variant="primary" disabled={!!busy} onClick={reset}>
        <Plus size={14} />
        新建对话
      </Button>
      <label>
        <input
          type="search"
          aria-label="搜索历史对话"
          placeholder="搜索历史对话"
          ref={search}
          value={query}
          onChange={(e) => filter(e.target.value)}
        />
        <kbd>/</kbd>
      </label>
      <div>
        {['全部', '待确认'].map((label, i) => (
          <button type="button" key={label} aria-pressed={only === !!i} onClick={() => toggle(!!i)}>
            {label}
          </button>
        ))}
      </div>
      <div className="agent-threads">
        {historyError ? <Button onClick={retry}>重新加载会话</Button> : !rows.length && <small>暂无对话</small>}
        {['今天', '昨天', '近 7 天', '更早'].map((group) => {
          const list = rows.filter((r) => r.group === group);
          return (
            list.length > 0 && (
              <section key={group}>
                <h3>{group}</h3>
                {list.map(({ c, time, waiting }) => (
                  <button
                    type="button"
                    key={c.id}
                    aria-current={thread?.id === c.id}
                    disabled={!!busy}
                    onClick={() => void select(c)}
                  >
                    <strong>
                      {waiting && <span aria-label="待确认">● </span>}
                      {c.title}
                    </strong>
                    <small>
                      {c.surface === 'admin' ? '管理台' : '工作台'} ·{' '}
                      {c.contextRef.repo ?? c.contextRef.entityId ?? c.contextRef.page} · {time}
                    </small>
                  </button>
                ))}
              </section>
            )
          );
        })}
      </div>
      <small>对话仅本人可见 · 默认保留 30 天</small>
    </aside>
  );
}
function Welcome() {
  const { catalog, setDraft, mount, busy, memberDisplayName } = useAssistant();
  const items = catalog?.items ?? [];
  return (
    <div className="agent-welcome">
      <Sparkles size={26} />
      <h2>你好，{memberDisplayName}</h2>
      <p>挂载工作、仓库或规格开始。修改操作会先请你确认。</p>
      <div>
        {['汇总当前工作进度', '列出待办与阻塞原因', '发起新工作', '草拟变更安全策略'].map((q) => (
          <button type="button" key={q} disabled={!!busy} onClick={() => setDraft(q)}>
            {q}
          </button>
        ))}
      </div>
      {[items.filter((i) => i.ref.workId), items.filter((i) => i.ref.entityId?.startsWith('workflow:'))].map(
        (list, i) =>
          list.length > 0 && (
            <section key={i}>
              <h3>{i ? '工作流' : '最近更新的工作'}</h3>
              {list.slice(0, 3).map((item) => (
                <button type="button" key={item.ref.entityId} disabled={!!busy} onClick={() => mount(item)}>
                  # {item.label}
                </button>
              ))}
            </section>
          ),
      )}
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
            <progress max={100} value={budget.usagePct} />
          </label>
        )}
      </section>
      <section>
        <h3>操作与提案 · {cards.length}</h3>
        {cards.map((card) => (
          <button
            type="button"
            key={card.id}
            onClick={() =>
              document.getElementById('assistant-action-' + card.id)?.scrollIntoView?.({ block: 'center' })
            }
          >
            {card.actionLabel} ·{' '}
            {conflicts[card.id] ??
              { pending: '待确认', confirmed: '已确认', rejected: '已取消', drafted: '已草拟' }[card.status]}
          </button>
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
export function AgentPage() {
  const { visit, host, thread } = useAssistant();
  const [left, collapse] = useState(() => typeof window !== 'undefined' && window.innerWidth < 800);
  const [right, hide] = useState(() => typeof window !== 'undefined' && window.innerWidth < 1200);
  useEffect(() => {
    function resize() {
      if (window.innerWidth < 1200) hide(true);
      if (window.innerWidth < 800) collapse(true);
    }
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const dest = host.path === '/agent' ? '/' : (host.returnUrl ?? host.path);
  return (
    <section data-testid="agent-page" className="fr-agent">
      <History collapsed={left} show={() => collapse(false)} />
      <div className="agent-main">
        <div className="agent-top">
          <button type="button" aria-expanded={!left} aria-label="切换历史对话" onClick={() => collapse(!left)}>
            <PanelLeft size={16} />
          </button>
          <strong>{thread?.title ?? 'Fasrun 助手'}</strong>
          <Button size="sm" data-testid="agent-companion" onClick={() => visit(dest)}>
            伴随抽屉模式
          </Button>
          <button type="button" aria-expanded={!right} onClick={() => hide(!right)}>
            会话信息
          </button>
        </div>
        <AssistantTrustBar />
        <AssistantCore welcome={<Welcome />} />
      </div>
      {!right && <SessionInfo />}
    </section>
  );
}
