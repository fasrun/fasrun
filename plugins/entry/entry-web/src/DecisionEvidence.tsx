import { Alert, Button, PullRequestLink, ExecutionSpinner } from '@fasrun/ui';
import { mergeGuardLabel, mergeDecisionLabel, type MergeAssessmentDecision } from '@fasrun/plugin-orchestration-common';
import type { TodoItem } from '@fasrun/plugin-entry-common';
import { useEffect, useState, type ReactNode } from 'react';

type PullRequest = {
  kind: string;
  status?: string;
  prNumber: number;
  prUrl: string;
  headBranch?: string;
  baseBranch?: string;
  ciSummary?: { passed: number; failed: number; total: number };
};
export interface InboxWorkContext {
  id: string;
  goal?: string | undefined;
  specDirectory?: string;
  layers?: readonly {
    layer: string;
    version: number;
    status: string;
    prUrl: string | null;
    prNumber?: number | null;
    reviewers?: readonly { approved: boolean }[];
  }[];
  prChain?: readonly PullRequest[];
  deliverySummary?: {
    changedFiles: string[];
    diffStat: string;
    aiReviewSummary?: string;
    aiBlockingIssuesCount?: number;
  };
  riskAssessment?: {
    riskScore: number;
    riskLevel: string;
    threshold?: number;
    deterministicFloor?: number;
    aiReviewDelta?: number;
    decision?: MergeAssessmentDecision;
    reasons?: readonly string[];
    autoMerged?: boolean;
    ruleReleased?: boolean;
    autoMergeRule?: { name: string; version: string } | null;
    signals?: readonly { name: string; value: string; delta: number; level: string }[];
  } | null;
  aiReview?: { counts: { blocking: number; warning: number; info: number } } | null;
  e2eEvidence?: { steps: { screenshotRef?: string }[] } | null;
  latestExecutionCode?: string | null;
  repairAttempts?: number;
  runs?: readonly {
    executionCode?: string;
    attemptNumber: number;
    nodeCode?: string | null;
    machine?: string | undefined;
    executorKey?: string;
    modelId?: string;
    model?: string;
    actualModel?: string | null;
    resolvedModel?: string | null;
    requestedModel?: string | null;
    status: string;
    updatedAt: string;
  }[];
  steps?: readonly { stepId: string; catalogKey: string; title?: string; status: string; updatedAt: string }[];
  auditEvents?: readonly { action: string; actorName?: string; createdAt: string }[];
}
export type LoadWorkContext = (id: string, signal: AbortSignal) => Promise<InboxWorkContext>;
export function useInboxContext(todo: TodoItem | undefined, load: LoadWorkContext | undefined) {
  const id = todo?.workId;
  const [result, setResult] = useState<{ id: string; data?: InboxWorkContext }>();
  const [retry, request] = useState(0);
  useEffect(() => {
    if (!id || !load) return;
    const controller = new AbortController();
    const { signal } = controller;
    setResult(undefined);
    void load(id, signal)
      .then((data) => {
        if (!signal.aborted) setResult(data?.id === id ? { id, data } : { id });
      })
      .catch(() => {
        if (!signal.aborted) setResult({ id });
      });
    return () => controller.abort();
  }, [load, id, todo?.id, todo?.version, retry]);
  const current = load && result?.id === id ? result : undefined;
  return {
    data: current?.data,
    notice:
      load && id && !current?.data ? (
        current ? (
          <Alert className="ib-notice" role="alert" density="compact" tone="danger">
            工作上下文加载失败{' '}
            <Button variant="rimless" embedded onClick={() => request((n) => n + 1)}>
              重试
            </Button>
          </Alert>
        ) : (
          <small role="status">正在读取工作记录…</small>
        )
      ) : null,
  };
}
export function externalLink(raw?: string | null) {
  if (!raw) return;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.href.includes('REDACTED')) return;
    return url.origin + url.pathname;
  } catch {
    return;
  }
}
export function relatedPr(todo: TodoItem, data?: InboxWorkContext) {
  const spec = todo.kind === 'spec_review';
  const pr = data?.prChain?.findLast((p) => p.kind === (spec ? 'spec' : 'code'));
  const layer = spec ? data?.layers?.find((l) => l.prUrl) : undefined;
  const url = externalLink(pr?.prUrl ?? layer?.prUrl);
  return {
    pr,
    url,
    number: pr?.prNumber ?? layer?.prNumber,
    diff: url && /\/pull\/\d+\/?$/.test(url) ? url.replace(/\/$/, '') + '/files' : undefined,
  };
}
function Stat({ label, children, alert }: { label: string; children: ReactNode; alert?: boolean }) {
  return (
    <div className="ev-stat" data-alert={alert}>
      <small>{label}</small>
      <strong>{children}</strong>
    </div>
  );
}
const layers: Record<string, string> = { requirements: '需求', design: '设计', tasks: '任务' };
const states: Record<string, string> = {
  merged: '已合并',
  pending_review: '待评审',
  closed: '已关闭',
  changes_requested: '待修改',
  approved: '已确认',
  in_review: '评审中',
  draft: '草案',
  rejected: '已驳回',
  pending: '待处理',
  completed: '已完成',
  running: '执行中',
  failed: '失败',
  skipped: '已跳过',
  waiting_gate: '等待确认',
  cancelled: '已取消',
};
const levels: Record<string, string> = { low: '低风险', medium: '中风险', high: '高风险', critical: '极高风险' };
const governancePages: Record<string, { path: string; label: string }> = {
  policy_confirm: { path: '/admin/security-policies', label: '核对安全策略' },
  plugin_review: { path: '/admin/plugins', label: '核对插件' },
  ci_release: { path: '/works', label: 'CI 放行' },
  work_transfer: { path: '/admin/members', label: '核对成员' },
};
const policyTitles: Record<string, string> = {
  policy_confirm: '策略与权限',
  plugin_review: '插件权限评审',
  ci_release: 'CI 放行',
  work_transfer: '工作交接',
  release_approval: '发布审批',
};
export function DecisionEvidence({
  onOpenMergeRules,
  todo,
  data,
  open,
  onNavigate,
}: {
  onOpenMergeRules?: (() => void) | undefined;
  onNavigate?: ((path: string) => void) | undefined;
  todo: TodoItem;
  data: InboxWorkContext | undefined;
  open?: ((id: string, tab: 'review' | 'spec') => void) | undefined;
}) {
  const { kind } = todo;
  const { pr, url, number, diff } = relatedPr(todo, data);
  const ci = pr?.ciSummary;
  const delivery = data?.deliverySummary;
  const risk = data?.riskAssessment;
  const counts = data?.aiReview?.counts;
  const shots = data?.e2eEvidence?.steps?.filter((s) => s.screenshotRef).length;
  const inserted =
    delivery?.diffStat?.match(/(\d+) insertions?\(\+\)/)?.[1] ?? delivery?.diffStat?.match(/\+(\d+)/)?.[1];
  const deleted = delivery?.diffStat?.match(/(\d+) deletions?\(-\)/)?.[1] ?? delivery?.diffStat?.match(/-(\d+)/)?.[1];
  const spec = kind === 'spec_review';
  const review = ['code_review', 'merge_approval', 'acceptance'].includes(kind);
  const run = todo.executionCode
    ? data?.runs?.find((r) => r.executionCode === todo.executionCode)
    : (data?.runs?.find((r) => !!data.latestExecutionCode && r.executionCode === data.latestExecutionCode) ??
      data?.runs?.toSorted((a, b) => b.attemptNumber - a.attemptNumber)[0]);
  const code = todo.executionCode ?? run?.executionCode ?? data?.latestExecutionCode;
  const node = [run?.nodeCode ?? todo.nodeCode, run?.machine].filter(Boolean).join(' · ');
  const model = run?.actualModel ?? run?.resolvedModel ?? run?.requestedModel ?? run?.modelId ?? run?.model;
  const policy = policyTitles[kind];
  const page = governancePages[kind];
  if (spec && !data?.layers?.length && !url && !data?.specDirectory) return null;
  if (review && !pr && !delivery && !risk && !counts && !shots) return null;
  if (!spec && !review && !policy && !node && !code && !run && data?.repairAttempts == null) return null;
  const title = spec ? '规格变更摘要' : review ? '交付与风险证据' : (policy ?? '执行现场');
  return (
    <section aria-label={title} className="ib-evidence">
      <div className="ib-line">
        <strong>{title}</strong>
        {page && onNavigate && (
          <Button variant="rimless" embedded type="button" onClick={() => onNavigate(page.path)}>
            {page.label} ↗
          </Button>
        )}
        {review && onOpenMergeRules && (
          <Button variant="rimless" embedded type="button" onClick={onOpenMergeRules}>
            自动合并规则 ↗
          </Button>
        )}
        {open && (spec || review) && (
          <Button variant="rimless" embedded onClick={() => open(todo.workId, spec ? 'spec' : 'review')}>
            {spec ? '查看规格' : '查看评审'} ↗
          </Button>
        )}
      </div>
      {(spec || review) && url && (
        <div className="ev-pills">
          <PullRequestLink href={url}>
            {spec ? '规格' : '代码'} PR{number ? ' #' + number : ''} ↗
          </PullRequestLink>
          {pr?.status && <span data-ok={pr.status === 'merged'}>{states[pr.status] ?? pr.status}</span>}
          {pr?.headBranch && pr.baseBranch && (
            <code>
              {pr.headBranch} → {pr.baseBranch}
            </code>
          )}
          {diff && (
            <a target="_blank" rel="noreferrer" href={diff}>
              查看{spec ? '规格' : ''}变更 Diff ↗
            </a>
          )}
        </div>
      )}
      {spec ? (
        <>
          <div className="ev-pills">
            {data?.layers?.map((l) => (
              <span key={l.layer + l.version} data-ok={l.status === 'approved'}>
                {layers[l.layer] ?? l.layer} v{l.version} · {states[l.status] ?? l.status}
                {!!l.reviewers?.length && ' ' + l.reviewers.filter((r) => r.approved).length + '/' + l.reviewers.length}
              </span>
            ))}
          </div>
          {data?.specDirectory && <code>{data.specDirectory}</code>}
        </>
      ) : review ? (
        <>
          <div className="ev-grid">
            {delivery?.changedFiles && (
              <Stat label="改动范围">
                {delivery.changedFiles.length} 文件
                {(inserted || deleted) && (
                  <>
                    {' '}
                    · <span className="ev-ok">+{inserted ?? 0}</span> /{' '}
                    <span className="ib-danger">-{deleted ?? 0}</span>
                  </>
                )}
              </Stat>
            )}
            {ci && ci.total > 0 && (
              <Stat label="CI 检查" alert={ci.failed > 0}>
                {ci.failed ? ci.failed + '/' + ci.total + ' 失败' : ci.passed + '/' + ci.total + ' 通过'}
              </Stat>
            )}
            {risk && (
              <Stat label="风险分级" alert={risk.riskLevel === 'high' || risk.riskLevel === 'critical'}>
                风险分 {risk.riskScore} · {levels[risk.riskLevel] ?? risk.riskLevel}
                {risk.threshold != null && ' · 阈值 ' + risk.threshold}
              </Stat>
            )}
            {!!shots && <Stat label="E2E 验收">{shots} 张截图</Stat>}
          </div>
          {risk && (
            <>
              <div className="ev-pills">
                {risk.deterministicFloor != null && (
                  <span>
                    确定性下限 {risk.deterministicFloor}
                    {risk.aiReviewDelta != null && ' + AI 补充 ' + risk.aiReviewDelta}
                  </span>
                )}
                {risk.autoMergeRule && (
                  <span>
                    命中规则 {risk.autoMergeRule.name} v{risk.autoMergeRule.version}
                  </span>
                )}
                {risk.decision && (
                  <strong className={risk.decision === 'blocked_by_ai' ? 'ib-danger' : undefined}>
                    {mergeDecisionLabel(risk)}
                  </strong>
                )}
              </div>
              {!!risk.reasons?.length && (
                <ul className="ib-danger" aria-label="强制人工审批原因">
                  {risk.reasons.map((reason, i) => (
                    <li key={i}>{mergeGuardLabel(reason)}</li>
                  ))}
                </ul>
              )}
              {!!risk.signals?.length && (
                <details>
                  <summary>风险信号（{risk.signals.length}）</summary>
                  {risk.signals.map((s, i) => (
                    <div key={i}>
                      {s.name} · {s.value}（{s.delta > 0 ? '+' : ''}
                      {s.delta}）
                    </div>
                  ))}
                </details>
              )}
            </>
          )}
          <div className="ev-pills">
            {counts ? (
              <strong>
                {counts.blocking} 阻塞 · {counts.warning} 警告 · {counts.info} 建议
              </strong>
            ) : (
              (delivery?.aiReviewSummary ??
              (delivery?.aiBlockingIssuesCount != null ? delivery.aiBlockingIssuesCount + ' 阻塞' : null))
            )}
            <span className="ib-redline">AI 评审不计为批准</span>
          </div>
        </>
      ) : policy ? (
        <div>
          {todo.decisionCard.blockingReason || todo.title}
          {data?.goal && data.goal !== todo.decisionCard.blockingReason && <p>{data.goal}</p>}
        </div>
      ) : (
        <div className="ev-grid">
          {code && <Stat label="执行编号">{code}</Stat>}
          {node && <Stat label="执行节点">{node}</Stat>}
          {(run?.executorKey || model) && (
            <Stat label="执行器与模型">{[run?.executorKey, model].filter(Boolean).join(' · ')}</Stat>
          )}
          {data?.repairAttempts != null && <Stat label="原分支续修">{data.repairAttempts} 次</Stat>}
        </div>
      )}
    </section>
  );
}
export function WorkActivity({ data }: { data: InboxWorkContext }) {
  const entries = [
    ...(data.steps ?? []).map((s) => ({
      time: s.updatedAt,
      running: s.status === 'running',
      label: (s.title || s.catalogKey) + ' · ' + (states[s.status] ?? s.status),
    })),
    ...(data.runs ?? []).map((r) => ({
      time: r.updatedAt,
      running: r.status === 'running',
      label: (r.executionCode ?? '执行 #' + r.attemptNumber) + ' · ' + (states[r.status] ?? r.status ?? '未上报'),
    })),
    ...(data.auditEvents ?? []).map((e) => ({
      time: e.createdAt,
      running: false,
      label: [e.actorName, e.action].filter(Boolean).join(' · '),
    })),
  ].sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
  return (
    <>
      {data.goal && <p>{data.goal}</p>}
      <strong>最近活动</strong>
      {entries.length ? (
        entries.map(({ label, time, running }, i) => (
          <div className="ev-stat" key={i}>
            <small>{new Date(time).toLocaleString('zh-CN')}</small>
            {running && <ExecutionSpinner inline />}
            {label}
          </div>
        ))
      ) : (
        <small>暂无活动记录</small>
      )}
    </>
  );
}
