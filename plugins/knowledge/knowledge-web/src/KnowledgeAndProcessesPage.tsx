// B9 · Knowledge & Processes (R-knowledge-001, TC-UI-005)
import { useState } from 'react';
import { Search, X } from '@fasrun/ui';
import type { KnowledgeWebActions, KnowledgeWebStateSnapshot, ProcessTemplateView } from './types.js';
import { knowledgeStyles } from './knowledge-styles.js';
import { Constraints, Guidelines, Templates } from './KnowledgePanels.js';

export interface KnowledgeAndProcessesPageProps {
  readonly state: KnowledgeWebStateSnapshot;
  readonly actions: KnowledgeWebActions;
  readonly canEditKnowledge?: boolean;
}

const workLabels = { feature: '新功能', bug: '缺陷修复', maintenance: '维护', exploration: '技术调研' };
function workTypes(flow: ProcessTemplateView) {
  return flow.applicableWorkTypes.map((key) => workLabels[key]).join('、');
}

function Processes({ flows, query }: { flows: readonly ProcessTemplateView[]; query: string }) {
  const [selected, setSelected] = useState('');
  const term = query.trim().toLowerCase();
  const matches = flows.filter((f) =>
    [f.name, f.description, f.templateKey, workTypes(f), ...f.applicableWorkTypes]
      .join(' ')
      .toLowerCase()
      .includes(term),
  );
  const current = matches.find((f) => f.id === selected) ?? matches[0];
  return (
    <section className="master-detail-card" data-testid="knowledge-processes-panel">
      <div className="md-left">
        <div className="md-left-head">
          <h2>处理流程</h2>
          <span className="subtle">共 {matches.length} 项</span>
        </div>
        <div className="md-list">
          {matches.map((flow) => (
            <button
              key={flow.id}
              className={'flow-item' + (flow === current ? ' active' : '')}
              aria-pressed={flow === current}
              onClick={() => setSelected(flow.id)}
            >
              <span className="fi-top">
                <span className="fi-name">
                  {flow.name}
                  <span className="fi-ver">v{flow.templateVersion}</span>
                </span>
              </span>
              <span className="cond-line">
                <span className="cond-tag cond-all">适用类型</span>
                {workTypes(flow) || '未设置'}
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="md-right">
        {current ? (
          <>
            <div className="fd-title-group">
              <h3 className="fd-h2">{current.name}</h3>
              <span className="pill pill-brand mono">v{current.templateVersion} · 当前</span>
              <span className="pill pill-sys">{current.isBuiltinDefault ? '默认内置' : '组织自定义'}</span>
            </div>
            {current.description && <p className="info-strip">{current.description}</p>}
            <div>
              <h4 className="sec-label">默认参数</h4>
              <div className="param-grid-2x2">
                <div className="param-card">
                  <span className="pc-k">关卡时限</span>
                  <strong className="pc-v">{current.gateTimeoutHours} 小时</strong>
                </div>
                <div className="param-card">
                  <span className="pc-k">重新规划上限</span>
                  <strong className="pc-v">{current.maxReplans} 次</strong>
                </div>
                <div className="param-card">
                  <span className="pc-k">适用工作类型</span>
                  <strong className="pc-v">{workTypes(current) || '未设置'}</strong>
                </div>
                <div className="param-card">
                  <span className="pc-k">流程标识</span>
                  <strong className="pc-v mono">{current.templateKey}</strong>
                </div>
              </div>
            </div>
          </>
        ) : (
          <p role="status">{flows.length ? '没有匹配的流程，请调整筛选条件' : '暂无处理流程'}</p>
        )}
      </div>
    </section>
  );
}

export function KnowledgeAndProcessesPage(props: KnowledgeAndProcessesPageProps) {
  return <KnowledgeContent key={props.state.orgId} {...props} />;
}
function KnowledgeContent({ state, actions, canEditKnowledge = true }: KnowledgeAndProcessesPageProps) {
  const repos = [...new Set([...state.fasfiles.map((f) => f.repo), ...state.repoSettings.map((r) => r.repo)])];
  const tabs = [
    { id: 'all', name: '全部总览', count: null },
    { id: 'processes', name: '处理流程', count: state.processTemplates.length },
    { id: 'fasfile', name: '项目约束', count: repos.length },
    { id: 'guidelines', name: '组织规范', count: state.guidelines.length },
    { id: 'spec_templates', name: '规格模板', count: state.specTemplates.length },
  ] as const;
  const [active, setActive] = useState<(typeof tabs)[number]['id']>('all');
  const [query, setQuery] = useState('');
  const show = (id: typeof active) => active === 'all' || active === id;
  return (
    <div className="knowledge-page" data-testid="page-knowledge-processes">
      <style>{knowledgeStyles}</style>
      <header className="page-header">
        <div>
          <h1 className="ph-h1">知识与流程</h1>
          <p className="ph-sub">
            {state.orgName} · 处理流程决定工作怎么走，项目约束与组织规范为 Agent 提供上下文，规格模板决定规格章节。
          </p>
        </div>
      </header>
      <div className="tabs-bar">
        <div className="tabs-list" role="tablist" aria-label="知识与流程分区">
          {tabs.map(({ id, name, count }, index) => (
            <button
              role="tab"
              key={id}
              id={'tab-' + id}
              aria-selected={id === active}
              aria-controls="knowledge-content"
              tabIndex={id === active ? 0 : -1}
              className={'tab-btn' + (id === active ? ' active' : '')}
              onClick={() => setActive(id)}
              onKeyDown={(e) => {
                const offset = (
                  { ArrowRight: 1, ArrowLeft: -1, Home: -index, End: tabs.length - 1 - index } as Record<string, number>
                )[e.key];
                if (offset === undefined) return;
                e.preventDefault();
                const next = tabs[(index + offset + tabs.length) % tabs.length];
                if (next) {
                  setActive(next.id);
                  document.getElementById('tab-' + next.id)?.focus();
                }
              }}
            >
              {name}
              {count !== null && <span className="tab-cnt tabular">{count}</span>}
            </button>
          ))}
        </div>
        {show('processes') && (
          <div className="page-filter-box">
            <Search size={14} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="过滤流程或条件..."
              aria-label="过滤流程或条件"
            />
            {query && (
              <button className="icon-btn" aria-label="清空筛选" onClick={() => setQuery('')}>
                <X size={14} />
              </button>
            )}
          </div>
        )}
      </div>
      <div role="tabpanel" id="knowledge-content" aria-labelledby={'tab-' + active}>
        <div hidden={!show('processes')}>
          <Processes flows={state.processTemplates} query={query} />
        </div>
        <div hidden={!show('fasfile')}>
          <Constraints repos={repos} files={state.fasfiles} />
        </div>
        <div hidden={!show('guidelines') && !show('spec_templates')} className={active === 'all' ? 'gov-grid-2' : ''}>
          <div hidden={!show('guidelines')}>
            <Guidelines items={state.guidelines} save={canEditKnowledge ? actions.saveGuideline : undefined} />
          </div>
          <div hidden={!show('spec_templates')}>
            <Templates items={state.specTemplates} />
          </div>
        </div>
      </div>
    </div>
  );
}
export { CheckCircle2 } from '@fasrun/ui';
