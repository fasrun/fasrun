import { Switch, NumberInput } from '@fasrun/ui';
import { AutopilotPolicyCeilingSchema, type AutopilotPolicyCeiling } from '@fasrun/plugin-workflow-common';
import { resolveAutopilotPolicy } from '@fasrun/plugin-orchestration-common';
type Policy = { [K in keyof AutopilotPolicyCeiling]?: AutopilotPolicyCeiling[K] | undefined };
const flags = [
  ['enabled', '允许自动探索'],
  ['forceFreezeEvalFiles', '强制冻结评测文件'],
  ['requireIndependentReview', '强制独立代码审查'],
] as const;
const limits = [
  ['maxIterationsCap', '最大尝试轮次上限', 1, 200],
  ['maxParallelBranchesCap', '并行分支上限', 1, 5],
  ['maxPerIterationTimeoutSecCap', '单轮超时上限（秒）', 30, 1800],
  ['maxRunCostUsdCap', '单次探索预算上限（USD）', 0.1, 500],
] as const;
export function AutopilotPolicyFields({
  value,
  baseline,
  disabled,
  onChange,
  capped,
}: {
  value: Policy;
  baseline?: Policy;
  disabled?: boolean;
  onChange: (patch: Policy) => void;
  capped?: (saved: number | null, effective?: number) => React.ReactNode;
}) {
  const base = baseline && AutopilotPolicyCeilingSchema.parse(baseline);
  const effective = resolveAutopilotPolicy(baseline ?? value, baseline ? value : undefined).autopilot;
  return (
    <>
      {flags.map(([key, label]) => {
        const locked = base && (key === 'enabled' ? !base.enabled : base[key]);
        return (
          <div key={key} className={base ? 'ep-row' : 'ep-number-row'}>
            <label htmlFor={'ep-' + key}>{label}</label>
            <div className="ep-value">
              <Switch
                id={'ep-' + key}
                aria-label={label}
                checked={effective[key]}
                disabled={disabled || !!locked}
                onCheckedChange={(next) => onChange({ [key]: next })}
              />
              {base && (
                <small>
                  组织基线{locked ? '强制' : ''}
                  {base[key] ? '开启' : '关闭'}
                </small>
              )}
            </div>
          </div>
        );
      })}
      {limits.map(([key, label, min, hardMax]) => {
        if (key === 'maxRunCostUsdCap' && typeof value[key] !== 'number') return null;
        const max = base?.[key] ?? hardMax;
        return (
          <div key={key} className={base ? 'ep-row' : 'ep-number-row'}>
            <label htmlFor={'ep-' + key}>{label}</label>
            <div className="ep-value">
              <NumberInput
                id={'ep-' + key}
                aria-label={label}
                disabled={!!disabled}
                min={min}
                max={max}
                step={min < 1 ? 0.1 : 1}
                value={effective[key]}
                onValueChange={(n) => {
                  if (typeof n !== 'number' || !Number.isFinite(n)) return;
                  const next = key === 'maxRunCostUsdCap' ? n : Math.round(n);
                  onChange({ [key]: Math.max(min, Math.min(max, next)) });
                }}
              />
              {base && <small>组织上限 {max}</small>}
              {capped?.(value[key] ?? null, max)}
            </div>
          </div>
        );
      })}
    </>
  );
}
