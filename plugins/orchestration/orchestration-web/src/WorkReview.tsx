import { runModel, stageLabel, sourceLabel } from './run-model.js';
import { useState } from 'react';
import { CheckCircle2, Clock, GitPullRequest, ShieldCheck, XCircle } from '@fasrun/ui';
import { ExternalLinkIcon } from './WorkListPanels.js';
import type { InspectorContext } from './WorkInspector.js';
import type { DetailedWorkModel } from './types.js';

export const layerNames: Record<string, string> = { requirements: '需求', design: '设计', tasks: '任务' };
type Props = { work: DetailedWorkModel; layers: InspectorContext['layers']; context: InspectorContext | undefined };

export function People({ work, layers, context, review = false }: Props & { review?: boolean }) {
  const people = new Map<string, { name: string; roles: Set<string>; tone: string }>();
  function add(name: string, role: string, tone: string, id?: string) {
    if (!name || name === '—') return;
    const key = id ?? 'name:' + name;
    const person = people.get(key) ?? { name, roles: new Set<string>(), tone };
    person.roles.add(role);
    people.set(key, person);
  }
  const trigger = () =>
    add(work.triggerMemberName, review ? '触发人 · 不能单独批准' : '成员 · 触发人', 'member', work.triggerMemberId);
  if (!review) trigger();
  for (const layer of layers)
    for (const person of layer.reviewers ?? []) {
      add(person.name, (layerNames[layer.layer] ?? layer.layer) + '评审人', layer.layer, person.memberId);
    }
  for (const pr of work.reviewPrs) {
    for (const name of pr.independentReviewers) add(name, '独立评审人', 'design');
    add(pr.mergeApprover, '合并审批人', 'merge');
  }
  for (const person of context?.approvers ?? []) add(person.name, person.role, 'merge', person.memberId);
  if (review) trigger();
  return (
    <section className="wi-card wi-people">
      <h3>{review ? '评审人与审批人' : '参与人'}</h3>
      <div>
        {Array.from(people, ([id, person]) => (
          <div className="wi-person" key={id}>
            <span className="wi-avatar" data-tone={person.tone} aria-hidden="true">
              {person.name[0]}
            </span>
            <div>
              <strong>{person.name}</strong> <span>{[...person.roles].join(' · ')}</span>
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
        { text: '人工评审/合并确认', met: accepted && prs.every((p) => p.ready && p.independentReviewers.length > 0) },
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
        <ShieldCheck size={15} />
        <h3>合并条件</h3>
        <span className="wi-right" data-met={count === conditions.length}>
          已满足 {count} / {conditions.length}
        </span>
      </div>
      {conditions.map((c) => {
        const Icon = c.met ? CheckCircle2 : c.failed ? XCircle : Clock;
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
  auto_released: '规则放行',
  closed: '已关闭',
  merged: '已合并',
  approved: '已批准',
  pending_review: '待评审',
  changes_requested: '待修改',
};
export const detailPrStatus: Record<string, string> = { ...prStatus, open: '已打开' };

export function ReviewList({
  work,
  layers,
  context,
  onRefresh,
}: Omit<Props, 'work'> & { work: Pick<DetailedWorkModel, 'reviewPrs'>; onRefresh?: () => void }) {
  const [sync, setSync] = useState<'idle' | 'busy' | 'error'>('idle');
  const delivery = context?.deliverySummary;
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
      <ExternalLinkIcon />
      在托管平台查看全部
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
            <button disabled={sync === 'busy'} onClick={() => void refresh()}>
              {sync === 'busy' ? '同步中…' : '同步 PR 状态'}
            </button>
          )}
          {sync === 'error' && <small role="alert">同步失败，请检查仓库连接或提交是否已变更。</small>}
          {all?.startsWith('https://') ? (
            <a className="wi-right" href={all} target="_blank" rel="noreferrer">
              {linkLabel}
            </a>
          ) : (
            <button className="wi-right" disabled title="暂无托管平台地址">
              {linkLabel}
            </button>
          )}
        </div>
        {!context?.prChain?.length && !delivery && !specs.length && !prs.length && (
          <section className="wi-card wi-empty wi-no-pr">暂无同步的 PR 记录。</section>
        )}
        {!context?.prChain?.length &&
          specs.map((l) => (
            <section key={l.id} className="wi-card wi-line">
              <GitPullRequest size={15} />
              <a href={l.prUrl!} target="_blank" rel="noreferrer">
                {layerNames[l.layer]}规格 PR {l.prNumber ? '#' + l.prNumber : ''} ↗
              </a>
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
                  '待评审'}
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
                    {{ passed: '通过', failed: '未通过', running: '等待通过', warn: '警告' }[c.status]}
                  </span>
                </div>
              ))}
              {pr.dependsOnPrNumber && <p>依赖 PR #{pr.dependsOnPrNumber}</p>}
            </section>
          ))}

        {context?.prChain?.map((pr, index) => (
          <div key={pr.kind + pr.prNumber + index}>
            {index > 0 && <div className="wi-unlock">∨ 合并后解锁下一项</div>}
            <section className="wi-card wd-pr" data-failed={!!pr.ciSummary?.failed}>
              <div className="wi-line">
                <span className="wi-kind">#{pr.order}</span>
                <strong>
                  {pr.layerLabel} PR #{pr.prNumber} · {pr.title}
                </strong>
                <span
                  className="wi-status"
                  data-state={pr.status === 'merged' || pr.status === 'auto_released' ? 'completed' : pr.status}
                >
                  {detailPrStatus[pr.status] ?? pr.status}
                </span>
                {pr.prUrl?.startsWith('https://') && (
                  <a className="wi-right" href={pr.prUrl} target="_blank" rel="noreferrer">
                    在 PR 中查看 ↗
                  </a>
                )}
              </div>
              <p className="wi-line">
                {pr.headBranch && (
                  <code>
                    {pr.headBranch} → {pr.baseBranch}
                  </code>
                )}
                {pr.generatedByExecutionCode}
                {pr.dependsOnPrNumber && <small>依赖 PR #{pr.dependsOnPrNumber}</small>}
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
                {pr.mergedAt && <small>合并于 {new Date(pr.mergedAt).toLocaleString()}</small>}
              </p>
              {pr.executor && (
                <p>
                  {[stageLabel(pr.stageRole), pr.executor, pr.modelId, sourceLabel(pr.modelSource)]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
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
              {pr.reviewers.map((r, i) => (
                <div key={i} className="wi-line">
                  <strong>{r.name}</strong>
                  <small>{r.role}</small>
                  <span className="wi-right">{r.status}</span>
                </div>
              ))}
            </section>
          </div>
        ))}
      </section>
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
      {delivery && (
        <section className="wi-card">
          <h3>变更导览与文件影响</h3>
          <p>
            {delivery.branchName} · <code>{delivery.commitSha}</code>
          </p>
          <p>{delivery.aiReviewSummary}</p>
          <p>{delivery.prSkippedReason}</p>
          <strong>变更文件</strong>
          {delivery.changedFiles.map((file) => (
            <div key={file}>
              <code>{file}</code>
            </div>
          ))}
          <pre style={{ whiteSpace: 'pre-wrap' }}>{delivery.diffStat}</pre>
        </section>
      )}
      {context && <ReviewDetails context={context} refresh={() => onRefresh?.()} />}
    </>
  );
}

export function ExecutionChecks({ context }: { context: InspectorContext }) {
  const [onlyFailed, setOnlyFailed] = useState(false);
  const checks = context.executionChecks;
  if (!checks) return null;
  return (
    <section className="wi-card wd-checks">
      <div className="wi-line wd-card-head">
        <h3>执行检查 · {checks.executionCode}</h3>
        <label className="wi-right">
          <input type="checkbox" checked={onlyFailed} onChange={(e) => setOnlyFailed(e.target.checked)} />
          仅看失败项
        </label>
      </div>
      <p>
        {checks.total} 项 ·{' '}
        {checks.failed
          ? checks.failed + ' 项失败'
          : checks.total && checks.passed === checks.total
            ? '全部通过'
            : checks.passed + ' 项通过'}
      </p>
      {checks.items
        .filter((c) => !onlyFailed || c.status === 'failed')
        .map((c, i) => (
          <div className="wi-line" key={i} data-state={c.status === 'passed' ? 'completed' : c.status}>
            {c.status === 'passed' ? (
              <CheckCircle2 size={14} />
            ) : c.status === 'failed' ? (
              <XCircle size={14} />
            ) : (
              <Clock size={14} />
            )}
            {c.url?.startsWith('https://') ? (
              <a href={c.url} target="_blank" rel="noreferrer">
                {c.name} ↗
              </a>
            ) : (
              c.name
            )}
            <small>{c.summary}</small>
          </div>
        ))}
    </section>
  );
}

function ReviewDetails({ context, refresh }: { context: InspectorContext; refresh: () => void }) {
  const { riskAssessment: r, aiReview: ai, e2eEvidence: e } = context;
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
  const src = (ref: string) =>
    '/api/orchestration/v1/works/' +
    encodeURIComponent(context.id) +
    '/evidence/' +
    encodeURIComponent(ref.split('@sha256:')[1] ?? '');
  const severity: Record<string, string> = { critical: '严重', blocking: '严重', warning: '一般', info: '提示' };
  return (
    <>
      {r && (
        <section className="wi-card">
          <h3>风险评估与放行</h3>
          <p className="wi-line">
            <strong className="wi-risk-score">{r.riskScore}</strong>{' '}
            {({ high: '高风险', medium: '中风险', low: '低风险' } as Record<string, string>)[r.riskLevel] ??
              r.riskLevel}{' '}
            · 阈值 {r.threshold}
            {r.autoMergeRule && (
              <span>
                {r.autoMergeRule.name} v{r.autoMergeRule.version}
              </span>
            )}
            <span className="wi-right">
              {r.autoMerged ? '已自动合并' : r.ruleReleased ? '规则已放行，等待合并' : '未自动放行'}
            </span>
          </p>
          <details>
            <summary>
              确定性下限 {r.deterministicFloor} · AI 补充分 {r.aiReviewDelta}
            </summary>
            {r.signals.map((s, i) => (
              <div className="wi-line" key={i} data-level={s.level}>
                {s.name} · {s.value}{' '}
                <span className="wi-right">
                  {s.delta > 0 ? '+' : ''}
                  {s.delta}
                </span>
              </div>
            ))}
          </details>
        </section>
      )}
      {ai && (
        <section className="wi-card">
          <div className="wi-line">
            <h3>AI 评审逐行意见</h3>
            {Object.entries(ai.counts).map(([k, v]) => (
              <span className="wi-kind" key={k} data-level={k}>
                {severity[k]} {v}
              </span>
            ))}
            <small className="wi-right">AI 评审不计为批准</small>
          </div>
          {!!ai.findings.length && (
            <table className="wi-findings">
              <thead>
                <tr>
                  <th>级别</th>
                  <th>文件与行号</th>
                  <th>意见与建议</th>
                </tr>
              </thead>
              <tbody>
                {ai.findings.map((item, i) => (
                  <tr key={i}>
                    <td data-level={item.severity}>{severity[item.severity] ?? item.severity}</td>
                    <td>
                      <code>
                        {item.file}
                        {item.line ? ':' + item.line : ''}
                      </code>
                    </td>
                    <td>
                      {item.ruleId && <strong>{item.ruleId} · </strong>}
                      {item.message}
                      {item.suggestion && <div>{item.suggestion}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p>
            评审模型 {ai.reviewModel || '未回报'} ·{' '}
            {ai.unmatchedRuleHint || 'Fasfile 命中规则 ' + ai.matchedRules.join('、')}
          </p>
        </section>
      )}
      <ExecutionChecks context={context} />
      {e && (
        <section className="wi-card">
          <h3>
            端到端验证 · {e.stepCount} 步 · {e.status}
          </h3>
          {e.testAccountMask && <p>测试账号 {e.testAccountMask}（已脱敏）</p>}
          {e.steps.map((s) => (
            <div key={s.index}>
              {s.index}. {s.title} <small>{s.timestamp}</small>
              {s.screenshotRef && (
                <details>
                  <summary>查看截图</summary>
                  <img style={{ maxWidth: '100%' }} loading="lazy" alt={s.title} src={src(s.screenshotRef)} />
                </details>
              )}
            </div>
          ))}
          {e.videoRef && (
            <details>
              <summary>查看录屏</summary>
              <video controls preload="none" style={{ maxWidth: '100%' }} src={src(e.videoRef)} />
            </details>
          )}
          {context.canReturn && context.returnForRepair && (
            <div className="wi-line">
              <textarea
                aria-label="打回原因"
                placeholder="填写打回原因"
                value={reason}
                onChange={(ev) => setReason(ev.target.value)}
              />
              <button disabled={state === 'sending' || !reason.trim()} onClick={() => void send()}>
                打回
              </button>
              {state === 'error' && <small role="alert">打回失败，请刷新检查权限与工作状态。</small>}
            </div>
          )}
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
  async function requestRepair() {
    if (!context?.repairPr) return;
    setRepair('busy');
    try {
      await context.repairPr();
      onRefresh?.();
      setRepair('idle');
    } catch {
      setRepair('error');
    }
  }
  const pr = context.prChain?.at(-1);
  if (!pr || ['merged', 'closed', 'auto_released'].includes(pr.status)) return null;
  return (
    <div className="wi-line">
      {!!context.repairAttempts && <span>已续修 {context.repairAttempts} 次</span>}
      {context.repairing ? (
        <span role="status">原分支续修中…</span>
      ) : (
        context.repairPr &&
        (!!pr.ciSummary?.failed || pr.status === 'changes_requested') && (
          <button type="button" disabled={repair === 'busy'} onClick={() => void requestRepair()}>
            原分支续修
          </button>
        )
      )}
      {repair === 'error' && <small role="alert">无法续修，请确认权限和 PR 最新状态。</small>}
    </div>
  );
}
