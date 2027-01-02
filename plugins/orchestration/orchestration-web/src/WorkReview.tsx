import inspector from './Inspector.module.css';
import {
  FormError,
  Checkbox,
  Textarea,
  Button,
  Tag,
  PullRequestLink,
  Input,
  Avatar,
  ExecutionSpinner,
  Select,
  Check,
  RefreshCw,
  Play,
  Clock,
  GitPullRequest,
  ShieldCheck,
  XCircle,
} from '@fasrun/ui';
import {
  mergeDecisionLabel,
  mergeGuardLabel,
  eligibleModels,
  type WorkExecutor,
  StepExecutorSchema,
  type StepExecutor,
} from '@fasrun/plugin-orchestration-common';
import { runModel, stageLabel, sourceLabel } from './run-model.js';
import { useState, useEffect } from 'react';
import { ExternalLinkIcon } from './WorkListPanels.js';
import type { InspectorContext } from './WorkInspector.js';
import type { DetailedWorkModel } from './types.js';

export const layerNames: Record<string, string> = { requirements: '需求', design: '设计', tasks: '任务' };
type Props = { work: DetailedWorkModel; layers: InspectorContext['layers']; context: InspectorContext | undefined };

export function People({ work, layers, context, review = false }: Props & { review?: boolean }) {
  const people = new Map<string, { name: string; roles: Set<string>; memberId?: string | undefined }>();
  function add(name: string, role: string, id?: string) {
    if (!name || name === '—') return;
    const key = id ?? 'name:' + name;
    const person = people.get(key) ?? { name, roles: new Set<string>(), memberId: id };
    person.roles.add(role);
    people.set(key, person);
  }
  const trigger = () =>
    add(work.triggerMemberName, review ? '触发人 · 不能单独批准' : '成员 · 触发人', work.triggerMemberId);
  trigger();
  for (const layer of layers)
    for (const person of layer.reviewers ?? []) {
      add(person.name, (layerNames[layer.layer] ?? layer.layer) + '评审人', person.memberId);
    }
  for (const pr of work.reviewPrs) {
    for (const name of pr.independentReviewers) add(name, '独立评审人');
    add(pr.mergeApprover, '合并审批人');
  }
  for (const person of context?.approvers ?? []) add(person.name, person.role, person.memberId);
  const approved = new Set(
    layers.flatMap((l) => l.reviewers?.filter((r) => r.approved).map((r) => r.memberId ?? 'name:' + r.name) ?? []),
  );
  return (
    <section className="wi-card wi-people">
      <h3>{review ? '评审人与审批人' : '参与人'}</h3>
      <div>
        {Array.from(people, ([id, person]) => (
          <div className="wi-person" key={id}>
            <Avatar.Member decorative size="sidebar" name={person.name} memberId={person.memberId} />
            <div>
              <strong>
                {person.name}{' '}
                {id === (work.triggerMemberId ?? 'name:' + work.triggerMemberName) ? (
                  <small className="wd-warning">触发人 · 不能单独批准</small>
                ) : review && approved.has(id) ? (
                  <small className="wd-pill" data-ok="true">
                    已批规格
                  </small>
                ) : null}
              </strong>
              <span>{[...person.roles].filter((r) => r !== '触发人 · 不能单独批准').join(' · ')}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function mergeConditions({ work, layers, context }: Props) {
  const prs = work.reviewPrs,
    delivery = context?.deliverySummary;
  const spec = { text: '规格已确认', met: layers.length > 0 && layers.every((l) => l.status === 'approved') };
  const accepted = delivery?.accepted === true;
  const fallback: { text: string; met: boolean; failed?: boolean }[] = prs.length
    ? [
        spec,
        {
          text: 'AI 评审无阻塞',
          met: prs.every((p) => p.aiBlockingIssuesCount === 0),
          failed: prs.some((p) => !!p.aiBlockingIssuesCount),
        },
        {
          text: '代码 PR 的 CI 全部通过',
          met: prs.every((p) => p.externalChecks.length > 0 && p.externalChecks.every((c) => c.status === 'passed')),
          failed: prs.some((p) => p.externalChecks.some((c) => c.status === 'failed')),
        },
        { text: '人工评审/合并确认', met: accepted && prs.every((p) => p.ready) },
      ]
    : [
        spec,
        {
          text: '代码执行与范围/AI 评审通过',
          met: delivery?.scopePassed === true && delivery.aiBlockingIssuesCount === 0,
          failed: !!delivery?.aiBlockingIssuesCount,
        },
        { text: '人工验收确认', met: accepted },
      ];
  return context?.mergeConditions ?? fallback;
}
export function MergeConditions(props: Props) {
  const conditions = mergeConditions(props);
  const count = conditions.filter((c) => c.met).length;
  return (
    <section className="wi-card wi-conditions">
      <div className="wi-line">
        <h3>合并条件</h3>
        <span className="wi-right" data-met={count === conditions.length}>
          已满足 {count} / {conditions.length}
        </span>
      </div>
      {conditions.map((c) => {
        const Icon = c.met ? Check : c.failed ? XCircle : Clock;
        return (
          <div key={c.text} className="wi-line" data-state={c.met ? 'completed' : c.failed ? 'failed' : 'pending'}>
            <Icon size={14} aria-label={c.met ? '已满足' : c.failed ? '未通过' : '待确认'} />
            {c.text}
          </div>
        );
      })}
    </section>
  );
}

export const prStatus: Record<string, string> = {
  merge_queued: '合并队列中',
  auto_released: '规则放行',
  closed: '已关闭',
  merged: '已合并',
  approved: '已批准',
  pending_review: '待评审',
  changes_requested: '待修改',
};
export const detailPrStatus: Record<string, string> = { ...prStatus, open: '已打开' };

export function diffTotals(diffStat?: string) {
  const inserted = diffStat?.match(/(\d+) insertions?\(\+\)/)?.[1];
  const deleted = diffStat?.match(/(\d+) deletions?\(-\)/)?.[1];
  return { inserted, deleted };
}
export function ReviewList({
  onOpenMergeRules,
  work,
  layers,
  context,
  onRefresh,
  openRun,
}: Omit<Props, 'work'> & {
  onOpenMergeRules?: (() => void) | undefined;
  openRun?: (id: string) => void;
  work: Pick<DetailedWorkModel, 'reviewPrs'>;
  onRefresh?: () => void;
}) {
  const [sync, setSync] = useState<'idle' | 'busy' | 'error'>('idle');
  const delivery = context?.deliverySummary;
  const { inserted, deleted } = diffTotals(delivery?.diffStat);
  const fileStats = new Map<string, { added: number; removed: number }>();
  for (const line of delivery?.diffStat.split('\n') ?? []) {
    const stat = line.match(/^(\d+)\t(\d+)\t(.+)$/);
    if (stat) fileStats.set(stat[3]!, { added: Number(stat[1]), removed: Number(stat[2]) });
  }
  async function refresh() {
    if (!context?.syncPr) return;
    setSync('busy');
    try {
      await context.syncPr();
      onRefresh?.();
      setSync('idle');
    } catch {
      setSync('error');
    }
  }

  const prs = [...work.reviewPrs].sort((a, b) => a.order - b.order);
  const specs = layers.filter((l) => l.prUrl?.startsWith('https://'));
  const all = context?.pullRequestsUrl;
  const linkLabel = (
    <>
      在托管平台查看全部
      <ExternalLinkIcon />
    </>
  );
  return (
    <>
      <section className="wi-card wd-chain">
        <div className="wi-line wi-section wi-review-head">
          <h3>
            <GitPullRequest size={14} />{' '}
            {context?.prChain?.length === 2 ? '双 PR 依赖链（按序解锁）' : '本工作产出的 PR'}
          </h3>{' '}
          {!!(prs.length || context?.prChain?.length) && context?.syncPr && (
            <Button variant="rimless" embedded disabled={sync === 'busy'} onClick={() => void refresh()}>
              <RefreshCw size={13} />
              {sync === 'busy' ? '同步中…' : '同步 PR 状态'}
            </Button>
          )}
          {sync === 'error' && <FormError as="small">同步失败，请检查仓库连接或提交是否已变更。</FormError>}
          {all?.startsWith('https://') ? (
            <a className="wi-right wd-button" href={all} target="_blank" rel="noreferrer">
              {linkLabel}
            </a>
          ) : (
            <Button variant="rimless" embedded className="wi-right" disabled title="暂无托管平台地址">
              {linkLabel}
            </Button>
          )}
        </div>
        {!context?.prChain?.length && !delivery && !specs.length && !prs.length && (
          <section className="wi-card wi-empty wi-no-pr">暂无同步的 PR 记录。</section>
        )}
        {!context?.prChain?.length &&
          specs.map((l) => (
            <section key={l.id} className="wi-card wi-line">
              <GitPullRequest size={15} />
              <PullRequestLink href={l.prUrl!}>
                {layerNames[l.layer]}规格 PR {l.prNumber ? '#' + l.prNumber : ''} ↗
              </PullRequestLink>
              <span className="wi-status" data-state={l.status}>
                {l.status === 'approved' ? '已确认' : l.status === 'changes_requested' ? '待修改' : '待确认'}
              </span>
            </section>
          ))}
        {!context?.prChain?.length &&
          prs.map((pr) => (
            <section key={pr.id} className="wi-card">
              <div className="wi-line">
                <GitPullRequest size={15} />
                {pr.prUrl.startsWith('https://') ? (
                  <a href={pr.prUrl} target="_blank" rel="noreferrer">
                    #{pr.prNumber} {pr.title} ↗
                  </a>
                ) : (
                  pr.title
                )}
                <span className="wi-status" data-state={pr.status}>
                  {detailPrStatus[pr.status]}
                </span>
              </div>
              <p>
                {pr.headBranch} → {pr.baseBranch} · {pr.commitSha?.slice(0, 8)}
              </p>
              <p>
                {pr.aiReviewSummary} · 命中规则 {pr.fasfileReviewRulesApplied?.join('、') || '无'}
              </p>
              <p>
                风险等级 {{ high: '高', medium: '中', low: '低' }[pr.riskLevel]}（{pr.riskScore}） ·{' '}
                {pr.riskSignals.map((s) => s.name + ' ' + s.value).join(' · ')}
              </p>
              <p>
                独立评审人{' '}
                {pr.reviewers?.map((r) => r.login + ' ' + r.state).join('、') ||
                  pr.independentReviewers.join('、') ||
                  (pr.reviewDecision === 'REVIEW_REQUIRED' ? '待独立评审' : '仓库未强制')}
              </p>
              <strong>CI 检查</strong>
              {pr.externalChecks.map((c, i) => (
                <div className="wi-line" key={i}>
                  {c.detailsUrl?.startsWith('https://') ? (
                    <a href={c.detailsUrl} target="_blank" rel="noreferrer">
                      {c.name} ↗
                    </a>
                  ) : (
                    c.name
                  )}
                  <span className="wi-run-status" data-state={c.status === 'passed' ? 'completed' : c.status}>
                    {c.status === 'running' && <ExecutionSpinner />}
                    {{ passed: '通过', failed: '未通过', running: '等待通过', warn: '警告' }[c.status]}
                  </span>
                </div>
              ))}
              {pr.dependsOnPrNumber && <p>依赖 PR #{pr.dependsOnPrNumber}</p>}
            </section>
          ))}

        {context?.prChain?.map((pr, index, chain) => {
          const run =
            pr.generatedByExecutionCode && context.runs.find((r) => r.executionCode === pr.generatedByExecutionCode);
          const title = (
            <>
              {pr.layerLabel} PR #{pr.prNumber} · {pr.title}
            </>
          );
          const previous = chain.find((p) => p.prNumber === pr.dependsOnPrNumber) ?? chain[index - 1];
          return (
            <div key={pr.kind + pr.prNumber + index}>
              {index > 0 && (
                <div className="wi-unlock">∨ 合并后解锁下一项{previous?.status === 'merged' && '（已解锁）'}</div>
              )}
              <section className="wi-card wd-pr" data-failed={!!pr.ciSummary?.failed}>
                <div className="wi-line">
                  <span className="wi-kind">#{pr.order}</span>
                  <strong>
                    {pr.prUrl?.startsWith('https://') ? (
                      <a href={pr.prUrl} target="_blank" rel="noreferrer">
                        {title}
                      </a>
                    ) : (
                      title
                    )}
                  </strong>
                  <span
                    className="wi-status"
                    data-state={pr.status === 'merged' || pr.status === 'auto_released' ? 'completed' : pr.status}
                  >
                    {detailPrStatus[pr.status] ?? pr.status}
                  </span>
                  {pr.generatedByExecutionCode &&
                    (run && openRun ? (
                      <Button variant="rimless" embedded className="wd-link wi-right" onClick={() => openRun(run.id)}>
                        {pr.generatedByExecutionCode}
                      </Button>
                    ) : (
                      <span className="wd-pill wi-right wd-mono">{pr.generatedByExecutionCode}</span>
                    ))}
                </div>
                <p className="wi-line">
                  {pr.headBranch && (
                    <code>
                      {pr.headBranch} → {pr.baseBranch}
                    </code>
                  )}
                  {pr.dependsOnPrNumber && <small>依赖 PR #{pr.dependsOnPrNumber}</small>}
                  {pr.executor && (
                    <span title={sourceLabel(pr.modelSource)}>
                      {[stageLabel(pr.stageRole), pr.executor, pr.modelId].filter(Boolean).join(' · ')}
                    </span>
                  )}
                  {pr.ciSummary && (
                    <span data-level={pr.ciSummary.failed ? 'blocking' : 'ci'}>
                      {pr.ciSummary.total && pr.ciSummary.total === pr.ciSummary.passed ? '✓ ' : ''}CI{' '}
                      {pr.ciSummary.passed}/{pr.ciSummary.total}{' '}
                      {pr.ciSummary.failed
                        ? '失败'
                        : pr.ciSummary.total && pr.ciSummary.passed === pr.ciSummary.total
                          ? '通过'
                          : '待确认'}
                    </span>
                  )}
                  {pr.reviewers.map((r, i) => (
                    <span key={i}>
                      {r.role} {r.name} {r.status}
                    </span>
                  ))}
                  {pr.mergedAt && (
                    <small title={new Date(pr.mergedAt).toLocaleString()}>
                      {new Date(pr.mergedAt).toLocaleTimeString('zh-CN', {
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: false,
                      })}{' '}
                      合并
                    </small>
                  )}
                </p>
                {(pr.checks?.some((c) => c.status === 'failed') || !!pr.reviewComments?.length) && (
                  <details open className="wd-diagnostics">
                    <summary>检查与评审摘要 · 外部信息仅供参考</summary>
                    {pr.checks
                      ?.filter((c) => c.status === 'failed')
                      .map((c, i) => (
                        <div key={i} data-level="blocking">
                          <strong>
                            {c.name} · {c.conclusion ?? '失败'}
                          </strong>
                          <p>
                            {c.title} {c.summary}
                          </p>
                          {c.detailsUrl?.startsWith('https://') && (
                            <a href={c.detailsUrl} target="_blank" rel="noreferrer">
                              检查详情 ↗
                            </a>
                          )}
                        </div>
                      ))}
                    {pr.reviewComments?.map((c, i) => (
                      <p key={i}>外部评审意见 · {c.summary}</p>
                    ))}
                  </details>
                )}
                {index === context.prChain!.length - 1 && <RepairAction context={context} onRefresh={onRefresh} />}
              </section>
            </div>
          );
        })}
      </section>
      {delivery && (
        <section className="wi-card wd-files">
          <h3>
            变更导览与文件影响{' '}
            <small className="wi-right">
              改动 {delivery.changedFiles.length} 个文件
              {inserted && <span data-level="ci"> · +{inserted}</span>}
              {deleted && (
                <span data-level="blocking">
                  {inserted ? ' / ' : ' · '}-{deleted}
                </span>
              )}
            </small>
          </h3>
          {delivery.changedFiles.map((file) => {
            const stat = fileStats.get(file);
            return (
              <div className="wi-line" key={file}>
                <code>{file}</code>
                {context?.riskAssessment?.signals?.some(
                  (signal) => signal.value === file && signal.name.includes('高风险路径'),
                ) && <small className="wd-warning">高风险路径</small>}
                {stat && (
                  <span className="wi-right">
                    <span data-level="ci">+{stat.added}</span> <span data-level="blocking">-{stat.removed}</span>{' '}
                    <meter min={0} max={stat.added + stat.removed || 1} value={stat.added} aria-label="新增行占比" />
                  </span>
                )}
              </div>
            );
          })}
          <details>
            <summary>
              变更文件摘要 · {delivery.branchName} · <code>{delivery.commitSha}</code>
            </summary>
            <p>{delivery.aiReviewSummary}</p>
            <pre>{delivery.diffStat}</pre>
          </details>
          {delivery.prSkippedReason && <p>{delivery.prSkippedReason}</p>}
        </section>
      )}
      {context && <ReviewDetails onOpenMergeRules={onOpenMergeRules} context={context} refresh={() => onRefresh?.()} />}
      {context?.runs?.some((r) => r.stageRole) && (
        <details className="wi-card">
          <summary>各阶段执行器与模型</summary>
          {context.runs
            .filter((r) => r.stageRole)
            .map((r) => (
              <p key={r.id}>
                {[
                  r.executionCode,
                  stageLabel(r.stageRole),
                  r.executorKey,
                  runModel(r).label,
                  sourceLabel(r.modelSource),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            ))}
        </details>
      )}
    </>
  );
}

const checkKinds: Record<string, string> = {
  ci: '仓库 CI',
  unit_test: '单元测试',
  lint: 'Lint',
  scope_check: '执行范围核对',
  external_scorecard: '外部评分卡',
};
export function ExecutionChecks({ context }: { context: InspectorContext }) {
  const [onlyFailed, setOnlyFailed] = useState(false);
  const checks = context.executionChecks;
  const evidence = context.e2eEvidence;
  if (!checks && !evidence) return null;
  const items = checks?.items.filter((c) => !onlyFailed || c.status === 'failed') ?? [];
  const src = (ref: string) =>
    '/api/orchestration/v1/works/' +
    encodeURIComponent(context.id) +
    '/evidence/' +
    encodeURIComponent(ref.split('@sha256:')[1] ?? '');
  return (
    <section className="wi-card wd-checks">
      <div className="wi-line wd-card-head">
        <h3 title={checks?.executionCode}>执行检查与 E2E 验收证据</h3>
        <label className="wi-right">
          <Checkbox
            labelled

            disabled={!checks?.items.length}
            checked={onlyFailed}
            onChange={(e) => setOnlyFailed(e.target.checked)}
          />
          仅看失败项
        </label>
      </div>
      {!items.length && <p>{onlyFailed ? '没有失败项' : '本次执行暂无检查记录'}</p>}
      {items.map((c, i) => (
        <div className="wi-line wd-check" key={i} title={c.summary} data-state={c.status}>
          <span>{c.status === 'passed' ? '通过' : c.status === 'failed' ? '失败' : '待检查'}</span>
          <small>{checkKinds[c.kind] ?? c.kind}</small>
          <strong>
            {c.url?.startsWith('https://') ? (
              <a href={c.url} target="_blank" rel="noreferrer">
                {c.name} ↗
              </a>
            ) : (
              c.name
            )}
          </strong>
          {c.durationMs != null && <small className="wi-right">{Math.round(c.durationMs / 1000)}s</small>}
          {c.summary && !['通过', '失败', '未通过', '等待检查'].includes(c.summary) && (
            <small className="wd-check-note">{c.summary}</small>
          )}
        </div>
      ))}
      {evidence && (
        <div className="wd-evidence">
          <div className="wi-line">
            <strong>E2E 验收证据</strong>
            {evidence.testAccountMask && (
              <span>
                · 脱敏测试账号 <code>{evidence.testAccountMask}</code>
              </span>
            )}
            {evidence.videoRef && (
              <a className="wi-right" href={src(evidence.videoRef)} target="_blank" rel="noreferrer">
                <Play size={13} />
                录屏回放 <ExternalLinkIcon />
              </a>
            )}
          </div>
          <div className="wd-shots">
            {evidence.steps.map((step, i) => {
              const index = step.index ?? i + 1;
              const caption = index + '. ' + step.title;
              return step.screenshotRef ? (
                <a
                  key={index}
                  href={src(step.screenshotRef)}
                  target="_blank"
                  rel="noreferrer"
                  title={step.timestamp || caption}
                >
                  <img loading="lazy" alt={'查看截图 ' + index} src={src(step.screenshotRef)} />
                  <span>{caption}</span>
                </a>
              ) : (
                <span key={index}>{caption}</span>
              );
            })}
          </div>
          <small>
            {evidence.stepCount} 步 · {evidence.status}
          </small>
        </div>
      )}
    </section>
  );
}

function ReviewDetails({
  context,
  refresh,
  onOpenMergeRules,
}: {
  context: InspectorContext;
  refresh: () => void;
  onOpenMergeRules?: (() => void) | undefined;
}) {
  const { riskAssessment: r, aiReview: ai } = context;
  const [reason, setReason] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'error'>('idle');
  async function send() {
    if (!context.returnForRepair || !reason.trim()) return;
    setState('sending');
    try {
      await context.returnForRepair(reason.trim());
      setReason('');
      setState('idle');
      refresh();
    } catch {
      setState('error');
    }
  }
  const severity: Record<string, string> = { critical: '严重', blocking: '阻塞', warning: '警告', info: '建议' };
  return (
    <>
      {r && (
        <section className="wi-card">
          <h3>
            风险分级合并评分
            {onOpenMergeRules && (
              <Button variant="rimless" embedded type="button" className="wi-right" onClick={onOpenMergeRules}>
                配置自动合并规则 ↗
              </Button>
            )}
          </h3>
          <div className="wi-line">
            <span
              className="wd-pill"
              data-ok={r.decision ? r.decision === 'auto_approved' : r.autoMerged || r.ruleReleased}
            >
              风险分 {r.riskScore} ·{' '}
              {({ high: '高风险', medium: '中风险', low: '低风险' } as Record<string, string>)[r.riskLevel] ??
                r.riskLevel}{' '}
              · 阈值 {r.threshold}
              {r.autoMergeRule && ' · ' + r.autoMergeRule.name + ' v' + r.autoMergeRule.version} ·{' '}
              {mergeDecisionLabel(r)}
            </span>
          </div>
          {!!r.reasons?.length && (
            <ul aria-label="强制人工审批原因" className={inspector['approvalReasons']}>
              {r.reasons.map((reason, i) => (
                <li key={i}>{mergeGuardLabel(reason)}</li>
              ))}
            </ul>
          )}
          <div className="wi-line wd-risk">
            <span>
              确定性下限 <b>{r.deterministicFloor}</b>
            </span>
            <span>
              AI 评审补充分{' '}
              <b>
                {r.aiReviewDelta > 0 ? '+' : ''}
                {r.aiReviewDelta}
              </b>
            </span>
            {r.signals?.map((signal, i) => (
              <span key={i} data-level={signal.level}>
                {signal.name}{' '}
                <b>
                  {signal.value} ({signal.delta > 0 ? '+' : ''}
                  {signal.delta})
                </b>
              </span>
            ))}
          </div>
        </section>
      )}
      {ai && (
        <section className="wi-card wd-ai">
          <h3>
            结构化 AI 代码评审{' '}
            <small className="wd-warning">
              <ShieldCheck size={13} /> AI 评审不计为批准
            </small>
            <span className="wi-right wd-pill wd-mono" data-kind="agent">
              {ai.reviewModel || '评审模型未回报'}
            </span>
          </h3>
          <div className="wi-line">
            {Object.entries(ai.counts).map(([k, v]) => (
              <span key={k} className="wd-pill" data-level={k} data-ok={k === 'blocking' && !v}>
                {severity[k] ?? k} {v}
              </span>
            ))}
            <small>{ai.unmatchedRuleHint || '命中 Fasfile 规则：' + (ai.matchedRules.join('、') || '无')}</small>
          </div>
          {ai.findings.map((item, i) => (
            <div className="wd-finding" key={i}>
              <div className="wi-line">
                <span className="wi-kind" data-level={item.severity}>
                  {severity[item.severity] ?? item.severity}
                </span>
                <code>
                  {item.file}
                  {item.line ? ':' + item.line : ''}
                </code>
              </div>
              <div>
                {item.ruleId && <strong>{item.ruleId} · </strong>}
                {item.message}
              </div>
              {item.suggestion && <div>{item.suggestion}</div>}
            </div>
          ))}
        </section>
      )}
      <ExecutionChecks context={context} />
      {context.canReturn && context.returnForRepair && (
        <section className="wi-card">
          <h3>打回重做</h3>
          <div className="wi-line">
            <Textarea
              embedded
              aria-label="打回原因"
              placeholder="填写打回原因"
              value={reason}
              onChange={(ev) => setReason(ev.target.value)}
            />
            <Button
              variant="rimless"
              embedded
              disabled={state === 'sending' || !reason.trim()}
              onClick={() => void send()}
            >
              打回
            </Button>
            {state === 'error' && <FormError as="small">打回失败，请刷新检查权限与工作状态。</FormError>}
          </div>
        </section>
      )}
    </>
  );
}

export function RepairAction({
  context,
  onRefresh,
}: {
  context: InspectorContext;
  onRefresh: (() => void) | undefined;
}) {
  const [repair, setRepair] = useState<'busy' | 'idle' | 'error'>('idle');
  const [custom, setCustom] = useState(false);
  const [executor, setExecutor] = useState<StepExecutor['executor']>('auto');
  const [model, setModel] = useState('');
  const [reason, setReason] = useState('');
  const [models, setModels] = useState<Partial<Record<WorkExecutor, string[]>>>({});
  const [failure, setFailure] = useState('');
  const load = context.loadRepairNodes;
  useEffect(() => {
    if (!custom || !load) return;
    const controller = new AbortController();
    void load(controller.signal)
      .then((nodes) => {
        if (!controller.signal.aborted)
          setModels(
            Object.fromEntries(
              (['codex', 'agy', 'claude-code'] as const).map((key) => [
                key,
                eligibleModels(nodes, key, null)?.map((model) => model.id) ?? [],
              ]),
            ),
          );
      })
      .catch(() => {
        if (!controller.signal.aborted) setModels({});
      });
    return () => controller.abort();
  }, [custom, load]);
  const choices = executor === 'auto' ? [...new Set(Object.values(models).flat())] : (models[executor] ?? []);
  const override = StepExecutorSchema.safeParse({
    executor,
    ...(model.trim() ? { modelPolicy: 'explicit', modelId: model.trim() } : {}),
  });
  async function requestRepair(review = false) {
    if (!context?.repairPr) return;
    setRepair('busy');
    try {
      if (review && context.reviewPr) await context.reviewPr();
      else if (reason.trim())
        await context.repairPr(custom && override.success ? override.data : undefined, reason.trim());
      else if (custom && override.success) await context.repairPr(override.data);
      else await context.repairPr();
      onRefresh?.();
      setReason('');
      setRepair('idle');
    } catch (err) {
      setFailure(err instanceof Error ? err.message : '操作失败，请确认权限和 PR 最新状态。');
      setRepair('error');
    }
  }
  const pr = context.prChain?.at(-1);
  if (
    !pr ||
    ['completed', 'cancelled'].includes(context.workStatus ?? '') ||
    ['merged', 'closed', 'merge_queued'].includes(pr.status)
  )
    return null;
  return (
    <div className="wi-line">
      {!!context.repairAttempts && <span>已续修 {context.repairAttempts} 次</span>}
      {context.repairing ? (
        <span role="status">原分支续修中…</span>
      ) : (
        context.repairPr && (
          <>
            <Input
              aria-label="续修说明"
              placeholder="续修说明或验收问题（可选）"
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <Button
              variant="rimless"
              embedded
              type="button"
              disabled={repair === 'busy' || (custom && !override.success)}
              onClick={() => void requestRepair()}
            >
              原分支续修
            </Button>
            <Button variant="rimless" embedded type="button" aria-expanded={custom} onClick={() => setCustom(!custom)}>
              续修执行器/模型覆盖
            </Button>
            {context.reviewPr && pr.kind === 'code' && (
              <Button
                variant="rimless"
                embedded
                type="button"
                disabled={repair === 'busy'}
                onClick={() => void requestRepair(true)}
              >
                触发独立评审
              </Button>
            )}
            {custom && (
              <div className="wi-line">
                <Select
                  aria-label="续修执行器"
                  value={executor}
                  onValueChange={(value) => {
                    setExecutor(value as StepExecutor['executor']);
                    setModel('');
                  }}
                >
                  <option value="auto">自动选择</option>
                  <option value="codex">Codex</option>
                  <option value="claude-code">Claude Code</option>
                  <option value="agy">AGY</option>
                </Select>
                {choices.length > 0 && (
                  <Select
                    native
                    aria-label="节点上报模型"
                    value={choices.includes(model) ? model : ''}
                    onChange={(e) => {
                      const value = e.target.value;
                      setModel(value);
                      if (executor === 'auto' && value) {
                        const owners = Object.entries(models).filter(([, ids]) => ids.includes(value));
                        if (owners.length === 1) setExecutor(owners[0]![0] as StepExecutor['executor']);
                      }
                    }}
                  >
                    <option value="">默认或自定义模型</option>
                    {choices.map((id) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </Select>
                )}
                <Input
                  aria-label="续修模型 ID"
                  placeholder="模型 ID（可选）"
                  value={model}
                  maxLength={128}
                  onChange={(e) => setModel(e.target.value)}
                />
                {!override.success && <FormError as="small">模型 ID 格式不正确</FormError>}
              </div>
            )}
          </>
        )
      )}
      {repair === 'error' && <FormError as="small">{failure}</FormError>}
    </div>
  );
}

export function ExperimentReview({ context }: { context: InspectorContext }) {
  const experiment = context.experiment;
  if (experiment?.run.pendingOperation?.kind !== 'review') return null;
  const { run, attempts } = experiment;
  const best = attempts.find((a) => a.attemptNo === run.bestAttemptNo);
  const display = (v: number | null) => (v === null ? '—' : v + (run.config.metricUnit ?? ''));
  return (
    <section className="wi-card">
      <h3>自动探索人工合入核验</h3>
      <p>
        最优轮次 #{run.bestAttemptNo} · {run.config.metricName} · {display(run.baselineMetric)} →{' '}
        {display(run.bestMetric)}
      </p>
      <Tag color={best?.frozenChecksumOk ? 'green' : 'red'}>
        {best?.frozenChecksumOk ? '冻结文件校验通过' : '冻结文件未核验'}
      </Tag>
      <p>请由独立评审人核验检查点。代码合入仍需通过 PR 审批。</p>
      {context.openExperimentTodo && (
        <Button variant="primary" onClick={context.openExperimentTodo}>
          前往待办核验
        </Button>
      )}
    </section>
  );
}
