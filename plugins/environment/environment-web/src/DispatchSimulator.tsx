import { FormError, Button, Checkbox, Input, Dialog, Select } from '@fasrun/ui';
import { useState } from 'react';
import {
  EXECUTOR_KEYS,
  DEFAULT_CONCURRENCY_LIMITS,
  selectNodeForExecution,
  canNodeServeRequest,
  evaluateNodeVersionPolicy,
  resolveExecutionModel,
  type SchedulingNode,
  type SchedulingRequest,
  type ExecutorKey,
  type QueueReason,
} from '@fasrun/plugin-environment-common';
import type { MachineList, MemberMachineItem } from './MemberMachinesPage.js';

import { cooling, executorNames } from './MachinePresentation.js';
const reasons: Record<QueueReason, string> = {
  budget_hold: '团队预算挂起',
  no_online_node: '无可用在线节点',
  no_matching_labels: '无匹配执行器或标签',
  quota_exhausted: '等待个人额度恢复',
  concurrency_full: '并发已满',
};
function candidate(n: MemberMachineItem): SchedulingNode {
  return {
    id: n.nodeId,
    nodeVersion: n.version,
    ownerMemberId: n.owned === true ? 'self' : 'peer:' + n.nodeId,
    teamIds: n.teamIds ?? n.servedTeams,
    status: n.status === 'busy' ? 'online' : n.status,
    certRevokedAt: null,
    enabledCallModes: n.enabledCallModes,
    personalQuotaCooldownUntil: n.personalQuotaCooldownUntil ?? null,
    activeRuns: n.activeRuns ?? 0,
    maxConcurrency: n.maxConcurrency ?? 1,
    labels: { ...(n.labels ?? n.runtimeLabels), ...(n.paused ? { 'fasrun.paused': 'true' } : {}) },
    cachedRepos: n.cachedRepos ?? [],
    executors:
      n.executorDetails ??
      EXECUTOR_KEYS.filter((key) => n.executors?.some((s) => s.split(' ')[0] === key)).map((executor) => ({
        executor,
        version: '',
        personalSubscriptionLoggedIn: false,
      })),
  };
}
export function DispatchSimulator({
  nodes,
  teams,
  current,
  policy,
  limits,
  now,
  close,
}: {
  nodes: MemberMachineItem[];
  teams: MachineList['teams'];
  current: string | null | undefined;
  policy: MachineList['versionPolicy'] | undefined;
  limits: MachineList['concurrencyLimits'];
  now: number;
  close: () => void;
}) {
  const [trigger, setTrigger] = useState('self'),
    [team, setTeam] = useState(current ?? teams[0]?.teamId ?? ''),
    [executor, setExecutor] = useState<ExecutorKey>('codex'),
    [mode, setMode] = useState('personal_first'),
    [fallback, setFallback] = useState(true),
    [attempt, setAttempt] = useState('1'),
    [size, setSize] = useState('standard'),
    [labels, setLabels] = useState(''),
    [hold, setHold] = useState(false);
  const pairs = labels
    .trim()
    .split(/[,，\s]+/)
    .filter(Boolean)
    .map((pair) => pair.split('='));
  const invalid =
    pairs.some(([key, value, ...rest]) => !key || !value || rest.length || !/^[a-z0-9._-]+$/.test(key)) ||
    new Set(pairs.map(([key]) => key)).size !== pairs.length;
  const request: SchedulingRequest = {
    triggerMemberId: trigger,
    teamId: team || null,
    executorKey: executor,
    budgetHold: hold,
    template: {
      callModePreference: mode === 'api_only' ? 'api_only' : 'personal_first',
      allowApiFallback: fallback,
      requiredLabels: Object.fromEntries(pairs.map(([key, value]) => [key!, value!] as const)),
    },
  };
  const candidates = nodes.map(candidate);
  const teamLimit =
    limits?.teamMaxConcurrencyByTeam?.[team] ??
    limits?.teamMaxConcurrency ??
    DEFAULT_CONCURRENCY_LIMITS.teamMaxConcurrency;
  const evaluate = (list: SchedulingNode[]) =>
    selectNodeForExecution({
      nodes: list,
      request,
      now: new Date(now),
      limits: { ...(limits ?? DEFAULT_CONCURRENCY_LIMITS), teamMaxConcurrency: teamLimit },
      concurrency: limits ?? { orgActiveRuns: 0, activeRunsByTeam: {} },
      ...(policy ? { versionPolicy: policy } : {}),
    });
  const result = evaluate(candidates);
  function explain(n: SchedulingNode) {
    const one = evaluate([n]);
    if (one.dispatched) return result.dispatched && result.node.id === n.id ? '✓ 选中' : '○ 备选';
    if (hold) return reasons.budget_hold;
    if (n.labels['fasrun.paused']) return n.activeRuns ? '排空中' : '已暂停接单';
    if (n.status === 'incompatible' || !evaluateNodeVersionPolicy(n.nodeVersion, policy).compatible)
      return '版本不兼容，禁止派单';
    if (n.status !== 'online') return '离线';
    if (!canNodeServeRequest(n, request)) return '未服务目标团队';
    if (!n.executors.some((e) => e.executor === executor)) return '未安装 ' + executorNames[executor];
    if (one.queueReason === 'no_matching_labels') return '能力标签不匹配';
    if (one.queueReason === 'no_online_node')
      return n.ownerMemberId !== trigger ? '非签发人不能使用个人订阅，团队 API 未启用' : '没有可用调用方式';
    if (one.queueReason === 'concurrency_full' && limits) {
      if (limits.orgActiveRuns >= limits.orgMaxConcurrency) return '组织并发已满';
      if (team && (limits.activeRunsByTeam[team] ?? 0) >= teamLimit) return '团队并发已满';
    }
    return reasons[one.queueReason];
  }
  function verdict() {
    if (invalid) return <FormError as="span">请按 key=value 输入，多个标签用逗号分隔且键不能重复。</FormError>;
    if (!result.dispatched)
      return (
        <strong className="pool-warn">
          排队 · {result.queueReason} · {reasons[result.queueReason]}
        </strong>
      );
    const { node, callMode } = result;
    const machine = nodes.find((n) => n.nodeId === node.id)!;
    const installed = node.executors.find((e) => e.executor === executor)!;
    const downgraded =
      trigger === node.ownerMemberId &&
      mode === 'personal_first' &&
      installed.personalSubscriptionLoggedIn &&
      node.enabledCallModes.includes('personal_subscription') &&
      cooling(machine, now);
    try {
      const model = resolveExecutionModel({
        executorKey: executor,
        callMode,
        workType: size === 'small' ? 'maintenance' : 'feature',
        specLevel: size,
        attemptNumber: Number(attempt),
        template: { allowedModels: [] },
        chainEntry: {},
        models: installed.models ?? [],
      });
      return (
        <>
          <strong>
            命中 {machine.nodeCode ?? machine.hostname} ·{' '}
            {callMode === 'personal_subscription' ? '个人订阅' : downgraded ? '冷却自动降级团队 API' : '团队 API'}
          </strong>
          <div>
            {model.modelTier} · {model.resolvedModel ?? 'CLI 默认'} {model.reasoningEffort}
          </div>
        </>
      );
    } catch (error) {
      return <FormError as="span">{error instanceof Error ? error.message : '模型不可用'}</FormError>;
    }
  }
  function field(label: string, value: string, set: (value: string) => void, options: string[][]) {
    return (
      <label>
        {label}
        <Select aria-label={label} className="select" value={value} onValueChange={set}>
          {options.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
      </label>
    );
  }
  return (
    <Dialog
      className="k-modal"
      title="调度匹配预检"
      onClose={close}
      footer={
        <Button variant="rimless" embedded className="btn btn-secondary" onClick={close}>
          关闭
        </Button>
      }
    >
      <div className="drawer-body dispatch-preview">
        <div className="kv-grid">
          {field('触发成员', trigger, setTrigger, [
            ['self', '本人'],
            ['other', '团队其他成员'],
          ])}
          {field('目标团队', team, setTeam, teams.length ? teams.map((t) => [t.teamId, t.name]) : [['', '无团队']])}
          {field(
            '执行器',
            executor,
            (v) => setExecutor(v as ExecutorKey),
            EXECUTOR_KEYS.map((k) => [k, executorNames[k]]),
          )}
          {field('调用偏好', mode, setMode, [
            ['personal_first', '个人订阅优先'],
            ['api_only', '仅团队 API'],
          ])}
          {field('任务规格', size, setSize, [
            ['small', '小型维护'],
            ['standard', '标准'],
            ['large', '大型'],
          ])}
          {field('重试次序', attempt, setAttempt, [
            ['1', '第 1 次'],
            ['2', '第 2 次重试升档'],
          ])}
          <label>
            <Checkbox
              labelled

              checked={fallback}
              disabled={mode === 'api_only'}
              onChange={(e) => setFallback(e.target.checked)}
            />{' '}
            冷却允许降级
          </label>
          <label>
            <Checkbox labelled checked={hold} onChange={(e) => setHold(e.target.checked)} /> 模拟预算挂起
          </label>
        </div>
        <label>
          所需能力标签
          <Input placeholder="os=darwin, arch=arm64" value={labels} onChange={(e) => setLabels(e.target.value)} />
        </label>
        <small>仅按可见节点和默认模型策略模拟，不派单。其他成员不能使用你的个人订阅。</small>
        <div aria-live="polite" className="pool-result">
          {verdict()}
        </div>
        {!invalid && (
          <section className="d-card">
            <h3 className="d-card-title">逐节点评估</h3>
            {candidates.map((n, i) => (
              <div className="pool-line" key={n.id}>
                <code>{nodes[i]?.nodeCode ?? nodes[i]?.hostname}</code>
                <span className={result.dispatched && n.id === result.node.id ? 'pill pill-green' : 'pool-detail'}>
                  {explain(n)}
                </span>
              </div>
            ))}
          </section>
        )}
      </div>
    </Dialog>
  );
}
