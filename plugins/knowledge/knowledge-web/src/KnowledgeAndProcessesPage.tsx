import knowledgeCss from './Knowledge.module.css';
import {
  Button,
  Textarea,
  ListPageHeader,
  Select,
  PageCreateAction,
  WorkDetailLink,
  WorkNavigation,
  Workflow,
  Plus,
  ChevronDown,
} from '@fasrun/ui';
import { createContext, useContext, useState, useEffect, useRef } from 'react';
import type { KnowledgeChangeProposalRecord as Proposal } from '@fasrun/plugin-knowledge-common';
import type { KnowledgeWebActions, KnowledgeWebStateSnapshot, ProcessTemplateView as Flow } from './types.js';
import { Constraints, Guidelines, Templates } from './KnowledgePanels.js';
import { WorkflowMatchSimulator } from './WorkflowMatchSimulator.js';
import { Chain, FlowDetail, FlowEditor, Processes, processGroups } from './Processes.js';
import { Find, Sheet, Source } from './KnowledgeControls.js';
const KnowledgeDocumentId = createContext<string | null>(null);
export const KnowledgeSection = createContext<'workflow' | 'library' | undefined>(undefined);
export function KnowledgeRouteProvider({
  section,
  documentId,
  children,
}: {
  section: 'workflow' | 'library' | undefined;
  documentId: string | null;
  children: React.ReactNode;
}) {
  return (
    <KnowledgeSection.Provider value={section}>
      <KnowledgeDocumentId.Provider value={documentId}>{children}</KnowledgeDocumentId.Provider>
    </KnowledgeSection.Provider>
  );
}
export interface KnowledgeAndProcessesPageProps {
  readonly teamFilter?: React.ReactNode;
  readonly onOpenWork?: (workId: string) => void;
  readonly state: KnowledgeWebStateSnapshot;
  readonly actions: KnowledgeWebActions;
  readonly canEditShared?: boolean;
  readonly currentTeamId?: string | null;
  readonly teamNames?: ReadonlyMap<string, string>;
  readonly canEditKnowledge?: boolean;
  readonly teamName?: string;
  readonly onOpenRepo?: (repo: string) => void;
  readonly loadWorkKey?: (id: string, signal: AbortSignal) => Promise<string | undefined>;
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
type LoadKey = KnowledgeAndProcessesPageProps['loadWorkKey'];
function WorkOrigin({ id, load }: { id: string; load: LoadKey }) {
  const [key, setKey] = useState(/^WRK-\d+$/.test(id) ? id : undefined);
  useEffect(() => {
    if (!load || key) return;
    const ctrl = new AbortController();
    void load(id, ctrl.signal)
      .then((value) => {
        if (!ctrl.signal.aborted) setKey(value);
      })
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [load, key, id]);
  return key ? <WorkDetailLink workId={key}>{key} ↗</WorkDetailLink> : <span>暂无可见工作编号</span>;
}
const fields = new Map(
  Object.entries({
    name: '工作流名称',
    applicableWorkTypes: '工单类型',
    maxReplans: '最大重规划次数',
    gateTimeoutHours: '关卡时限（小时）',
    specFirst: '规格优先',
    steps: '前段步骤',
    stepExecutors: '阶段分工',
    conditions: '匹配条件',
    specLevels: '规格层级',
    description: '工作流说明',
  }),
);
function ProposalDiff({ item, flows }: { item: Proposal; flows: Flow[] }) {
  const patch = item.proposedPayload;
  if (item.targetKind === 'fasfile') {
    const text = typeof patch['fasfilePatch'] === 'string' ? patch['fasfilePatch'] : JSON.stringify(patch, null, 2);
    return (
      <>
        <strong>建议增量 · {item.targetRef}</strong>
        <pre className="proposal-patch">
          {text.split(/\r?\n/).map((line, i) => (
            <span className={line.startsWith('-') || line.startsWith('@@') ? '' : 'diff-after'} key={i}>
              {line}
              {'\n'}
            </span>
          ))}
        </pre>
        <div className="info-banner">采纳仅生成待审 PR 草案，不直接改写主分支。</div>
      </>
    );
  }
  const base = flows.find((f) => f.templateKey === item.targetRef);
  const before: Record<string, unknown> = { ...base?.frontPhaseDefinition, ...base };
  const format = (v: unknown) => (v === undefined ? '未设置' : typeof v === 'string' ? v : JSON.stringify(v, null, 2));
  function row(k: string, prev: unknown, next: unknown, path = '') {
    return (
      <div className="proposal-field" key={path + k}>
        <strong>{fields.get(k) ?? k}</strong>
        <div className="proposal-values">
          <div className="diff-before">
            原值<pre>{format(prev)}</pre>
          </div>
          <span>→</span>
          <div className="diff-after">
            拟改<pre>{format(next)}</pre>
          </div>
        </div>
      </div>
    );
  }
  return (
    <>
      <strong>工作流 · {base?.name ?? item.targetRef}</strong>
      {Object.entries(patch).map(([k, v]) =>
        k === 'frontPhaseDefinition' && v && typeof v === 'object' && !Array.isArray(v)
          ? Object.entries(v as Record<string, unknown>).map(([prop, value]) =>
              row(prop, base?.frontPhaseDefinition?.[prop], value, 'front.'),
            )
          : row(k, Object.hasOwn(before, k) ? before[k] : undefined, v),
      )}
      <small className="wf-sub">人工确认后生成新版本，不影响正在运行的工作。</small>
    </>
  );
}
function Proposals({
  flows,
  loadWorkKey,
  items,
  review,
  expanded,
  toggle,
}: {
  items: readonly Proposal[];
  flows: Flow[];
  loadWorkKey: LoadKey;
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
        <Button
          variant="rimless"
          embedded
          className="btn btn-ghost btn-xs"
          aria-expanded={expanded}
          onClick={(e) => {
            e.stopPropagation();
            toggle();
          }}
        >
          {expanded ? '收起' : '展开'}
          <ChevronDown size={12} />
        </Button>
      </div>
      {expanded && (
        <div className="proposal-strip-body">
          {pending.map((p) => (
            <div className="proposal-row" key={p.id}>
              <div className="proposal-left">
                <Button variant="rimless" embedded className="proposal-title" onClick={() => open({ item: p })}>
                  {p.title}
                </Button>
                <div className="proposal-meta">
                  {p.targetRef} · {p.workId?.startsWith('WRK-') ? p.workId : '复盘'} · {p.createdAt.slice(0, 10)} ·
                  提出人 {p.createdBy}
                </div>
              </div>
              <div className="proposal-actions">
                {review ? (
                  <>
                    <Button
                      variant="rimless"
                      embedded
                      className="btn btn-ghost btn-xs"
                      onClick={() => open({ item: p, decision: 'reject' })}
                    >
                      驳回
                    </Button>
                    <Button
                      variant="primary"
                      embedded
                      className="btn btn-primary btn-xs"
                      onClick={() => open({ item: p, decision: 'approve' })}
                    >
                      确认
                    </Button>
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
                <Button
                  variant="rimless"
                  embedded
                  key={p.id}
                  className="proposal-history"
                  onClick={() => open({ item: p })}
                >
                  <span>{p.title}</span>
                  <span className="pill pill-neutral">
                    {p.status === 'rejected'
                      ? '已驳回'
                      : p.appliedResult?.['appliedKind'] === 'fasfile_pending_pr_draft'
                        ? '待提交 PR 草案'
                        : '已确认'}
                  </span>
                </Button>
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
          disabled={decision === 'reject' && note.trim().length < 6}
          {...(decision && review
            ? {
                submit: decision === 'approve' ? (fasfile ? '确认生成 PR 草案' : '确认采纳并生成新版本') : '确认驳回',
                save: async () => {
                  if (decision === 'reject' && note.trim().length < 6) throw Error('驳回意见至少 6 字');
                  await review(item.id, decision, note.trim());
                },
              }
            : {})}
        >
          <strong>{item.title}</strong>
          {item.status === 'proposed' && <span className="pill pill-orange">Agent 建议 · 需人工确认</span>}
          <span>
            来源工作 · {item.workId ? <WorkOrigin key={item.workId} id={item.workId} load={loadWorkKey} /> : '复盘汇总'}
          </span>
          <div className="info-strip">复盘依据 · {item.rationale}</div>
          {item.status === 'proposed' && <ProposalDiff item={item} flows={flows} />}
          <details>
            <summary>原始 JSON</summary>
            <Source title={item.targetRef} value={JSON.stringify(item.proposedPayload, null, 2)} />
            {item.appliedResult && <Source title="处理结果" value={JSON.stringify(item.appliedResult, null, 2)} />}
          </details>
          {decision && (
            <label className="form-field">
              评审意见{decision === 'reject' && '（必填，至少 6 字）'}
              <Textarea
                embedded
                className="textarea field-input"
                maxLength={1000}
                required={decision === 'reject'}
                value={note}
                onChange={(e) => set(e.target.value)}
              />
            </label>
          )}
        </Sheet>
      )}
    </section>
  );
}

export function KnowledgeAndProcessesPage({
  teamFilter,
  state,
  actions,
  canEditKnowledge = false,
  canEditShared = canEditKnowledge,
  currentTeamId,
  teamNames,
  teamName,
  onOpenWork,
  onOpenRepo,
  loadWorkKey,
}: KnowledgeAndProcessesPageProps) {
  const section = useContext(KnowledgeSection);
  const documentId = useContext(KnowledgeDocumentId);
  const [active, tab] = useState(section === 'library' ? 'guidelines' : 'processes'),
    [expanded, toggle] = useState(false);
  useEffect(() => {
    tab(section === 'library' ? 'guidelines' : 'processes');
  }, [section, documentId]);
  const [queries, setQueries] = useState<Record<string, string>>({});
  const [sort, order] = useState('usage');
  const [processFilter, setProcessFilter] = useState('all');
  const [creatingChapter, createChapter] = useState(false);
  const [creatingRule, createRule] = useState(false);
  const [drawer, open] = useState<{ mode: 'edit' | 'detail' | 'clone'; flow?: Flow }>();
  const [simulating, simulate] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function focus(e: KeyboardEvent) {
      if (
        e.key === '/' &&
        !e.defaultPrevented &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.isComposing &&
        !(
          e.target instanceof Element &&
          e.target.closest(
            'input,textarea,select,[contenteditable]:not([contenteditable=false]),[role=combobox],[role=textbox]',
          )
        ) &&
        !document.querySelector('[aria-modal=true]')
      ) {
        const input = root.current?.querySelector<HTMLInputElement>('.fr-list-options input[type=search]');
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
  const latest = flows.map((rows) => rows[0]!);
  const repos = state.repoSettings.map((r) => r.repo),
    proposals = state.changeProposals ?? [],
    pending = proposals.filter((p) => p.status === 'proposed').length;
  const write = canEditKnowledge && canEditShared ? actions : {};
  const guidelineSave = canEditKnowledge && (canEditShared || currentTeamId) ? actions.saveGuideline : undefined;
  const groups = processGroups(flows, queries['processes'] ?? '');
  const group = groups.find((item) => item.id === processFilter) ?? groups[0]!;
  const create = {
    processes: write.saveProcess && { label: '新建工作流', onClick: () => open({ mode: 'edit' }) },
    guidelines: guidelineSave && { label: '新建规范', onClick: () => createRule(true) },
    spec_templates: write.saveTemplate && { label: '新增定制章节', onClick: () => createChapter(true) },
  }[active];
  const close = () => open(undefined);
  const edit = write.saveProcess ? (flow: Flow) => open({ mode: 'edit', flow }) : undefined;
  const tabs = [
    {
      id: 'processes',
      name: section === 'workflow' ? '全部工作流' : '工作流',
      count: flows.length,
      placeholder: '搜索工作流名称、适用条件或步骤...',
      panel: (
        <Processes
          q={queries['processes'] ?? ''}
          sort={sort}
          clone={edit ? (flow) => open({ mode: 'clone', flow }) : undefined}
          group={group}
          hasFlows={flows.length > 0}
          edit={edit}
          detail={(flow) => open({ mode: 'detail', flow })}
        />
      ),
    },
    {
      id: 'fasfile',
      name: '项目约束',
      count: repos.length,
      placeholder: '搜索仓库',
      panel: (
        <Constraints
          q={queries['fasfile'] ?? ''}
          onOpenRepo={onOpenRepo}
          teamName={teamName ?? state.orgName}
          repos={repos}
          files={state.fasfiles}
        />
      ),
    },
    {
      id: 'guidelines',
      name: '组织规范',
      count: state.guidelines.length,
      placeholder: '搜索组织规范名称或条款…',
      panel: (
        <Guidelines
          key={documentId}
          documentId={documentId}
          q={queries['guidelines'] ?? ''}
          creating={creatingRule}
          onClose={() => createRule(false)}
          teams={state.repoSettings}
          items={state.guidelines}
          save={guidelineSave}
          canEditShared={canEditShared}
          currentTeamId={currentTeamId ?? null}
          teamNames={teamNames}
        />
      ),
    },
    {
      id: 'spec_templates',
      name: '规格模板',
      count: new Set(state.specTemplates.map((t) => t.layer)).size,
      panel: (
        <Templates
          items={state.specTemplates}
          save={write.saveTemplate}
          creating={creatingChapter}
          onClose={() => createChapter(false)}
        />
      ),
    },
  ].filter((t) => !section || (section === 'workflow') === (t.id === 'processes'));
  const current = tabs.find((t) => t.id === active) ?? tabs[0]!;
  return (
    <div
      className={['knowledge-page fr-list-page k-list', knowledgeCss['page']].join(' ')}
      data-testid="page-knowledge-processes"
      ref={root}
    >
      <ListPageHeader
        caption={
          <div className="page-header-left">
            <span className="page-icon-badge">
              <Workflow size={19} />
            </span>
            <div>
              <h1 className="page-title">{section === 'library' ? '知识库' : section ? '工作流' : '知识与工作流'}</h1>
              <p className="page-subtitle">
                {section === 'library' ? '查看项目约束、组织规范与规格模板' : '管理流程、适用条件和执行步骤'}
              </p>
            </div>
          </div>
        }
        tabs={
          <div
            className="page-tabs-nav"
            role="tablist"
            aria-label={section === 'library' ? '知识库' : section ? '工作流' : '知识与工作流'}
          >
            {tabs.map(({ id, name, count }, i) => (
              <Button
                variant="rimless"
                embedded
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
                <span>{count}</span>
              </Button>
            ))}
          </div>
        }
        actions={
          section !== 'library' && (
            <>
              <Button
                variant="rimless"
                embedded
                className="btn btn-secondary simulate-route"
                onClick={() => simulate(true)}
              >
                路由试运行
              </Button>
              <Button
                variant="rimless"
                embedded
                className="btn btn-secondary proposal-trigger"
                data-pending={pending > 0}
                aria-expanded={expanded}
                onClick={() => toggle(!expanded)}
              >
                <ProposalIcon />
                变更提案 {pending} 条
              </Button>
            </>
          )
        }
        create={
          create && (
            <>
              <PageCreateAction {...create} />
              <Button
                variant="rimless"
                embedded
                className={'btn btn-primary' + (active === 'spec_templates' ? ' chapter-add' : '')}
                onClick={create.onClick}
              >
                <Plus size={15} />
                {create.label}
              </Button>
            </>
          )
        }
        total={<>共 {active === 'processes' ? group.rows.length : current.count} 项</>}
      >
        {teamFilter}
        {active === 'processes' && (
          <>
            <span className="fr-list-sort">
              排序
              <Select className="select toolbar-select" aria-label="排序方式" value={sort} onValueChange={order}>
                <option value="usage">按近 30 天使用</option>
                <option value="name">按名称</option>
                <option value="new">按最近更新</option>
              </Select>
            </span>
            <span className="fr-list-sort">
              筛选
              <Select
                className="process-filter"
                aria-label="工作流筛选"
                value={group.id}
                onValueChange={setProcessFilter}
              >
                {groups.map(({ id, label, rows, unknown }) => (
                  <option key={id} value={id}>
                    {label} {unknown ? '—' : rows.length}
                  </option>
                ))}
              </Select>
            </span>
          </>
        )}
        {current.placeholder ? (
          <Find
            placeholder={current.placeholder}
            value={queries[active] ?? ''}
            change={(value) => setQueries((old) => ({ ...old, [active]: value }))}
          />
        ) : (
          <span className="wf-sub">新规格 PR 使用此章节结构，可新增定制章节，默认章节不可修改或删除。</span>
        )}
      </ListPageHeader>
      {!canEditShared && (
        <p role="note" className="wf-sub">
          {section === 'workflow'
            ? '工作流'
            : section === 'library'
              ? '组织规范和规格模板'
              : '组织共享的工作流、规格模板与规范'}
          只读，需组织级知识编辑权限。
        </p>
      )}

      {simulating && (
        <WorkflowMatchSimulator
          flows={latest}
          close={() => simulate(false)}
          chain={(flow) => <Chain flow={flow} mini />}
        />
      )}
      {section !== 'library' && (
        <WorkNavigation.Provider value={onOpenWork}>
          <Proposals
            flows={latest}
            loadWorkKey={loadWorkKey}
            items={proposals}
            expanded={expanded}
            toggle={() => toggle(!expanded)}
            review={write.reviewProposal}
          />
        </WorkNavigation.Provider>
      )}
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
      {(drawer?.mode === 'edit' || drawer?.mode === 'clone') && write.saveProcess && (
        <FlowEditor
          teamName={teamName ?? state.orgName}
          flow={drawer.flow}
          back={drawer.mode === 'edit' && drawer.flow ? () => open({ mode: 'detail', flow: drawer.flow! }) : undefined}
          flows={latest}
          clone={drawer.mode === 'clone'}
          editSteps={write.editSteps}
          save={write.saveProcess}
          close={close}
        />
      )}
    </div>
  );
}
