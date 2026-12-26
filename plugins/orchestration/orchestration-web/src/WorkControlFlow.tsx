import { stageLabel, sourceLabel } from './run-model.js';
import { CheckCircle2, XCircle, ShieldCheck, formatDurationChinese } from '@fasrun/ui';
import type { InspectorContext } from './WorkInspector.js';

type Kind = 'system' | 'agent' | 'human_gate';
export interface Flow {
  versionNumber: number;
  source: string;
  createdAt: string;
  changeReason: string;
  cacheSummary: string;
  processTemplate?: { name: string; version: string | number; teamName: string | null } | null;
  history: {
    phase: string;
    createdAt: string;
    versionNumber: number;
    stepCount: number;
    source: string;
    changeReason: string;
  }[];
  validation: { ok: boolean; checks: { key: string; label: string; passed: boolean; detail: string }[] };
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
export function ControlFlow({ flow, context }: { flow: Flow; context: InspectorContext }) {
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
        <h3>本工作的控制流 v{flow.versionNumber}</h3>
        <small>
          · {steps.length} 步 · 系统 {count('system')} · agent {count('agent')} · 人工关卡 {count('human_gate')}
        </small>
        <span className="wi-right">
          <KindBadge kind="system" /> <KindBadge kind="agent" /> <KindBadge kind="human_gate" />
        </span>
      </div>
      <div className="wi-flow-info">
        <ShieldCheck size={15} /> 数据按引用传递（ref://...），查看内容需要相应权限并记录审计。
      </div>
      {lanes.map(({ phase, start, items }, lane) => (
        <section className="wi-card wd-lane" key={start}>
          <h3>
            泳道 {lane + 1} ·{' '}
            {phase === 'front' ? '前段规格与澄清' : phase === 'execution' ? '执行、评审与交付' : phase}
            <span className="wi-right">{items.length} 步</span>
          </h3>
          {items.map((s, i) => (
            <section className="wi-card wi-flow wd-step" data-status={s.status} key={s.phase + s.stepId}>
              <div className="wi-line">
                <b className="wi-number">{start + i + 1}</b>
                <h3>{s.title}</h3>
                {s.executor && (
                  <span className="wi-status" title={sourceLabel(s.modelSource)}>
                    {[stageLabel(s.stageRole), s.executor, s.modelId].filter(Boolean).join(' · ')}
                  </span>
                )}
                <KindBadge kind={s.kind} />
                <span className="wi-right wi-run-status" data-state={s.status}>
                  {s.status ? (states[s.status] ?? s.status) : '未调度'}
                </span>
              </div>
              <small>
                {s.dependsOn.length
                  ? '依赖：' + s.dependsOn.map((id) => '步骤 ' + (index.get(id) ?? id)).join('、')
                  : '无前置依赖'}{' '}
                · {s.catalogKey}
                {s.startedAt &&
                  s.updatedAt &&
                  ' · ' +
                    formatDurationChinese(
                      Math.max(
                        0,
                        (s.status === 'running' ? Date.now() : Date.parse(s.updatedAt)) - Date.parse(s.startedAt),
                      ),
                    )}
                {s.status === 'waiting_gate' && s.gateRoleLabel ? ' · ' + s.gateRoleLabel : ''}
              </small>
              {s.kind === 'agent' && s.dataScope && <div className="wi-flow-scope">数据范围 {s.dataScope}</div>}
              <div className="wi-refs">
                <span>输入</span>
                {s.inputRefs.length ? s.inputRefs.map((r) => <code key={r}>{r}</code>) : '—'}
                <span>› 输出</span>
                {s.outputRefs.length ? s.outputRefs.map((r) => <code key={r}>{r}</code>) : '—'}
              </div>
              {s.stepId === 'execute_work' && !!context.planTasks?.length && (
                <details open>
                  <summary>规格任务 · {context.planTasks.length}</summary>
                  {context.planTasks.map((t) => (
                    <p key={t}>{t}</p>
                  ))}
                </details>
              )}
              {s.summary && <small>{s.summary}</small>}
              {!!s.artifacts.length && (
                <div>
                  {s.artifacts.map((a) =>
                    a.kind === 'execution' ? (
                      <span key={a.code} className="wi-kind">
                        {a.code}
                      </span>
                    ) : a.url?.startsWith('https://') ? (
                      <a key={a.number} href={a.url} target="_blank" rel="noreferrer">
                        PR #{a.number} ↗
                      </a>
                    ) : null,
                  )}
                </div>
              )}
            </section>
          ))}
        </section>
      ))}
    </>
  );
}
export function PlanSide({ flow }: { flow: Flow }) {
  const checks = flow.validation.checks;
  const template = flow.processTemplate;
  return (
    <>
      <section className="wi-card wi-flow">
        <div className="wi-line">
          <h3>{checks.length === 5 ? '执行前五项确定性校验' : '执行前校验'}</h3>
          <strong className="wi-right">
            {checks.length
              ? checks.filter((c) => c.passed).length + ' / ' + checks.length + ' 通过'
              : flow.validation.ok
                ? '已通过'
                : '未通过'}
          </strong>
        </div>
        {checks.map((c) => (
          <div key={c.key}>
            <div className="wi-line">
              {c.passed ? <CheckCircle2 color="#059669" size={14} /> : <XCircle color="#dc2626" size={14} />}
              {c.label}
            </div>
            <small>{c.detail}</small>
          </div>
        ))}
      </section>
      <section className="wi-card wi-flow">
        <h3>所属工作流与版本历史</h3>
        <strong>
          v{flow.versionNumber} · {source(flow.source)}
        </strong>
        <small>{new Date(flow.createdAt).toLocaleString()}</small>
        <div>{flow.changeReason}</div>
        {template && (
          <div>
            工作流 · {template.name} v{template.version} {template.teamName}
          </div>
        )}
        <small>{flow.cacheSummary}</small>
        <details open>
          <summary>版本历史</summary>
          {flow.history.map((v) => (
            <p key={v.versionNumber}>
              v{v.versionNumber} · {v.phase === 'front' ? '前段' : '执行段'} · {v.stepCount} 步 · {source(v.source)}
              <br />
              {v.changeReason}
              <br />
              <small>{new Date(v.createdAt).toLocaleString()}</small>
            </p>
          ))}
        </details>
      </section>
      <section className="wi-card wi-flow">
        <h3>数据传递说明</h3>
        <small>Agent 仅可读取数据范围内的引用。查看引用内容需要权限，并记入审计。</small>
      </section>
    </>
  );
}
