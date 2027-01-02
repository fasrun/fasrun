import {
  PageHeader,
  FormError,
  Button,
  Input,
  Dialog,
  Avatar,
  ExecutionSpinner,
  Activity,
  ArrowLeft,
  Card,
  Copy,
  CostDisplay,
  EXECUTION_STATUS_META,
  formatDurationChinese,
  GitBranch,
  Layers,
  MessageCircleQuestion,
  PauseCircle,
  Play,
  ShieldCheck,
  Terminal,
  UserCheck,
  XCircle,
} from '@fasrun/ui';
import executionStyles from './ExecutionDetail.module.css';
import { useState, useEffect, useRef } from 'react';
import type {
  ExecutionDetailModel,
  ExecutionEventSubscriber,
  ExecutionStepLogItem,
  ExecutionStepProgress,
  OrchestrationActions,
  OrchestrationStateSnapshot,
} from './types.js';

export interface ExecutionDetailPageProps {
  readonly state: OrchestrationStateSnapshot;
  readonly actions: OrchestrationActions;
  readonly executionId?: string | null;
  readonly subscribeEvents?: ExecutionEventSubscriber;
  readonly canViewLogs?: boolean;
  readonly canIntervene?: boolean;
  readonly canViewCost?: boolean;
  readonly sseStreamUrl?: string;
}

export function ExecutionDetailPage(props: ExecutionDetailPageProps) {
  const { state, executionId } = props;
  const execution = executionId == null ? state.executions[0] : state.executions.find((e) => e.id === executionId);
  if (!execution)
    return (
      <Card title="执行详情" testId="page-execution-detail-empty">
        当前范围内没有可查看的执行记录。
      </Card>
    );
  return <Execution key={execution.id} {...props} baseExecution={execution} />;
}
function Execution({
  baseExecution,
  state,
  actions,
  subscribeEvents,
  sseStreamUrl,
  canViewLogs = false,
  canViewCost = false,
  canIntervene = false,
}: ExecutionDetailPageProps & { baseExecution: ExecutionDetailModel }) {
  const [answerText, setAnswerText] = useState('');
  const [instructionText, setInstructionText] = useState('');
  const [liveLogs, setLiveLogs] = useState<readonly ExecutionStepLogItem[]>([]);
  const [stepOverrides, setStepOverrides] = useState<Record<string, ExecutionStepProgress['status']>>({});
  const [statusOverride, setStatusOverride] = useState<ExecutionDetailModel['status'] | null>(null);
  const [streamConnected, setStreamConnected] = useState(false);
  const sseConnected = Boolean(subscribeEvents || (sseStreamUrl && canViewLogs && streamConnected));
  const [paused, setPaused] = useState(false);

  const activeExecId = baseExecution.id;
  // Subscribe to injected live event stream (for deterministic tests / portal EventBus)
  useEffect(() => {
    if (!subscribeEvents || !activeExecId) return;
    const unsubscribe = subscribeEvents((evt) => {
      if (evt.executionId !== activeExecId) return;
      if (canViewLogs && evt.type === 'log' && evt.message) {
        setLiveLogs((prev) => [
          ...prev,
          {
            id: `live_${Date.now()}_${prev.length}`,
            timestamp: evt.timestamp,
            level: evt.level ?? 'info',
            stepName: evt.stepName ?? '实时输出',
            message: evt.message ?? '',
          },
        ]);
      }
      if (evt.type === 'step_status' && evt.stepId && evt.stepStatus) {
        setStepOverrides((prev) => ({ ...prev, [evt.stepId!]: evt.stepStatus! }));
      }
      if (evt.type === 'execution_status' && evt.executionStatus) {
        setStatusOverride(evt.executionStatus);
      }
    });
    return () => {
      unsubscribe();
    };
  }, [subscribeEvents, activeExecId, canViewLogs]);

  // Subscribe to native browser EventSource when sseStreamUrl is configured
  useEffect(() => {
    if (!canViewLogs || !sseStreamUrl || !activeExecId || typeof EventSource === 'undefined') return;
    const source = new EventSource(sseStreamUrl);
    source.onopen = () => setStreamConnected(true);
    source.onerror = () => setStreamConnected(false);
    source.onmessage = (event) => {
      try {
        const parsed = JSON.parse(String(event.data)) as {
          executionId?: string;
          timestamp?: string;
          stepName?: string;
          message?: string;
          level?: 'info' | 'warn' | 'error';
        };
        if (canViewLogs && parsed.executionId === activeExecId && parsed.message) {
          setLiveLogs((prev) => [
            ...prev,
            {
              id: `sse_${Date.now()}_${prev.length}`,
              timestamp: parsed.timestamp ?? 'LIVE',
              level: parsed.level ?? 'info',
              stepName: parsed.stepName ?? '实时推送',
              message: parsed.message ?? '',
            },
          ]);
        }
      } catch {
        // Ignore heartbeat comments or malformed payloads
      }
    };
    return () => {
      source.close();
      setStreamConnected(false);
    };
  }, [sseStreamUrl, activeExecId, canViewLogs]);

  const effectiveStatus = ['completed', 'failed', 'cancelled'].includes(baseExecution.status)
    ? baseExecution.status
    : (statusOverride ?? baseExecution.status);
  const mergedSteps = baseExecution.steps.map((step) => ({
    ...step,
    status: stepOverrides[step.stepId] ?? step.status,
  }));
  const mergedLogs = [...baseExecution.logs, ...liveLogs];
  const isTerminal = effectiveStatus === 'completed' || effectiveStatus === 'failed' || effectiveStatus === 'cancelled';

  const e = baseExecution;
  const repository = state.works.find((work) => work.id === e.workId)?.repository;
  const question = effectiveStatus === 'waiting_input' ? e.waitingQuestion : undefined;
  const waiting = mergedSteps.findIndex((step) => step.status === 'waiting_input');
  const current = mergedSteps.find((step) => step.status === effectiveStatus);
  const answer = answerText.trim() || question?.recommendedOptionLabel?.trim();
  const input = useRef<HTMLInputElement>(null);
  const [submitted, setSubmitted] = useState<string>();
  const [taken, setTaken] = useState(false);
  const [confirm, setConfirm] = useState<'takeover' | 'cancel' | null>(null);

  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(''), 2200);
    return () => clearTimeout(timer);
  }, [feedback]);
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback('已复制');
    } catch {
      setFeedback('无法复制，请检查剪贴板权限');
    }
  }
  const meta = EXECUTION_STATUS_META[effectiveStatus];
  const mode = !isTerminal && (taken ? 'takeover' : paused ? 'paused' : null);
  const usage = e.tokenUsageSummary.match(/输入\s*([\d,]+)\s*\/\s*输出\s*([\d,]+)\s*tokens/i);
  const inCount = Number(usage?.[1]?.replaceAll(',', '') ?? 0);
  const outCount = Number(usage?.[2]?.replaceAll(',', '') ?? 0);
  const cancel = confirm === 'cancel';
  return (
    <div className={['b5-execution', executionStyles['page']].join(' ')} data-testid="page-execution-detail">
      <header>
        <div className="ctx-row">
          <div className="ctx-left">
            <Button
              variant="rimless"
              embedded
              className="btn btn-ghost btn-sm"
              onClick={() => actions.onOpenWorkDetail(e.workId, 'executions')}
            >
              <ArrowLeft size={14} />
              返回工作 {e.workKey}
            </Button>
            <span className="ctx-sep" />
            <Button
              variant="rimless"
              embedded
              className="copy-id-pill"
              title="复制执行编号"
              onClick={() => void copy(e.code)}
            >
              {e.code}
              <Copy size={13} />
            </Button>
            <span
              className={'status-pill st-' + (mode || effectiveStatus)}
              data-fasrun-status-layer="execution"
              data-fasrun-status={effectiveStatus}
              data-fasrun-allow-retry={String(meta.allowRetry)}
            >
              {!mode && effectiveStatus === 'running' && <ExecutionSpinner />}
              {mode === 'takeover' ? '人工接管中' : mode === 'paused' ? '已暂停' : meta.label}
              {!mode && !isTerminal && meta.primaryActionLabel && (
                <span data-fasrun-primary-action={meta.primaryActionLabel}> · {meta.primaryActionLabel}</span>
              )}
            </span>
            <span className="snapshot-pill" data-testid="sse-connection-indicator">
              <Layers size={13} />
              {sseConnected ? '实时连接' : '快照模式'}
            </span>
          </div>
          {canViewLogs && e.traceId && (
            <Button
              variant="default"
              embedded
              className="btn btn-outline btn-sm"
              data-testid="exec-open-trace-btn"
              onClick={() => actions.onOpenTraceForWork(e.workId, e.traceId, e.teamId)}
            >
              <Activity size={14} />
              查看调用链路
            </Button>
          )}
        </div>
        <div className="title-row">
          <PageHeader.Title className="page-h1">
            <span>{e.code}</span> · {e.workTitle}
          </PageHeader.Title>
          {repository && (
            <span className="repo-chip">
              <GitBranch size={13} />
              {repository}
            </span>
          )}
        </div>
      </header>
      <section className="telemetry-strip" data-testid="execution-agent-identity-bar">
        <div className="tel-cell">
          <span className="tel-label">执行器与委托人</span>
          <strong className="tel-val">{e.agentDisplayName}</strong>
          <span className="tel-sub">
            <Avatar.Member decorative size="compact" name={e.actingForMemberName} /> 代表 {e.actingForMemberName}
          </span>
        </div>
        <div className="tel-cell">
          <span className="tel-label">运行节点与通道</span>
          <strong className="tel-val mono">{e.nodeHostname}</strong>
          <span className="tel-sub">{e.teamName}</span>
        </div>
        <div className="tel-cell">
          <span className="tel-label">执行耗时</span>
          <strong className="tel-val mono">{formatDurationChinese(e.durationMs)}</strong>
          <span className="tel-sub">
            {!isTerminal && current?.durationMs != null
              ? '当前阶段 ' + formatDurationChinese(current.durationMs)
              : meta.label}
          </span>
        </div>
        <div className="tel-cell">
          <span className="tel-label">额度与 Token 消耗</span>
          <span data-testid="execution-cost-display" className="quota">
            {e.callMode === 'personal_subscription' ? (
              '个人订阅额度 · 不计金额'
            ) : canViewCost ? (
              <CostDisplay callMode={e.callMode} {...(e.costCents !== undefined ? { costCents: e.costCents } : {})} />
            ) : (
              '团队 API 预算'
            )}
          </span>
          <span className="tel-sub">{usage?.[0] ?? e.tokenUsageSummary}</span>
          {inCount + outCount > 0 && (
            <div className="token-bar" aria-hidden>
              <span className="token-in" style={{ flex: inCount }} />
              <span className="token-out" style={{ flex: outCount }} />
            </div>
          )}
        </div>
      </section>
      {question && (
        <section className="hero-card clarify" data-testid="execution-waiting-input-card">
          <div className="hero-head">
            <div className="hero-title">
              <MessageCircleQuestion size={16} />
              等待澄清输入
              {waiting >= 0 && <span className="status-pill st-waiting_input">步骤 {waiting + 1} 挂起中</span>}
            </div>
            {question.ticketReplySupported && (
              <span className="sync-channels">可在工作台或原工单 {e.workKey} 回答</span>
            )}
          </div>
          <div className="hero-body">
            <div className="question-box">
              <MessageCircleQuestion size={16} />
              {question.prompt}
            </div>
            {canIntervene && question.recommendedOptionLabel && (
              <div className="rec-row">
                <div className="ctx-left">
                  <span className="rec-tag">Agent 推荐方案</span>
                  {question.recommendedOptionLabel}
                </div>
                <Button
                  variant="rimless"
                  embedded
                  className="quick-chip"
                  onClick={() => {
                    setAnswerText(question.recommendedOptionLabel ?? '');
                    input.current?.focus();
                  }}
                >
                  点击填入推荐
                </Button>
              </div>
            )}
            {canIntervene && (
              <form
                className="reply-row"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!answer || submitted === question.gateId) return;
                  setSubmitted(question.gateId);
                  setStatusOverride(null);
                  setStepOverrides({});
                  actions.onAnswerWaitingInput(e.id, answer);
                  setAnswerText('');
                  setPaused(false);
                }}
              >
                <Input
                  ref={input}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}

                  aria-label="回答澄清提问"
                  data-testid="waiting-input-answer-field"
                  value={answerText}
                  onChange={(event) => setAnswerText(event.target.value)}
                  placeholder={
                    question.recommendedOptionLabel
                      ? '输入回答或留空直接采纳推荐方案…（⌘/Ctrl + Enter 提交）'
                      : '输入回答…'
                  }
                />
                <Button
                  variant="primary"
                  embedded
                  className="btn btn-primary"
                  type="submit"
                  disabled={!answer || submitted === question.gateId}
                  data-testid="waiting-input-submit-btn"
                >
                  提交回答并恢复执行
                </Button>
              </form>
            )}
          </div>
        </section>
      )}
      {effectiveStatus === 'failed' && (
        <FormError className="status-banner danger" data-testid="execution-failure-banner" as="div">
          执行失败 · {e.failureReason}
        </FormError>
      )}
      {effectiveStatus === 'cancelled' && (
        <div className="status-banner st-cancelled" data-testid="execution-cancelled-banner">
          执行已取消 · {e.cancelReason}
        </div>
      )}
      {effectiveStatus === 'completed' && <div className="status-banner ok">执行已完成</div>}
      {!isTerminal && canIntervene && (
        <section className="ctrl-card" data-testid="execution-intervention-controls">
          <div className="ctrl-top">
            <div className="ctrl-left">
              <strong className="ctrl-title">
                <ShieldCheck size={16} />
                人工介入控制
              </strong>
              <span className="tel-label">所有介入动作均写入审计</span>
            </div>
            <div className="ctrl-btns">
              <Button
                variant="default"
                embedded
                className="btn btn-outline btn-sm"
                data-testid="btn-intervene-pause-resume"
                disabled={taken}
                onClick={() => {
                  actions.onInterveneExecution(e.id, paused ? 'resume' : 'pause');
                  setPaused(!paused);
                }}
              >
                {paused ? <Play size={14} /> : <PauseCircle size={14} />}
                {paused ? '恢复执行' : '暂停执行'}
              </Button>
              <Button
                variant="default"
                embedded
                className="btn btn-outline btn-sm"
                disabled={taken}
                data-testid="btn-intervene-takeover"
                onClick={() => {
                  setConfirm('takeover');
                }}
              >
                <UserCheck size={14} />
                人工接管
              </Button>
              <Button
                variant="danger-outline"
                embedded
                className="btn btn-danger-outline btn-sm"
                data-testid="btn-intervene-cancel"
                onClick={() => {
                  setConfirm('cancel');
                }}
              >
                <XCircle size={14} />
                取消执行
              </Button>
            </div>
          </div>
          <form
            className="inject-row"
            onSubmit={(event) => {
              event.preventDefault();
              if (!instructionText.trim()) return;
              actions.onInterveneExecution(e.id, 'add_instruction', instructionText.trim());
              setInstructionText('');
            }}
          >
            <label className="inject-input-wrap">
              <span className="inject-prefix">注入上下文</span>
              <Input
                variant="embedded"
                aria-label="向执行中的 Agent 发送补充指示"
                data-testid="intervene-instruction-input"
                value={instructionText}
                onChange={(event) => setInstructionText(event.target.value)}
                placeholder="输入补充指示（将在下一个安全检查点注入 Agent 上下文）…"
              />
            </label>
            <Button
              variant="default"
              embedded
              className="btn btn-outline btn-sm"
              type="submit"
              disabled={!instructionText.trim()}
              data-testid="btn-send-instruction"
            >
              发送补充指示
            </Button>
          </form>
          {confirm && (
            <Dialog
              title={cancel ? '确认取消执行？' : '确认人工接管？'}
              onClose={() => setConfirm(null)}
              footer={
                <>
                  <Button variant="default" embedded className="btn btn-outline" onClick={() => setConfirm(null)}>
                    返回
                  </Button>
                  <Button
                    variant={cancel ? 'danger' : 'primary'}
                    embedded
                    className={cancel ? 'btn btn-danger' : 'btn btn-primary'}
                    data-testid="confirm-intervention"
                    onClick={() => {
                      setConfirm(null);
                      actions.onInterveneExecution(e.id, confirm);
                      if (!cancel) setTaken(true);
                    }}
                  >
                    {cancel ? '确认取消执行' : '确认接管'}
                  </Button>
                </>
              }
            >
              {' '}
              <p>
                {e.code} {cancel ? '取消后无法恢复本次执行。' : '将转为人工处理。'}
              </p>
            </Dialog>
          )}
        </section>
      )}
      <ExecutionPanels
        running={!mode && effectiveStatus === 'running'}
        steps={mergedSteps}
        logs={mergedLogs}
        canViewLogs={canViewLogs}
        copy={copy}
      />
      <span className="copy-result" role="status">
        {feedback}
      </span>
    </div>
  );
}

function ExecutionPanels({
  running,
  steps,
  logs,
  canViewLogs,
  copy,
}: {
  steps: readonly ExecutionStepProgress[];
  running: boolean;
  logs: readonly ExecutionStepLogItem[];
  canViewLogs: boolean;
  copy: (value: string) => Promise<void>;
}) {
  const [selected, select] = useState<string | null>(null);
  const [query, search] = useState('');
  const [dark, setDark] = useState(false);
  const [auto, setAuto] = useState(true);
  const stream = useRef<HTMLDivElement>(null);
  const filter = steps.find((s) => s.stepId === selected);
  const keyword = query.trim().toLowerCase();
  const visible = canViewLogs
    ? logs.filter(
        (l) =>
          (!filter || filter.name === l.stepName) &&
          [l.timestamp, l.stepName, l.message].some((t) => t.toLowerCase().includes(keyword)),
      )
    : [];
  const last = visible.at(-1)?.id;
  useEffect(() => {
    if (auto && stream.current) stream.current.scrollTop = stream.current.scrollHeight;
  }, [auto, last, selected, query]);
  return (
    <section className="split-bottom">
      <div className="panel-card" data-testid="execution-steps-card">
        <div className="panel-head">
          <strong className="panel-title">
            执行步骤进度
            <span className="snapshot-pill">
              {steps.filter((s) => s.status === 'completed').length} / {steps.length} 步骤
            </span>
          </strong>
          {canViewLogs &&
            (filter ? (
              <Button variant="rimless" embedded className="btn btn-ghost btn-xs" onClick={() => select(null)}>
                查看全部日志
              </Button>
            ) : (
              <span className="tel-label">点击步骤筛选日志</span>
            ))}
        </div>
        <div className="panel-body step-list">
          {!steps.length && '暂无执行步骤'}
          {steps.map((s, i) => {
            const active = filter?.stepId === s.stepId;
            const state = {
              completed: 'done',
              failed: 'fail',
              waiting_input: 'wait',
              running: 'run',
              queued: '',
              cancelled: '',
            }[s.status];
            return (
              <Button
                variant="rimless"
                embedded
                key={s.stepId}
                disabled={!canViewLogs}
                data-testid={'exec-step-' + s.stepId}
                className={'step-card' + (active ? ' selected' : '')}
                aria-pressed={active}
                onClick={() => select(active ? null : s.stepId)}
              >
                <span className="step-left">
                  <span className={'step-node ' + state} aria-hidden>
                    {state === 'done' ? '✓' : state === 'fail' ? '×' : i + 1}
                  </span>
                  <span>
                    <span className="step-name">
                      {i + 1}. {s.name}
                    </span>
                    {s.durationMs != null && (
                      <span className="step-meta">耗时 {formatDurationChinese(s.durationMs)}</span>
                    )}
                  </span>
                </span>
                <span
                  data-fasrun-status-layer="execution"
                  data-fasrun-status={s.status}
                  className={'status-pill st-' + s.status}
                >
                  {running && s.status === 'running' && <ExecutionSpinner />}
                  {EXECUTION_STATUS_META[s.status].label}
                </span>
              </Button>
            );
          })}
        </div>
      </div>
      <div className="panel-card" data-testid="execution-live-logs-card">
        <div className="panel-head">
          <strong className="panel-title">
            <Terminal size={15} />
            实时执行日志{canViewLogs && <span className="security-pill">已脱敏 · 请勿输出凭据与源码原文</span>}
          </strong>
          {canViewLogs && (
            <div className="log-tools">
              <Input
                variant="embedded"
                type="search"
                className="log-search"
                aria-label="筛选日志"
                placeholder="筛选日志…"
                value={query}
                onChange={(event) => search(event.target.value)}
              />
              <Button
                variant={auto ? 'primary' : 'default'}
                embedded
                className={'btn btn-xs ' + (auto ? 'btn-primary' : 'btn-outline')}
                aria-pressed={auto}
                onClick={() => setAuto(!auto)}
              >
                自动滚动
              </Button>
              <Button
                variant="rimless"
                embedded
                className="btn btn-xs btn-outline"
                aria-pressed={dark}
                onClick={() => setDark(!dark)}
              >
                {dark ? '浅色终端' : '深色终端'}
              </Button>
              <Button
                variant="rimless"
                embedded
                className="btn btn-xs btn-outline"
                disabled={!visible.length}
                onClick={() =>
                  void copy(visible.map((l) => l.timestamp + ' [' + l.stepName + '] ' + l.message).join('\n'))
                }
              >
                <Copy size={12} />
                复制
              </Button>
            </div>
          )}
        </div>
        {!canViewLogs ? (
          <div className="panel-body">暂无查看日志的权限</div>
        ) : (
          <>
            {filter && (
              <div className="log-filter-bar">
                {filter.name}
                <Button variant="rimless" embedded className="btn btn-ghost btn-xs" onClick={() => select(null)}>
                  显示全部
                </Button>
              </div>
            )}
            <div
              className={'log-console' + (dark ? ' dark' : '')}
              ref={stream}
              data-testid="execution-logs-stream"
              tabIndex={0}
              role="region"
              aria-label="执行日志"
            >
              {!visible.length && (logs.length ? '没有匹配的日志' : '暂无日志')}
              {visible.map((l) => (
                <div
                  key={l.id}
                  className={'log-line ' + (l.level === 'error' ? 'err' : l.level)}
                  data-testid={'exec-log-' + l.id}
                >
                  <span className="log-ts">{l.timestamp}</span>
                  <span>
                    <span className="log-step-tag">[{l.stepName}]</span>
                    <span className="log-msg">{l.message}</span>
                  </span>
                </div>
              ))}
            </div>
            <div className="panel-foot">
              显示 {visible.length} / {logs.length} 条日志
            </div>
          </>
        )}
      </div>
    </section>
  );
}
