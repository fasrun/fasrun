import { useEffect, useState } from 'react';
import { Alert, Button, ConfigSkeleton, Empty, FilterBar, Select, DetailDrawer, Tag } from '@fasrun/ui';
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
export function TraceSteps({ value, title = '规则触发溯源链' }: { value: unknown; title?: string }) {
  const steps = ProactiveRuleRunStepSchema.array().safeParse(value);
  if (!steps.success || !steps.data.length) return null;
  return (
    <section className="pw-form">
      <strong>{title}</strong>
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
  replay,
  close,
  zone,
}: {
  ruleId: string;
  replay?: AutomationApi['replay'];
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
    <DetailDrawer mask title="触发记录" size="medium" onClose={close}>
      <div className="pw-form">
        <FilterBar
          filters={
            <Select aria-label="决策结果" value={filter} onValueChange={set}>
              <option value="all">全部</option>
              <option value="converted">已转工作</option>
              <option value="observed">仅观察</option>
              <option value="blocked">被拦截或未命中</option>
            </Select>
          }
        />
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
              {replay && r.ruleId ? (
                <Replay zone={zone} key={r.id} row={r} replay={replay} />
              ) : (
                <TraceSteps value={r.steps} />
              )}
              {r.workId && <a href={'/works?work=' + encodeURIComponent(r.workId)}>打开工作详情</a>}
            </details>
          ))
        )}
      </div>
    </DetailDrawer>
  );
}

function Replay({
  row,
  replay,
  zone,
}: {
  zone: string;
  row: ProactiveRuleRun;
  replay: NonNullable<AutomationApi['replay']>;
}) {
  const [result, set] = useState<Awaited<ReturnType<typeof replay>>>(),
    [busy, mark] = useState(false),
    [error, fail] = useState(false);
  async function verify() {
    mark(true);
    fail(false);
    set(undefined);
    try {
      set(await replay(row.id));
    } catch {
      fail(true);
    } finally {
      mark(false);
    }
  }
  return (
    <section className="pw-form">
      <Button loading={busy} disabled={busy} onClick={() => void verify()}>
        {busy ? '验证中…' : '用当前规则重放验证'}
      </Button>
      {error && <Alert tone="danger">重放失败，请确认规则仍存在且有团队管理权限。</Alert>}
      {result?.changed && <Alert tone="warning">当前规则已改变该历史信号的判定结果</Alert>}
      <strong>
        原决策 <Tag>{labels[row.decision]}</Tag>
      </strong>
      <TraceSteps title="历史溯源链" value={result?.originalSteps ?? row.steps} />
      {result && (
        <>
          <strong>
            重放决策 <Tag color={result.changed ? 'orange' : 'blue'}>{labels[result.replayedDecision]}</Tag>
          </strong>
          <span>
            重放时间 <time dateTime={result.replayedAt}>{formatTime(result.replayedAt, zone)}</time>{' '}
            {!result.changed && <Tag>判定未变</Tag>}
          </span>
          <TraceSteps title="当前规则重放溯源链" value={result.replayedSteps} />
        </>
      )}
    </section>
  );
}
