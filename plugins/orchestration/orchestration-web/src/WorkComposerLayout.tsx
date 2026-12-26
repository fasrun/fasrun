import { useState, useEffect, useId, type ReactNode } from 'react';
import type { CreateWorkPageProps } from './CreateWorkPage.js';
import type { WorkCreateOptions, WorkLaunch, StepExecutors } from '@fasrun/plugin-orchestration-common';
import { ChevronDown } from '@fasrun/ui';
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
    <details className="step-card" open={!locked}>
      <summary className="step-head">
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
        <ChevronDown size={14} />
      </summary>
      <div className="wc-step-body">{children}</div>
    </details>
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
export const composerStyles = `
/* Keep the dialog's field defaults off the two borderless composer surfaces. */
@layer fasrun-dialog {
 .wc-dialog .wc-quick-body .wc-copy textarea {padding:2px !important}
 .wc-dialog .md-editor textarea.md-textarea {padding:12px 13px !important;font:400 12.5px/1.65 var(--fasrun-font-mono) !important;}
 .wc-dialog .md-preview .md-task-item {font:inherit !important}
}

.composer-surface.composer-surface{
 --composer-font:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Segoe UI",Roboto,sans-serif;
 --surface:var(--fasrun-bg-surface);--line:var(--fasrun-border-default);--muted:var(--fasrun-color-text-secondary);--tint:var(--fasrun-bg-subtle);--accent:var(--fasrun-brand-700);
 color:var(--fasrun-color-text-primary);font:400 13px/1.5 var(--fasrun-font-sans);min-width:0;max-width:100%;
 & *,& *::before,& *::after{box-sizing:border-box}
 & button:not(:disabled),& summary{cursor:pointer}
 & .wc-form{margin:0;min-width:0;display:block}
 & .wc-top,& .wc-actions,& .wc-page-title,& .wc-stats{display:flex;align-items:center;gap:8px;min-width:0}
 & .wc-top{border-bottom:1px solid var(--line);background:var(--surface);padding:8px 16px;min-height:48px}
 & .wc-top>*:not(button){overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
 & .wc-top button:last-child{flex:none}
 & .wc-top code{font-size:11.5px;background:var(--tint);border:1px solid var(--line);border-radius:6px;padding:2px 7px}
 & .wc-crumb{background:var(--tint);border:1px solid var(--line);border-radius:16px;padding:3px 9px;color:var(--muted);font-size:12px}
 & .wc-actions{flex-wrap:wrap;justify-content:flex-end;padding:11px 16px;background:var(--surface);border-top:1px solid var(--line);min-height:52px}
 & .wc-actions>:is(label,span){margin-right:auto;color:var(--muted);font-size:12px}
 & .wc-actions button{flex:none}
 & [role=alert]{padding:8px;color:var(--fasrun-color-text-primary);background:var(--tint);overflow-wrap:anywhere}
 & .wc-route{padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--tint);color:var(--muted);font-size:12px;overflow-wrap:anywhere}
 & .wc-link{color:var(--accent);background:none;border:none;font-weight:600;font-size:12px;flex:none;margin-left:auto}
 & .wc-quick-body{padding:16px 18px 12px;display:grid;grid-template-columns:minmax(0,1fr);gap:12px}
 & .wc-quick-body>.field-frame{display:contents}
 & .wc-quick-body .field-frame :is(input,textarea){display:block;font:inherit;font-size:13px;width:100%;padding:0;border:none;background:none;color:var(--muted);resize:none;line-height:1.55;box-shadow:none;border-radius:0}
 & .wc-quick-body .field-frame input{height:26px;color:inherit;font-size:16px;font-weight:700;line-height:normal;padding:0 0 8px}
 & .wc-quick-body .wc-copy textarea{field-sizing:content;height:auto;min-height:66px;max-height:132px}

 & .wc-pills{display:grid;grid-template-columns:minmax(0,202.5px) 111px 123px minmax(0,104.8px);gap:6px}
 & .wc-quick-inner{
   --tint:var(--fasrun-bg-canvas);--accent:var(--fasrun-brand-600);--muted:var(--fasrun-color-text-muted);--hint:#64748b;
   --quick-shadow:0 8px 24px rgba(15,23,42,.08),0 2px 6px rgba(15,23,42,.04);
   font:400 13.5px/1.5 var(--composer-font);
   -webkit-font-smoothing:antialiased;font-variant-numeric:tabular-nums
 }
 [data-theme=dark] & .wc-quick-inner{--quick-shadow:0 10px 28px rgba(0,0,0,.45);--muted:var(--fasrun-color-text-secondary);--hint:var(--fasrun-color-text-muted)}
 & .wc-quick-inner .wc-top{padding:7px 12px 7px 16px;gap:6px}
 & .wc-quick-inner .wc-top button{font-family:inherit;display:inline-flex;align-items:center;justify-content:center;gap:4px;border-radius:6px}
 & .wc-quick-inner .wc-top button:last-child{--quick-close:var(--hint);--quick-bg:transparent}
 & .wc-quick-inner .wc-top button:last-child:hover{--quick-close:var(--fasrun-color-text-primary);--quick-bg:var(--fasrun-bg-hover)}
 & .wc-quick-inner .wc-link:hover{background:var(--fasrun-brand-50)}
 & .wc-quick-body .wc-route{display:flex;align-items:center;gap:4px;margin-inline:-4px;padding-inline:9px;font-size:11.5px;position:relative}
 & .wc-quick-body .wc-route svg{flex:none;color:var(--accent)}
 & .wc-quick-body .wc-route>span{min-width:0;letter-spacing:-.33px}
 & .wc-quick-inner .wc-crumb{font-weight:500;display:inline-flex;align-items:center;gap:6px}
 & .wc-quick-inner .wc-crumb:before{content:'';display:inline-block;background:var(--accent);width:7px;height:7px;border-radius:50%;flex:none}
 & .wc-quick-inner .wc-link{font-weight:500;padding:5px 8px}
 & .wc-icon-pill{position:relative}
 & .wc-icon-pill>svg{position:absolute;top:7px;left:10px;pointer-events:none;z-index:1}
 & .wc-quick-body .wc-pills>:first-child button span{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace}
 & .wc-quick-body :is(.wc-mentions,.wc-route-tooltip){
    position:absolute;left:0;z-index:3;background:var(--surface);border-radius:8px;
    border:1px solid var(--line);box-shadow:var(--quick-shadow);color:var(--hint);font-family:var(--composer-font)
 }
 & .wc-quick-body .wc-mentions{top:calc(100% + 4px);width:min(290px,100%);max-height:140px;overflow:auto;padding:4px}
 & .wc-mentions .md-mention-popover{font:400 13.5px/1.5 var(--composer-font)}
 & .wc-mentions .md-mention-popover strong{display:block;font-family:inherit;font-size:11px;font-weight:600;line-height:1.5;padding:4px 8px;color:var(--hint)}
 & .wc-mentions .md-mention-popover button{
   display:flex;align-items:center;justify-content:space-between;width:100%;gap:10px;
   color:var(--fasrun-color-text-primary);background:none;padding:7px 10px;border:none;
   text-align:left;font:400 12.5px/normal var(--composer-font);border-radius:6px
 }
 & .wc-mentions .md-mention-popover button:is(:hover,:focus-visible){background:var(--fasrun-bg-hover)}
 & .wc-mentions .md-mention-popover button span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 & .wc-mentions .md-mention-popover small{flex:none;background:none;color:var(--hint);font:400 11px/normal var(--composer-font);padding:0;border-radius:0}
 & .wc-mentions [role=status]{display:block;padding:7px 10px;font-size:12px}
 & .wc-quick-body .wc-route-tooltip{bottom:calc(100% + 8px);width:min(360px,100%);padding:10px 12px;font-size:11px;line-height:1.5;cursor:default}
 & .wc-route-tooltip::after{content:'';position:absolute;inset:100% 0 auto;height:10px}
 & .wc-route-gates{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
 & .wc-route-gates span{padding:2px 7px;border-radius:6px;font-weight:500;white-space:nowrap;background:var(--tint);color:var(--muted);border:1px solid var(--line)}
 & .wc-quick-inner .wc-actions label{display:flex;align-items:center;gap:10px;color:var(--muted);font-weight:400;font-size:12.5px;min-height:20px}
 & .wc-quick-inner .wc-actions label,& .wc-quick-inner .wc-actions label :is(input,span){cursor:pointer}
 & .wc-quick-inner .wc-actions input{width:14px;height:14px;margin:0 0 0 4px;accent-color:var(--accent)}
 @media(max-width:510px){ & .wc-quick-inner .wc-link span span{display:none} }
 & .wc-quick-body .wc-restored{color:var(--hint);font-size:12px;margin-bottom:8px}
 & .wc-restored button{color:var(--accent);background:none;border:none;font:inherit;padding:0;cursor:pointer}
 & .wc-quick-body .wc-warning{color:var(--muted);font-size:12px;margin-top:5px}
 & .wc-quick-body .wc-counter{font-size:11px;text-align:right;color:var(--hint);font-variant-numeric:tabular-nums}
 & .wc-quick-body .wc-route .wc-dispatch,& .wc-more{flex:none}
 & .wc-more{color:var(--accent)}
 & .wc-online::before{content:'';display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:4px;background:var(--fasrun-color-success)}
 & .wc-online[data-offline=true]::before{background:var(--fasrun-color-warning)}
 & .wc-mentions .md-mention-popover button[aria-selected=true]{background:var(--fasrun-brand-50);color:var(--accent)}
 & .wc-online{flex:none;font-variant-numeric:tabular-nums}
 @media(forced-colors:none){
   & .wc-quick-body .wc-copy textarea:focus-visible{box-shadow:none !important;caret-color:var(--fasrun-color-text-primary)}
 }
 & .wc-quick-body .field-frame input::placeholder{font-weight:500}
 & .wc-quick-body .field-frame :is(input,textarea)::placeholder{color:var(--hint)}
 & .wc-quick-inner .wc-actions label span{font-weight:400;font-size:12.5px;color:var(--muted)}
 & .wc-quick-inner .wc-actions{background:var(--tint)}
 & .wc-quick-inner .wc-actions button{--quick-primary:var(--accent);--quick-border:var(--line);--quick-bg:var(--surface);box-shadow:none}
 [data-theme=dark] & .wc-quick-inner .wc-actions button{--quick-primary:var(--fasrun-color-accent)}
 & .wc-quick-inner .wc-actions button[type=submit]:enabled:hover{--quick-primary:var(--fasrun-brand-700)}
 & .wc-quick-inner .wc-actions button[type=button]:enabled:hover{--quick-bg:var(--fasrun-bg-hover);--quick-border:var(--fasrun-border-strong)}
 & .wc-shortcut{font:600 11px ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;opacity:.8}
 & .wc-copy{position:relative;padding-bottom:7.25px}
 @media(max-width:640px){
 & .wc-pills{grid-template-columns:repeat(2,minmax(0,1fr))}
 & .wc-quick-body .wc-route{display:block}
 & .wc-quick-body .wc-route svg{vertical-align:middle;margin-right:6px}
 & .wc-quick-body .wc-route>span{white-space:normal;letter-spacing:normal}
 & .wc-online{white-space:nowrap;margin-left:3px}
 }
 & .wc-pills>*{min-width:0;max-width:100%}
 & .wc-form[data-fasrun-form] .wc-pills button.fr-select[role=combobox]{font-size:12px;height:28px;padding:0 9px;border-radius:20px;background:var(--tint);max-width:100%;border-color:var(--line);font-weight:500;gap:5px;font-family:inherit;color:inherit}
 & .wc-form[data-fasrun-form] .wc-pills button.fr-select[role=combobox]:hover{border-color:var(--fasrun-border-strong);background:var(--fasrun-bg-hover)}
 & .wc-form[data-fasrun-form] .wc-pills button.fr-select[aria-expanded=true]{background:var(--fasrun-brand-50);border-color:var(--accent);color:var(--accent)}
 & .wc-pills button.fr-select[role=combobox]>svg{color:inherit;width:14px;height:14px}
 & .wc-form[data-fasrun-form] .wc-pills .wc-icon-pill button.fr-select[role=combobox]{padding-left:28px;gap:4px}
 & .wc-pills button span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}

 & .wc-step-body .seg-bar{max-width:100%}
 & .wc-step-body .seg-tab{height:27px;padding:0 10px;font-size:12px}
 & .wc-summary .wc-stats{font-size:11.5px;font-weight:600}
 & .wc-summary small{min-width:0;overflow-wrap:anywhere}
 & .wc-summary section,.wc-stats{overflow-wrap:anywhere}
 & .wc-step-body .ticket-match-bar{padding:9px 12px;border-radius:8px;background:var(--fasrun-bg-canvas);border:1px solid var(--line)}
 & .wc-page-title{margin-bottom:14px;gap:10px;font:400 13.5px/1.5 var(--composer-font)}
 & .wc-page-title button{display:inline-flex;align-items:center;gap:6px;height:29px;padding:0 10px;font:500 12.5px/normal var(--composer-font);color:inherit;border:1px solid var(--line);background:var(--surface);border-radius:8px}
 & .wc-page-title button:hover{background:var(--fasrun-bg-hover);border-color:var(--fasrun-border-strong)}
 & .wc-page-title h1{margin:0;font-size:19px;font-weight:700;letter-spacing:-.02em}
 & .wc-columns{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:18px;align-items:start}
 & .wc-steps{display:grid;gap:12px;min-width:0;grid-template-columns:minmax(0,1fr)}
 & .wc-form[data-fasrun-form] .wc-steps .step-card{display:block;padding:0;border:1px solid var(--line);border-radius:10px;background:var(--surface)}
 & .wc-form[data-fasrun-form] .wc-steps .step-head{list-style:none;padding:11px 16px;min-height:46px;gap:7px;justify-content:flex-start;flex-wrap:nowrap;border:0}
 & .step-head::-webkit-details-marker{display:none}
 & .step-head svg{flex:none;color:var(--muted)}
 & .step-head .wc-locked,& .step-num[data-locked=true]{background:var(--tint);color:var(--muted)}
 & .step-head .wc-locked{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
 & details:not([open]) .step-head>svg{transform:rotate(-90deg)}
 & .wc-form[data-fasrun-form] .wc-steps .step-title{font-size:13.5px;line-height:normal;font-weight:700;margin:0;flex:none}
 & .wc-steps .step-hint{font-size:12px}
 & .wc-steps .step-summary{margin-left:auto;min-width:0;font-size:12px}
 & .wc-step-body{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;border-top:1px solid var(--line);padding:16px}
 & .wc-step-body>*{min-width:0}
 & .wc-step-body .field-block{display:flex;flex-direction:column;gap:5px}
 & .field-label{font-weight:600;font-size:12px}
 & .wc-step-body .field-input{border:1px solid var(--line);background:var(--surface);color:inherit;font:inherit;padding:6px 10px}
 & .wc-step-body .field-note{font-size:12px;color:var(--muted);margin:0}
 & .wc-summary{position:sticky;top:8px;min-width:0;border-radius:10px;border:1px solid var(--line);overflow:auto;max-height:calc(100dvh - 90px);background:var(--surface);box-shadow:var(--fasrun-shadow-xs);font-size:12px}
 & .wc-summary section{padding:12px 14px;color:var(--muted)}
 & .wc-summary section+section{border-top:1px solid var(--line)}
 & .wc-summary :is(p,.wc-route){margin:8px 0 0}
 & .wc-stats,& .wc-summary li{display:flex;align-items:center;justify-content:space-between;gap:8px}
 & .wc-summary ol{list-style:none;padding:0;margin:4px 0 0}
 & .wc-summary li{position:relative;height:28px;padding-left:22px;color:var(--fasrun-color-text-primary)}
 & .wc-summary li::before{content:'';position:absolute;left:0;width:12px;height:12px;border-radius:50%;border:2px solid var(--line);background:var(--surface)}
 & .wc-summary ol[data-preview=true] li:first-child::before{border-color:var(--accent);box-shadow:0 0 0 3px var(--fasrun-brand-100)}
 & .wc-summary li:not(:last-child)::after{content:'';position:absolute;height:16px;top:20px;left:5px;border-left:2px solid var(--line)}
 & small{background:var(--fasrun-brand-50);color:var(--accent);padding:2px 7px;font-size:11px;border-radius:5px}
 & .wc-summary .wc-actions{position:sticky;bottom:0;background:var(--tint)}
 & .wc-summary .wc-actions button:last-child{flex:1}
 & .wc-lock{padding:9px 18px;font-size:12px;background:var(--fasrun-brand-50);border-bottom:1px solid var(--fasrun-brand-100)}
 &.composer-edit .wc-edit-frame{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto;height:min(88dvh,calc(100dvh - 32px))}
 & .wc-form[data-fasrun-form] .wc-step-body textarea.field-input{height:82px;min-height:82px}
 & .wc-edit-label{font-size:15px}
 &.composer-edit .wc-top{min-height:56px;padding-inline:19px}
 &.composer-edit .wc-actions{padding:10px 19px}
 &.composer-edit .wc-actions button{height:29px}
 & .wc-readonly{display:grid;gap:6px;min-width:0}
 & .wc-readonly span{background:var(--tint);border-radius:7px;min-height:34px;border:1px solid var(--line);padding:7px 10px;font-size:12px;color:var(--muted)}
 &.composer-edit .wc-top .wc-crumb{color:var(--accent);background:var(--fasrun-brand-50)}

 &.composer-wizard{
   --wizard-mono:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;
   --wizard-secondary:var(--fasrun-color-text-muted);--wizard-hint:#64748b;
   -webkit-font-smoothing:antialiased
 }
 [data-theme=dark] &.composer-wizard{--wizard-secondary:var(--fasrun-color-text-secondary);--wizard-hint:var(--fasrun-color-text-muted)}
 &.composer-wizard .wc-form[data-fasrun-form] .wc-steps{
   & .step-card{box-shadow:none}
   & .step-head{font:400 13.5px/normal var(--composer-font);gap:8px}
   & .step-head:hover{background:var(--fasrun-bg-canvas);border-radius:10px}
   & .step-head svg,& .step-hint{color:var(--wizard-hint)}
   & .step-num{width:22px;height:22px;margin-right:1px;font-size:12px;color:var(--fasrun-brand-600)}
   & .step-title{line-height:16px;margin-bottom:1px}
   & .step-hint{margin-left:-3px;line-height:15px}
   & .step-summary{font:400 12px/normal var(--composer-font);max-width:48%;color:var(--wizard-secondary)}
   & .step-card:nth-child(2) .step-summary{font-family:var(--wizard-mono)}
   & .step-card .wc-step-body{font:400 13.5px/1.5 var(--composer-font);gap:13px}
   & .step-card:is(:first-child,:nth-child(3),:nth-child(4)) .seg-bar{background:var(--fasrun-bg-canvas);border:1px solid var(--line);border-radius:8px}
   & .step-card:is(:first-child,:nth-child(3),:nth-child(4)) .seg-tab{height:auto;padding:4px 10px;font:500 12px/normal var(--composer-font);border-radius:6px}
   & .step-card:is(:first-child,:nth-child(3),:nth-child(4)) .seg-tab:not(:hover,:active,.active){color:var(--wizard-secondary)}
   & .step-card:is(:first-child,:nth-child(3),:nth-child(4)) .seg-tab.active{color:var(--fasrun-brand-600);font-weight:600}
   & .ticket-match-bar{color:var(--wizard-secondary);padding:9px 11px;font:400 12px/1.5 var(--composer-font)}
   & .step-card:first-child .seg-tab:focus:not(:focus-visible){box-shadow:none;outline:none}
   & .wc-ticket-picker{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;color:var(--wizard-secondary);font-size:12px}
   & .wc-ticket-picker [role=group]{display:flex;gap:6px;flex-wrap:wrap;max-height:120px;overflow:auto}
   & .wc-ticket-picker button{background:transparent;color:inherit;padding:4px 10px;border:1px solid var(--line);border-radius:99px;font:400 11.5px/16px var(--composer-font);cursor:pointer;max-width:100%;overflow-wrap:anywhere}
   & .wc-ticket-picker [role=group]:not(:first-child) button{font:400 12px/16px var(--wizard-mono);padding:3px 8px;border-radius:6px;color:var(--fasrun-color-text-primary)}
   & .wc-ticket-picker [role=group] button:is(:enabled:hover,[aria-pressed=true]){border-color:var(--fasrun-brand-600);background:var(--fasrun-brand-50);color:var(--fasrun-brand-600);font-weight:600}
   & .wc-ticket-picker button:disabled{cursor:not-allowed;color:var(--wizard-hint)}
   & .wc-ticket-picker label{display:flex;align-items:center;gap:7px;font:400 12px/20px var(--composer-font)}
   & .wc-ticket-picker input[type=checkbox]{width:14px;height:14px;margin:3px 3px 3px 4px}
   & .wc-ticket-picker [aria-label=工单平台]{align-items:flex-start;max-height:none;overflow:visible;flex-wrap:nowrap;min-width:0;gap:10px}
   & .wc-ticket-platforms{display:flex;align-items:center;gap:6px;flex-wrap:wrap;white-space:nowrap;min-width:0}
   & .wc-ticket-platforms button{flex:none}
   & .wc-ticket-picker .wc-ticket-sync{margin-left:auto;white-space:nowrap;color:var(--fasrun-brand-600)}
   & .wc-ticket-picker label,& .wc-ticket-picker input[type=checkbox]{cursor:pointer}
   & .wc-ticket-settings{line-height:26px;margin-left:auto;text-decoration:none;color:var(--fasrun-color-accent);white-space:nowrap}
   & .wc-ticket-sync + .wc-ticket-settings{margin-left:0}
   @media(max-width:540px){
    & .wc-ticket-picker [aria-label=工单平台]{flex-wrap:wrap;row-gap:6px}
    & .wc-ticket-picker .wc-ticket-sync{order:1;margin-left:0}
    & .wc-ticket-platforms{flex:1;gap:4px}
    & .wc-ticket-picker .wc-ticket-platforms button{padding-inline:5px;font-size:11px}
    & .wc-ticket-picker .wc-ticket-settings{margin-left:auto}
   }
   & .wc-ticket-search{position:relative;display:flex;align-items:center;color:var(--wizard-hint)}
   & .wc-ticket-search>svg{position:absolute;left:10px;width:14px;height:14px;pointer-events:none}
   & .wc-ticket-search input.field-input,& .wc-source-actions :is(button,a){box-sizing:border-box;height:28px;min-height:28px}
   & .wc-ticket-search input.field-input{padding:0 10px 0 32px;width:100%;font-size:12px;border-radius:6px}
   & .wc-ticket-search span{position:absolute;right:16px;font-size:11px}
   & .wc-ticket-offline{border:1px solid var(--line);border-radius:10px;padding:16px;background:var(--fasrun-bg-canvas)}
   & .wc-ticket-offline .wc-ticket-search input.field-input{padding-right:74px;background:var(--fasrun-bg-subtle);border-color:var(--line)}
   & .wc-ticket-guide{display:flex;align-items:center;gap:20px;margin-top:14px;background:var(--fasrun-color-surface);border:1px solid var(--line);border-radius:12px;padding:20px 22px;color:var(--fasrun-color-text-primary)}
   & .wc-ticket-guide strong{font:600 14px/1.5 var(--composer-font)}
   & .wc-ticket-guide p{font:400 13px/1.5 var(--composer-font);margin:5px 0 14px;color:var(--wizard-hint)}
   & .wc-ticket-mark{position:relative;flex:none;width:60px;height:60px;border-radius:50%;display:grid;place-items:center;border:1.5px dashed color-mix(in srgb,var(--fasrun-color-accent) 35%,transparent);background:color-mix(in srgb,var(--fasrun-color-accent) 5%,transparent)}
   & .wc-ticket-mark svg:last-child{position:absolute;width:70px;left:-4px;top:-5px;color:#68abff;overflow:visible}
   @media(max-width:540px){& .wc-ticket-mark{display:none}& .wc-ticket-guide{padding:12px}}
   & .wc-ticket-picker [aria-label=已关联工单]{max-height:none}
   & .wc-excerpt{white-space:pre-wrap;overflow-wrap:anywhere;flex-basis:100%;line-height:1.65}
   & .wc-source-empty{display:flex;align-items:center;gap:18px;padding:12px 18px;border:1px solid var(--line);border-radius:8px;background:var(--fasrun-bg-canvas);font:400 12px/1.5 var(--composer-font)}
   & .wc-source-art{flex:none;color:#639bf4}
   & .wc-source-empty strong{font-size:13px;font-weight:600}
   & .wc-source-empty p{margin:2px 0 7px;color:var(--wizard-hint);font-size:11px}
   & .wc-source-actions{display:flex;flex-wrap:wrap;gap:8px}
   & .wc-source-actions :is(button,a){text-decoration:none;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:5px;background:var(--fasrun-color-surface);font:500 11px/1.4 var(--composer-font);color:var(--wizard-secondary);border:1px solid var(--line);box-shadow:0 1px 2px #0f172a12;border-radius:6px;padding:4px 8px}
   & .wc-source-actions svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
   & .wc-source-actions .wc-source-primary{color:white;background:var(--fasrun-brand-600);border-color:transparent}
   & .wc-source-actions :is(button,a):hover{border-color:var(--fasrun-color-accent);filter:brightness(.95)}
   & .wc-source-actions kbd{border:1px solid #ffffff65;background:#ffffff20;border-radius:4px;padding:0 4px;font:inherit}
   @media(max-width:540px){& .wc-source-art{display:none}}
   & .wc-chat-info{display:flex;align-items:center;gap:7px;padding:10px 12px;border-radius:8px;font-size:12px;color:var(--fasrun-color-warning);background:color-mix(in srgb,var(--fasrun-color-warning-bg) 37%,transparent)}
   & .wc-chat-info svg{flex:none}
   & .wc-rule-info small{margin-left:auto;font-size:11px;color:var(--wizard-hint)}
   & .wc-rule-info span{min-width:0;overflow-wrap:anywhere}
   & .wc-rule-field{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}
   & .wc-rule-field button.fr-select[role=combobox]{height:33px;padding:7px 1px 7px 14px;font:400 13px/normal var(--composer-font);border-radius:8px;color:inherit}
   & .wc-rule-field button.fr-select:not(:hover,:focus){border-color:var(--line)}
   & .wc-rule-field button.fr-select:disabled{background:var(--fasrun-bg-canvas);color:var(--wizard-secondary);opacity:1}
   & .wc-rule-info{display:flex;align-items:center;gap:14px;row-gap:4px;flex-wrap:wrap;background:var(--fasrun-bg-canvas);border:1px solid var(--line);padding:9px 11px;border-radius:8px;color:var(--wizard-secondary);font-size:12px}
   & .wc-rule-info strong{font-family:var(--wizard-mono)}
   & .wc-repo-fields{gap:10px}
   & .wc-gates{display:flex;align-items:center;flex-wrap:wrap;gap:5px;color:var(--wizard-hint);font-size:11.5px}
   & .wc-gates .wc-route-gates{margin:0;gap:5px}
   & .wc-gates .wc-route-gates span{font-size:11px;color:var(--fasrun-brand-600);background:var(--fasrun-brand-50);border-color:var(--fasrun-brand-100)}
   & .wc-repo-fields .field-block{min-width:0;gap:6px}
   & .wc-repo-fields .field-label{font-size:12px;color:var(--fasrun-color-text-primary)}
   & .wc-repo-fields button.fr-select[role=combobox]{height:33px;min-height:0;padding:7px 1px 7px 14px;font:400 13px/normal var(--wizard-mono);color:inherit;border-radius:8px}
   & .wc-repo-fields button.fr-select[role=combobox]:not(:hover,:focus){border-color:var(--line)}
   & .wc-repo-fields button.fr-select svg{color:inherit}
   & .wc-branch{display:flex;align-items:center;justify-content:space-between;gap:8px;border:1px solid var(--line);background:var(--tint);color:var(--wizard-secondary);border-radius:8px;padding:7px 10px;font:400 12.5px/1.5 var(--wizard-mono);cursor:not-allowed}
   & .wc-branch output{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
   & .wc-branch svg{flex:none;color:var(--wizard-hint)}
   @media(min-width:721px){& .step-card .wc-step-body{padding-top:17px}}
 }

 &.composer-edit .wc-gates{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px}
 &.composer-edit .wc-top button{margin-left:auto}
 &.composer-edit .wc-scroll{min-width:0;overflow:auto;background:var(--fasrun-bg-canvas);padding:16px 19px;overscroll-behavior:contain}
 &.composer-edit .wc-columns{grid-template-columns:minmax(0,1fr) 296px;gap:16px}
 &.composer-edit .wc-summary{max-height:calc(88dvh - 190px);top:0}
 @media(max-width:1024px){
   & .wc-columns,&.composer-edit .wc-columns{grid-template-columns:minmax(0,1fr)}
   & .wc-summary,&.composer-edit .wc-summary{max-height:none;position:static}
 }
 @media(max-width:720px){
   & .step-hint,& .step-head .wc-locked{display:none}
 & .wc-step-body>.wc-stats{flex-wrap:wrap;gap:4px;font-size:12px}
   & .wc-form[data-fasrun-form] .wc-steps .step-head{padding:10px}
   & .wc-step-body,&.composer-edit .wc-scroll{padding:12px}
   & .wc-form[data-fasrun-form] .wc-steps .step-title{white-space:normal}
   & .wc-top{padding:6px 10px}
 & .wc-top .wc-edit-label,& .wc-top code:first-of-type,& .wc-top .wc-edit-label~.wc-crumb{flex:none}
 & .wc-top code:last-of-type{display:none}
 & .wc-form[data-fasrun-form] .wc-steps .step-title{flex:none}
 & .wc-steps .step-head .step-summary{flex:1}

   & .wc-quick-inner .wc-actions label{width:100%}
 }
}
`;
