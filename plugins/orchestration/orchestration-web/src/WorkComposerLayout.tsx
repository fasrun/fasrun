import { useState, useEffect, useId, type ReactNode } from 'react';
import type { CreateWorkPageProps } from './CreateWorkPage.js';
import type { WorkCreateOptions, WorkLaunch, StepExecutors } from '@fasrun/plugin-orchestration-common';
import { WorkSection } from './WorkSection.js';
const headings = [
  ['来源与第三方接入', '从哪来？'],
  ['仓库与执行节点', '在哪执行？'],
  ['工作内容与上下文', '做什么？'],
  ['工作流与执行方式', '怎么走 & 谁执行？'],
  ['交付与结束策略', '怎么结束？'],
];
export function LockedIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      width="13"
      height="13"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <rect x="2.5" y="7" width="11" height="7" rx="1.5" />
      <path d="M5 7V5a3 3 0 0 1 6 0v2" />
    </svg>
  );
}
export function ComposerStep({
  index,
  summary,
  locked,
  children,
}: {
  index: number;
  summary: string;
  locked?: boolean;
  children: ReactNode;
}) {
  const [name, hint] = headings[index - 1]!;
  return (
    <WorkSection
      open={!locked}
      heading={
        <>
          <span className="step-num" data-locked={!!locked}>
            {locked ? <LockedIcon /> : index}
          </span>
          <h3 className="step-title">{name}</h3>
          <span className="step-hint">{hint}</span>
          {locked && (
            <small className="wc-locked">
              <LockedIcon /> 已锁定
            </small>
          )}
          <span className="step-summary" title={summary}>
            {summary}
          </span>
        </>
      }
    >
      {children}
    </WorkSection>
  );
}

function BudgetSummary({ teamId, load }: { teamId: string; load: CreateWorkPageProps['loadBudget'] }) {
  const [state, setState] = useState<'loading' | 'error' | 'ready'>('loading');
  const [budget, setBudget] = useState<Awaited<ReturnType<NonNullable<typeof load>>>>();
  useEffect(() => {
    if (!load) return;
    setState('loading');
    const controller = new AbortController();
    void load(teamId, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setBudget(value);
          setState('ready');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setState('error');
      });
    return () => controller.abort();
  }, [teamId, load]);
  if (!load) return <div>无预算查看权限，不影响发起</div>;
  if (state === 'loading') return <div>正在读取预算…</div>;
  if (state === 'error') return <div>预算读取失败，不影响发起</div>;
  if (!budget) return <div>未设置硬性预算限额</div>;
  const remaining = Math.max(0, Math.min(100, 100 - Math.round(budget.used)));
  return (
    <>
      <div className="wc-budget-track">
        <span style={{ width: remaining + '%' }} />
      </div>
      <div className="wc-stats">
        <span>
          {budget.organization ? '组织' : '团队'}剩余预算 <strong>{remaining}%</strong>
        </span>
        <b data-alert={!!budget.warning || !!budget.blocked}>
          {budget.blocked ? '已达硬限额' : budget.warning ? '预警' : budget.warning === false ? '正常' : ''}
        </b>
      </div>
    </>
  );
}

export function ComposerSummary({
  flow,
  branch,
  selectedNode,
  specFirst,
  teamId,
  loadBudget,
  personal,
  credentialReady,
  teamApiWarning,
  flowName,
  gates,
  level,
  end,
  includeCode,
  editing,
  machine,
  online,
  total,
  capacity,
  strategy,
  single,
  executor,
  children,
}: {
  flow: NonNullable<WorkCreateOptions['processes']>['items'][number] | undefined;
  branch: string;
  selectedNode: boolean | undefined;
  specFirst: boolean;
  teamId: string;
  loadBudget: CreateWorkPageProps['loadBudget'];
  personal: boolean;
  credentialReady: boolean;
  teamApiWarning?: boolean;
  flowName: string;
  gates: ReactNode;
  level: WorkLaunch['specLevel'];
  end: string;
  includeCode: boolean;
  editing: boolean;
  machine: string;
  online: number;
  total: number;
  capacity: number;
  strategy: string;
  single: boolean;
  executor: string;
  children: ReactNode;
}) {
  const byRole = (role: keyof StepExecutors) => {
    const key = flow?.stepExecutors?.[role]?.executor;
    return single
      ? executor
      : !key || key === 'auto'
        ? editing
          ? '团队策略'
          : '自动'
        : { 'claude-code': 'Claude Code', agy: 'AGY', codex: 'Codex' }[key];
  };
  const stages = [['接收与路由', 'Orchestrator']];
  if (level !== 'clarify') {
    stages.push(['规格', byRole('spec_draft')]);
    if (specFirst) stages.push(['规格 PR 合入', 'Gate']);
    if (includeCode)
      stages.push(['编码', byRole('code_execute')], ['评审', byRole('ai_review')], ['续修', byRole('ci_repair')]);
    stages.push([includeCode && !editing ? '合并与交付' : end, '终点']);
  } else {
    stages.push(['上下文澄清', byRole('spec_draft')], ['输出澄清结论', '终点']);
  }
  return (
    <aside className="wc-summary" aria-label="工作摘要与预估">
      <section>
        <div className="wc-stats">
          工作流与分工链路 <small>{flowName}</small>
        </div>
        <ol data-preview={!editing}>
          {stages.map(([name, value]) => (
            <li key={name}>
              {name}
              <small>{value}</small>
            </li>
          ))}
        </ol>
      </section>
      <section>
        <div className="wc-stats">
          执行节点 / 调度池 <small>{selectedNode === undefined ? machine : '指定节点'}</small>
        </div>
        <div className="wc-route">
          {selectedNode !== undefined ? (
            <>
              <strong className="wc-selected-node" data-online={selectedNode}>
                {machine}
              </strong>
              <div>
                分支：<code>{branch}</code>
              </div>
            </>
          ) : (
            <>
              {online}/{total} 节点在线 · {capacity} 空闲槽位
            </>
          )}
        </div>
      </section>
      <section>
        <div className="wc-stats">
          命中约束与门禁清单 <code>Fasfile</code>
        </div>
        {gates}
      </section>
      <section>
        <div className="wc-stats">预计调用与预算状态</div>
        <div className="wc-route">
          <strong>{strategy}</strong>
          {personal && !editing && (
            <div className="wc-credential">
              本地凭据状态：<b data-alert={!credentialReady}>{credentialReady ? '已就绪' : '暂不可用'}</b>
            </div>
          )}
          {teamApiWarning && (
            <div className="wc-credential">
              <b data-alert>团队 API 凭据未就绪，请联系管理员配置模型网关。</b>
            </div>
          )}
          {!personal && !editing && <BudgetSummary key={teamId} teamId={teamId} load={loadBudget} />}
        </div>
      </section>
      {children}
    </aside>
  );
}
type RequiredChecks = readonly string[] | null;

export function useRequiredChecks(repo: string, load: CreateWorkPageProps['loadRequiredChecks'], visible: boolean) {
  const [result, setResult] = useState<{ repo: string; checks: RequiredChecks }>();
  const checks = load ? (result?.repo === repo ? result.checks : undefined) : null;
  useEffect(() => {
    if (!visible || !load || checks !== undefined) return;
    const controller = new AbortController();
    void load(repo, controller.signal)
      .catch(() => null)
      .then((items) => {
        if (!controller.signal.aborted) setResult({ repo, checks: items });
      });
    return () => controller.abort();
  }, [visible, repo, load, checks]);
  return checks;
}

export function GateBadges({ specFirst, checks }: { specFirst: boolean; checks: RequiredChecks | undefined }) {
  const gates = [
    (specFirst || checks?.includes('spec-first')) && 'Spec-First',
    checks?.includes('dco') && 'DCO',
    checks?.includes('commitlint') && 'Conventional Commits',
    checks?.includes('changesets') && 'Changeset',
    checks && checks.length + ' 项 CI',
  ].filter(Boolean);
  return (
    <>
      {gates.length > 0 && (
        <div className="wc-route-gates">
          {gates.map((gate) => (
            <span key={String(gate)}>{gate}</span>
          ))}
        </div>
      )}
      {!checks && <div>{checks === undefined ? '正在读取仓库门禁…' : '仓库门禁明细暂不可用'}</div>}
    </>
  );
}

export function QuickRoute({
  repo,
  load,
  disabled,
  typeLabel,
  depth,
  fallback,
  stages,
  specFirst,
  children,
}: {
  repo: string;
  load: CreateWorkPageProps['loadRequiredChecks'];
  disabled: boolean;
  typeLabel: string;
  depth: string;
  fallback: string | undefined;
  stages: string[];
  specFirst: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const [show, setShow] = useState(false);
  const visible = show && !disabled;
  const checks = useRequiredChecks(repo, load, visible);
  useEffect(() => {
    if (!visible) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.isComposing) {
        event.stopPropagation();
        setShow(false);
      }
    }
    document.addEventListener('keydown', dismiss, true);
    return () => document.removeEventListener('keydown', dismiss, true);
  }, [visible]);
  return (
    <div
      className="wc-route"
      role="status"
      tabIndex={disabled ? -1 : 0}
      aria-describedby={visible ? id : undefined}
      onMouseEnter={() => setShow(!disabled)}
      onMouseLeave={() => setShow(false)}
      onFocus={() => setShow(!disabled)}
      onBlur={() => setShow(false)}
    >
      {children}
      {visible && (
        <div role="tooltip" id={id} className="wc-route-tooltip">
          <div>
            {fallback ? '兜底匹配' : '命中规则'}：类型 = {typeLabel} · 深度 = {depth}
          </div>
          {fallback && <div>{fallback}</div>}
          {stages.length > 0 && <div>阶段分工：{stages.join(' → ')}</div>}
          <GateBadges specFirst={specFirst} checks={checks} />
        </div>
      )}
    </div>
  );
}
