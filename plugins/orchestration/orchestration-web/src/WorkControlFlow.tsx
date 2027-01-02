import {
  Button,
  PullRequestLink,
  ExecutionSpinner,
  Check,
  Terminal,
  ChevronDown,
  XCircle,
  ShieldCheck,
  formatDurationChinese,
} from '@fasrun/ui';
import { WorkflowGraphViewer } from '@fasrun/plugin-workflow-react';
import type { ExecutableGraph } from '@fasrun/plugin-workflow-common';
import type { StepExecutors } from '@fasrun/plugin-orchestration-common';
import { stageLabel, sourceLabel } from './run-model.js';
import type { InspectorContext } from './WorkInspector.js';

type Kind = 'system' | 'agent' | 'human_gate';
export interface Flow {
  graph?: ExecutableGraph;
  versionNumber: number;
  source: string;
  createdAt: string;
  changeReason: string;
  cacheSummary: string;
  processTemplate?: {
    stepExecutors?: StepExecutors;
    name: string;
    version: string | number;
    teamName: string | null;
  } | null;
  history: {
    phase: string;
    createdAt: string;
    versionNumber: number;
    stepCount: number;
    source: string;
    changeReason: string;
  }[];
  validation: {
    phase?: string;
    ok: boolean;
    checks: { key: string; label: string; passed: boolean; detail: string }[];
  };
  steps: {
    stageRole?: string;
    executor?: string;
    modelId?: string;
    modelSource?: string;
    stepId: string;
    title: string;
    kind: Kind;
    phase: string;
    catalogKey: string;
    status: string | null;
    dependsOn: string[];
    gateRoleLabel?: string;
    dataScope?: string;
    inputRefs: string[];
    outputRefs: string[];
    startedAt?: string;
    updatedAt?: string;
    summary?: string;
    artifacts: { kind: string; code?: string; number?: number; url?: string }[];
  }[];
}
const names = { agent: 'Agent', system: '系统', human_gate: '人工关卡' };
const states: Record<string, string> = {
  completed: '已完成',
  pending: '待开始',
  running: '执行中',
  waiting_gate: '等待确认',
  failed: '失败',
  blocked: '已阻塞',
  skipped: '已跳过',
  cancelled: '已取消',
};
function KindBadge({ kind }: { kind: Kind }) {
  return (
    <span className="wi-kind" data-kind={kind}>
      {names[kind]}
    </span>
  );
}
const source = (value: string) =>
  (({ planner: '规划器', workflow: '工作流', cache: '缓存' }) as Record<string, string>)[value] ?? value;
export function workflowTitle(template: Flow['processTemplate']) {
  if (!template) return '—';
  const version = String(template.version).replace(/^v/i, '');
  return template.name + ' v' + version + (/^\d+$/.test(version) ? '.0' : '');
}

function versions(flow: Flow) {
  const history = [...flow.history];
  if (!history.some((v) => v.versionNumber === flow.versionNumber)) {
    history.push({
      versionNumber: flow.versionNumber,
      phase: flow.steps.some((s) => s.phase === 'execution') ? 'execution' : 'front',
      stepCount: flow.steps.length,
      changeReason: flow.changeReason,
      createdAt: flow.createdAt,
      source: flow.source,
    });
  }
  return history.sort((a, b) => b.versionNumber - a.versionNumber);
}

function reason(value: string) {
  return value === 'initial_workbench_submission' ? '站内发起工作' : value;
}

const checkNames: Record<string, string> = {
  structure: '结构无环（DAG 拓扑校验）',
  permission: '权限与 Agent 禁批红线',
  budget: '预算限额与订阅隔离',
  spec_coverage: '三层规格覆盖率校验',
  gate: '人工关卡与超时兜底',
};
export function ControlFlow({
  flow,
  context,
  openRun,
}: {
  openRun?: ((id: string) => void) | undefined;
  flow: Flow;
  context: InspectorContext;
}) {
  const steps = flow.steps;
  const lanes: { phase: string; start: number; items: Flow['steps'] }[] = [];
  for (const [i, step] of steps.entries()) {
    const previous = lanes.at(-1);
    if (previous?.phase === step.phase) previous.items.push(step);
    else lanes.push({ phase: step.phase, start: i, items: [step] });
  }
  const count = (kind: Kind) => steps.filter((s) => s.kind === kind).length;
  const index = new Map(steps.map((s, i) => [s.stepId, i + 1]));
  return (
    <>
      <div className="wi-line wi-section">
        <h3>
          本工作的控制流 <span className="wd-sr">v{flow.versionNumber}</span>
        </h3>
        <details className="wd-versions">
          <summary>
            v{flow.versionNumber} · {steps.some((s) => s.phase === 'execution') ? '执行' : '前段'}控制流 ({steps.length}{' '}
            步) <ChevronDown size={13} />
          </summary>
          <div>
            历史版本仅提供摘要
            {versions(flow).map((v) => (
              <p key={v.versionNumber}>
                v{v.versionNumber} · {v.stepCount} 步 · {reason(v.changeReason)}
              </p>
            ))}
          </div>
        </details>
        <span className="wd-pill">
          共 {steps.length} 步 · 系统 {count('system')} · Agent {count('agent')} · 人工关卡 {count('human_gate')}
        </span>
        <span className="wd-pill" data-ok={flow.source === 'cache'}>
          {flow.source === 'cache' ? '已复用缓存控制流' : '未复用缓存控制流'}
        </span>
      </div>
      <div className="wi-flow-info">
        <ShieldCheck size={15} /> 数据按不可变引用 <code>ref://</code> 传递，读取原文受权限与审计约束。
      </div>
      {lanes.map(({ phase, start, items }, lane) => (
        <section className="wi-card wd-lane" key={start}>
          <h3>
            泳道{new Intl.NumberFormat('zh-CN-u-nu-hanidec').format(lane + 1)} ·{' '}
            {phase === 'front' ? '前段规格与澄清' : phase === 'execution' ? '执行、评审与交付' : phase}
            <span className="wi-right">{items.length} 步</span>
          </h3>
          {items.map((s, i) => (
            <section className="wi-card wi-flow wd-step" data-status={s.status} key={s.phase + s.stepId}>
              <div className="wi-line">
                <b className="wi-number">{start + i + 1}</b>
                <h3 title={s.catalogKey}>{s.title}</h3>
                <KindBadge kind={s.kind} />
                {s.executor && (
                  <span className="wd-pill wd-mono" title={sourceLabel(s.modelSource)}>
                    {[stageLabel(s.stageRole), s.executor, s.modelId].filter(Boolean).join(' · ')}
                  </span>
                )}
                <small className="wi-right">
                  {s.startedAt &&
                    s.updatedAt &&
                    formatDurationChinese(
                      Math.max(
                        0,
                        (s.status === 'running' ? Date.now() : Date.parse(s.updatedAt)) - Date.parse(s.startedAt),
                      ),
                    )}
                </small>
                <span className="wi-run-status" data-state={s.status}>
                  {s.status === 'running' && <ExecutionSpinner />}
                  {s.status ? (states[s.status] ?? s.status) : '未调度'}
                </span>
              </div>
              <small>
                {s.dependsOn.length
                  ? '依赖' + s.dependsOn.map((id) => '步骤 ' + (index.get(id) ?? id)).join('、')
                  : '无前置依赖'}{' '}
                {s.status === 'waiting_gate' && s.gateRoleLabel ? ' · ' + s.gateRoleLabel : ''}
              </small>
              {s.kind === 'agent' && s.dataScope && (
                <div className="wi-flow-scope">
                  <ShieldCheck size={13} />
                  <strong>数据范围隔离</strong> {s.dataScope}
                </div>
              )}
              <div className="wi-refs">
                <span>输入</span>
                {s.inputRefs.length ? s.inputRefs.map((r) => <code key={r}>{r}</code>) : '—'}
                <span>› 输出</span>
                {s.outputRefs.length ? s.outputRefs.map((r) => <code key={r}>{r}</code>) : '—'}
                {!!s.artifacts.length && (
                  <div className="wi-line wi-right">
                    {s.artifacts.map((item, j) => {
                      if (item.kind === 'execution') {
                        const run = item.code && context.runs.find((r) => r.executionCode === item.code);
                        return run && openRun ? (
                          <Button
                            variant="rimless"
                            embedded
                            key={j}
                            className="wd-link"
                            onClick={() => openRun(run.id)}
                          >
                            <Terminal size={12} />
                            {item.code}
                          </Button>
                        ) : (
                          <span key={j} className="wd-pill">
                            {item.code}
                          </span>
                        );
                      }
                      return item.url?.startsWith('https://') ? (
                        <PullRequestLink className="wd-pill" key={j} href={item.url}>
                          PR #{item.number} ↗
                        </PullRequestLink>
                      ) : null;
                    })}
                  </div>
                )}
              </div>
              {s.stepId === 'execute_work' && !!context.planTasks?.length && (
                <details>
                  <summary>展开关联规格任务清单 ({context.planTasks.length})</summary>
                  {context.planTasks.map((t) => (
                    <p key={t}>{t}</p>
                  ))}
                </details>
              )}
              {s.summary && <small>{s.summary}</small>}
            </section>
          ))}
        </section>
      ))}
    </>
  );
}
export function PlanSide({ flow }: { flow: Flow }) {
  const checks = flow.validation.checks;
  const missing = !checks.length;
  const front =
    missing &&
    (flow.validation.phase ??
      flow.steps.at(-1)?.phase ??
      flow.history.find((h) => h.versionNumber === flow.versionNumber)?.phase) === 'front';
  const template = flow.processTemplate;
  return (
    <>
      <section className="wi-card wi-flow">
        <div className="wi-line">
          <h3>{missing || checks.length === 5 ? '执行前五项确定性校验' : '执行前校验'}</h3>
          <strong className="wi-right wd-pill" data-ok={!front && flow.validation.ok}>
            {front
              ? '待校验'
              : checks.length
                ? checks.filter((c) => c.passed).length + ' / ' + checks.length + ' 通过'
                : flow.validation.ok
                  ? '已通过'
                  : '未通过'}
          </strong>
        </div>
        {front && <div className="wd-no-checks">进入执行阶段前将运行五项确定性校验。</div>}
        {missing && !front && (
          <div className="wd-no-checks">
            <small>此版本仅有总结果，未记录分项明细。</small>
            {Object.entries(checkNames).map(([key, label]) => (
              <div className="wi-line" key={key}>
                <span aria-hidden="true">—</span>
                {label}
              </div>
            ))}
          </div>
        )}
        {checks.map((c) => (
          <div key={c.key} title={c.detail}>
            <div className="wi-line">
              {c.passed ? (
                <Check color="var(--fasrun-color-success)" size={14} />
              ) : (
                <XCircle color="var(--fasrun-color-danger)" size={14} />
              )}
              {checkNames[c.key] ?? c.label}
            </div>
            {!c.passed && <small>{c.detail}</small>}
          </div>
        ))}
      </section>
      <section className="wi-card wi-flow wd-history">
        <h3>所属工作流与版本历史</h3>
        {template && (
          <div className="wd-template">
            <strong>{workflowTitle(template)}</strong>
            <br />
            <small>
              {[
                template.teamName && '维护团队：' + template.teamName,
                flow.source === 'cache' ? flow.cacheSummary : undefined,
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
          </div>
        )}
        {!template && <small>{flow.cacheSummary}</small>}
        {versions(flow).map((v) => (
          <div key={v.versionNumber}>
            <b>v{v.versionNumber}</b> · {v.phase === 'front' ? '前段' : '执行段'} · {v.stepCount} 步 ·{' '}
            {source(v.source)}
            <br />
            <small>
              {[
                new Date(v.createdAt).toLocaleString('zh-CN', {
                  year: 'numeric',
                  month: '2-digit',
                  day: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false,
                }),
                reason(v.changeReason),
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
          </div>
        ))}
      </section>
    </>
  );
}

// The fallback is a read-only projection of ledger slots, never a runnable definition.
export function ExperimentPlan({ context }: { context: InspectorContext }) {
  const graph = context.controlFlow?.graph;
  if (graph) return <WorkflowGraphViewer graph={graph} />;
  const run = context.experiment?.run;
  if (!run) return null;
  const slots = Array.from({ length: run.config.parallelBranches }, (_, i) => 'worktree_' + (i + 1));
  const projection: ExecutableGraph = {
    nodes: [
      {
        id: 'ratchet',
        kind: 'bounded_loop',
        dependsOn: [],
        inputs: {},
        body: ['parallel'],
        loopVariables: {},
        updates: {},
        maxIterations: run.config.stopLimits.maxIterations,
        exitCondition: { must: [{ condition: 'autopilot.stop' }] },
      },
      {
        id: 'parallel',
        kind: 'parallel',
        dependsOn: ['ratchet'],
        inputs: {},
        branches: slots.map((s) => [s]),
        aggregator: {},
      },
      ...slots.map((id) => ({
        id,
        kind: 'step' as const,
        catalogKey: 'autopilot.worktree',
        catalogVersion: '1.0.0',
        dependsOn: ['parallel'],
        inputs: {},
      })),
    ],
  };
  const status =
    run.status === 'completed'
      ? 'resolved'
      : run.status === 'running'
        ? 'running'
        : run.status === 'failed'
          ? 'failed'
          : run.status === 'stopped'
            ? 'aborted'
            : 'waiting';
  return (
    <section className="wi-card">
      <h3>自动探索 · 编排示意</h3>
      <WorkflowGraphViewer
        graph={projection}
        statuses={Object.fromEntries(projection.nodes.map((n) => [n.id, status]))}
      />
    </section>
  );
}
