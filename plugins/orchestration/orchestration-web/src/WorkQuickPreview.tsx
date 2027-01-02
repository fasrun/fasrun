import scope from './ExecutionScope.module.css';
import inspector from './Inspector.module.css';
import { Button, ExecutionSpinner, Copy, GitPullRequest } from '@fasrun/ui';
import { useState } from 'react';
import { LockedIcon } from './WorkComposerLayout.js';
import { workExecutorNames } from '@fasrun/plugin-orchestration-common';
import { ExternalLinkIcon } from './WorkListPanels.js';
import { useInterventions } from './RunDetails.js';
import { runStatus } from './RunStatus.js';
import { stepRoles } from '@fasrun/plugin-orchestration-common';
import { RunClock, displayRunBranch } from './RunInspector.js';
import { runModel, stageLabel } from './run-model.js';
import { layerNames, mergeConditions, prStatus } from './WorkReview.js';
import type { InspectorContext } from './WorkInspector.js';
import type { DetailedWorkModel } from './types.js';

export type CopyNotice = (message: string, tone: 'success' | 'error') => void;
export function CopyValue({
  text,
  label,
  display = text,
  iconOnly = false,
  notify,
}: {
  text: string;
  label: string;
  display?: string;
  iconOnly?: boolean;
  notify?: CopyNotice | undefined;
}) {
  const [message, setMessage] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      if (notify) notify('已复制' + label, 'success');
      else setMessage('已复制' + label);
    } catch {
      if (notify) notify('请手动复制' + label, 'error');
      else setMessage('请手动复制' + label);
    }
  }
  return (
    <Button
      variant="rimless"
      embedded
      className="wi-copy"
      type="button"
      aria-label={'复制' + label + ' ' + display}
      title={message || text}
      onBlur={() => setMessage('')}
      onClick={() => void copy()}
    >
      {!iconOnly && <code>{display}</code>}
      <Copy size={iconOnly ? 13 : 11} />
      {message && <span role="status">{message}</span>}
    </Button>
  );
}

function executor(key?: string) {
  if (key === 'agy') return 'AGY';
  if (key === 'auto') return '自动';
  return key && Object.hasOwn(workExecutorNames, key) ? workExecutorNames[key as keyof typeof workExecutorNames] : key;
}
export function QuickTicket({ work }: { work: DetailedWorkModel }) {
  const key = work.externalTicketKey || work.externalTicketLabel;
  if (!key) return null;
  return work.externalUrl?.startsWith('https://') ? (
    <a
      className="wi-ticket"
      title={key}
      href={work.externalUrl}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => e.stopPropagation()}
    >
      <span>{key}</span>
      <ExternalLinkIcon size={11} />
    </a>
  ) : (
    <span className="wi-ticket" title={key}>
      {key}
    </span>
  );
}

export function WorkflowBar({ context }: { context: InspectorContext | undefined }) {
  const flow = context?.controlFlow;
  const template = flow?.processTemplate;
  const assignments = stepRoles
    .flatMap((role) => {
      const recorded = flow?.steps.find((s) => s.stageRole === role && s.executor);
      const key = recorded?.executor ?? template?.stepExecutors?.[role]?.executor;
      return key ? [stageLabel(role) + ' ' + executor(key)] : [];
    })
    .join(' → ');
  const name = template && template.name + ' ' + (/^v/i.test(String(template.version)) ? '' : 'v') + template.version;
  return (
    <div className="wi-workflow" aria-busy={!context}>
      <span>工作流</span>
      <div title={[name, assignments].filter(Boolean).join(' · ')}>
        <strong>{name || (!assignments && context ? '未记录工作流' : '')}</strong>
        {name && assignments && ' · '}
        {assignments}
      </div>
    </div>
  );
}

export function LatestExecution({
  context,
  open,
  refresh,
  archived,
}: {
  context: InspectorContext;
  open: () => void;
  refresh: () => void;
  archived: boolean;
}) {
  const run = context.runs[0];
  const { edit } = useInterventions({
    context:
      !archived && run?.status === 'running' && context.availableActions?.includes('pause')
        ? { ...context, availableActions: ['pause'] }
        : undefined,
    refresh,
  });
  if (!run)
    return (
      <section className="wi-card wi-latest" aria-label="最近执行">
        <small>{context.queueReason || '暂无执行记录'}</small>
      </section>
    );
  const machine = run.nodeCode || run.machine;
  // Use only artifacts for this exact attempt. Other attempts may use different models.
  const step = run.executionCode
    ? context.controlFlow?.steps.find((s) =>
        s.artifacts?.some((a) => a.kind === 'execution' && a.code === run.executionCode),
      )
    : undefined;
  const pr = run.executionCode
    ? context.prChain?.find((p) => p.generatedByExecutionCode === run.executionCode)
    : undefined;
  const role =
    run.stageRole ||
    step?.stageRole ||
    pr?.stageRole ||
    (context.evidenceRunId === run.id || step?.stepId === 'execute_work'
      ? 'code_execute'
      : step?.stepId === 'front_draft_spec'
        ? 'spec_draft'
        : undefined);
  const model = runModel(run);
  const info = [
    executor(run.executorKey || step?.executor || pr?.executor),
    model.id || step?.modelId || pr?.modelId || model.label,
    machine && '节点 ' + machine,
  ]
    .filter(Boolean)
    .join(' · ');
  const status = runStatus(run.status)?.label ?? run.status;
  return (
    <section className="wi-card wi-latest" aria-label="最近执行">
      <div>
        <div className="wi-line">
          {run.status === 'running' || run.status === 'preparing' ? (
            <span role="img" aria-label={status} title={status} data-state={run.status}>
              <ExecutionSpinner />
            </span>
          ) : (
            <span className="wi-dot" data-status={run.status} role="img" aria-label={status} title={status} />
          )}
          <strong>{run.executionCode || '执行 #' + run.attemptNumber}</strong>
          <span className="wi-pill">{stageLabel(role) || status}</span>
          {run.status === 'running' && !archived && <RunClock run={run} compact />}
        </div>
        <small title={info}>{info}</small>
      </div>
      <div className="wi-line">
        {edit}
        <Button variant="rimless" embedded type="button" onClick={open}>
          打开终端 &gt;
        </Button>
      </div>
    </section>
  );
}

type Data = { work: DetailedWorkModel; context: InspectorContext; layers: InspectorContext['layers'] };
export function previewPrs({ work, context, layers }: Data) {
  if (context.prChain?.length)
    return context.prChain.map((p) => ({
      order: p.order,
      name: p.layerLabel + ' PR #' + p.prNumber,
      status: p.status,
      ci: p.ciSummary,
    }));
  const specs = layers
    .filter((l) => l.prUrl?.startsWith('https://'))
    .map((l, i) => ({
      order: i + 1,
      name: (layerNames[l.layer] ?? l.layer) + '规格 PR' + (l.prNumber ? ' #' + l.prNumber : ''),
      status: l.status,
      ci: undefined,
    }));
  const code = [...work.reviewPrs]
    .sort((a, b) => a.order - b.order)
    .map((p, i) => ({
      order: i + 1 + specs.length,
      name: '代码 PR #' + p.prNumber,
      status: p.status,
      ci: { passed: p.externalChecks.filter((c) => c.status === 'passed').length, total: p.externalChecks.length },
    }));
  return [...specs, ...code];
}

export function DeliverySummary({
  work,
  context,
  layers,
  open,
  archived,
  prs,
}: Data & { open: () => void; archived: boolean; prs: ReturnType<typeof previewPrs> }) {
  const risk = context.riskAssessment ?? work.reviewPrs.at(-1);
  const conditions = mergeConditions({ work, context, layers });
  const branch =
    context.runs[0]?.branchName ||
    context.deliverySummary?.branchName ||
    context.planned?.branch ||
    work.launch?.branch;
  const source = [work.sourceChannel, work.externalTicketKey || work.externalTicketLabel].filter(Boolean).join(' · ');
  return (
    <div className={[inspector['inspector'], scope['root']].join(' ')}>
      <section className="wi-card wi-delivery">
        <h3>
          <Button variant="rimless" embedded type="button" onClick={open}>
            <GitPullRequest size={14} />
            交付 PR 与关联摘要
            <span>
              评审页 <ExternalLinkIcon size={12} />
            </span>
          </Button>
        </h3>
        <div>
          {prs.length ? (
            prs.map((p) => (
              <Button
                variant="rimless"
                embedded
                className="wi-pr-row"
                key={p.order + p.name}
                type="button"
                onClick={open}
              >
                <span className="wi-pill">#{p.order}</span>
                <strong title={p.name}>{p.name}</strong>
                <span data-state={p.status}>
                  {prStatus[p.status] ?? (p.status === 'in_review' ? '评审中' : p.status)}
                </span>
                {!!p.ci?.total && (
                  <small>
                    CI {p.ci.passed}/{p.ci.total} 通过
                  </small>
                )}
              </Button>
            ))
          ) : (
            <small>{context.deliverySummary?.prSkippedReason || '暂未产出 PR'}</small>
          )}
          {(risk || !!conditions.length) && (
            <div className="wi-risk">
              {risk && (
                <span>
                  风险分 <strong>{risk.riskScore}</strong> ·{' '}
                  {(
                    { high: '高风险', medium: '中风险', low: '低风险', very_low: '极低风险' } as Record<string, string>
                  )[risk.riskLevel] ?? risk.riskLevel}
                </span>
              )}
              {!!conditions.length && (
                <span>
                  合并条件已满足{' '}
                  <strong>
                    {conditions.filter((c) => c.met).length}/{conditions.length}
                  </strong>
                </span>
              )}
            </div>
          )}
          <div className="wi-source">
            {branch && (
              <CopyValue text={branch} display={displayRunBranch(branch, work.id, work.key)} label="工作分支" />
            )}
            <small title={source}>{source}</small>
          </div>
          {archived && (
            <div className="wi-line wi-archived">
              <LockedIcon />
              已结束的工作已封存，不可编辑。
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
