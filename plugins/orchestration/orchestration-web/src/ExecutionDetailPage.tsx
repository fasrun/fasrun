// B5 Execution Detail with Live SSE Updates, Waiting-Input Reply & Human Intervention Controls (SF-7 T009, D-8, 1.6 Figma 执行详情, TC-UI-003).
import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Button,
  Card,
  CheckCircle2,
  CostDisplay,
  ExecutionStatusBadge,
  formatDurationChinese,
  MessageCircleQuestion,
  PauseCircle,
  Play,
  Server,
  TabularNumber,
  Terminal,
  UserCheck,
  XCircle,
} from '@fasrun/ui';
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
  readonly sseStreamUrl?: string;
}

export function ExecutionDetailPage({
  state,
  actions,
  executionId,
  subscribeEvents,
  sseStreamUrl,
}: ExecutionDetailPageProps) {
  const baseExecution: ExecutionDetailModel | undefined =
    state.executions.find((e) => e.id === executionId) ?? state.executions[0];

  const [answerText, setAnswerText] = useState('');
  const [instructionText, setInstructionText] = useState('');
  const [liveLogs, setLiveLogs] = useState<readonly ExecutionStepLogItem[]>([]);
  const [stepOverrides, setStepOverrides] = useState<Record<string, ExecutionStepProgress['status']>>({});
  const [statusOverride, setStatusOverride] = useState<ExecutionDetailModel['status'] | null>(null);
  const [sseConnected, setSseConnected] = useState(Boolean(subscribeEvents || sseStreamUrl));
  const [paused, setPaused] = useState(false);

  const activeExecId = baseExecution?.id ?? '';

  // Reset per-execution live state when switching executionId
  useEffect(() => {
    setLiveLogs([]);
    setStepOverrides({});
    setStatusOverride(null);
    setPaused(false);
    setAnswerText('');
    setInstructionText('');
  }, [activeExecId]);

  // Subscribe to injected live event stream (for deterministic tests / portal EventBus)
  useEffect(() => {
    if (!subscribeEvents || !activeExecId) return;
    setSseConnected(true);
    const unsubscribe = subscribeEvents((evt) => {
      if (evt.executionId !== activeExecId) return;
      if (evt.type === 'log' && evt.message) {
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
  }, [subscribeEvents, activeExecId]);

  // Subscribe to native browser EventSource when sseStreamUrl is configured
  useEffect(() => {
    if (!sseStreamUrl || !activeExecId || typeof EventSource === 'undefined') return;
    const source = new EventSource(sseStreamUrl);
    source.onopen = () => setSseConnected(true);
    source.onmessage = (event) => {
      try {
        const parsed = JSON.parse(String(event.data)) as {
          executionId?: string;
          timestamp?: string;
          stepName?: string;
          message?: string;
          level?: 'info' | 'warn' | 'error';
        };
        if (parsed.executionId === activeExecId && parsed.message) {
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
    };
  }, [sseStreamUrl, activeExecId]);

  if (!baseExecution) {
    return (
      <Card title="执行详情" testId="page-execution-detail-empty">
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
          当前范围内没有可查看的执行记录。
        </p>
      </Card>
    );
  }

  const effectiveStatus = statusOverride ?? baseExecution.status;
  const mergedSteps = baseExecution.steps.map((step) => ({
    ...step,
    status: stepOverrides[step.stepId] ?? step.status,
  }));
  const mergedLogs = [...baseExecution.logs, ...liveLogs];
  const isTerminal = effectiveStatus === 'completed' || effectiveStatus === 'failed' || effectiveStatus === 'cancelled';

  const handleSubmitAnswer = () => {
    const trimmed = answerText.trim() || baseExecution.waitingQuestion?.recommendedOptionLabel || '';
    if (!trimmed) return;
    actions.onAnswerWaitingInput(baseExecution.id, trimmed);
    setAnswerText('');
  };

  const handleSendInstruction = () => {
    const trimmed = instructionText.trim();
    if (!trimmed) return;
    actions.onInterveneExecution(baseExecution.id, 'add_instruction', trimmed);
    setInstructionText('');
  };

  return (
    <div
      data-testid="page-execution-detail"
      style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 'var(--fasrun-space-4)', minWidth: 0 }}
    >
      {/* Header with Agent Identity Bar (1.6 Figma rule) */}
      <header style={{ display: 'grid', gap: '8px' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' }}>
            <Button variant="ghost" onClick={() => actions.onOpenWorkDetail(baseExecution.workId, 'executions')}>
              ← 返回工作 {baseExecution.workKey}
            </Button>
            <TabularNumber value={baseExecution.code} />
            <ExecutionStatusBadge status={effectiveStatus} showPrimaryAction={effectiveStatus !== 'cancelled'} />
            <span
              data-testid="sse-connection-indicator"
              style={{
                fontSize: '11px',
                fontWeight: 600,
                padding: '2px 8px',
                borderRadius: 'var(--fasrun-radius-full)',
                backgroundColor: sseConnected ? 'var(--fasrun-color-success-bg)' : 'var(--fasrun-color-neutral-bg)',
                color: sseConnected ? 'var(--fasrun-color-success)' : 'var(--fasrun-color-neutral)',
              }}
            >
              {sseConnected ? 'SSE 实时流已连接' : '快照模式'}
            </span>
          </div>

          <Button
            variant="secondary"
            data-testid="exec-open-trace-btn"
            onClick={() => actions.onOpenTraceForWork(baseExecution.workKey, baseExecution.traceId)}
          >
            查看调用链路（C2）
          </Button>
        </div>

        <h1 style={{ margin: 0, fontSize: '21px', fontWeight: 700, color: 'var(--fasrun-color-text-primary)' }}>
          {baseExecution.code} · {baseExecution.workTitle}
        </h1>

        {/* Agent Identity & Call Mode Bar */}
        <div
          data-testid="execution-agent-identity-bar"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '12px',
            padding: '10px 14px',
            borderRadius: 'var(--fasrun-radius-md)',
            border: '1px solid var(--fasrun-color-border)',
            backgroundColor: 'var(--fasrun-color-surface)',
            fontSize: '13px',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
            <UserCheck size={14} aria-hidden="true" />
            <span>
              {baseExecution.agentDisplayName} · 代表 {baseExecution.actingForMemberName}
            </span>
          </span>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              color: 'var(--fasrun-color-text-secondary)',
            }}
          >
            <Server size={14} aria-hidden="true" />
            <span>运行节点：{baseExecution.nodeHostname}</span>
          </span>
          <span data-testid="execution-cost-display">
            <CostDisplay
              callMode={baseExecution.callMode}
              {...(baseExecution.costCents !== undefined ? { costCents: baseExecution.costCents } : {})}
            />
          </span>
          <span style={{ color: 'var(--fasrun-color-text-muted)', fontSize: '12px' }}>
            耗时：{formatDurationChinese(baseExecution.durationMs)} · {baseExecution.tokenUsageSummary}
          </span>
        </div>
      </header>

      {/* Waiting Input Inline Reply Box (1.6 Figma: 可在 Fasrun 中回答，也可在原工单中回答) */}
      {effectiveStatus === 'waiting_input' && baseExecution.waitingQuestion ? (
        <Card
          title="等待澄清输入"
          subtitle="提问可在 Fasrun 工作台、飞书卡片或原工单中任一处回答，回答后三处同步更新"
          testId="execution-waiting-input-card"
        >
          <div style={{ display: 'grid', gap: '10px' }}>
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--fasrun-radius-md)',
                backgroundColor: 'var(--fasrun-color-waiting-bg)',
                color: 'var(--fasrun-color-waiting)',
                fontSize: '13px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
              }}
            >
              <MessageCircleQuestion size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>{baseExecution.waitingQuestion.prompt}</span>
            </div>

            {baseExecution.waitingQuestion.recommendedOptionLabel ? (
              <div style={{ fontSize: '12px', color: 'var(--fasrun-color-info)' }}>
                Agent 推荐方案：{baseExecution.waitingQuestion.recommendedOptionLabel}
              </div>
            ) : null}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              <input
                type="text"
                aria-label="回答澄清提问"
                data-testid="waiting-input-answer-field"
                value={answerText}
                onChange={(e) => setAnswerText(e.target.value)}
                placeholder="输入回答或留空直接采纳推荐方案..."
                style={{
                  flex: '1 1 260px',
                  padding: '8px 12px',
                  borderRadius: 'var(--fasrun-radius-md)',
                  border: '1px solid var(--fasrun-color-border)',
                  backgroundColor: 'var(--fasrun-color-surface-elevated)',
                  color: 'var(--fasrun-color-text-primary)',
                  fontSize: '13px',
                }}
              />
              <Button variant="primary" data-testid="waiting-input-submit-btn" onClick={handleSubmitAnswer}>
                提交回答并恢复执行
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {/* Failure or Cancelled Notice */}
      {effectiveStatus === 'failed' && baseExecution.failureReason ? (
        <div
          role="alert"
          data-testid="execution-failure-banner"
          style={{
            padding: '12px 14px',
            borderRadius: 'var(--fasrun-radius-md)',
            backgroundColor: 'var(--fasrun-color-danger-bg)',
            color: 'var(--fasrun-color-danger)',
            fontSize: '13px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <AlertTriangle size={16} aria-hidden="true" />
          <span>执行失败原因：{baseExecution.failureReason}</span>
        </div>
      ) : null}

      {effectiveStatus === 'cancelled' ? (
        <div
          data-testid="execution-cancelled-banner"
          style={{
            padding: '12px 14px',
            borderRadius: 'var(--fasrun-radius-md)',
            backgroundColor: 'var(--fasrun-color-cancelled-bg)',
            color: 'var(--fasrun-color-cancelled)',
            fontSize: '13px',
          }}
        >
          执行已取消：{baseExecution.cancelReason ?? '已由人工终止'}（按 1.6 规则，已取消状态不提供「重试」）
        </div>
      ) : null}

      {/* Human Intervention Controls (Hidden retry when cancelled!) */}
      <Card
        title="人工介入控制"
        subtitle="支持暂停/恢复、人工接管、取消与补充指示（所有介入动作均写入审计）"
        testId="execution-intervention-controls"
      >
        <div style={{ display: 'grid', gap: '10px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {!isTerminal ? (
              <>
                <Button
                  variant="secondary"
                  data-testid="btn-intervene-pause-resume"
                  onClick={() => {
                    const next = !paused;
                    setPaused(next);
                    actions.onInterveneExecution(baseExecution.id, next ? 'pause' : 'resume');
                  }}
                >
                  {paused ? <Play size={14} aria-hidden="true" /> : <PauseCircle size={14} aria-hidden="true" />}
                  <span>{paused ? '恢复执行' : '暂停执行'}</span>
                </Button>

                <Button
                  variant="secondary"
                  data-testid="btn-intervene-takeover"
                  onClick={() => actions.onInterveneExecution(baseExecution.id, 'takeover')}
                >
                  <UserCheck size={14} aria-hidden="true" />
                  <span>人工接管</span>
                </Button>

                <Button
                  variant="danger"
                  data-testid="btn-intervene-cancel"
                  onClick={() => actions.onInterveneExecution(baseExecution.id, 'cancel')}
                >
                  <XCircle size={14} aria-hidden="true" />
                  <span>取消执行</span>
                </Button>
              </>
            ) : (
              <span style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                {effectiveStatus === 'cancelled'
                  ? '当前执行已取消，不提供重试操作。'
                  : effectiveStatus === 'completed'
                    ? '当前执行已完成。'
                    : '当前执行已失败，请在工作详情中发起续修或人工接管。'}
              </span>
            )}
          </div>

          {!isTerminal ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              <input
                type="text"
                aria-label="向执行中的 Agent 发送补充指示"
                data-testid="intervene-instruction-input"
                value={instructionText}
                onChange={(e) => setInstructionText(e.target.value)}
                placeholder="输入补充指示（将在下一个安全检查点注入 Agent 上下文）..."
                style={{
                  flex: '1 1 260px',
                  padding: '7px 12px',
                  borderRadius: 'var(--fasrun-radius-md)',
                  border: '1px solid var(--fasrun-color-border)',
                  backgroundColor: 'var(--fasrun-color-surface-elevated)',
                  color: 'var(--fasrun-color-text-primary)',
                  fontSize: '13px',
                }}
              />
              <Button variant="secondary" data-testid="btn-send-instruction" onClick={handleSendInstruction}>
                发送补充指示
              </Button>
            </div>
          ) : null}
        </div>
      </Card>

      {/* Steps Progress + Live Sanitized Logs */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
          gap: 'var(--fasrun-space-4)',
          alignItems: 'start',
        }}
      >
        <Card title="执行步骤进度" testId="execution-steps-card">
          <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '8px' }}>
            {mergedSteps.map((step, idx) => (
              <li
                key={step.stepId}
                data-testid={`exec-step-${step.stepId}`}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '10px',
                  borderRadius: 'var(--fasrun-radius-md)',
                  backgroundColor: 'var(--fasrun-color-surface-elevated)',
                  border: '1px solid var(--fasrun-color-border)',
                }}
              >
                <div style={{ display: 'grid', gap: '2px', minWidth: 0 }}>
                  <span style={{ fontSize: '13px', fontWeight: 600 }}>
                    <TabularNumber value={`${idx + 1}.`} /> {step.name}
                  </span>
                  {step.durationMs !== undefined ? (
                    <span style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>
                      耗时 {formatDurationChinese(step.durationMs)}
                    </span>
                  ) : null}
                </div>
                <div style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
                  <ExecutionStatusBadge status={step.status} />
                </div>
              </li>
            ))}
          </ol>
        </Card>

        <Card
          title="实时执行日志（已脱敏）"
          subtitle="仅日志时间戳采用时刻格式（HH:mm:ss），严禁输出凭据与源码原文"
          testId="execution-live-logs-card"
        >
          <div
            data-testid="execution-logs-stream"
            style={{
              display: 'grid',
              gap: '6px',
              padding: '10px',
              borderRadius: 'var(--fasrun-radius-md)',
              backgroundColor: 'var(--fasrun-color-surface-elevated)',
              fontFamily: 'var(--fasrun-font-mono)',
              fontSize: '12px',
            }}
          >
            {mergedLogs.map((entry) => (
              <div
                key={entry.id}
                data-testid={`exec-log-${entry.id}`}
                style={{
                  display: 'flex',
                  gap: '8px',
                  alignItems: 'baseline',
                  lineHeight: 1.5,
                  color:
                    entry.level === 'error'
                      ? 'var(--fasrun-color-danger)'
                      : entry.level === 'warn'
                        ? 'var(--fasrun-color-warning)'
                        : 'var(--fasrun-color-text-primary)',
                }}
              >
                <Terminal size={12} aria-hidden="true" style={{ flexShrink: 0 }} />
                <TabularNumber value={entry.timestamp} />
                <span style={{ color: 'var(--fasrun-color-text-muted)', flexShrink: 0 }}>[{entry.stepName}]</span>
                <span style={{ overflowWrap: 'anywhere' }}>{entry.message}</span>
              </div>
            ))}
          </div>
          {effectiveStatus === 'completed' ? (
            <div
              style={{
                marginTop: '10px',
                fontSize: '12px',
                color: 'var(--fasrun-color-success)',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <CheckCircle2 size={14} aria-hidden="true" />
              <span>所有步骤执行完毕且产物范围校验通过。</span>
            </div>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
