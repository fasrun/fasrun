import { useRef, useState } from 'react';
import { Switch, Input, Textarea, NumberInput, Select, Button, Alert } from '@fasrun/ui';
import {
  AutopilotPolicyCeilingSchema,
  clampAutopilotConfigByPolicy,
  VerificationPreviewRequestSchema,
  type AutopilotConfig,
  type AutopilotPolicyCeiling,
  type VerificationPreviewRequest,
  type VerificationPreviewResult,
} from '@fasrun/plugin-workflow-common';
import { autopilotStyles } from './autopilot-styles.js';
import { metric } from './ratchet-chart.js';

export type PreviewVerification = (request: VerificationPreviewRequest) => Promise<VerificationPreviewResult>;
export interface AutopilotConfigSectionProps {
  value?: AutopilotConfig | undefined;
  onChange?: (config: AutopilotConfig) => void;
  teamId?: string;
  repoRef?: string;
  policyCeiling?: Partial<AutopilotPolicyCeiling> | undefined;
  onPreviewStart?: (() => void) | undefined;
  onPreviewVerification: PreviewVerification;
}
const initial: AutopilotConfig = {
  enabled: false,
  verificationMode: 'ai_auto',
  acceptanceCriteria: '',
  metricName: 'tests_passed',
  direction: 'maximize',
  freezeEvalFiles: true,
  immutableEvalPaths: [],
  writablePaths: [],
  independentReview: true,
  parallelBranches: 3,
  ratchetKeepBetterOnly: true,
  stopLimits: { maxIterations: 20, perIterationTimeoutSec: 300, patienceNoImprove: 4, maxRunCostUsd: 5 },
  roleTerminology: 'engineering',
};
export function AutopilotConfigSection({
  value,
  onChange,
  teamId,
  repoRef,
  policyCeiling,
  onPreviewStart,
  onPreviewVerification,
}: AutopilotConfigSectionProps) {
  const [local, setLocal] = useState(initial);
  const policy = AutopilotPolicyCeilingSchema.parse(policyCeiling ?? {});
  const { config: c } = clampAutopilotConfigByPolicy(value ?? local, policy);
  const [result, setResult] = useState<VerificationPreviewResult>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const sequence = useRef(0);
  function change(patch: Partial<AutopilotConfig>) {
    sequence.current++;
    setError('');
    setResult(undefined);
    setBusy(false);
    const { config } = clampAutopilotConfigByPolicy({ ...c, ...patch }, policy);
    if (!onChange) setLocal(config);
    onChange?.(config);
  }
  async function preview() {
    onPreviewStart?.();
    const request = VerificationPreviewRequestSchema.strip().safeParse({ ...c, teamId, repoRef });
    if (!request.success || (c.verificationMode === 'custom' && !c.verifyCommand?.trim())) {
      setError('请填写验收标准、指标名与有效验证命令。');
      return;
    }
    const key = ++sequence.current;
    setBusy(true);
    setError('');
    setResult(undefined);
    try {
      const r = await onPreviewVerification(request.data);
      if (key === sequence.current) setResult(r);
    } catch {
      if (key === sequence.current) setError('试跑失败，请检查仓库、验证命令和权限。');
    } finally {
      if (key === sequence.current) setBusy(false);
    }
  }
  const toggle = (
    key: 'ratchetKeepBetterOnly' | 'independentReview' | 'freezeEvalFiles',
    label: string,
    forced = false,
  ) => (
    <label className="ar-line">
      <Switch aria-label={label} checked={c[key]} disabled={forced} onCheckedChange={(v) => change({ [key]: v })} />
      {label}
      {forced && <small>组织/团队安全策略强制</small>}
    </label>
  );
  const limit = (key: keyof AutopilotConfig['stopLimits'], label: string, min: number, max: number) => (
    <label>
      {label}
      <NumberInput
        aria-label={label}
        value={c.stopLimits[key]}
        min={min}
        max={max}
        step={min === 0.1 ? 0.1 : 1}
        onValueChange={(v) => {
          if (typeof v !== 'number' || !Number.isFinite(v)) return;
          const next = key === 'maxRunCostUsd' ? v : Math.round(v);
          change({ stopLimits: { ...c.stopLimits, [key]: Math.min(max, Math.max(min, next)) } });
        }}
      />
    </label>
  );
  return (
    <section className="ar ar-box ar-stack" aria-label="自动探索配置">
      <style>{autopilotStyles}</style>
      <label className="ar-line">
        <Switch
          checked={c.enabled}
          aria-label="启用自动探索"
          disabled={!policy.enabled}
          onCheckedChange={(enabled) => change({ enabled })}
        />
        <strong>自动探索（Autopilot 棘轮）</strong>
        {!policy.enabled && <small>组织或团队已禁用</small>}
      </label>
      {c.enabled && (
        <>
          <div className="ar-fields">
            <label>
              验证方式
              <Select
                aria-label="验证方式"
                value={c.verificationMode}
                onValueChange={(v) =>
                  change({ verificationMode: v === 'custom' ? 'custom' : 'ai_auto', verifyCommand: undefined })
                }
                options={[
                  { value: 'ai_auto', label: 'AI 自动' },
                  { value: 'custom', label: '自定义' },
                ]}
              />
            </label>
            {c.verificationMode === 'custom' && (
              <label>
                验证命令
                <Input
                  aria-label="验证命令"
                  placeholder="pnpm test"
                  value={c.verifyCommand ?? ''}
                  onChange={(e) => change({ verifyCommand: e.target.value })}
                />
              </label>
            )}
          </div>
          <Textarea
            aria-label="验收标准"
            placeholder="验收标准，例如通过全部测试且 P99 延迟低于 40 ms"
            maxLength={4000}
            value={c.acceptanceCriteria}
            onChange={(e) => change({ acceptanceCriteria: e.target.value })}
          />
          <div className="ar-fields">
            <label>
              指标名
              <Input
                aria-label="指标名"
                value={c.metricName}
                onChange={(e) => change({ metricName: e.target.value })}
              />
            </label>
            <label>
              单位
              <Input
                aria-label="指标单位"
                value={c.metricUnit ?? ''}
                placeholder="ms、%"
                onChange={(e) => change({ metricUnit: e.target.value || undefined })}
              />
            </label>
            <label>
              方向
              <Select
                aria-label="优化方向"
                value={c.direction}
                options={[
                  { value: 'minimize', label: '越低越好 ↓' },
                  { value: 'maximize', label: '越高越好 ↑' },
                ]}
                onValueChange={(v) => change({ direction: v === 'minimize' ? 'minimize' : 'maximize' })}
              />
            </label>
            <label>
              目标值
              <NumberInput
                aria-label="目标值"
                step={0.000001}
                value={c.targetValue ?? null}
                onValueChange={(v) => {
                  if (v === null) change({ targetValue: undefined });
                  else if (typeof v === 'number' && Number.isFinite(v)) change({ targetValue: v });
                }}
              />
            </label>
          </div>
          <div className="ar-line">
            <Button type="button" data-autopilot-preview="" loading={busy} onClick={() => void preview()}>
              试跑预览
            </Button>
            <small>启动前由宿主再次校验</small>
          </div>
          {error && <Alert tone="danger">{error}</Alert>}
          {result && (
            <div className="ar-aside ar-stack" role="status">
              <strong>
                {result.dryRunPassed ? '试跑通过' : '尚未通过试跑'} · {result.durationMs} ms
              </strong>
              <code>{result.derivedCommand}</code>
              <div>
                单测通过 {result.testsPassedCount}/{result.testsTotalCount} · 基线{' '}
                {metric(result.baselineMetric, c.metricUnit)}
              </div>
              {result.suggestedWritablePaths.map((path) => (
                <small key={'write:' + path}>建议可写 · {path}</small>
              ))}
              {result.suggestedFrozenPaths.map((path) => (
                <small key={path}>建议冻结 · {path}</small>
              ))}
              {Object.entries(result.frozenSha256Map).map(([file, sha]) => (
                <code key={file}>
                  {file} · SHA-256 {sha}
                </code>
              ))}
              {result.warnings.map((warning, i) => (
                <Alert key={i} tone="warning">
                  {warning}
                </Alert>
              ))}
            </div>
          )}
          {toggle('ratchetKeepBetterOnly', '仅保留更优结果')}
          {toggle('freezeEvalFiles', '冻结评测文件', policy.forceFreezeEvalFiles)}
          {toggle('independentReview', '独立代码审查', policy.requireIndependentReview)}
          <div className="ar-fields">
            <label>
              并行分支
              <NumberInput
                aria-label="并行分支"
                value={c.parallelBranches}
                min={1}
                max={policy.maxParallelBranchesCap}
                onValueChange={(v) => {
                  if (typeof v !== 'number' || !Number.isFinite(v)) return;
                  change({ parallelBranches: Math.min(policy.maxParallelBranchesCap, Math.max(1, Math.round(v))) });
                }}
              />
            </label>
            {limit('maxIterations', '最大轮次', 1, policy.maxIterationsCap)}
            {limit('perIterationTimeoutSec', '单轮超时（秒）', 30, policy.maxPerIterationTimeoutSecCap)}
            {limit('patienceNoImprove', '连续未改善早停', 1, 50)}
            {typeof policyCeiling?.maxRunCostUsdCap === 'number' &&
              limit('maxRunCostUsd', '单次预算（USD）', 0.1, policy.maxRunCostUsdCap)}
            <label>
              角色称谓
              <Select
                aria-label="角色称谓"
                options={[
                  { value: 'engineering', label: '常规工程称谓' },
                  { value: 'codename', label: '代号视图' },
                ]}
                value={c.roleTerminology}
                onValueChange={(v) => change({ roleTerminology: v === 'codename' ? 'codename' : 'engineering' })}
              />
            </label>
          </div>
        </>
      )}
    </section>
  );
}
