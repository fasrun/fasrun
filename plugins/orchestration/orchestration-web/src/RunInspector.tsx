import { RunIds, RunLogs } from './RunDetails.js';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Clock,
  GitBranch,
  MessageSquare,
  Monitor,
  Sparkles,
  ProviderLogo,
  Search,
  Send,
  Terminal,
  User,
  formatDurationChinese,
  formatCostDisplay,
} from '@fasrun/ui';
import type { InspectorContext } from './WorkInspector.js';
import type { DetailedWorkModel } from './types.js';
import { specLabel } from './work-stages.js';
import { DownloadIcon, useWorkAnswer, type WorkDecision } from './WorkListPanels.js';

type Run = InspectorContext['runs'][number];
type Props = {
  work: DetailedWorkModel;
  run: Run | undefined;
  canViewCost: boolean;
  planned: InspectorContext['planned'];
  loading: boolean;
  failed: boolean;
};
const executors = { 'claude-code': 'Claude Code', codex: 'Codex', agy: 'Google Antigravity' };
const statuses: Record<string, string> = {
  queued: '排队中',
  preparing: '准备中',
  running: '执行中',
  waiting_input: '等待输入',
  completed: '已完成',
  failed: '失败',
  cancelled: '已取消',
  taken_over: '已接管',
};
function summary({ work, run, canViewCost, planned, loading, failed }: Props) {
  const mode = run?.callMode ?? work.callMode;
  const state = run?.status ?? (!loading && !failed && work.status === 'waiting_input' ? 'waiting_input' : undefined);
  const cost =
    mode === 'personal_subscription'
      ? '个人订阅'
      : run?.costCents != null
        ? formatCostDisplay({ callMode: 'team_api', costCents: run.costCents }).displayText
        : '¥—';
  const tokens =
    run?.tokens == null
      ? '—'
      : run.tokens >= 1000 && run.tokens % 1000 === 0
        ? run.tokens / 1000 + 'k'
        : run.tokens.toLocaleString();
  const usage = mode === 'personal_subscription' ? cost : canViewCost ? cost + ' · ' + tokens + ' tokens' : '';
  return {
    agent: run?.executorKey
      ? executors[run.executorKey]
      : planned?.executor === 'auto' && !run
        ? '自动选择执行器'
        : '执行器待定',
    machine: run ? run.machine : (planned?.machine ?? (planned?.auto ? '自动调度' : '机器待定')),
    branch: run ? run.branchName : (planned?.branch ?? work.launch?.branch),
    mode: mode === 'team_api' ? '团队 API' : mode === 'personal_subscription' ? '个人订阅' : '—',
    usage,
    state,
    status: state ? (statuses[state] ?? state) : loading ? '加载中' : failed ? '加载失败' : '尚未执行',
    title: '执行 #' + (run?.attemptNumber ?? '—'),
  };
}
function RunClock({ run, loading, failed }: Pick<Props, 'run' | 'loading' | 'failed'>) {
  const [now, setNow] = useState(Date.now);
  const running = run?.status === 'running' && !run.finishedAt;
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running, run?.id]);
  const started = Date.parse(run?.startedAt ?? '');
  const updated = Date.parse(run?.updatedAt ?? '');
  const finished = Date.parse(run?.finishedAt ?? '');
  const base = run?.activeElapsedMs ?? 0;
  const snapshot = base > 0 && Number.isFinite(updated) ? updated : started;
  const elapsed =
    running && Number.isFinite(snapshot)
      ? base + Math.max(0, now - snapshot)
      : !base && Number.isFinite(started) && Number.isFinite(finished) && run?.activeElapsedMs == null
        ? Math.max(0, finished - started)
        : base;
  return (
    <span className="wr-clock">
      <Clock size={13} />
      已运行 {loading || failed ? '—' : formatDurationChinese(elapsed)}
    </span>
  );
}
export function RunHeading(
  props: Props & { controls: ReactNode; context: InspectorContext | undefined; back: () => void; list: () => void },
) {
  const { work, run } = props;
  const { title, status, state, agent, mode, usage, machine, branch } = summary(props);
  return (
    <div className="wi wi-heading wr-heading" data-full="true">
      <div className="wi-line wi-top">
        工作 ›{' '}
        <button className="wr-link" onClick={props.back}>
          {work.key} {work.title}
        </button>{' '}
        › <b title={run?.id ?? '尚无执行编号'}>{title}</b>
      </div>
      <div className="wi-line wi-title">
        <h2>{title}</h2>
        <span className="wi-status" data-state={state}>
          {state === 'waiting_input' && <MessageSquare size={12} />}
          {status}
        </span>
        <div className="wi-actions wi-line">
          {usage && (
            <code
              className="wr-usage"
              title={
                props.canViewCost && run?.promptTokens != null && run.completionTokens != null
                  ? title +
                    ' · 输入 ' +
                    run.promptTokens.toLocaleString() +
                    ' · 输出 ' +
                    run.completionTokens.toLocaleString() +
                    ' tokens'
                  : '本次执行费用和用量，未统计的项目显示为横线'
              }
            >
              {usage}
            </code>
          )}
          {props.controls}
          <button className="wr-link" onClick={props.list}>
            返回执行列表
          </button>
        </div>
      </div>
      {run && props.context && <RunIds run={run} context={props.context} />}
      <div className="wi-line wr-meta">
        {machine && (
          <span>
            <Monitor size={13} />
            {machine}
          </span>
        )}
        {run?.executorKey ? (
          <span>
            <ProviderLogo platform={run.executorKey === 'agy' ? 'google-antigravity' : run.executorKey} size={13} />
            {agent}
          </span>
        ) : (
          !run && (
            <span>
              <Sparkles size={13} />
              {agent}
            </span>
          )
        )}
        {branch && (
          <span>
            <GitBranch size={13} />
            <code>
              {!run && '目标分支 '}
              {branch}
            </code>
          </span>
        )}
        <RunClock run={run} loading={props.loading} failed={props.failed} />
        <span>
          <User size={13} />
          代表 {work.triggerMemberName}（触发人）
        </span>{' '}
        · 模型调用：{mode}
      </div>
    </div>
  );
}
export function RunBody(
  props: Props & {
    context: InspectorContext | undefined;
    timeline: ReactNode;
    decision: WorkDecision | undefined;
    waited: string;
    fallback: ReactNode;
    error: ReactNode;
  },
) {
  const { work, run, context, decision, waited } = props;
  const { agent, mode, usage, status, state, machine, branch, title } = summary(props);
  const [chat, setChat] = useState(false);
  const [query, setQuery] = useState('');
  const { answer, setAnswer, selected, open, submit, input, confirmation } = useWorkAnswer(decision);
  const canReply = !!decision && !decision.busy && (decision.custom || !!selected?.requireNote);
  const author = run ? agent + ' · ' + title : work.sourceChannel + ' · 澄清分级';
  const at = decision?.createdAt ? new Date(decision.createdAt) : undefined;
  const time =
    at && Number.isFinite(at.getTime())
      ? at.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
      : '';
  const events =
    context?.auditEvents
      ?.filter((e) => e.runId === run?.id && !!run)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)) ?? [];
  const match = (s: string) => s.toLowerCase().includes(query.trim().toLowerCase());
  const filtered = events.filter((e) => match(e.action));
  const showQuestion =
    decision && match([decision.prompt, author, time, ...decision.options.map((o) => o.label)].join(' '));
  const showPrompt = match(work.key + ' ' + work.title);
  const terminalName = [run?.executorKey === 'agy' ? agent : run?.executorKey, machine?.split('（')[0], branch]
    .filter(Boolean)
    .join(' — ');
  const specVersion = Math.max(0, ...(context?.layers ?? []).map((l) => l.version));
  const fields = [
    ['执行器', agent],
    ['机器', machine ?? '—'],
    ['模型调用', mode],
    [run ? '分支' : '目标分支', branch ?? '—'],
    ['规格', specLabel(work) + (specVersion ? ' · v' + specVersion : '')],
  ];
  return (
    <div className="wi wi-content wr-body" data-full="true" data-testid="work-run-detail">
      <div className="wi-scroll">
        <div className="wi-side">
          {props.timeline}
          <section className="wi-card">
            <h3>本次执行</h3>
            {fields.map(([key, val]) => (
              <p key={key}>
                <small>{key}</small>
                <b>{val}</b>
              </p>
            ))}
          </section>
        </div>
        <section className="wi-card wr-panel">
          <div className="wi-line wr-toolbar">
            <div className="wi-line">
              <button aria-pressed={chat} onClick={() => setChat(true)}>
                <MessageSquare size={13} />
                对话
              </button>
              <button aria-pressed={!chat} onClick={() => setChat(false)}>
                <Terminal size={13} />
                终端
              </button>
            </div>
            <label className="wi-line wi-right field-frame field-search">
              <Search size={13} />
              <input
                type="search"
                aria-label={chat ? '搜索对话' : '搜索终端输出'}
                placeholder="搜索终端输出"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <button disabled title="当前未开放日志导出">
              <DownloadIcon />
              导出
            </button>
          </div>
          <div className={'wr-output' + (chat ? ' wr-chat' : '')}>
            {!chat && (
              <div className="wi-line wr-bar wr-topbar">
                <i />
                <i />
                <i />
                <code title={terminalName}>{terminalName || '终端'}</code>
                <span className="wi-right" data-state={state}>
                  {status}
                </span>
              </div>
            )}
            <div className="wr-lines">
              {props.error ||
                (!context ? (
                  '正在读取执行记录…'
                ) : chat ? (
                  showQuestion ? (
                    <article className="wr-message">
                      <header>
                        {author}
                        {time && (
                          <>
                            {' '}
                            · <time dateTime={decision.createdAt}>{time}</time>
                          </>
                        )}
                      </header>
                      {run ? decision.prompt : decision.prompt.replace(/\s*\r?\n\s*/g, ' ')}
                    </article>
                  ) : (
                    <div className="wr-empty">{decision ? '没有匹配的消息' : '暂无对话消息。'}</div>
                  )
                ) : (
                  <>
                    <div className="wr-intro">
                      <div className="wi-line">
                        <strong>✶ {agent}</strong>
                        <span className="wi-right">{title}</span>
                      </div>
                      <div>
                        仓库 <span>{work.repository || '—'}</span>
                        {branch && (
                          <>
                            {' '}
                            · {run ? 'branch: ' : '目标分支 '}
                            <code>{branch}</code>
                          </>
                        )}
                      </div>
                    </div>
                    {showPrompt && (
                      <div className="wr-prompt">
                        {work.key} · {work.title}
                      </div>
                    )}
                    {!run ? (
                      <small>尚未发起执行，暂无终端输出。</small>
                    ) : context.loadLogs ? (
                      <RunLogs run={run} context={context} query={query} />
                    ) : context.auditEvents === undefined ? (
                      <small>当前无权查看执行日志。</small>
                    ) : !events.length ? (
                      <small>暂无可用的执行日志。</small>
                    ) : (
                      filtered.map((e) => (
                        <div className="wr-event" key={e.id}>
                          <strong>执行事件</strong>
                          <code>（{e.action}）</code>
                          <time dateTime={e.createdAt} title={new Date(e.createdAt).toLocaleString('zh-CN')}>
                            {new Date(e.createdAt).toLocaleTimeString('zh-CN', { hour12: false })}
                          </time>
                        </div>
                      ))
                    )}
                    {showQuestion && (
                      <div className="wr-event wr-ask">
                        <strong>{run ? '执行提问' : '澄清提问'}</strong>
                        <code>（等待输入）</code>
                        <small>{waited}</small>
                      </div>
                    )}
                    {query.trim() && !showPrompt && !filtered.length && !showQuestion && <small>没有匹配的记录</small>}
                  </>
                ))}
              {decision && showQuestion && (!chat || !decision.custom || selected?.requireNote) && (
                <div className="wr-question">
                  {!chat && <div>{decision.prompt}</div>}
                  {decision.options.length > 0 && (
                    <div className="wi-line">
                      {decision.options.map((option, index) => (
                        <button
                          key={option.id}
                          disabled={decision.busy}
                          aria-pressed={option.requireNote ? selected === option : undefined}
                          onClick={() => (option.requireNote ? open(option.id) : submit(option))}
                        >
                          <span>[{index + 1}]</span> {option.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {props.fallback}
            </div>
            {!chat && (
              <div className="wi-line wr-bar wr-bottom">
                {agent} · {mode}
                <span className="wi-right">{usage && usage + ' · '}UTF-8</span>
              </div>
            )}
          </div>
          <form
            className="wi-line wr-compose"
            onSubmit={(e) => {
              e.preventDefault();
              if (canReply && showQuestion) submit(selected?.requireNote ? selected : undefined);
            }}
          >
            <input
              ref={input}
              aria-label="回答当前提问"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              disabled={!canReply || !showQuestion}
              placeholder={
                selected?.requireNote
                  ? selected.label + ' · 请补充说明'
                  : !decision
                    ? '暂无可回答的提问'
                    : !decision.custom
                      ? '请在上方选择回答'
                      : !run
                        ? '输入澄清回答…'
                        : '回答当前提问，例如：先跑全部单元测试再提交…'
              }
            />

            <button className="wi-brand" type="submit" disabled={!canReply || !showQuestion || !answer.trim()}>
              <Send size={13} />
              发送
            </button>
          </form>
          {confirmation}
        </section>
      </div>
    </div>
  );
}
