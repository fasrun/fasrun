import { stringify } from 'yaml';
import { WorkflowMatchSimulator } from './WorkflowMatchSimulator.js';
import { CreateProcessTemplateInputSchema } from '@fasrun/plugin-knowledge-common';
import { processMajor, processVersion } from './process-version.js';
import { useState, Fragment } from 'react';
import { Select, Workflow, Plus, Check, ChevronRight, Info, PenLine } from '@fasrun/ui';
import {
  KNOWLEDGE_WORK_TYPES,
  PROCESS_SPEC_LEVELS,
  PROCESS_STEPS,
  PROCESS_GROUPS,
  processSpecLevels,
  workflowSummary,
  workflowStages,
  type ProcessSpecLevel,
  type KnowledgeWorkType,
} from '@fasrun/plugin-knowledge-common';
import { Conditions, ConditionEditor, groupsFor, ruleDrafts, RemoveRow } from './ProcessConditions.js';
import { useTablePage, Sheet, Source, Find, PreviewToolbar, NumberedSource } from './KnowledgeControls.js';
import type { ProcessTemplateView as Flow, KnowledgeWebActions } from './types.js';
const labels = { feature: '新功能', bug: '缺陷修复', maintenance: '维护', exploration: '技术调研' };
const levelNames = { small: '小改动', standard: '标准', clarify: '先澄清' };
const levelHelp = {
  small: '仅需求层，保留需求评审',
  standard: '需求、设计和任务三层',
  clarify: '只澄清与分级，不生成规格或执行代码',
};
const steps: Record<string, string> = {
  ...PROCESS_STEPS,
  'spec.draft_requirements': '起草需求',
  'human.approve_requirements': '确认需求',
  'spec.draft_design': '起草设计',
  'human.approve_design': '确认设计',
  'spec.draft_tasks': '起草任务',
  'spec.reproduce_bug': '复现缺陷',
  'knowledge.analyze_legacy_repo': '分析仓库',
  'knowledge.draft_fasfile_pr': '起草 Fasfile PR',
  'human.approve_fasfile_pr': '确认 Fasfile PR',
  'knowledge.update_code_map': '更新代码地图',
  'knowledge.draft_capability_specs_pr': '起草规格 PR',
  'human.approve_spec_pr': '确认规格 PR',
  'knowledge.collect_retrospectives': '收集复盘',
  'knowledge.generate_weekly_report': '生成周报',
};
function maintainer(flow: Flow) {
  const name = flow.maintainer ?? (flow.isBuiltinDefault ? '系统' : (flow.createdBy ?? '—'));
  const role = flow.frontPhaseDefinition?.['maintainerRole'];
  return typeof role === 'string' && role ? name + '（' + role + '）' : name;
}
function sequence(flow: Flow) {
  const values = flow.frontPhaseDefinition?.['steps'];
  return Array.isArray(values) ? values.filter((s): s is string => typeof s === 'string') : [];
}
function label(step: string) {
  return Object.hasOwn(steps, step) ? steps[step]! : step;
}
function work(flow: Flow) {
  return flow.applicableWorkTypes.map((t) => labels[t]).join('、');
}
export function total(rows: readonly Flow[], key: 'usage30d' | 'activeCount') {
  return rows.every((r) => r[key] != null) ? rows.reduce((n, r) => n + r[key]!, 0) : undefined;
}
function stepActor(step: string) {
  if (stepKind(step) === 'system') return '系统';
  if (step === 'human.provide_info') return '提出人';
  if (step === 'human.security_review') return '安全评审人';
  if (step === 'human.confirm') return '代码评审人';
  return step.startsWith('human.') ? '评审人' : 'agent';
}
function setting(flow: Flow | undefined, key: string, fallback = '') {
  const text = flow?.frontPhaseDefinition?.[key];
  return typeof text === 'string' && text.trim() ? text : fallback;
}
function stepKind(key: string) {
  return key.startsWith('human.')
    ? 'human'
    : key.startsWith('system.') || key === 'knowledge.update_code_map'
      ? 'system'
      : 'agent';
}
function stepFields(key: string) {
  return { key, name: label(key), actor: stepActor(key) };
}
function stepRows(flow: Flow) {
  const details = flow.frontPhaseDefinition?.['stepDetails'];
  return sequence(flow).map((key, i) => {
    const detail: unknown = Array.isArray(details) ? details[i] : undefined;
    if (
      detail &&
      typeof detail === 'object' &&
      'key' in detail &&
      detail.key === key &&
      'name' in detail &&
      typeof detail.name === 'string' &&
      'actor' in detail &&
      typeof detail.actor === 'string'
    )
      return { key, name: detail.name, actor: detail.actor };
    return stepFields(key);
  });
}
function hasCustomSteps(flow?: Flow) {
  const raw = flow?.frontPhaseDefinition?.['steps'];
  return raw !== undefined && (!Array.isArray(raw) || !raw.every((v) => typeof v === 'string'));
}

function workflowYaml(flow: Flow, team: string) {
  const d = flow.frontPhaseDefinition ?? {};
  const pipeline = hasCustomSteps(flow)
    ? d['steps']
    : stepRows(flow).map((row, i) => ({ step: i + 1, kind: stepKind(row.key), ...row }));
  return (
    '# fasrun/workflows/' +
    flow.templateKey +
    '.yaml\n' +
    stringify({
      name: flow.name,
      version: processVersion(flow),
      team: setting(flow, 'teamName', team),
      description: flow.description,
      maintainer_role: d['maintainerRole'],
      spec_first: d['specFirst'] === true,
      spec_levels: processSpecLevels(d),
      work_types: flow.applicableWorkTypes,
      match_rules: d['conditions'] ?? [],
      frontend_pipeline: pipeline,
      stage_executors: d['stepExecutors'] ?? {},
      defaults: {
        gate_timeout_hours: flow.gateTimeoutHours,
        max_replans: flow.maxReplans,
        gate_note: d['gateNote'],
        retry_note: d['retryNote'],
        replan_note: d['replanNote'],
        budget_note: d['budgetNote'],
      },
      change_note: d['changeNote'],
    }).trimEnd()
  );
}
export function Chain({ flow, mini = false }: { flow: Flow; mini?: boolean }) {
  const all = stepRows(flow),
    list = mini ? all.slice(0, 4) : all;
  return (
    <div className={mini ? 'mini-flow' : 'pipeline-flow'}>
      {!list.length && '未配置步骤'}
      {list.map(({ key: s, name, actor }, i) => (
        <Fragment key={i}>
          {i > 0 && <ChevronRight className="mini-arrow" size={10} />}
          <span title={s} className={(mini ? 'mini-step-dot' : 'step-node') + ' ' + stepKind(s)}>
            {name}
            {!mini && <small>{actor}</small>}
          </span>
        </Fragment>
      ))}
      {all.length > list.length && (
        <span
          className="mini-more"
          title={all
            .slice(list.length)
            .map((row) => row.name)
            .join(' → ')}
        >
          +{all.length - list.length}
        </span>
      )}
    </div>
  );
}
export function Processes({
  flows,
  clone,
  edit,
  detail,
}: {
  flows: Flow[][];
  clone: ((f: Flow) => void) | undefined;
  edit: ((f: Flow) => void) | undefined;
  detail: (f: Flow) => void;
}) {
  const [q, query] = useState(''),
    [which, filter] = useState(0),
    [sort, order] = useState('usage');
  const items = flows
    .map((rows) => ({ flow: rows[0]!, usage: total(rows, 'usage30d'), active: total(rows, 'activeCount') }))
    .filter(({ flow: f }) =>
      [
        f.templateKey,
        f.name,
        f.description,
        work(f),
        maintainer(f),
        ...groupsFor(f).map((g) => PROCESS_GROUPS[g.type] + g.text),
        ...f.applicableWorkTypes,
        ...stepRows(f).flatMap((row) => [row.key, row.name, row.actor]),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
    );
  const groups = [
    items,
    items.filter((x) => (x.usage ?? 0) >= 20),
    items.filter((x) => groupsFor(x.flow).some((g) => g.type !== 'all')),
    items.filter(({ flow }) => workflowStages(flow.frontPhaseDefinition?.['stepExecutors']).some((s) => s.configured)),
  ];
  const shown = groups[which]!.sort((a, b) =>
    sort === 'name'
      ? a.flow.name.localeCompare(b.flow.name, 'zh')
      : sort === 'new'
        ? (b.flow.createdAt ?? '').localeCompare(a.flow.createdAt ?? '')
        : (b.usage ?? -1) - (a.usage ?? -1),
  );
  const pager = useTablePage(shown, '工作流');
  return (
    <section className="main-card" data-testid="knowledge-processes-panel">
      <div className="table-toolbar">
        <div className="filter-pill-bar">
          {['全部工作流', '高频使用（≥20次）', '含任一/排除规则', '已配多执行器分工'].map((v, i) => (
            <button
              key={v}
              aria-pressed={which === i}
              className={'filter-pill-btn' + (which === i ? ' active' : '')}
              onClick={() => {
                filter(i);
                pager.reset();
              }}
            >
              {v}
              <span className="pill-cnt">
                {i === 1 && items.some((x) => x.usage === undefined) ? '—' : groups[i]!.length}
              </span>
            </button>
          ))}
        </div>
        <div className="toolbar-right">
          <Find
            placeholder="搜索工作流名称、适用条件或步骤..."
            value={q}
            change={(value) => {
              query(value);
              pager.reset();
            }}
          />
          <Select
            className="select toolbar-select"
            aria-label="排序方式"
            value={sort}
            onValueChange={(value) => {
              order(value);
              pager.reset();
            }}
          >
            <option value="usage">按近 30 天使用</option>
            <option value="name">按名称</option>
            <option value="new">按最近更新</option>
          </Select>
        </div>
      </div>
      <div className="table-scroll" ref={pager.scroll}>
        <table className="data-table">
          <thead>
            <tr>
              {['工作流与版本', '适用条件', '前段可信控制流', '近 30 天使用', '操作'].map((h, i) => (
                <th key={h} style={{ width: [24, 31, 23, 10, 12][i] + '%' }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pager.rows.map(({ flow: f, usage, active }) => (
              <tr key={f.id} onClick={() => detail(f)}>
                <td>
                  <div className="wf-cell">
                    <span className="wf-icon">
                      <Workflow size={17} />
                    </span>
                    <div className="wf-main">
                      <div className="wf-name-row">
                        <strong className="wf-name">{f.name}</strong>
                        <span className="pill pill-neutral">组织共享</span>
                        <span className="pill pill-neutral mono">{processVersion(f)}</span>
                      </div>
                      <div className="wf-sub">
                        维护人 {maintainer(f)} · 进行中 {active ?? '—'} 项
                      </div>
                    </div>
                  </div>
                </td>
                <td>
                  <Conditions flow={f} />
                </td>
                <td>
                  <Chain flow={f} mini />
                  <div className="wf-sub">
                    阶段分工{' '}
                    <span className="pill pill-neutral" style={{ whiteSpace: 'normal' }}>
                      {workflowSummary(f.frontPhaseDefinition?.['stepExecutors'])}
                    </span>
                  </div>
                </td>
                <td>
                  <strong>{usage === undefined ? '—' : usage + ' 次'}</strong>
                </td>
                <td>
                  <div className="row-actions-cell">
                    {edit && (
                      <button
                        className="text-action-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          edit(f);
                        }}
                      >
                        编辑
                      </button>
                    )}
                    <button
                      className="btn btn-secondary btn-xs"
                      onClick={(e) => {
                        e.stopPropagation();
                        detail(f);
                      }}
                    >
                      详情
                    </button>
                    {clone && (
                      <button
                        className="btn btn-secondary btn-xs clone-flow"
                        onClick={(e) => {
                          e.stopPropagation();
                          clone(f);
                        }}
                      >
                        克隆
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="k-empty">{flows.length ? '没有匹配的工作流' : '暂无工作流'}</p>}
      </div>
      {pager.footer}
    </section>
  );
}
export function FlowDetail({
  teamName,
  versions,
  close,
  edit,
}: {
  teamName: string;
  versions: Flow[];
  close: () => void;
  edit: (() => void) | undefined;
}) {
  const [source, showSource] = useState(false);
  const [selected, select] = useState<string>();
  const f = versions.find((v) => v.id === selected) ?? versions[0]!;
  const current = f === versions[0];
  const count = total(versions, 'usage30d');
  const path = 'fasrun/workflows/' + f.templateKey + '.yaml';
  const version = processVersion(f);
  const team = setting(f, 'teamName', teamName);
  const defaults = [
    ['gate_timeout', '关卡时限', [f.gateTimeoutHours + ' 小时', setting(f, 'gateNote')].filter(Boolean).join(' · ')],
    ['retry_limit', '重试上限', setting(f, 'retryNote', '按执行计划中各步骤的重试设置')],
    ['replan_limit', '重新规划上限', [f.maxReplans + ' 次', setting(f, 'replanNote')].filter(Boolean).join(' · ')],
    ['cost_cap', '单次执行上限', setting(f, 'budgetNote', '按适用的预算策略执行')],
  ] as const;
  const rows = stepRows(f);
  const lines = workflowYaml(f, teamName).split('\n');
  return (
    <Sheet
      title={f.name}
      close={close}
      badges={
        <>
          <span className="pill pill-blue mono">
            {version} · {current ? '当前' : '历史'}
          </span>
          <span className="pill pill-neutral">{team}</span>
          <span className="wf-sub">维护人 {maintainer(f)}</span>
        </>
      }
      footerNote={
        <>
          近 30 天使用 <b>{count ?? '—'}</b> 次
        </>
      }
      actions={
        edit &&
        current && (
          <button className="btn btn-primary btn-sm" onClick={edit}>
            <PenLine size={13} />
            编辑工作流
          </button>
        )
      }
    >
      <PreviewToolbar
        key={f.id}
        path={path}
        label="工作流预览"
        source={source}
        showSource={showSource}
        copyLabel="复制预览"
        value={lines.join('\n')}
      />
      {source ? (
        <NumberedSource key={'source-' + f.id} label="工作流 YAML 源码" lines={lines} version={version} path={path} />
      ) : (
        <>
          {f.description && <p className="process-summary">{f.description}</p>}
          <section className="d-card">
            <h3 className="d-card-title">阶段分工</h3>
            {workflowStages(f.frontPhaseDefinition?.['stepExecutors']).map((stage) => (
              <p key={stage.label}>
                <b className="pill pill-neutral">{stage.label}</b> · {stage.executor} · 模型 {stage.model} · 推理强度{' '}
                {stage.effort}
              </p>
            ))}
          </section>
          <section className="d-card">
            <h3 className="d-card-title">自动匹配适用条件</h3>
            <Conditions flow={f} />
          </section>
          <section className="d-card">
            <h3 className="d-card-title">
              前段步骤（固定可信控制流）<small className="wf-sub">共 {rows.length} 步</small>
            </h3>
            <Chain flow={f} />
          </section>
          <section className="d-card">
            <h3 className="d-card-title">默认参数</h3>
            <table className="param-table">
              <tbody>
                {defaults.map(([key, title, value]) => (
                  <tr key={key}>
                    <th scope="row">{title}</th>
                    <td>{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
      <section className="d-card">
        <h3 className="d-card-title">版本历史</h3>
        <div className="process-versions">
          {versions.map((v) => (
            <button
              type="button"
              key={v.id}
              className="ver-row"
              aria-pressed={v === f}
              onClick={(e) => {
                select(v.id);
                const body = e.currentTarget.closest('.drawer-body');
                if (body) body.scrollTop = 0;
              }}
            >
              <b className="mono">{processVersion(v)}</b>
              {v.createdAt && (
                <time dateTime={v.createdAt} title={v.createdAt.slice(0, 10)}>
                  {v.createdAt.slice(5, 10)}
                </time>
              )}
              <span>{v.maintainer ?? (v.isBuiltinDefault ? '系统' : (v.createdBy ?? '—'))}</span>
              <span className="process-version-name">{setting(v, 'changeNote', v.name)}</span>
              <span className="pill pill-neutral">{!v.activeCount ? '—' : '进行中 ' + v.activeCount + ' 项'}</span>
            </button>
          ))}
        </div>
      </section>
      <div className="process-note">
        <Info size={15} />
        修改生成新版本，进行中的工作继续使用原版本。
        {edit ? '你可以编辑当前版本或新建工作流。' : '你可以查看工作流和版本历史。'}
      </div>
    </Sheet>
  );
}

const kinds = { system: '系统确定性', agent: 'Agent', human: '人工门禁' };
type Step = ReturnType<typeof stepFields>;
function StepCanvas({ list, change }: { list: Step[]; change: (next: Step[]) => void }) {
  const [index, select] = useState(0);
  const row = list[index];
  function insert(at: number, key: string) {
    change(list.toSpliced(at, 0, stepFields(key)));
    select(at);
  }
  function move(by: number) {
    if (!row) return;
    change(list.toSpliced(index, 1).toSpliced(index + by, 0, row));
    select(index + by);
  }
  return (
    <div className="flow-stack">
      <div className="canvas" aria-label="前段步骤">
        {list.map((s, i) => (
          <Fragment key={i}>
            {i > 0 && (
              <button
                className="insert-step"
                type="button"
                aria-label={'在步骤 ' + i + ' 后插入'}
                onClick={() => insert(i, 'agent.draft_spec')}
              >
                <Plus size={13} />
              </button>
            )}
            <button
              type="button"
              className={'step-node ' + stepKind(s.key)}
              aria-pressed={i === index}
              onClick={() => select(i)}
            >
              <small>
                {i + 1} · {kinds[stepKind(s.key)]}
              </small>
              {s.name || '未命名'}
              <small>{s.actor}</small>
            </button>
          </Fragment>
        ))}
      </div>
      {row && (
        <div className="step-editor">
          <div className="k-between">
            <strong>编辑步骤 {index + 1}</strong>
            <div className="k-row">
              <button
                className="btn btn-secondary btn-xs"
                type="button"
                aria-label="左移步骤"
                disabled={!index}
                onClick={() => move(-1)}
              >
                ←
              </button>
              <button
                className="btn btn-secondary btn-xs"
                type="button"
                aria-label="右移步骤"
                disabled={index === list.length - 1}
                onClick={() => move(1)}
              >
                →
              </button>
              <RemoveRow
                label={'移除步骤 ' + (index + 1)}
                disabled={list.length === 1}
                remove={() => {
                  change(list.toSpliced(index, 1));
                  select(Math.min(index, list.length - 2));
                }}
              />
            </div>
          </div>
          <div className="step-fields">
            <label className="form-field">
              步骤类型
              <Select
                aria-label="步骤类型"
                value={row.key}
                onValueChange={(k) => change(list.with(index, stepFields(k)))}
              >
                {[...new Set([...Object.keys(steps), row.key])].map((k) => (
                  <option key={k} value={k}>
                    {kinds[stepKind(k)]} · {label(k)}
                  </option>
                ))}
              </Select>
            </label>
            <label className="form-field">
              步骤名称
              <input
                className="input"
                required
                maxLength={80}
                value={row.name}
                onChange={(e) => change(list.with(index, { ...row, name: e.target.value }))}
              />
            </label>
            <label className="form-field">
              执行角色
              <input
                className="input"
                required
                maxLength={40}
                value={row.actor}
                onChange={(e) => change(list.with(index, { ...row, actor: e.target.value }))}
              />
            </label>
          </div>
        </div>
      )}
      <div className="k-between">
        <strong>
          预置步骤组件库 <small className="wf-sub">点击追加到末尾</small>
        </strong>
        <button
          type="button"
          className="btn btn-secondary btn-xs"
          onClick={() => {
            change([...list, { ...stepFields('agent.draft_spec'), name: '自定义步骤' }]);
            select(list.length);
          }}
        >
          + 添加自定义步骤
        </button>
      </div>
      {Object.entries(kinds).map(([kind, title]) => (
        <div className={'step-library ' + kind} key={kind}>
          <strong>{title}</strong>
          <div className="k-row">
            {Object.entries({
              ...PROCESS_STEPS,
              'knowledge.update_code_map': steps['knowledge.update_code_map'],
              'human.approve_spec_pr': steps['human.approve_spec_pr'],
            })
              .filter(([key]) => stepKind(key) === kind)
              .map(([key, name]) => (
                <button
                  key={key}
                  type="button"
                  className="btn btn-xs"
                  data-step={key}
                  onClick={() => insert(list.length, key)}
                >
                  + {name}
                </button>
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function FlowEditor({
  editSteps,
  teamName,
  flow,
  back,
  flows,
  clone,
  save,
  close,
}: {
  teamName: string;
  flow: Flow | undefined;
  flows: Flow[];
  clone: boolean;
  back: (() => void) | undefined;
  editSteps?: KnowledgeWebActions['editSteps'];
  save: NonNullable<KnowledgeWebActions['saveProcess']>;

  close: () => void;
}) {
  const current = clone ? undefined : flow;
  const [source, preview] = useState(false);
  const [simulating, simulate] = useState(false);
  const [specFirst, setSpecFirst] = useState(flow?.frontPhaseDefinition?.['specFirst'] === true);
  const [roles, setRoles] = useState<unknown>(flow?.frontPhaseDefinition?.['stepExecutors'] ?? {});
  const [key, setKey] = useState(() => current?.templateKey ?? 'flow-' + crypto.randomUUID());
  const [name, setName] = useState(clone && flow ? flow.name.slice(0, 113) + '（自定义副本）' : (flow?.name ?? ''));
  const [description, describe] = useState(
    flow?.description ?? '前段由本工作流直接给出可信控制流，执行段由规划 agent 按本工作流的指导生成。',
  );
  const [types, setTypes] = useState<readonly KnowledgeWorkType[]>(flow?.applicableWorkTypes ?? ['feature']);
  const [list, setList] = useState(() =>
    flow
      ? stepRows(flow)
      : [
          stepFields('system.receive'),
          stepFields('agent.draft_spec'),
          stepFields('system.check_spec'),
          { ...stepFields('human.confirm'), actor: '需求评审人' },
        ],
  );
  const [hours, setHours] = useState(String(flow?.gateTimeoutHours ?? 24));
  const [max, setMax] = useState(String(flow?.maxReplans ?? 3));
  const [params, setParams] = useState(() => ({
    gateNote: setting(flow, 'gateNote'),
    retryNote: setting(flow, 'retryNote'),
    replanNote: setting(flow, 'replanNote'),
    budgetNote: setting(flow, 'budgetNote'),
    changeNote: setting(flow, 'changeNote', flow ? '' : '初始版本创建'),
  }));
  const [dirty, mark] = useState(false);
  const [levels, setLevels] = useState<ReturnType<typeof processSpecLevels>>(() =>
    flow
      ? processSpecLevels(flow.frontPhaseDefinition)
      : { allowed: [...PROCESS_SPEC_LEVELS], defaultLevel: 'standard' },
  );
  function toggleLevel(level: ProcessSpecLevel, checked: boolean) {
    const allowed = PROCESS_SPEC_LEVELS.filter((l) => (l === level ? checked : levels.allowed.includes(l)));
    if (!allowed.length) return;
    mark(true);
    setLevels({ allowed, defaultLevel: allowed.includes(levels.defaultLevel) ? levels.defaultLevel : allowed[0]! });
  }
  const [conditions, setConditions] = useState(() => ruleDrafts(flow));
  const originalRole = flow?.frontPhaseDefinition?.['maintainerRole'];
  const [role, setRole] = useState(typeof originalRole === 'string' ? originalRole : '');
  const locked = hasCustomSteps(flow);
  const rules = conditions.filter((group) => group.rules.length);
  const definition: Record<string, unknown> = { ...flow?.frontPhaseDefinition, specLevels: levels };
  if (current) definition['majorVersion'] = processMajor(current);
  else {
    delete definition['majorVersion'];
    definition['teamName'] = teamName;
  }
  if (editSteps) definition['stepExecutors'] = roles;
  if (specFirst || 'specFirst' in definition) definition['specFirst'] = specFirst;
  if (rules.length) definition['conditions'] = rules;
  else delete definition['conditions'];
  if (!locked) {
    definition['steps'] = list.map((s) => s.key);
    if (!current || JSON.stringify(list) !== JSON.stringify(stepRows(current))) definition['stepDetails'] = list;
  }
  for (const [k, v] of Object.entries({ ...params, maintainerRole: role })) {
    if (v.trim()) definition[k] = v.trim();
    else delete definition[k];
  }
  const payload = {
    expectedVersion: current?.templateVersion ?? 0,
    templateKey: key,
    name: name.trim(),
    description,
    applicableWorkTypes: [...types],
    frontPhaseDefinition: definition,
    gateTimeoutHours: Number(hours),
    maxReplans: Number(max),
  };
  const draft: Flow = {
    ...payload,
    id: current?.id ?? key,
    templateVersion: payload.expectedVersion + 1,
    isBuiltinDefault: false,
  };
  const version = processVersion(draft);
  const duplicate = !current && flows.some((f) => f.templateKey === key);
  const valid =
    !duplicate &&
    key === key.trim() &&
    !!hours &&
    !!max &&
    CreateProcessTemplateInputSchema.safeParse(payload).success &&
    (locked || (list.length > 0 && list.every((s) => s.name.trim() && s.actor.trim())));
  const unmatchedTypes = KNOWLEDGE_WORK_TYPES.filter(
    (t) => !types.includes(t) && rules.some((g) => g.type !== 'none' && g.rules.includes(t)),
  );
  const guards = [
    [valid, '基础字段与数字参数'],
    [!!list[0]?.key.startsWith('system.receive'), '首步系统接收'],
    [list.some((s) => stepKind(s.key) === 'human'), '人工确认门禁'],
    [
      list.every(
        (s, i) =>
          stepKind(s.key) !== 'agent' ||
          list.slice(i + 1).some((n) => stepKind(n.key) === 'human' || n.key.startsWith('system.check_')),
      ),
      'Agent 产出后校验或确认',
    ],
  ] as const;
  return (
    <>
      <Sheet
        title={clone ? '克隆工作流' : (flow?.name ?? '新建团队工作流')}
        close={close}
        back={back}
        dirty={dirty}
        badges={
          <>
            <span className="pill pill-blue">
              {current ? processVersion(current) + ' → ' : ''}
              {version}
            </span>
            {dirty && <span className="pill pill-orange">未保存</span>}
          </>
        }
        tabs={
          <div className="drawer-tabs">
            {['可视化编排', 'YAML 源码预览'].map((title, i) => (
              <button
                key={title}
                type="button"
                className={'drawer-tab' + (source === !!i ? ' active' : '')}
                aria-pressed={source === !!i}
                onClick={() => preview(!!i)}
              >
                {title}
              </button>
            ))}
          </div>
        }
        lint={
          <div className="flow-lint" aria-live="polite">
            {guards.map(([ok, label], i) => (
              <span
                key={label}
                className={'pill pill-' + (locked && i ? 'neutral' : ok ? 'green' : i ? 'orange' : 'red')}
              >
                {locked && i ? '未检测' : ok ? '✓' : i === 2 ? '⚠ 高风险' : '⚠'} {label}
              </span>
            ))}
          </div>
        }
        footerNote={current ? '保存后生成新版本，不影响进行中的工作' : '保存后立即启用为 v1.0'}
        submit={
          <>
            <Check size={14} />
            {current ? '发布新版本' : '创建工作流'}
          </>
        }
        disabled={!valid}
        save={async () => {
          if (!valid) throw Error('请检查工作流名称、工单类型、步骤和数字参数');

          await save(payload);
        }}
      >
        {source && <Source title={'fasrun/workflows/' + key + '.yaml'} value={workflowYaml(draft, teamName)} />}
        <div className="flow-stack" hidden={source} onChange={() => mark(true)}>
          <section className="d-card">
            <h3 className="d-card-title">01 · 基础信息与执行策略</h3>
            <div className="form-grid">
              <label className="form-field">
                <span>
                  工作流名称<span className="process-required">*</span>
                </span>
                <input
                  className="input field-input"
                  placeholder="例如：缺陷修复（紧急热修）"
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className="form-field">
                所属团队
                <input className="input field-input" readOnly value={setting(current, 'teamName', teamName)} />
              </label>
            </div>
            {!current && (
              <details className="process-advanced">
                <summary>高级设置 · 工作流标识</summary>
                <label className="form-field">
                  工作流标识
                  <input
                    className="input mono"
                    minLength={2}
                    maxLength={80}
                    pattern="[a-z0-9._\-]+"
                    value={key}
                    onChange={(e) => setKey(e.target.value.trim())}
                  />
                </label>
                {duplicate && <span className="k-error">工作流标识已存在，请更换标识。</span>}
              </details>
            )}
            {flows.some((f) => f.id !== current?.id && f.name === name.trim()) && (
              <small className="wf-sub">已存在同名工作流，建议使用不同名称以便区分。</small>
            )}
            <label className="form-field">
              工作流说明
              <textarea
                className="textarea field-input"
                maxLength={500}
                value={description}
                onChange={(e) => describe(e.target.value)}
              />
            </label>
            <label className="form-field">
              维护人职责
              <input
                className="input"
                maxLength={40}
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="例如团队负责人"
              />
            </label>

            <label className="flow-policy">
              <input type="checkbox" checked={specFirst} onChange={(e) => setSpecFirst(e.target.checked)} />
              规格优先（先合入规格 PR，再进入编码）
            </label>
            <div data-testid="process-spec-levels">
              <strong>允许规格层级</strong>
              <table className="param-table level-options">
                <thead>
                  <tr>
                    <th>可选层级</th>
                    <th>产出范围</th>
                    <th>默认层级</th>
                  </tr>
                </thead>
                <tbody>
                  {PROCESS_SPEC_LEVELS.map((l) => {
                    const enabled = levels.allowed.includes(l);
                    return (
                      <tr key={l}>
                        <td>
                          <label className="k-row">
                            <input
                              type="checkbox"
                              checked={enabled}
                              disabled={enabled && levels.allowed.length === 1}
                              onChange={(e) => toggleLevel(l, e.target.checked)}
                            />
                            {levelNames[l]}
                          </label>
                        </td>
                        <td>{levelHelp[l]}</td>
                        <td>
                          <input
                            aria-label={'默认层级 · ' + levelNames[l]}
                            type="radio"
                            name="process-default-level"
                            disabled={!enabled}
                            checked={l === levels.defaultLevel}
                            onChange={() => {
                              mark(true);
                              setLevels({ ...levels, defaultLevel: l });
                            }}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
          <section className="d-card">
            <h3 className="d-card-title">02 · 自动匹配规则</h3>
            <h3 className="d-card-title">工单类型（任一满足）</h3>
            <div className="k-row">
              {KNOWLEDGE_WORK_TYPES.map((t) => (
                <label key={t} className="chapter-chip">
                  <input
                    type="checkbox"
                    checked={types.includes(t)}
                    onChange={(e) => setTypes(e.target.checked ? [...types, t] : types.filter((v) => v !== t))}
                  />
                  {labels[t]}
                </label>
              ))}
            </div>

            {unmatchedTypes.length > 0 && (
              <small className="pill pill-orange">
                条件涉及未勾选的工单类型 · {unmatchedTypes.map((t) => labels[t]).join('、')}
              </small>
            )}
            <ConditionEditor
              value={conditions}
              change={(rows) => {
                mark(true);
                setConditions(rows);
              }}
              simulate={() => simulate(true)}
            />
          </section>
          <section className="d-card">
            <h3 className="d-card-title">03 · 前段可信控制流 {locked ? '' : ' · ' + list.length + ' 步'}</h3>
            {locked ? (
              '当前步骤包含自定义配置，保存时保留原值。'
            ) : (
              <StepCanvas
                list={list}
                change={(next) => {
                  mark(true);
                  setList(next);
                }}
              />
            )}
          </section>
          {editSteps && (
            <section className="d-card">
              <h3 className="d-card-title">04 · 按阶段执行器与模型分工</h3>
              {editSteps(roles, (next) => {
                mark(true);
                setRoles(next);
              })}
            </section>
          )}
          <section className="d-card">
            <h3 className="d-card-title">{editSteps ? '05' : '04'} · 默认参数与变更备注</h3>
            <div className="form-grid process-parameters">
              <label className="form-field">
                关卡时限（小时）
                <input
                  className="input"
                  name="gateTimeoutHours"
                  type="number"
                  required
                  min={1}
                  max={720}
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                />
              </label>
              <label className="form-field">
                最大重规划次数
                <input
                  className="input"
                  name="maxReplans"
                  type="number"
                  required
                  min={0}
                  max={10}
                  value={max}
                  onChange={(e) => setMax(e.target.value)}
                />
              </label>
              {(
                [
                  ['gateNote', '关卡时限说明', '例如：需求评审 24 小时'],
                  ['retryNote', '重试上限', '按执行计划中各步骤的重试设置'],
                  ['replanNote', '重新规划说明', '例如：3 次'],
                  ['budgetNote', '单次执行上限', '按适用的预算策略执行'],
                  ['changeNote', '本次版本变更说明', '记录本次修改原因…'],
                ] as const
              ).map(([field, title, placeholder]) => (
                <label className="form-field" key={field}>
                  {title}
                  <input
                    className="input"
                    value={params[field]}
                    placeholder={placeholder}
                    maxLength={180}

                    onChange={(e) => setParams({ ...params, [field]: e.target.value })}
                  />
                </label>
              ))}
            </div>
            <small className="wf-sub">说明为选填项，重试和单次执行上限受执行计划及预算策略约束。</small>
          </section>
        </div>
      </Sheet>
      {simulating && (
        <WorkflowMatchSimulator
          draft={draft}
          flows={flows}
          close={() => simulate(false)}
          chain={(flow) => <Chain flow={flow} mini />}
        />
      )}
    </>
  );
}
