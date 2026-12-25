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
import { Conditions, ConditionEditor, groupsFor, ruleDrafts, parseRules, RemoveRow } from './ProcessConditions.js';
import { useTablePage, Sheet, Find, PreviewToolbar, NumberedSource } from './KnowledgeControls.js';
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
  if (step.startsWith('system.')) return '系统';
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
  return key.startsWith('human.') ? 'human' : key.startsWith('system.') ? 'system' : 'agent';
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
function Chain({ flow, mini = false }: { flow: Flow; mini?: boolean }) {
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
  edit,
  detail,
}: {
  flows: Flow[][];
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
          {['全部工作流', '高频使用（≥20次）', '含任一/排除规则'].map((v, i) => (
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
    ['gate_timeout', '关卡时限', setting(f, 'gateNote', f.gateTimeoutHours + ' 小时')],
    ['retry_limit', '重试上限', setting(f, 'retryNote', '按执行计划中各步骤的重试设置')],
    ['replan_limit', '重新规划上限', setting(f, 'replanNote', f.maxReplans + ' 次')],
    ['cost_cap', '单次执行上限', setting(f, 'budgetNote', '按适用的预算策略执行')],
  ] as const;
  const rows = stepRows(f);
  const lines = [
    '# ' + path,
    'name: ' + JSON.stringify(f.name),
    'version: ' + version,
    'team: ' + JSON.stringify(team),
    'maintainer: ' + JSON.stringify(maintainer(f)),
    '',
    'match_rules:',
    ...groupsFor(f).flatMap(({ type, text }) => [
      '  - mode: ' + type + ' # ' + PROCESS_GROUPS[type],
      '    expr: ' + JSON.stringify(text),
    ]),
    '',
    rows.length ? 'frontend_pipeline:' : 'frontend_pipeline: []',
    ...rows.flatMap(({ key, name, actor }, i) => [
      '  - step: ' + (i + 1),
      '    name: ' + JSON.stringify(name),
      '    actor: ' + JSON.stringify(actor) + ' # ' + stepKind(key),
    ]),
    '',
    'defaults:',
    ...defaults.map(([key, , value]) => '  ' + key + ': ' + JSON.stringify(value)),
  ];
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
        <NumberedSource key={f.id} label="工作流 YAML 源码" lines={lines} version={version} path={path} />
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
export function FlowEditor({
  editSteps,
  teamName,
  flow,
  back,
  keys,
  save,
  close,
}: {
  teamName: string;
  flow: Flow | undefined;
  keys: string[];
  back: (() => void) | undefined;
  editSteps?: KnowledgeWebActions['editSteps'];
  save: NonNullable<KnowledgeWebActions['saveProcess']>;

  close: () => void;
}) {
  const [specFirst, setSpecFirst] = useState(flow?.frontPhaseDefinition?.['specFirst'] === true);
  const [roles, setRoles] = useState<unknown>(flow?.frontPhaseDefinition?.['stepExecutors'] ?? {});
  const [key] = useState(() => flow?.templateKey ?? 'flow-' + crypto.randomUUID());
  const [name, setName] = useState(flow?.name ?? '');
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
  const [params, setParams] = useState(() => ({
    gateNote: setting(
      flow,
      'gateNote',
      flow ? flow.gateTimeoutHours + ' 小时' : '需求评审 24 小时 · 待验收 2 天；到期提醒团队负责人',
    ),
    retryNote: flow ? setting(flow, 'retryNote') : '每步 2 次（系统步骤）；agent 步骤 1 次',
    replanNote: flow ? setting(flow, 'replanNote', flow.maxReplans + ' 次') : '3 次；超过后转为需人处理',
    budgetNote: flow ? setting(flow, 'budgetNote') : '¥20，超过时暂停并询问触发人',
    changeNote: flow ? '' : '初始版本创建',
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
  const raw = flow?.frontPhaseDefinition?.['steps'];
  const locked = raw !== undefined && (!Array.isArray(raw) || !raw.every((v) => typeof v === 'string'));
  return (
    <Sheet
      title={flow?.name ?? '新建团队工作流'}
      back={back}
      badges={
        flow ? (
          <>
            <span className="pill pill-orange">编辑工作流（将生成新版本）</span>
            <span className="pill pill-neutral mono">
              {processVersion(flow)} → {processVersion(flow, true)}
            </span>
          </>
        ) : (
          <span className="pill pill-blue">新建工作流</span>
        )
      }
      close={close}
      dirty={dirty}
      footerNote={flow ? '保存后生成新版本，不影响进行中的工作' : '保存后立即启用为 v1.0'}
      submit={
        <>
          <Check size={14} />
          {flow ? '发布新版本' : '创建工作流'}
        </>
      }
      save={async () => {
        if (!flow && keys.includes(key.trim())) throw Error('工作流标识已存在，请更换标识或编辑已有工作流');
        if (!types.length) throw Error('请至少选择一种工单类型');
        if (!name.trim()) throw Error('请填写工作流名称');
        const rules = parseRules(conditions);
        const hours = Number(params.gateNote.trim().match(/^[^0-9.-]*(\d+)\s*(?:小时|$)/)?.[1]);
        const max = Number(params.replanNote.trim().match(/^(\d+)\s*(?:次|$)/)?.[1]);
        if (!Number.isInteger(hours) || hours < 1 || hours > 720) throw Error('关卡时限请填写 1 至 720 小时');
        if (!Number.isInteger(max) || max < 0 || max > 10) throw Error('重新规划上限请填写 0 至 10 次');
        const definition = { ...flow?.frontPhaseDefinition };
        if (editSteps) definition['stepExecutors'] = roles;
        if (specFirst || 'specFirst' in definition) definition['specFirst'] = specFirst;
        if (rules.length) definition['conditions'] = rules;
        else delete definition['conditions'];
        if (!flow) definition['teamName'] = teamName;
        else definition['majorVersion'] = processMajor(flow);
        if (!locked && (!flow || JSON.stringify(list) !== JSON.stringify(stepRows(flow)))) {
          if (!list.length || list.some((s) => !s.name.trim() || !s.actor.trim()))
            throw Error('请填写每个步骤的名称和执行人');
          definition['stepDetails'] = list;
        }
        for (const [k, v] of Object.entries(params)) {
          const text = v.trim();
          // Numeric fields are canonical. Keep additional guidance only when it adds information.
          if (!text || (k === 'gateNote' && text === hours + ' 小时') || (k === 'replanNote' && text === max + ' 次'))
            delete definition[k];
          else definition[k] = text;
        }
        if (role.trim()) definition['maintainerRole'] = role.trim();
        else delete definition['maintainerRole'];
        await save({
          expectedVersion: flow?.templateVersion ?? 0,
          templateKey: key.trim(),
          name: name.trim(),
          description,
          applicableWorkTypes: [...types],
          frontPhaseDefinition: {
            ...definition,
            specLevels: levels,
            ...(locked ? {} : { steps: list.map((s) => s.key) }),
          },
          gateTimeoutHours: hours,
          maxReplans: max,
        });
      }}
    >
      <div className="d-card" onChange={() => mark(true)}>
        {editSteps?.(roles, setRoles)}
        <label>
          <input type="checkbox" checked={specFirst} onChange={(event) => setSpecFirst(event.currentTarget.checked)} />{' '}
          规格优先（先合入规格 PR，再编码）
        </label>
        <h3 className="d-card-title">基础信息</h3>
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
            <input className="input field-input" readOnly value={setting(flow, 'teamName', teamName)} />
          </label>
        </div>
        <label className="form-field">
          工作流说明
          <textarea
            className="textarea field-input"
            maxLength={500}
            value={description}
            onChange={(e) => describe(e.target.value)}
          />
        </label>
      </div>
      <ConditionEditor
        value={conditions}
        change={(rows) => {
          mark(true);
          setConditions(rows);
        }}
      />

      <section className="d-card">
        <div className="k-between">
          <h3 className="d-card-title">前段步骤 ({list.length})</h3>
          {!locked && (
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={() => {
                mark(true);
                setList([...list, stepFields('agent.draft_spec')]);
              }}
            >
              <Plus size={13} />
              添加步骤
            </button>
          )}
        </div>
        {locked
          ? '当前步骤包含自定义配置，保存时保留原值。'
          : list.map((row, i) => {
              const update = (next: typeof row) => {
                mark(true);
                setList(list.with(i, next));
              };
              return (
                <div key={i} className="process-edit-row process-step-row">
                  <Select
                    className="select"
                    aria-label={'步骤类型 ' + (i + 1)}
                    value={stepKind(row.key)}
                    onValueChange={(kind) =>
                      update(
                        stepFields(
                          kind === 'human' ? 'human.confirm' : kind === 'agent' ? 'agent.draft_spec' : 'system.receive',
                        ),
                      )
                    }
                  >
                    <option value="system">系统步骤</option>
                    <option value="agent">agent 步骤</option>
                    <option value="human">人工确认</option>
                  </Select>
                  <input
                    className="input"
                    required
                    maxLength={80}
                    aria-label={'步骤名称 ' + (i + 1)}
                    value={row.name}
                    onChange={(e) => {
                      const text = e.target.value;
                      const match = Object.keys(steps).find(
                        (k) => stepKind(k) === stepKind(row.key) && steps[k] === text,
                      );
                      update({ ...row, name: text, key: match ?? row.key });
                    }}
                  />
                  <input
                    className="input"
                    required
                    maxLength={40}
                    aria-label={'执行人 ' + (i + 1)}
                    value={row.actor}
                    onChange={(e) => update({ ...row, actor: e.target.value })}
                  />
                  <RemoveRow
                    label={'移除步骤 ' + (i + 1)}
                    disabled={list.length === 1}
                    remove={() => {
                      mark(true);
                      setList(list.filter((_, j) => i !== j));
                    }}
                  />
                </div>
              );
            })}
      </section>
      <section className="d-card" onChange={() => mark(true)}>
        <h3 className="d-card-title">默认参数与变更备注</h3>
        <div className="form-grid process-parameters">
          {(
            [
              ['gateNote', '关卡时限', '例如：需求评审 24 小时'],
              ['retryNote', '重试上限', '按执行计划中各步骤的重试设置'],
              ['replanNote', '重新规划上限', '例如：3 次'],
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
                required={field === 'gateNote' || field === 'replanNote'}
                onChange={(e) => setParams({ ...params, [field]: e.target.value })}
              />
            </label>
          ))}
        </div>
      </section>
      <details className="process-advanced">
        <summary>高级设置</summary>
        <div className="d-card" onChange={() => mark(true)}>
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
          <small className="wf-sub">重试和单次执行上限作为工作流说明保存。实际执行受步骤重试设置和预算策略约束。</small>
        </div>
        <section className="d-card" onChange={() => mark(true)}>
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
        </section>
        <section className="d-card" data-testid="process-spec-levels">
          <h3 className="d-card-title">规格层级</h3>
          <div className="wf-sub">勾选新建工作时可用的层级，至少保留一项。保存后，新工作使用此工作流的最新版本。</div>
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
        </section>

        {!locked && (
          <section className="d-card">
            <h3 className="d-card-title">步骤对应操作</h3>
            {list.map((row, i) => (
              <Select
                key={i}
                className="select"
                aria-label={'操作 ' + (i + 1)}
                value={row.key}
                onValueChange={(k) => {
                  mark(true);
                  setList(list.with(i, stepFields(k)));
                }}
              >
                {[...new Set([...Object.keys(steps), row.key])].map((k) => (
                  <option key={k} value={k}>
                    {label(k)} · {k}
                  </option>
                ))}
              </Select>
            ))}
          </section>
        )}
      </details>
    </Sheet>
  );
}
