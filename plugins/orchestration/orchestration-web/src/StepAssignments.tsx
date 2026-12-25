import { Select } from '@fasrun/ui';
import {
  StepExecutorsSchema,
  stepRoles,
  eligibleModels,
  workExecutorNames,
  type StepExecutor,
  type StepExecutors,
  type WorkCreateOptions,
  type WorkExecutor,
  type WorkEffort,
} from '@fasrun/plugin-orchestration-common';

import { stageLabels } from './run-model.js';

export function StepAssignments({
  value,
  onChange,
  defaults = {},
  options,
  personal = false,
}: {
  value: StepExecutors;
  onChange: (v: StepExecutors) => void;
  defaults?: StepExecutors | undefined;
  options?: WorkCreateOptions | undefined;
  personal?: boolean;
}) {
  return (
    <details className="field-block">
      <summary>按阶段分工（规格 / 编码 / 评审 / 续修）</summary>
      <p className="policy-note">各阶段按在线节点的执行器和模型独立派工。未设置的阶段沿用流程与工作配置。</p>
      {stepRoles.map((role) => {
        const label = stageLabels[role];
        const step = value[role];
        const key = step?.executor ?? 'auto';
        const preset = defaults[role];
        const models =
          key === 'auto'
            ? []
            : (eligibleModels(options?.nodes ?? [], key, null, personal) ?? []).filter(
                (m) =>
                  !(options?.modelRestricted ?? options?.allowedModels?.length) ||
                  options?.allowedModels?.includes(m.id),
              );
        const chosen = models.find((m) => m.id === step?.modelId);
        function update(entry?: StepExecutor) {
          const next = { ...value };
          if (entry) next[role] = entry;
          else delete next[role];
          onChange(next);
        }
        return (
          <div key={role} className="two-col-fields">
            <label className="field-block">
              <span className="field-label">{label}执行器</span>
              <Select
                aria-label={label + '执行器'}
                value={step?.executor ?? 'inherit'}
                onValueChange={(v) => update(v === 'inherit' ? undefined : { executor: v as StepExecutor['executor'] })}
              >
                <option value="inherit">
                  继承
                  {preset
                    ? ' · ' +
                      (preset.executor === 'auto' ? '自动' : workExecutorNames[preset.executor]) +
                      (preset.modelId ? ' · ' + preset.modelId : '')
                    : ''}
                </option>
                <option value="auto">按团队策略自动选择</option>
                {(['agy', 'codex', 'claude-code'] as WorkExecutor[]).map((k) => (
                  <option key={k} value={k}>
                    {workExecutorNames[k]}
                  </option>
                ))}
              </Select>
            </label>
            <label className="field-block">
              <span className="field-label">{label}模型</span>
              <Select
                aria-label={label + '模型'}
                disabled={key === 'auto'}
                value={step?.modelId ? 'id:' + step.modelId : (step?.modelPolicy ?? 'auto')}
                onValueChange={(v) => {
                  const model = models.find((m) => 'id:' + m.id === v);
                  update(
                    model
                      ? {
                          executor: key,
                          modelPolicy: 'explicit',
                          modelId: model.id,
                          reasoningEffort: model.defaultEffort,
                        }
                      : { executor: key, modelPolicy: v === 'cli_default' ? 'cli_default' : 'auto' },
                  );
                }}
              >
                <option value="auto">自动按复杂度选择</option>
                {personal && !options?.modelRestricted && !options?.allowedModels?.length && (
                  <option value="cli_default">跟随本机 CLI 默认</option>
                )}
                {step?.modelId && !chosen && (
                  <option value={'id:' + step.modelId} disabled>
                    {step.modelId}（节点未上报）
                  </option>
                )}
                {models.map((m) => (
                  <option key={m.id} value={'id:' + m.id}>
                    {m.label && m.label !== m.id ? m.label + ' · ' : ''}
                    {m.id}
                  </option>
                ))}
              </Select>
            </label>
            {!!chosen?.supportedEfforts?.length && step && (
              <label className="field-block">
                <span className="field-label">{label}推理强度</span>
                <Select
                  aria-label={label + '推理强度'}
                  value={step.reasoningEffort ?? 'default'}
                  onValueChange={(v) =>
                    update({ ...step, reasoningEffort: v === 'default' ? undefined : (v as WorkEffort) })
                  }
                >
                  <option value="default">模型默认</option>
                  {chosen.supportedEfforts.map((v) => (
                    <option key={v} value={v}>
                      {{ low: '低', medium: '中', high: '高', xhigh: '极高' }[v]}
                    </option>
                  ))}
                </Select>
              </label>
            )}
          </div>
        );
      })}
    </details>
  );
}
export function TemplateAssignments({
  value,
  change,
  options,
}: {
  value: unknown;
  change: (next: unknown) => void;
  options: WorkCreateOptions | undefined;
}) {
  return <StepAssignments value={StepExecutorsSchema.parse(value)} onChange={change} options={options} />;
}
