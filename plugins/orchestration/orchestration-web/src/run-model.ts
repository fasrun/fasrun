import type { InspectorContext } from './WorkInspector.js';
export function activityLabel(run?: InspectorContext['runs'][number]) {
  const a = run?.activity;
  if (!a || (run.status !== 'running' && a.state !== 'stalled' && a.state !== 'timed_out')) return '';
  const label = {
    running: '执行中',
    running_tool: '工具执行中',
    running_subagent: '子 Agent 执行中',
    quiet_warning: '已静默 ' + Math.floor(a.quietSeconds / 60) + ' 分钟',
    stalled: '执行无响应',
    timed_out: '执行超时',
  }[a.state];
  return label + ' · ' + a.lastActivity;
}
export function runModel(r: InspectorContext['runs'][number]) {
  const usable = (id?: string | null) => (id && id !== 'unknown' ? id : undefined);
  const requested = usable(r.resolvedModel) ?? usable(r.requestedModel);
  const actual = usable(r.actualModel);
  const id = actual ?? requested ?? usable(r.modelId) ?? usable(r.model);
  const label =
    actual && requested && actual !== requested
      ? '实际 ' + actual + '（请求 ' + requested + '）'
      : (id ?? (r.modelTier === 'cli_default' ? '本机 CLI 默认' : '模型未上报'));
  const effort = ({ low: '低', medium: '中', high: '高', xhigh: '超高' } as Record<string, string>)[
    r.reasoningEffort ?? ''
  ];
  return {
    label,
    id,
    effort,
    description: [label, effort && '推理强度 ' + effort, r.modelRoutingReason].filter(Boolean).join(' · '),
  };
}

export const stageLabels = { spec_draft: '规格', code_execute: '编码', ai_review: '评审', ci_repair: '续修' };
const sources = {
  override: '单次指定',
  'launch.stepExecutors': '工作阶段配置',
  'process.stepExecutors': '工作流',
  launch: '发起工作时指定',
  organization: '组织策略',
};
export function stageLabel(key?: string) {
  return key && Object.hasOwn(stageLabels, key) ? stageLabels[key as keyof typeof stageLabels] : key;
}
export function sourceLabel(key?: string) {
  return key && Object.hasOwn(sources, key) ? sources[key as keyof typeof sources] : key;
}
