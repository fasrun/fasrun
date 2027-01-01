import { redactSecretString } from '@fasrun/contracts-core';
import type { ProactiveRuleRunStep, ProactiveMode, ProactiveRuleRun } from '@fasrun/plugin-orchestration-common';

export function safeText(v: string) {
  if (
    /token|passwd|password|secret|authorization|cookie|credential|(?:api|access)[_ -]?key|private[_ -]?key|bearer|gh[pousr]_|github_pat_|sk-[a-z0-9]{10}|eyJ[\w-]{8,}\.|https?:\/\/|密钥|凭据|密码|口令/i.test(
      v,
    )
  )
    return '[REDACTED]';
  return redactSecretString(v).slice(0, 500);
}
const labels = {
  policy_mode: '接收模式',
  rule_match: '规则条件匹配',
  dedupe_cooldown: '冷却去重',
  pending_capacity: '团队待办上限',
  repo_binding: '仓库绑定',
  pre_authorization: '预授权校验',
  confidence_budget_guard: '置信度与预算门禁',
  action: '最终动作',
};
type Step = ProactiveRuleRunStep;
export class RunTrace {
  readonly start = performance.now();
  mode: ProactiveMode = 'observe';
  actionStart?: number;
  reused = false;
  rule: { id: string; name: string; enabled: boolean } | undefined;
  observationId: string | null = null;
  reason: string | null = null;
  private readonly recorded = new Map<Step['kind'], Step>();
  mark(kind: Step['kind'], outcome: Step['outcome'], summary: string, start?: number) {
    this.recorded.set(kind, {
      kind,
      label: labels[kind],
      summary,
      outcome,
      durationMs: start === undefined ? 0 : Math.round(performance.now() - start),
    });
  }
  policy(mode: ProactiveMode, start?: number) {
    this.mode = mode;
    this.mark(
      'policy_mode',
      mode === 'off' ? 'blocked' : 'passed',
      { off: '接收已关闭', observe: '仅观察，不自动创建工作', auto: '允许自动接收' }[mode],
      start,
    );
  }
  finish(decision: ProactiveRuleRun['decision'], start?: number, summary?: string) {
    this.mark(
      'action',
      decision.startsWith('ignored') || decision === 'paused_by_pending_limit' ? 'blocked' : 'executed',
      summary ??
        {
          converted: '转为工作',
          observed: '保留观察线索',
          paused_by_pending_limit: '待办上限暂停，保留线索',
          ignored_unmatched: '未命中，忽略信号',
          ignored_disabled: '接收关闭或规则已停用',
        }[decision],
      start,
    );
    return (Object.keys(labels) as Step['kind'][]).map(
      (kind) =>
        this.recorded.get(kind) ?? {
          kind,
          label: labels[kind],
          outcome: 'skipped' as const,
          summary: '当前路径无需执行',
          durationMs: 0,
        },
    );
  }
}
