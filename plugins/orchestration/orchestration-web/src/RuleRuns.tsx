import { useEffect, useState } from 'react';
import { Alert, Button, ConfigSkeleton, Empty, Select, SlideOverDrawer, Tag } from '@fasrun/ui';
import { ProactiveRuleRunStepSchema, type ProactiveRuleRun } from '@fasrun/plugin-orchestration-common';
import { formatTime } from './proactive-shared.js';
import type { AutomationApi } from './AutomationPanel.js';
const outcomes = { passed: '通过', blocked: '拦截', skipped: '跳过', degraded: '降级', executed: '已执行' };
const labels = {
  converted: '已转工作',
  observed: '仅观察',
  paused_by_pending_limit: '待办上限暂停',
  ignored_disabled: '已停用',
  ignored_unmatched: '未命中',
};
export function TraceSteps({ value }: { value: unknown }) {
  const steps = ProactiveRuleRunStepSchema.array().safeParse(value);
  if (!steps.success || !steps.data.length) return null;
  return (
    <section className="pw-form">
      <strong>规则触发溯源链</strong>
      <ol>
        {steps.data.map((s) => (
          <li key={s.kind}>
            <div className="pw-line">
              <strong>{s.label}</strong>
              <Tag
                color={
                  s.outcome === 'blocked'
                    ? 'red'
                    : s.outcome === 'degraded'
                      ? 'orange'
                      : s.outcome === 'skipped'
                        ? 'gray'
                        : 'green'
                }
              >
                {outcomes[s.outcome]}
              </Tag>
              <small>{s.durationMs} ms</small>
            </div>
            <p>{s.summary}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
export function RuleRuns({
  ruleId,
  load,
  close,
  zone,
}: {
  ruleId: string;
  load: NonNullable<AutomationApi['runs']>;
  close: () => void;
  zone: string;
}) {
  const [filter, set] = useState('all'),
    [rows, show] = useState<ProactiveRuleRun[]>(),
    [error, fail] = useState(false),
    [revision, refresh] = useState(0);
  useEffect(() => {
    let current = true;
    show(undefined);
    fail(false);
    const decisions: (ProactiveRuleRun['decision'] | undefined)[] =
      filter === 'blocked'
        ? ['paused_by_pending_limit', 'ignored_disabled', 'ignored_unmatched']
        : [filter === 'converted' || filter === 'observed' ? filter : undefined];
    void Promise.all(decisions.map((d) => load(ruleId, d)))
      .then((groups) => {
        if (current)
          show(
            groups
              .flat()
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
              .slice(0, 50),
          );
      })
      .catch(() => {
        if (current) fail(true);
      });
    return () => {
      current = false;
    };
  }, [ruleId, filter, load, revision]);
  return (
    <SlideOverDrawer title="触发记录" size="md" onClose={close}>
      <div className="pw-form">
        <Select aria-label="决策结果" value={filter} onValueChange={set}>
          <option value="all">全部</option>
          <option value="converted">已转工作</option>
          <option value="observed">仅观察</option>
          <option value="blocked">被拦截或未命中</option>
        </Select>
        {error ? (
          <Alert tone="danger">
            无法加载触发记录，请检查团队权限。<Button onClick={() => refresh((n) => n + 1)}>重试</Button>
          </Alert>
        ) : !rows ? (
          <ConfigSkeleton />
        ) : !rows.length ? (
          <Empty title="暂无触发记录" />
        ) : (
          rows.map((r) => (
            <details key={r.id}>
              <summary>
                {r.title} · {labels[r.decision]} · {formatTime(r.createdAt, zone)}
              </summary>
              <p>
                {r.sourceSystem} · {r.repo} · {r.externalEventId} · {r.durationMs} ms
              </p>
              <TraceSteps value={r.steps} />
              {r.workId && <a href={'/works?work=' + encodeURIComponent(r.workId)}>打开工作详情</a>}
            </details>
          ))
        )}
      </div>
    </SlideOverDrawer>
  );
}
