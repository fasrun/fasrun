import { Progress } from '@fasrun/ui';
import autopilotCss from './Autopilot.module.css';
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Dialog, Input, Drawer, Tag, Textarea } from '@fasrun/ui';
import { LockKeyhole, GitBranch, ShieldCheck } from 'lucide-react';
import {
  gain,
  metric,
  RatchetChart,
  states,
  type ExperimentAttemptSummary,
  type AttemptDetail,
  type ExperimentViewRun,
} from './ratchet-chart.js';

export interface AutopilotRatchetViewProps {
  run: ExperimentViewRun;
  attempts: readonly ExperimentAttemptSummary[];
  canIntervene?: boolean;
  onCommand?: (command: 'pause' | 'resume' | 'abort') => Promise<void>;
  onInjectGuidance?: (branchSlot: number, guidance: string) => Promise<void>;
  onPromoteReview?: (note: string) => Promise<void>;
  onLoadAttemptDetail?: (attemptNo: number) => Promise<AttemptDetail>;
  onOpenReviewTab?: () => void;
}
const statuses = {
  running: '运行中',
  paused: '已暂停',
  waiting_human_merge: '待人工合入',
  completed: '已完成',
  stopped: '已停止',
  failed: '失败',
};
const reasons = {
  metric_regression: '指标劣于基线',
  not_better_than_best: '未严格优于历史最优',
  test_failed: '宿主机测试未通过',
  frozen_file_violation: '冻结文件违规或越界写入',
  independent_review_rejected: '独立审查未通过或写审同模型',
  timeout: '单轮超时',
  crashed: '进程崩溃',
};
const stops: Record<string, string> = {
  max_iterations: '达到最大轮次',
  budget_cap_exceeded: '达到预算上限',
  patience_exhausted: '连续未改善',
  target_reached_waiting_merge: '目标已达成',
  aborted: '人工停止',
  review_approved: '核验通过',
};
function review(a: ExperimentAttemptSummary) {
  return a.reviewDecision === 'approved' ? '已通过' : a.reviewDecision === 'rejected' ? '已拒绝' : '无审查记录';
}
function Evidence({ item }: { item: AttemptDetail }) {
  return (
    <div className={['ar ar-evidence', autopilotCss['explorer']].join(' ')}>
      <strong>{item.gitArchiveRef}</strong>
      <p>
        冻结校验 · {item.frozenChecksumOk ? '通过' : '拦截'} · 独立审查 · {review(item)}
      </p>
      {item.reviewSummary && <p>{item.reviewSummary}</p>}
      <h4>Unified Diff</h4>
      <pre>
        {(item.diffPatch || '暂无差异').split('\n').map((line, i) => (
          <span key={i} data-mark={line.startsWith('@@') ? '@@' : line[0]}>
            {line + '\n'}
          </span>
        ))}
      </pre>
      <h4>宿主机验证日志 · 只读</h4>
      <pre>{item.verifyLog || '暂无验证日志'}</pre>
    </div>
  );
}
export function AutopilotRatchetView(props: AutopilotRatchetViewProps) {
  return <Ratchet key={props.run.orgId + ':' + props.run.id + ':' + typeof props.run.accumulatedCostUsd} {...props} />;
}
function Ratchet({
  run,
  attempts,
  canIntervene,
  onCommand,
  onInjectGuidance,
  onPromoteReview,
  onLoadAttemptDetail,
  onOpenReviewTab,
}: AutopilotRatchetViewProps) {
  const [heat, setHeat] = useState(false),
    [kept, setKept] = useState(true),
    [selection, select] = useState<number>();
  const [play, setPlay] = useState<{ frames: readonly ExperimentAttemptSummary[]; index: number }>();
  const [dialog, show] = useState<'review' | 'abort'>(),
    [note, setNote] = useState('');
  const [ideas, setIdeas] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [drawer, setDrawer] = useState<number>(),
    [loadingError, setLoadingError] = useState(false);
  const [cache, setCache] = useState<Record<number, AttemptDetail>>({});
  const frames = play?.frames;
  useEffect(() => {
    if (!frames) return;
    const timer = setInterval(
      () => setPlay((prev) => (prev && prev.index + 1 < frames.length ? { frames, index: prev.index + 1 } : undefined)),
      Math.round(10000 / Math.max(1, frames.length)),
    );
    return () => clearInterval(timer);
  }, [frames]);
  const [liveEvidence, setLiveEvidence] = useState<AttemptDetail>();
  const evidence =
    drawer === undefined
      ? undefined
      : (cache[drawer] ?? (liveEvidence?.attemptNo === drawer ? liveEvidence : undefined));
  const loader = useRef(onLoadAttemptDetail);
  useEffect(() => {
    loader.current = onLoadAttemptDetail;
  }, [onLoadAttemptDetail]);
  useEffect(() => {
    if (drawer === undefined || evidence || loadingError || !loader.current) return;
    let current = true;
    void loader.current(drawer).then(
      (value) => {
        if (!current) return;
        if (value.experimentRunId !== run.id || value.workId !== run.workId || value.attemptNo !== drawer) {
          setLoadingError(true);
          return;
        }
        if (value.status === 'running') setLiveEvidence(value);
        else setCache((old) => ({ ...old, [drawer]: value }));
      },
      () => {
        if (current) setLoadingError(true);
      },
    );
    return () => {
      current = false;
    };
  }, [drawer, evidence, loadingError, run.id, run.workId]);
  const rows = play ? play.frames.slice(0, play.index + 1) : attempts;
  const last = rows.at(-1);
  const item = play ? last : (rows.find((a) => a.attemptNo === selection) ?? last);
  const best = play ? (last?.bestMetricAfter ?? null) : run.bestMetric;
  const {
    metricName,
    metricUnit: unit,
    direction,
    verifyCommand,
    stopLimits: limits,
    independentReview,
    roleTerminology,
  } = run.config;
  const frozen = Object.entries(run.frozenSha256Map);
  const progress = gain(run.baselineMetric, best, direction);
  const saved = rows.filter((a) => a.status === 'kept'),
    lost = rows.filter((a) => ['discarded', 'failed', 'crashed'].includes(a.status));
  const total = play ? (last?.attemptNo ?? 0) : run.totalAttempts;
  const noImprove = play
    ? Math.max(
        0,
        total -
          (rows.find((a) => a.status === 'kept' && a.metricValue === best && best !== run.baselineMetric)?.attemptNo ??
            0),
      )
    : run.consecutiveNoImprove;
  const spend = play ? rows.reduce((n, a) => n + (a.costUsd ?? 0), 0) : run.accumulatedCostUsd;
  const pending = run.pendingOperation?.kind === 'review';
  const control = canIntervene && !busy && !play && !run.pendingOperation;
  const mutable = run.status === 'running' || run.status === 'paused';
  const codename = roleTerminology === 'codename';
  function closeDialog() {
    show(undefined);
    setError('');
    setNote('');
  }
  async function send(fn: () => Promise<void>) {
    if (!control) return;
    setBusy(true);
    setError('');
    try {
      await fn();
      closeDialog();
    } catch {
      setError('操作未完成，请刷新后确认运行状态与权限。');
    } finally {
      setBusy(false);
    }
  }
  const choose = (n: number) => {
    select(n);
    setPlay(undefined);
  };
  const money = typeof run.accumulatedCostUsd === 'number';
  return (
    <section className={['ar ar-stack', autopilotCss['explorer']].join(' ')} aria-label="自动探索">
      <div className="ar-box">
        <div className="ar-line ar-head">
          <div className="ar-line">
            <Tag
              color={run.status === 'running' ? 'green' : run.status === 'failed' ? 'red' : pending ? 'orange' : 'blue'}
            >
              {statuses[run.status]}
            </Tag>
            <strong>自动探索 · {run.workKey}</strong>
            <code>
              {run.config.verificationMode === 'ai_auto' ? 'AI 自动' : '自定义'} · {verifyCommand ?? '未锁定命令'}
            </code>
            <details>
              <summary>
                <LockKeyhole size={13} /> 冻结评测文件 · {frozen.length}
              </summary>
              {frozen.map(([file, sha]) => (
                <p key={file}>
                  {file} · SHA-256 <code>{sha}</code>
                </p>
              ))}
            </details>
          </div>
          <div className="ar-line">
            <Button
              disabled={!attempts.length || busy}
              onClick={() => {
                select(undefined);
                setPlay(play ? undefined : { frames: attempts, index: 0 });
              }}
            >
              {play ? '■ 停止回放' : '▷ 回放 (10s)'}
            </Button>
            {pending ? (
              <Button variant="primary" onClick={onOpenReviewTab} disabled={!onOpenReviewTab}>
                待人工核验
              </Button>
            ) : (
              canIntervene && (
                <>
                  {onCommand && mutable && (
                    <Button
                      disabled={!control}
                      onClick={() => void send(() => onCommand(run.status === 'paused' ? 'resume' : 'pause'))}
                    >
                      {run.status === 'paused' ? '继续' : '暂停'}
                    </Button>
                  )}
                  {onCommand && (mutable || run.status === 'waiting_human_merge') && (
                    <Button disabled={!control} onClick={() => show('abort')}>
                      停止
                    </Button>
                  )}
                  {onPromoteReview &&
                    run.bestAttemptNo > 0 &&
                    run.stopReason !== 'aborted' &&
                    !['failed', 'completed'].includes(run.status) && (
                      <Button
                        variant="primary"
                        disabled={!control}
                        onClick={() => {
                          setError('');
                          show('review');
                        }}
                      >
                        提交人工合入评审
                      </Button>
                    )}
                </>
              )
            )}
          </div>
        </div>
        {error && !dialog && <Alert tone="danger">{error}</Alert>}
        {run.stopReason && !play && (
          <p>{stops[run.stopReason] ?? run.stopReason.replace('review_rejected', '评审退回')}</p>
        )}
        <div className="ar-kpis">
          <div>
            <small>
              {metricName} {direction === 'minimize' ? '↓' : '↑'}
            </small>
            <strong>{metric(best, unit)}</strong>
            <small>
              基线 {metric(run.baselineMetric, unit)}{' '}
              {progress !== null && (
                <b data-result={progress >= 0 ? 'kept' : 'failed'}>
                  {direction === 'minimize' ? '降幅' : '增幅'} {progress.toFixed(1)}%
                </b>
              )}
            </small>
          </div>
          <div>
            <small>保留 / 总尝试</small>
            <strong>
              {play ? saved.length : run.keptAttempts} / {total}
            </strong>
          </div>
          <div>
            <small>尝试中</small>
            <strong>{run.activeBranches.filter((b) => b.status === 'running').length}</strong>
          </div>
          <div>
            <small>已撤销</small>
            <strong>{play ? lost.length : run.discardedAttempts + run.failedAttempts}</strong>
          </div>
          {money && typeof spend === 'number' && (
            <div>
              <small>累计花费</small>
              <strong>{'$' + spend.toFixed(2)}</strong>
              {typeof limits.maxRunCostUsd === 'number' && (
                <small>预算上限 {'$' + limits.maxRunCostUsd.toFixed(2)}</small>
              )}
            </div>
          )}
        </div>
        <div className="ar-line">
          <code>
            轮次 {total}/{limits.maxIterations}
          </code>
          <code>
            连续未改善 {noImprove}/{limits.patienceNoImprove}
          </code>
          <code>单轮超时 {limits.perIterationTimeoutSec}s</code>
          <code>写审分离 {independentReview ? '开启' : '关闭'}</code>
        </div>
        {play && (
          <div className="ar-line">
            回放中 · #{last?.attemptNo}
            <Progress aria-label="回放进度" value={rows.length} max={play.frames.length} />
          </div>
        )}
      </div>
      <div className="ar-box ar-stack">
        <div className="ar-line ar-head">
          <strong>尝试记录 · {rows.length} 个检查点</strong>
          <Button aria-pressed={heat} onClick={() => setHeat(!heat)}>
            {heat ? '单调棘轮阶梯图' : '百轮夜间热力矩阵'}
          </Button>
        </div>
        <div className="ar-columns">
          <RatchetChart rows={rows} selected={item?.attemptNo ?? -1} run={run} choose={choose} heat={heat} />
          {item && (
            <aside className="ar-stack ar-aside" aria-label="轮次审查">
              <div className="ar-line">
                <strong>
                  #{item.attemptNo} · {metric(item.metricValue, unit)}
                </strong>
                <b data-result={item.status}>{states[item.status]}</b>
              </div>
              <div>{item.hypothesis}</div>
              {item.reviewSummary && <small>{item.reviewSummary}</small>}
              {item.discardReason && <Alert tone="warning">{reasons[item.discardReason]}</Alert>}
              <small>
                {codename ? '探索者' : '执行模型'} · {item.executorModel} · {item.durationMs} ms
              </small>
              <small>{item.diffStat || item.changedFiles.length + ' 个变更文件'}</small>
              <div>
                <ShieldCheck size={14} /> {codename ? '守门人' : '独立审查'} · {item.reviewerModel || '—'} ·{' '}
                {review(item)}
              </div>
              <small>冻结校验 · {item.frozenChecksumOk ? '通过' : '拦截'}</small>
              {money && typeof item.costUsd === 'number' && <small>本轮费用 {'$' + item.costUsd.toFixed(2)}</small>}
              <code>{item.gitArchiveRef}</code>
              <Button
                disabled={!onLoadAttemptDetail || !!play}
                onClick={() => {
                  setLoadingError(false);
                  setDrawer(item.attemptNo);
                }}
              >
                差异与验证日志
              </Button>
            </aside>
          )}
        </div>
      </div>
      <div className="ar-columns">
        <div className="ar-box ar-stack">
          <div className="ar-line">
            {[true, false].map((k) => (
              <Button
                key={String(k)}
                aria-pressed={kept === k}
                variant={kept === k ? 'primary' : 'ghost'}
                onClick={() => setKept(k)}
              >
                {k ? '已保留' : '已撤销与失败'}
              </Button>
            ))}
          </div>
          <div className="ar-history">
            {(kept ? saved : lost).map((a) => (
              <Button
                variant="rimless"
                embedded
                type="button"
                key={a.id}
                aria-pressed={item?.id === a.id}
                onClick={() => choose(a.attemptNo)}
              >
                #{a.attemptNo} · {a.hypothesis} · {metric(a.metricValue, unit)}
              </Button>
            ))}
            {!(kept ? saved : lost).length && <small>暂无记录</small>}
          </div>
        </div>
        <div className="ar-box ar-stack">
          <strong>尝试中（并行 Git Worktree）</strong>
          {run.activeBranches.map((b) => (
            <div className="ar-stack" key={b.branchSlot}>
              <div className="ar-line">
                <GitBranch size={14} />
                槽位 {b.branchSlot} · {b.status === 'running' ? '运行中' : b.status === 'paused' ? '暂停' : '已停止'}
                {b.guidance && <Tag color="blue">已注入思路</Tag>}
              </div>
              <code>{b.worktreeRef}</code>
              {b.guidance && <small>{b.guidance}</small>}
              {onInjectGuidance && canIntervene && mutable && (
                <div className="ar-entry">
                  <Input
                    aria-label={'槽位 ' + b.branchSlot + ' 思路'}
                    placeholder="补充下一轮思路"
                    maxLength={4000}
                    value={ideas[b.branchSlot] ?? ''}
                    disabled={!control}
                    onChange={(e) => {
                      const text = e.currentTarget.value;
                      setIdeas((prev) => ({ ...prev, [b.branchSlot]: text }));
                    }}
                  />
                  <Button
                    disabled={!control || !ideas[b.branchSlot]?.trim()}
                    onClick={() =>
                      void send(async () => {
                        await onInjectGuidance(b.branchSlot, ideas[b.branchSlot]!.trim());
                        setIdeas((prev) => ({ ...prev, [b.branchSlot]: '' }));
                      })
                    }
                  >
                    追加思路
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      {drawer !== undefined && (
        <Drawer
          mask
          footer={null}
          title={'#' + drawer + ' · 差异与验证日志'}
          size="lg"
          onClose={() => {
            setLiveEvidence(undefined);
            setDrawer(undefined);
          }}
        >
          {evidence ? (
            <Evidence item={evidence} />
          ) : loadingError ? (
            <Alert tone="danger">
              加载失败 <Button onClick={() => setLoadingError(false)}>重试</Button>
            </Alert>
          ) : (
            <p role="status">正在加载差异与验证日志…</p>
          )}
        </Drawer>
      )}
      {dialog && (
        <Dialog
          title={dialog === 'review' ? '提交人工合入评审' : '停止自动探索'}
          onClose={closeDialog}
          closeDisabled={busy}
          footer={
            <div className="ar-line">
              <Button disabled={busy} onClick={closeDialog}>
                取消
              </Button>
              <Button
                loading={busy}
                variant={dialog === 'abort' ? 'danger' : 'primary'}
                onClick={() =>
                  void send(() => (dialog === 'review' ? onPromoteReview!(note.trim()) : onCommand!('abort')))
                }
              >
                {dialog === 'review' ? '确认提交' : '确认停止'}
              </Button>
            </div>
          }
        >
          {dialog === 'review' ? (
            <>
              <p>最优轮次 #{run.bestAttemptNo} 将交由独立成员核验。提交人不能自审，合入仍需通过 PR 审批。</p>
              <Textarea
                aria-label="审批备注"
                placeholder="审批备注（选填）"
                value={note}
                maxLength={1000}
                onChange={(e) => setNote(e.currentTarget.value)}
              />
            </>
          ) : (
            <p>停止后不能恢复，已记录的轮次将保留。</p>
          )}
          {error && <Alert tone="danger">{error}</Alert>}
        </Dialog>
      )}
    </section>
  );
}
