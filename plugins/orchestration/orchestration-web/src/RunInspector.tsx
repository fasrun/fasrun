import { workExecutorNames as executors } from '@fasrun/plugin-orchestration-common';
import { runModel } from './run-model.js';
import { terminalIdentity } from './terminal-stream.js';
import { RunTerminal } from './RunTerminal.js';
import { RunStatusBadge, runStatus, isLiveRun } from './RunStatus.js';
import { stageLabel } from './run-model.js';
import { QueueReason, useRunLogs } from './RunDetails.js';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Clock,
  RefreshCw,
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
export function displayRunBranch(branch: string, id: string, key?: string) {
  const prefix = 'fasrun/' + id + '/';
  if (!branch.startsWith(prefix + 'attempt-')) return branch;
  const attempt = branch.slice(prefix.length);
  return key && /^WRK-\d+$/.test(key) ? 'fasrun/' + key + '/' + attempt : attempt;
}
const compactTokens = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

export function formatRunTokens(tokens: number | undefined) {
  return (tokens == null ? '—' : compactTokens.format(tokens)) + ' tokens';
}

export function runSummary({ work, run, canViewCost, planned, loading, failed }: Props) {
  const mode = run?.callMode ?? work.callMode;
  const state = run?.status ?? (!loading && !failed && work.status === 'waiting_input' ? 'waiting_input' : undefined);
  const cost =
    mode === 'personal_subscription'
      ? '¥0.00'
      : run?.costCents != null
        ? formatCostDisplay({ callMode: 'team_api', costCents: run.costCents }).displayText
        : '¥—';
  const canViewUsage = mode === 'personal_subscription' || canViewCost;
  const tokens = canViewUsage ? run?.tokens : undefined;
  const usage = canViewUsage ? cost + ' · ' + formatRunTokens(tokens) : '';
  const machineInfo = run ?? planned;
  const machine = machineInfo?.machine;
  const machineLabel =
    machine && machineInfo?.machineOwner ? machine + '（' + machineInfo.machineOwner + '）' : machine;
  const branchName = run ? run.branchName : (planned?.branch ?? work.launch?.branch);
  // Only abbreviate the system-generated branch. Keep the real Git ref in the tooltip.
  const branch = branchName && displayRunBranch(branchName, work.id, work.key);
  return {
    agent: run?.executorKey
      ? executors[run.executorKey]
      : planned?.executor && !run
        ? planned.executor === 'auto'
          ? '自动选择执行器'
          : executors[planned.executor]
        : '执行器待定',
    machine:
      machineLabel ||
      (run ? (run.status === 'queued' ? '等待派工' : '未记录执行机器') : planned?.auto ? '自动调度' : '机器待定'),
    machineTitle: [machineLabel, machineInfo?.nodeCode].filter(Boolean).join(' · '),
    branch,
    branchName,
    mode: mode === 'team_api' ? '团队 API' : mode === 'personal_subscription' ? '个人订阅' : '—',
    usage,
    usageTitle: tokens == null ? undefined : cost + ' · ' + tokens.toLocaleString() + ' tokens',
    state,
    status: state ? (runStatus(state)?.label ?? state) : loading ? '加载中' : failed ? '加载失败' : '尚未执行',
    title: run?.executionCode ?? '执行 #' + (run?.attemptNumber ?? '—'),
  };
}
export function runElapsed(run: Run | undefined, now: number) {
  const running = run?.status === 'running' && !run.finishedAt;
  const started = Date.parse(run?.startedAt ?? '');
  const updated = Date.parse(run?.updatedAt ?? '');
  const finished = Date.parse(run?.finishedAt ?? '');
  const base = run?.activeElapsedMs ?? 0;
  const snapshot = base > 0 && Number.isFinite(updated) ? updated : started;
  if (running && Number.isFinite(snapshot)) return base + Math.max(0, now - snapshot);
  if (base > 0) return base;
  // A control-plane cancellation can finish the run before the node reports its active time.
  if (Number.isFinite(started) && finished >= started) return finished - started;
  return undefined;
}
export function RunClock({ run, stage, compact }: { run: Run | undefined; stage?: boolean; compact?: boolean }) {
  const [now, setNow] = useState(Date.now);
  const running = run?.status === 'running' && !run.finishedAt;
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running, run?.id]);
  const elapsed = runElapsed(run, now);
  const wallTime = !running && !run?.activeElapsedMs && elapsed != null;
  const seconds = elapsed == null ? 0 : Math.floor(elapsed / 1000) % 60;
  const duration =
    elapsed == null
      ? '—'
      : formatDurationChinese(elapsed) + (elapsed >= 3600000 && seconds ? ' ' + seconds + ' 秒' : '');
  if (compact) {
    const minutes = elapsed == null ? 0 : Math.floor(elapsed / 60000);
    return (
      <span className="wr-clock" title="已运行">
        {minutes ? minutes + ' 分 ' + String(seconds).padStart(2, '0') + ' 秒' : duration}
      </span>
    );
  }
  if (stage)
    return (
      <>
        {duration} · {runStatus('running')?.label}
      </>
    );
  return (
    <span className="wr-clock" title={wallTime ? '按开始和结束时间计算，可能包含等待时间' : undefined}>
      <Clock size={13} />
      {wallTime ? '已历时' : '已运行'} {duration}
    </span>
  );
}
export function RunHeading(
  props: Props & { controls: ReactNode; context: InspectorContext | undefined; back: () => void; list: () => void },
) {
  const { work, run } = props;
  const [copyMessage, setCopyMessage] = useState('');
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(title);
      setCopyMessage('已复制');
    } catch {
      setCopyMessage('请手动复制');
    }
  }
  const { title, status, state, agent, mode, usage, usageTitle, machine, machineTitle, branch, branchName } =
    runSummary(props);
  const code = run?.executionCode ? (
    <button
      type="button"
      className="wr-link wr-copy"
      aria-label={'复制执行编号 ' + title}
      title="点击复制执行编号"
      onClick={() => void copyCode()}
    >
      {title}
    </button>
  ) : (
    <b title={run?.id ?? '尚无执行编号'}>{title}</b>
  );
  return (
    <div className="wi wi-heading wr-heading" data-full="true">
      <div className="wi-line wi-title wi-top">
        <button className="wr-link wr-crumb" title={work.key + ' ' + work.title} onClick={props.back}>
          工作规格
        </button>{' '}
        /<h2>{run ? code : '执行详情'}</h2>
        {copyMessage && <small role="status">{copyMessage}</small>}
        {run?.stageRole && <span className="wi-kind">{stageLabel(run.stageRole)}</span>}
        <RunStatusBadge state={state} className="wi-status" fallback={status} />
        <div className="wi-actions wi-line">
          {usage && (
            <code
              className="wr-usage"
              title={
                (props.canViewCost || mode === '个人订阅') && run?.promptTokens != null && run.completionTokens != null
                  ? title +
                    ' · 输入 ' +
                    run.promptTokens.toLocaleString() +
                    ' · 输出 ' +
                    run.completionTokens.toLocaleString() +
                    ' tokens'
                  : (usageTitle ?? '本次执行费用和用量，未统计的项目显示为横线')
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
      <div className="wi-line wr-meta">
        {machine && (
          <span title={machineTitle}>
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
        {run && <span>{runModel(run).description}</span>}
        {branch && (
          <span>
            <GitBranch size={13} />
            <code title={branchName}>
              {!run && '目标分支 '}
              {branch}
            </code>
          </span>
        )}
        <RunClock run={run} />
        <span>
          <User size={13} />
          代表 {work.triggerMemberName}（触发人）
        </span>{' '}
        <span>· 模型调用：{mode}</span>
      </div>
      {run && props.context && state === 'queued' && <QueueReason run={run} context={props.context} />}
    </div>
  );
}
export function RunBody(
  props: Props & {
    context: InspectorContext | undefined;
    controls: ReactNode;
    timeline: ReactNode;
    heading: ReactNode;
    panelId: string;
    labelledBy: string;
    decision: WorkDecision | undefined;
    fallback: ReactNode;
    error: ReactNode;
  },
) {
  const { work, run, context, decision } = props;
  const { agent, mode, usage, usageTitle, status, state, machine, machineTitle, branch, branchName, title } =
    runSummary(props);
  const [chat, setChat] = useState(!!decision || (run?.status === 'waiting_input' && !!props.fallback));
  const [query, setQuery] = useState('');
  const { logs, empty, failed: logError, refresh } = useRunLogs(run, context?.loadLogs, query);
  const reported = useMemo(() => terminalIdentity(logs), [logs]);
  const version = reported.version || run?.executorVersion || run?.installedVersion;
  const model = (run ? runModel(run).id : undefined) ?? reported.model;
  const canReadLogs = !!run && !!context?.loadLogs && state !== 'queued';
  const showStream = !chat && canReadLogs && !!logs?.length;
  const lineCount = logs?.reduce((total, item) => total + item.text.replace(/\n$/, '').split('\n').length, 0);
  function exportLogs() {
    if (!logs?.length || !run) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(
      new Blob([logs.map((item) => item.stream + '  ' + item.text).join('\n')], { type: 'text/plain;charset=utf-8' }),
    );
    link.download = (run.executionCode ?? 'execution-' + run.attemptNumber) + '.log';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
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
  const history = context?.conversations?.filter((c) => c.runId === run?.id) ?? [];
  const messages = history.filter((c) => match(c.question + ' ' + c.answer));
  const showQuestion =
    decision && match([decision.prompt, author, time, ...decision.options.map((o) => o.label)].join(' '));
  const showPrompt = match(work.key + ' ' + work.title);
  const terminalName = [run?.executorKey === 'agy' ? agent : run?.executorKey, (run ?? props.planned)?.machine, branch]
    .filter(Boolean)
    .join(' — ');
  const specVersion = Math.max(0, ...(context?.layers ?? []).map((l) => l.version));
  const fields = [
    ['执行器', agent],
    ...(run
      ? [
          ['执行器版本', version ?? '未记录'],
          ['推理强度', runModel(run).effort ?? '默认'],
          ['路由依据', run.modelRoutingReason ?? '未记录'],
        ]
      : []),
    ['机器', machine, machineTitle || machine],

    [run ? '分支' : '目标分支', branch ?? '—', branchName],
    ['规格', specLabel(work) + (specVersion ? ' · v' + specVersion : '')],
  ];
  return (
    <div
      className="wi wi-content wr-body"
      data-full="true"
      data-testid="work-run-detail"
      role="tabpanel"
      id={props.panelId}
      aria-labelledby={props.labelledBy}
    >
      <div className="wi-scroll">
        {props.heading}
        <div className="wi-side">
          <section className="wi-card">
            <h3>模型与用量</h3>
            {run && (
              <p>
                <small>模型</small>
                <b>{runModel(run).label}</b>
              </p>
            )}
            <p>
              <small>模型调用</small>
              <b>{mode}</b>
            </p>
            {usage && (
              <p title={usageTitle}>
                <small>总用量</small>
                <b>{usage}</b>
              </p>
            )}
            {usage && run?.promptTokens != null && run.completionTokens != null && (
              <small>
                输入 {run.promptTokens.toLocaleString()} · 输出 {run.completionTokens.toLocaleString()} tokens
              </small>
            )}
            {mode === '个人订阅' && <p>本机订阅，仅统计 Token，不计入团队预算</p>}
          </section>
          <section className="wi-card">
            <h3>运行环境</h3>
            {fields.map(([key, val, tooltip]) => (
              <p key={key}>
                <small>{key}</small>
                <b title={tooltip ?? val}>{val}</b>
              </p>
            ))}
          </section>
          {context?.deliverySummary && run && context.evidenceRunId === run.id && (
            <section className="wi-card">
              <h3>提交与改动文件</h3>
              <code>{context.deliverySummary.commitSha}</code>
              {context.deliverySummary.changedFiles.map((file) => (
                <p key={file}>{file}</p>
              ))}
            </section>
          )}
          {props.timeline}
        </div>
        <section className="wi-card wr-panel">
          <div className="wi-line wr-toolbar">
            <div className="wi-line">
              <button aria-pressed={chat} onClick={() => setChat(true)}>
                <MessageSquare size={13} />
                对话
              </button>
              <button aria-pressed={!chat} onClick={() => setChat(false)}>
                <Terminal size={13} className="wi-terminal" />
                终端
              </button>
            </div>
            {state === 'running' && (
              <span className="wr-live" data-state={state}>
                Agent 终端运行中{lineCount != null && ' · ' + lineCount + ' 行'}
              </span>
            )}
            <div className="wi-line wi-right wr-tools">
              {!showStream && (
                <div className="wi-line wr-search field-frame field-search">
                  <Search size={13} />
                  <input
                    type="search"
                    aria-label={chat ? '搜索对话' : '搜索终端输出'}
                    placeholder={chat ? '搜索对话' : '搜索终端输出'}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
              )}
              {!chat && canReadLogs && (
                <button className="wr-refresh" type="button" aria-label="刷新日志" title="刷新日志" onClick={refresh}>
                  <RefreshCw size={13} />
                  刷新日志
                </button>
              )}
              <button
                type="button"
                disabled={chat || !canReadLogs || !logs?.length}
                onClick={exportLogs}
                title="导出本次执行的脱敏日志"
              >
                <DownloadIcon />
                导出
              </button>
            </div>
          </div>
          <div className={'wr-output' + (chat ? ' wr-chat' : '')}>
            {!chat && (
              <div className="wi-line wr-bar wr-topbar">
                <i />
                <i />
                <i />
                <code title={branchName ?? terminalName}>{terminalName || '终端'}</code>
                <RunStatusBadge className="wi-right" state={state} fallback={status} />
              </div>
            )}
            <div className="wr-lines" data-streaming={showStream}>
              {!chat && logError && !!logs?.length && <span role="alert">刷新失败，已保留上次日志</span>}
              {props.error ||
                (!context ? (
                  '正在读取执行记录…'
                ) : chat ? (
                  <>
                    {messages.map((m) => (
                      <article className="wr-message" key={m.id}>
                        <header>
                          {author} · {new Date(m.createdAt).toLocaleString()}
                        </header>
                        {m.question}
                        <header>我 {m.resolvedAt && new Date(m.resolvedAt).toLocaleString()}</header>
                        {m.answer}
                      </article>
                    ))}
                    {showQuestion ? (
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
                      !messages.length && (
                        <div className="wr-empty">
                          {decision || history.length ? '没有匹配的消息' : '暂无对话消息。'}
                        </div>
                      )
                    )}
                  </>
                ) : (
                  <>
                    <div className="wr-intro">
                      <div className="wi-line">
                        <strong>✶ {agent}</strong>
                        <span
                          title={
                            reported.version || run?.executorVersion
                              ? '执行时版本'
                              : run?.installedVersion
                                ? '节点最近上报的安装版本，历史执行版本可能不同'
                                : undefined
                          }
                        >
                          {version ? 'v' + version.replace(/^v/i, '') : '版本未上报'}
                        </span>
                        <code>· {model || '模型未上报'}</code>
                        {run?.traceId && context.canObserve && (
                          <a
                            className="wi-right"
                            title="查看调用链路"
                            aria-label={title + ' 查看调用链路'}
                            href={
                              '/admin/traces?' +
                              new URLSearchParams({
                                work: context.workKey ?? work.key,
                                ...(run.executionCode ? { execution: run.executionCode } : {}),
                                trace: run.traceId,
                              }).toString()
                            }
                          >
                            ↗
                          </a>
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
                      state === 'queued' ? (
                        <small>等待调度…</small>
                      ) : logError && !logs?.length ? (
                        <span role="alert">日志读取失败</span>
                      ) : (
                        <RunTerminal
                          executor={run.executorKey === 'codex' ? 'codex' : agent}
                          model={model}
                          logs={logs}
                          empty={empty}
                          query={query}
                          onQuery={setQuery}
                          live={isLiveRun(state)}
                          running={
                            state === 'running' && (
                              <>
                                <RunClock run={run} />
                                {usage && ' · ' + usage}
                              </>
                            )
                          }
                        />
                      )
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
                    {!context.loadLogs && query.trim() && !showPrompt && !filtered.length && !showQuestion && (
                      <small>没有匹配的记录</small>
                    )}
                  </>
                ))}
              {chat && decision && showQuestion && decision.options.length > 0 && (
                <div className="wr-question">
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
                </div>
              )}
              {chat && props.fallback}
            </div>
            {!chat && (
              <div className="wi-line wr-bar wr-bottom">
                {agent} · {mode}
                <span className="wi-right" title={usageTitle}>
                  {usage && usage + ' · '}UTF-8
                </span>
              </div>
            )}
          </div>
          {chat && decision && (decision.custom || selected?.requireNote) && (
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
          )}
          {props.controls && <div className="wi-line wr-controls">{props.controls}</div>}
          {chat && confirmation}
        </section>
      </div>
    </div>
  );
}
