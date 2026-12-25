import { useEffect, useState, useRef } from 'react';
import { PanelLeft, Plus, Search, Send, Sparkles, Select, Button, useFasrunLocale, createMessages } from '@fasrun/ui';
import type {
  AssistantConversationRecord,
  AssistantMessageRecord,
  AssistantPendingActionCard,
} from '@fasrun/plugin-entry-common';
import type { PortalAuthSession } from '../../auth.js';
import { portalApi, type TenantData, type WorkbenchSummary, type createAssistantClient } from '../api/portal-api.js';
import { LoginRedirect } from '../api/login.js';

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
  const title = 'Fasrun Agent · ' + msg(status);
  return (
    <button
      type="button"
      data-testid="agent-entry"
      className="fr-agent-entry"
      onClick={visit}
      aria-current={active ? 'page' : undefined}
      data-shell-tip={title}
      aria-label={title}
    >
      <span className="fr-agent-icon">
        <svg aria-hidden="true" width="15" height="15" viewBox="0 0 20 20" fill="none">
          <path
            d="M4.5 2.5H13L17.5 7V15.5A2 2 0 0 1 15.5 17.5H4.5A2 2 0 0 1 2.5 15.5V4.5A2 2 0 0 1 4.5 2.5Z"
            stroke="white"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path d="M7.8 8.8v2.8m4.4-2.8v2.8" stroke="white" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </span>
      <span className="fr-agent-name">Fasrun Agent</span>
      <span className="fr-agent-dot" data-state={status} aria-hidden="true" />
    </button>
  );
}

type Client = ReturnType<typeof createAssistantClient>;
type Gateway = Awaited<ReturnType<Client['gateway']>>;
export function AgentPage({
  session,
  onSummary,
  go,
  openWork,
  client,
  active,
  name,
  report,
  notify,
}: {
  session: PortalAuthSession | undefined;
  onSummary: (data: WorkbenchSummary | undefined) => void;
  go: (path: string) => void;
  openWork: (id: string) => void;
  client: Client | undefined;
  active: boolean;
  name: string;
  report: (state: AgentState | undefined) => void;
  notify: (text: string, tone: 'error') => void;
}) {
  const locale = useFasrunLocale();
  const msg = labels(locale);
  const [context, setContext] = useState<Pick<TenantData, 'workList' | 'processes'>>();
  useEffect(() => {
    if (!active || !session || !session.permissions.includes('work.view')) return;
    const controller = new AbortController();
    const { signal } = controller;
    void portalApi
      .load(session, '/agent', null, signal)
      .then((data) => {
        if (signal.aborted) return;
        onSummary(data.summary);
        setContext({
          workList: data.workList
            .slice()
            .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
            .slice(0, 3),
          processes: data.processes.slice(0, 3),
        });
      })
      .catch((error: unknown) => {
        if (!signal.aborted && !(error instanceof LoginRedirect)) notify(msg('未能加载最近的工作与工作流。'), 'error');
      });
    return () => controller.abort();
  }, [session, active, onSummary, notify, msg]);
  const [gateway, setGateway] = useState<Gateway>();
  const [history, setHistory] = useState<readonly AssistantConversationRecord[]>([]);
  const [thread, setThread] = useState<AssistantConversationRecord>();
  const [items, setItems] = useState<readonly AssistantMessageRecord[]>([]);
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [modelKey, setModel] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, reload] = useState(0);
  const [collapsed, collapse] = useState(() => typeof window === 'undefined' || window.innerWidth < 1100);
  useEffect(() => {
    const resize = () => {
      if (window.innerWidth <= 1100) collapse(true);
    };
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const input = useRef<HTMLTextAreaElement>(null);
  const stream = useRef<HTMLDivElement>(null);
  const models = gateway?.status === 'ready' ? gateway.models : [];
  const key = (m: (typeof models)[number]) => JSON.stringify([m.provider, m.modelId]);
  const selected = models.find((m) => key(m) === modelKey) ?? models[0];
  const state = gateway?.status;
  const label = msg(
    !state
      ? '正在连接'
      : state === 'ready'
        ? '网关已连接'
        : state === 'unconfigured'
          ? '团队尚未接入模型网关'
          : state === 'select-team'
            ? '请选择具体团队'
            : '网关不可用',
  );
  const waiting = items.some((m) => m.pendingActionCard?.status === 'pending');
  useEffect(() => {
    report(busy ? '运行中' : waiting ? '待确认' : state && state !== 'ready' ? '离线' : undefined);
  }, [busy, waiting, state, report]);
  useEffect(() => {
    if (!active) return;
    if (!client) {
      setGateway({ status: 'unavailable' });
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    setGateway(undefined);
    void client
      .gateway(signal)
      .then((g) => {
        if (!signal.aborted) setGateway(g);
      })
      .catch(() => {
        if (!signal.aborted) setGateway({ status: 'unavailable' });
      });
    void client
      .history()
      .then((rows) => {
        if (!signal.aborted) setHistory(rows);
      })
      .catch((e: unknown) => {
        if (!signal.aborted && !(e instanceof LoginRedirect)) notify(msg('无法加载对话，请重试。'), 'error');
      });
    return () => controller.abort();
  }, [active, client, retry, msg, notify]);
  useEffect(() => {
    if (stream.current) stream.current.scrollTop = stream.current.scrollHeight;
  }, [items, active]);
  if (!active) return null;
  const filtered = history.filter((c) => c.title.toLowerCase().includes(query.trim().toLowerCase()));
  const hour = new Date().getHours();
  const prompts = ['拆解工作计划', '总结当前进展', '查找相关规格'];
  async function perform(task: (c: Client) => Promise<void>) {
    if (busy || !client) return;
    setBusy(true);
    try {
      await task(client);
    } catch (err) {
      if (!(err instanceof LoginRedirect)) notify(msg('操作失败，请重试。'), 'error');
    } finally {
      setBusy(false);
    }
  }
  function start(c?: AssistantConversationRecord) {
    if (busy) return;
    if (window.innerWidth < 1100) collapse(true);
    if (!c) {
      setThread(undefined);
      setItems([]);
      setDraft('');
      input.current?.focus();
      return;
    }
    void perform(async (api) => {
      const rows = await api.conversation(c.id);
      setThread(c);
      setItems(rows);
      setDraft('');
    });
  }
  function send() {
    const message = draft.trim();
    if (!message || !selected) return;
    void perform(async (api) => {
      const result = await api.send(message, '/agent', thread?.id, undefined, selected);
      setThread(result.conversation);
      setHistory((old) => [result.conversation, ...old.filter((c) => c.id !== result.conversation.id)]);
      setItems((old) => [...old, result.userMessage, result.assistantMessage]);
      setDraft('');
    });
  }
  function decide(card: AssistantPendingActionCard, decision: 'confirm' | 'reject') {
    void perform(async (api) => {
      const result = await api.decide(card, decision);
      setItems((old) =>
        old.map((m) =>
          m.pendingActionCard?.id === card.id ? { ...m, pendingActionCard: { ...card, status: result.status } } : m,
        ),
      );
    });
  }
  return (
    <section className="fr-agent" data-testid="agent-page" aria-label="Fasrun Agent" data-fasrun-form="">
      {!collapsed && (
        <aside>
          <strong>
            <Sparkles size={17} />
            Fasrun Agent
          </strong>
          <Button disabled={busy} onClick={() => start()} variant="primary">
            <Plus size={15} />
            {msg('新建对话')}
          </Button>
          <label>
            <Search size={15} />
            <input
              placeholder={msg('搜索历史对话')}
              value={query}
              aria-label={msg('搜索历史对话')}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <small>{msg('历史对话')}</small>
          {filtered.length === 0 && <small>{msg('暂无对话')}</small>}
          {filtered.map((c) => (
            <button
              key={c.id}
              className="agent-thread"
              aria-pressed={thread?.id === c.id}
              disabled={busy}
              onClick={() => start(c)}
            >
              {c.title}
            </button>
          ))}
        </aside>
      )}
      <div className="agent-main">
        <header>
          <Button
            iconOnly
            variant="ghost"
            aria-label={msg('历史对话')}
            aria-expanded={!collapsed}
            onClick={() => collapse(!collapsed)}
          >
            <PanelLeft size={16} />
          </Button>
          <b>{thread?.title ?? msg('新建对话')}</b>
          <span data-ready={!!selected}>{label}</span>
          {collapsed && (
            <Button iconOnly aria-label={msg('新建对话')} disabled={busy} onClick={() => start()}>
              <Plus size={16} />
            </Button>
          )}
        </header>
        <div className="agent-body" ref={stream}>
          {!thread ? (
            <div className="agent-greeting">
              <h1>
                <Sparkles size={24} />
                {msg(hour < 12 ? '上午好' : hour < 18 ? '下午好' : '晚上好')}
                {locale === 'en' ? ', ' : '，'}
                {name}
              </h1>
              <p>{msg('结合现行规格、工作和执行记录，协助你推进研发任务。')}</p>
            </div>
          ) : (
            <div role="log">
              {items.map((item) => {
                const card = item.pendingActionCard;
                return (
                  <article key={item.id} data-role={item.role}>
                    <b>{item.role === 'user' ? name : 'Fasrun Agent'}</b>
                    <p>{item.content}</p>
                    {item.sources.map((src, i) => (
                      <small key={i}>{src.label}</small>
                    ))}
                    {card && (
                      <section>
                        <b>
                          {card.actionLabel} · {card.targetObject}
                        </b>
                        {card.requiresSecondApprover && <p>{msg('需要另一位管理员确认')}</p>}
                        {card.status === 'pending' ? (
                          <div>
                            <Button
                              disabled={busy || !selected || card.targetObject === 'wrk_current'}
                              onClick={() => decide(card, 'confirm')}
                            >
                              {msg('确认')}
                            </Button>
                            <Button disabled={busy || !selected} onClick={() => decide(card, 'reject')}>
                              {msg('拒绝')}
                            </Button>
                          </div>
                        ) : (
                          msg(card.status === 'rejected' ? '已拒绝' : card.status === 'drafted' ? '已起草' : '已确认')
                        )}
                      </section>
                    )}
                  </article>
                );
              })}
            </div>
          )}
          {busy && <p role="status">{msg('运行中')}…</p>}
        </div>
        <div className="agent-compose">
          <div className="agent-box">
            <textarea
              aria-label={msg('向 Fasrun Agent 提问…')}
              placeholder={selected ? msg('向 Fasrun Agent 提问…') : label}
              ref={input}
              value={draft}
              maxLength={4000}
              disabled={!selected || busy}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <div>
              {selected ? (
                <Select aria-label={msg('选择模型')} disabled={busy} value={key(selected)} onValueChange={setModel}>
                  {models.map((m) => (
                    <option key={key(m)} value={key(m)}>
                      {m.modelId}
                    </option>
                  ))}
                </Select>
              ) : (
                <Button size="sm" disabled={!state} onClick={() => reload((r) => r + 1)}>
                  {msg('重试')}
                </Button>
              )}
              <Button
                iconOnly
                variant="primary"
                aria-label={msg('发送')}
                disabled={!selected || busy || !draft.trim()}
                onClick={send}
              >
                <Send size={16} />
              </Button>
            </div>
          </div>
          {!thread && selected && (
            <div className="agent-prompts">
              {prompts.map((prompt) => (
                <Button
                  key={prompt}
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    setDraft(msg(prompt));
                    input.current?.focus();
                  }}
                >
                  {msg(prompt)}
                </Button>
              ))}
            </div>
          )}
          {!thread && context && (
            <div className="agent-recent">
              <section>
                <h2>{msg('最近更新的工作')}</h2>
                {!context.workList.length && <small>{msg('暂无工作')}</small>}
                {context.workList.map((w) => (
                  <button type="button" className="agent-thread" key={w.id} onClick={() => openWork(w.id)}>
                    {w.title}
                  </button>
                ))}
              </section>
              <section>
                <h2>{msg('工作流')}</h2>
                {!context.processes.length && <small>{msg('暂无工作流')}</small>}
                {context.processes.map((flow) => (
                  <button type="button" className="agent-thread" key={flow.id} onClick={() => go('/knowledge')}>
                    {flow.name}
                  </button>
                ))}
              </section>
            </div>
          )}
          {!thread && history.length > 0 && (
            <section>
              <h2>{msg('最近对话')}</h2>
              {history.slice(0, 4).map((c) => (
                <button className="agent-thread" key={c.id} onClick={() => start(c)} disabled={busy}>
                  {c.title}
                </button>
              ))}
            </section>
          )}
        </div>
      </div>
    </section>
  );
}
