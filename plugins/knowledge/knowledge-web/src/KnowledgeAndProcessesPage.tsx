import { useState, useEffect, useRef } from 'react';
import { Workflow, Plus, ChevronDown } from '@fasrun/ui';
import type { KnowledgeChangeProposalRecord as Proposal } from '@fasrun/plugin-knowledge-common';
import type { KnowledgeWebActions, KnowledgeWebStateSnapshot, ProcessTemplateView as Flow } from './types.js';
import { knowledgeStyles } from './knowledge-styles.js';
import { Constraints, Guidelines, Templates } from './KnowledgePanels.js';
import { FlowDetail, FlowEditor, Processes, total } from './Processes.js';
import { Sheet, Source } from './KnowledgeControls.js';
export interface KnowledgeAndProcessesPageProps {
  readonly state: KnowledgeWebStateSnapshot;
  readonly actions: KnowledgeWebActions;
  readonly canEditKnowledge?: boolean;
  readonly teamName?: string;
}
function ProposalIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3l1.9 5.8L20 10.7l-5 3.6L16.9 20 12 16.4 7.1 20 9 14.3l-5-3.6 6.1-1.9L12 3z" />
    </svg>
  );
}
function Proposals({
  items,
  review,
  expanded,
  toggle,
}: {
  items: readonly Proposal[];
  review: KnowledgeWebActions['reviewProposal'];
  expanded: boolean;
  toggle: () => void;
}) {
  const [selected, open] = useState<{ item: Proposal; decision?: 'approve' | 'reject' }>(),
    [note, set] = useState('');
  const pending = items.filter((p) => p.status === 'proposed');
  const history = items.filter((p) => p.status !== 'proposed');
  if (!pending.length && !expanded) return null;
  const item = selected?.item,
    decision = selected?.decision,
    fasfile = item?.targetKind === 'fasfile';
  function close() {
    open(undefined);
    set('');
  }
  return (
    <section className="proposal-strip">
      <div className="proposal-strip-head" onClick={toggle}>
        <span className="proposal-strip-title">
          <ProposalIcon />
          <span>知识变更提案 {pending.length} 条</span>
          <span className="proposal-strip-note">来自复盘 · 工作流的提案在这里确认；Fasfile 的提案以 PR 提交</span>
        </span>
        <button
          className="btn btn-ghost btn-xs"
          aria-expanded={expanded}
          onClick={(e) => {
            e.stopPropagation();
            toggle();
          }}
        >
          {expanded ? '收起' : '展开'}
          <ChevronDown size={12} />
        </button>
      </div>
      {expanded && (
        <div className="proposal-strip-body">
          {pending.map((p) => (
            <div className="proposal-row" key={p.id}>
              <div className="proposal-left">
                <button className="proposal-title" onClick={() => open({ item: p })}>
                  {p.title}
                </button>
                <div className="proposal-meta">
                  {p.targetRef} · {p.workId ?? '复盘'} · {p.createdAt.slice(0, 10)} · 提出人 {p.createdBy}
                </div>
              </div>
              <div className="proposal-actions">
                {review ? (
                  <>
                    <button className="btn btn-ghost btn-xs" onClick={() => open({ item: p, decision: 'reject' })}>
                      驳回
                    </button>
                    <button className="btn btn-primary btn-xs" onClick={() => open({ item: p, decision: 'approve' })}>
                      确认
                    </button>
                  </>
                ) : (
                  <span className="pill pill-blue">待确认</span>
                )}
              </div>
            </div>
          ))}
          {!items.length && <div className="wf-sub">暂无知识变更提案</div>}
          {history.length > 0 && (
            <details open={!pending.length}>
              <summary>已处理 {history.length} 条</summary>
              {history.map((p) => (
                <button key={p.id} className="proposal-history" onClick={() => open({ item: p })}>
                  <span>{p.title}</span>
                  <span className="pill pill-neutral">
                    {p.status === 'rejected'
                      ? '已驳回'
                      : p.appliedResult?.['appliedKind'] === 'fasfile_pending_pr_draft'
                        ? '待提交 PR 草案'
                        : '已确认'}
                  </span>
                </button>
              ))}
            </details>
          )}
        </div>
      )}
      {item && (
        <Sheet
          small
          title={
            !decision
              ? '变更提案'
              : decision === 'reject'
                ? '驳回提案'
                : fasfile
                  ? '确认生成 PR 草案'
                  : '确认生成工作流新版本'
          }
          close={close}
          {...(decision && review
            ? { submit: decision === 'approve' ? '确认采纳' : '确认驳回', save: () => review(item.id, decision, note) }
            : {})}
        >
          <strong>{item.title}</strong>
          <span>{item.rationale}</span>
          <Source title={item.targetRef} value={JSON.stringify(item.appliedResult ?? item.proposedPayload, null, 2)} />
          {decision && (
            <label className="form-field">
              评审意见
              <textarea className="textarea field-input" value={note} onChange={(e) => set(e.target.value)} />
            </label>
          )}
        </Sheet>
      )}
    </section>
  );
}

export function KnowledgeAndProcessesPage({
  state,
  actions,
  canEditKnowledge = false,
  teamName,
}: KnowledgeAndProcessesPageProps) {
  const [active, tab] = useState('processes'),
    [expanded, toggle] = useState(false);
  const [creatingRule, createRule] = useState(false);
  const [drawer, open] = useState<{ mode: 'edit' | 'detail'; flow?: Flow }>();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function focus(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) {
        const input = root.current?.querySelector<HTMLInputElement>('[role=tabpanel]:not([hidden]) input[type=search]');
        if (input) {
          e.preventDefault();
          e.stopPropagation();
          input.focus();
        }
      }
    }
    window.addEventListener('keydown', focus, true);
    return () => window.removeEventListener('keydown', focus, true);
  }, []);
  const versions = Map.groupBy(state.processTemplates, (f) => f.templateKey);
  const flows = Array.from(versions.values(), (rows) => rows.sort((a, b) => b.templateVersion - a.templateVersion));
  const repos = state.repoSettings.map((r) => r.repo),
    proposals = state.changeProposals ?? [],
    pending = proposals.filter((p) => p.status === 'proposed').length;
  const write = canEditKnowledge ? actions : {};
  const close = () => open(undefined);
  const edit = write.saveProcess ? (flow: Flow) => open({ mode: 'edit', flow }) : undefined;
  const tabs = [
    {
      id: 'processes',
      name: '工作流',
      count: flows.length,
      panel: <Processes flows={flows} edit={edit} detail={(flow) => open({ mode: 'detail', flow })} />,
    },
    {
      id: 'fasfile',
      name: '项目约束',
      count: repos.length,
      panel: <Constraints teamName={teamName ?? state.orgName} repos={repos} files={state.fasfiles} />,
    },
    {
      id: 'guidelines',
      name: '组织规范',
      count: state.guidelines.length,
      panel: (
        <Guidelines
          creating={creatingRule}
          onClose={() => createRule(false)}
          items={state.guidelines}
          save={write.saveGuideline}
        />
      ),
    },
    {
      id: 'spec_templates',
      name: '规格模板',
      count: new Set(state.specTemplates.map((t) => t.layer)).size,
      panel: <Templates items={state.specTemplates} save={write.saveTemplate} />,
    },
  ];
  return (
    <div
      className={'knowledge-page' + (active === 'spec_templates' ? '' : ' k-list')}
      data-testid="page-knowledge-processes"
      ref={root}
    >
      <style>{knowledgeStyles}</style>
      <div className="page-head-block">
        <header className="page-header">
          <div className="page-header-left">
            <span className="page-icon-badge">
              <Workflow size={19} />
            </span>
            <div>
              <h1 className="page-title">知识与工作流</h1>
              <p className="page-subtitle">
                工作流决定工作怎么走；项目约束与组织规范给 agent 作为上下文；规格模板决定规格的章节
              </p>
            </div>
          </div>
          <div className="page-header-right" data-fasrun-page-actions="">
            <button
              className="btn btn-secondary proposal-trigger"
              data-pending={pending > 0}
              aria-expanded={expanded}
              onClick={() => toggle(!expanded)}
            >
              <ProposalIcon />
              变更提案 {pending} 条
            </button>
            {active === 'guidelines'
              ? write.saveGuideline && (
                  <button className="btn btn-primary" onClick={() => createRule(true)}>
                    <Plus size={15} />
                    新建规范
                  </button>
                )
              : write.saveProcess && (
                  <button className="btn btn-primary" onClick={() => open({ mode: 'edit' })}>
                    <Plus size={15} />
                    新建工作流
                  </button>
                )}
          </div>
        </header>
        <div className="page-tabs-bar">
          <div className="page-tabs-nav" role="tablist" aria-label="知识与工作流">
            {tabs.map(({ id, name, count }, i) => (
              <button
                key={id}
                className={'page-tab-btn' + (active === id ? ' active' : '')}
                role="tab"
                id={'tab-' + id}
                aria-controls={'panel-' + id}
                aria-selected={active === id}
                tabIndex={active === id ? 0 : -1}
                onClick={() => tab(id)}
                onKeyDown={(e) => {
                  const j = (
                    { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 } as Record<string, number>
                  )[e.key];
                  if (j === undefined) return;
                  e.preventDefault();
                  const next = tabs[(j + tabs.length) % tabs.length]!.id;
                  tab(next);
                  document.getElementById('tab-' + next)?.focus();
                }}
              >
                {name}
                <span className="page-tab-count">{count}</span>
              </button>
            ))}
          </div>
          <div className="page-tabs-meta">
            <span>
              {teamName ?? state.orgName} · {repos.length} 个仓库（
              {state.fasfiles.filter((f) => f.rawYaml.trim()).length} 已声明 Fasfile）
            </span>
            <span className="meta-divider" />近 30 天工作流使用{' '}
            <b>{total(state.processTemplates, 'usage30d') ?? '—'}</b> 次
          </div>
        </div>
      </div>
      <Proposals items={proposals} expanded={expanded} toggle={() => toggle(!expanded)} review={write.reviewProposal} />
      {tabs.map(({ id, panel }) => (
        <div role="tabpanel" key={id} aria-labelledby={'tab-' + id} id={'panel-' + id} hidden={active !== id}>
          {panel}
        </div>
      ))}
      {drawer?.flow && drawer.mode === 'detail' && (
        <FlowDetail
          teamName={teamName ?? state.orgName}
          versions={versions.get(drawer.flow.templateKey) ?? [drawer.flow]}
          close={close}
          edit={edit ? () => edit(drawer.flow!) : undefined}
        />
      )}
      {drawer?.mode === 'edit' && write.saveProcess && (
        <FlowEditor
          teamName={teamName ?? state.orgName}
          flow={drawer.flow}
          back={drawer.flow ? () => open({ mode: 'detail', flow: drawer.flow! }) : undefined}
          keys={[...versions.keys()]}
          editSteps={write.editSteps}
          save={write.saveProcess}
          close={close}
        />
      )}
    </div>
  );
}
