import type { InspectorContext } from './WorkInspector.js';
export function runModel(r: InspectorContext['runs'][number]) {
  const usable = (id?: string | null) => (id && id !== 'unknown' ? id : undefined);
  const requested = usable(r.resolvedModel) ?? usable(r.requestedModel);
  const actual = usable(r.actualModel);
  const id = actual ?? requested ?? usable(r.model);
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
