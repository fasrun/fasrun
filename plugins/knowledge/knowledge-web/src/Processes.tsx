import { processVersion } from './process-version.js';
import { useState, Fragment } from 'react';
import { Select, Workflow, Plus, X, ChevronRight } from '@fasrun/ui';
import {
  KNOWLEDGE_WORK_TYPES,
  PROCESS_SPEC_LEVELS,
  PROCESS_STEPS,
  PROCESS_GROUPS,
  processConditions,
  processSpecLevels,
  type ProcessSpecLevel,
  type KnowledgeWorkType,
} from '@fasrun/plugin-knowledge-common';
import { Conditions, ConditionEditor, groupsFor } from './ProcessConditions.js';
import { useTablePage, Sheet, Find, Source } from './KnowledgeControls.js';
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
  return Object.hasOwn(steps, step) ? steps[step] : step;
}
function work(flow: Flow) {
  return flow.applicableWorkTypes.map((t) => labels[t]).join('、');
}
export function total(rows: readonly Flow[], key: 'usage30d' | 'activeCount') {
  return rows.every((r) => r[key] != null) ? rows.reduce((n, r) => n + r[key]!, 0) : undefined;
}
function Chain({ flow, mini = false }: { flow: Flow; mini?: boolean }) {
  const all = sequence(flow),
    list = mini ? all.slice(0, 4) : all;
  return (
    <div className={mini ? 'mini-flow' : 'pipeline-flow'}>
      {!list.length && '未配置步骤'}
      {list.map((s, i) => (
        <Fragment key={i}>
          {i > 0 && <ChevronRight className="mini-arrow" size={10} />}
          <span
            title={s}
            className={
              (mini ? 'mini-step-dot' : 'step-node') +
              (s.startsWith('human.') ? ' human' : s.startsWith('system.') ? ' system' : ' agent')
            }
          >
            {label(s)}
          </span>
        </Fragment>
      ))}
      {all.length > list.length && (
        <span className="mini-more" title={all.slice(list.length).map(label).join(' → ')}>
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
        ...sequence(f).flatMap((s) => [s, label(s)]),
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
  const pager = useTablePage(shown, '流程');
  return (
    <section className="main-card" data-testid="knowledge-processes-panel">
      <div className="table-toolbar">
        <div className="filter-pill-bar">
          {['全部流程', '高频使用（≥20次）', '含任一/排除规则'].map((v, i) => (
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
            placeholder="搜索流程名称、适用条件或步骤..."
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
              {['处理流程与版本', '适用条件', '前段可信控制流', '近 30 天使用', '操作'].map((h, i) => (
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
                        <span className="pill pill-neutral mono">{processVersion(f.templateVersion)}</span>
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
        {!shown.length && <p className="k-empty">{flows.length ? '没有匹配的流程' : '暂无处理流程'}</p>}
      </div>
      {pager.footer}
    </section>
  );
}
export function FlowDetail({
  versions,
  close,
  edit,
}: {
  versions: Flow[];
  close: () => void;
  edit: (() => void) | undefined;
}) {
  const [tab, set] = useState(0),
    [index, select] = useState(0);
  const f = versions[index]!;
  const levels = processSpecLevels(f.frontPhaseDefinition);
  const yaml = Object.entries({
    templateKey: f.templateKey,
    templateVersion: f.templateVersion,
    name: f.name,
    description: f.description,
    applicableWorkTypes: f.applicableWorkTypes,
    frontPhaseDefinition: f.frontPhaseDefinition ?? {},
    gateTimeoutHours: f.gateTimeoutHours,
    maxReplans: f.maxReplans,
  })
    .map(([k, v]) => k + ': ' + JSON.stringify(v))
    .join('\n');
  return (
    <Sheet
      title={f.name}
      close={close}
      badges={
        <>
          <span className="pill pill-blue">处理流程</span>
          <span className="pill pill-neutral mono">{processVersion(f.templateVersion)}</span>
        </>
      }
      tabs={
        <div className="drawer-tabs">
          {['流程详情', '版本历史'].map((t, i) => (
            <button
              key={t}
              aria-pressed={i === tab}
              className={'drawer-tab' + (i === tab ? ' active' : '')}
              onClick={() => set(i)}
            >
              {t}
            </button>
          ))}
        </div>
      }
      actions={
        edit &&
        index === 0 && (
          <button className="btn btn-primary btn-sm" onClick={edit}>
            编辑流程
          </button>
        )
      }
    >
      {tab === 1 ? (
        <section className="d-card">
          <h3 className="d-card-title">历史版本 · 进行中的工作保留原版本</h3>
          {versions.map((v, i) => (
            <button
              key={v.id}
              className="ver-row"
              onClick={() => {
                select(i);
                set(0);
              }}
            >
              <b>
                {processVersion(v.templateVersion)} {v.name}
              </b>
              <span>
                {maintainer(v)} · {v.createdAt?.slice(0, 10)} · 近 30 天 {v.usage30d ?? '—'} 次 · 进行中{' '}
                {v.activeCount ?? '—'} 项
              </span>
            </button>
          ))}
        </section>
      ) : (
        <>
          <section className="d-card">
            <h3 className="d-card-title">适用条件</h3>
            {f.description}
            <Conditions flow={f} />
            <div>维护人 {maintainer(f)}</div>
            <div>工单类型 · {work(f)}</div>
            <div>
              规格层级 ·{' '}
              {levels.allowed.map((l) => levelNames[l] + (l === levels.defaultLevel ? '（默认）' : '')).join('、')}
            </div>
          </section>
          <section className="d-card">
            <h3 className="d-card-title">前段可信控制流</h3>
            <Chain flow={f} />
          </section>
          <section className="d-card">
            <h3 className="d-card-title">流程参数</h3>
            <table className="param-table">
              <tbody>
                <tr>
                  <th>确认时限</th>
                  <td>{f.gateTimeoutHours} 小时</td>
                </tr>
                <tr>
                  <th>最多重新规划</th>
                  <td>{f.maxReplans} 次</td>
                </tr>
              </tbody>
            </table>
          </section>
          <Source title={f.templateKey + ' · YAML'} value={yaml} />
        </>
      )}
    </Sheet>
  );
}
export function FlowEditor({
  flow,
  keys,
  save,
  close,
}: {
  flow: Flow | undefined;
  keys: string[];
  save: NonNullable<KnowledgeWebActions['saveProcess']>;
  close: () => void;
}) {
  const [key, setKey] = useState(flow?.templateKey ?? ''),
    [name, setName] = useState(flow?.name ?? ''),
    [description, describe] = useState(flow?.description ?? '');
  const [types, setTypes] = useState<readonly KnowledgeWorkType[]>(flow?.applicableWorkTypes ?? ['feature']),
    [list, setList] = useState(flow ? sequence(flow) : ['spec.draft_tasks']);
  const [hours, timeout] = useState(String(flow?.gateTimeoutHours ?? 24)),
    [max, replans] = useState(String(flow?.maxReplans ?? 2)),
    [dirty, mark] = useState(false);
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
  const [conditions, setConditions] = useState(() => processConditions(flow?.frontPhaseDefinition));
  const originalRole = flow?.frontPhaseDefinition?.['maintainerRole'];
  const [role, setRole] = useState(typeof originalRole === 'string' ? originalRole : '');
  const raw = flow?.frontPhaseDefinition?.['steps'];
  const locked = raw !== undefined && (!Array.isArray(raw) || !raw.every((v) => typeof v === 'string'));
  return (
    <Sheet
      title={flow ? '编辑流程' : '新建流程'}
      badges={
        <span className="pill pill-blue">{flow ? '基于 ' + processVersion(flow.templateVersion) : '处理流程'}</span>
      }
      close={close}
      dirty={dirty}
      submit={flow ? '保存新版本' : '创建流程'}
      save={async () => {
        if (!flow && keys.includes(key.trim())) throw Error('流程标识已存在，请更换标识或编辑已有流程');
        if (!types.length) throw Error('请至少选择一种工单类型');
        if (!name.trim()) throw Error('请填写流程名称');
        if (conditions.some((c) => !c.rules.length)) throw Error('每个条件组至少选择一项规则');
        const definition = { ...flow?.frontPhaseDefinition };
        if (conditions.length) definition['conditions'] = conditions;
        else delete definition['conditions'];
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
            ...(locked ? {} : { steps: list }),
          },
          gateTimeoutHours: Number(hours),
          maxReplans: Number(max),
        });
      }}
    >
      <div className="d-card" onChange={() => mark(true)}>
        <h3 className="d-card-title">基础信息</h3>
        <div className="form-grid">
          <label className="form-field">
            流程名称 *
            <input
              className="input field-input"
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="form-field">
            维护人职责
            <input
              className="input field-input"
              maxLength={40}
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="例如团队负责人"
            />
          </label>
          <label className="form-field">
            流程标识 *
            <input
              className="input field-input mono"
              placeholder="feature-flow"
              required
              readOnly={!!flow}
              pattern="[a-z0-9._\\-]{2,80}"
              title="2 至 80 个小写字母、数字、点、下划线或连字符"
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
          </label>
        </div>
        <label className="form-field">
          流程说明
          <textarea
            className="textarea field-input"
            maxLength={500}
            value={description}
            onChange={(e) => describe(e.target.value)}
          />
        </label>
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
      <ConditionEditor
        value={conditions}
        change={(rows) => {
          mark(true);
          setConditions(rows);
        }}
      />
      <section className="d-card" data-testid="process-spec-levels">
        <h3 className="d-card-title">规格层级</h3>
        <div className="wf-sub">勾选新建工作时可用的层级，至少保留一项。保存后，新工作使用此流程的最新版本。</div>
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
      <section className="d-card">
        <div className="k-between">
          <h3 className="d-card-title">前段可信控制流</h3>
          {!locked && (
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={() => {
                mark(true);
                setList([...list, 'spec.draft_tasks']);
              }}
            >
              <Plus size={13} />
              添加步骤
            </button>
          )}
        </div>
        {locked
          ? '当前步骤包含自定义配置，保存时保留原值。'
          : list.map((step, i) => (
              <div key={i} className="k-row">
                {i + 1}
                <Select
                  className="select k-grow"
                  aria-label={'步骤 ' + (i + 1)}
                  value={step}
                  onValueChange={(value) => {
                    mark(true);
                    setList(list.with(i, value));
                  }}
                >
                  {[...new Set([...Object.keys(steps), step])].map((s) => (
                    <option key={s} value={s}>
                      {label(s)} · {s}
                    </option>
                  ))}
                </Select>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  disabled={list.length === 1}
                  aria-label={'移除步骤 ' + (i + 1)}
                  onClick={() => {
                    mark(true);
                    setList(list.filter((_, j) => i !== j));
                  }}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
      </section>
      <section className="d-card" onChange={() => mark(true)}>
        <h3 className="d-card-title">流程参数</h3>
        <div className="form-grid">
          <label className="form-field">
            确认时限（小时）
            <input
              className="input field-input"
              required
              type="number"
              min={1}
              max={720}
              value={hours}
              onChange={(e) => timeout(e.target.value)}
            />
          </label>
          <label className="form-field">
            最多重新规划（次）
            <input
              className="input field-input"
              required
              type="number"
              min={0}
              max={10}
              value={max}
              onChange={(e) => replans(e.target.value)}
            />
          </label>
        </div>
        <div className="wf-sub">保存后生成新版本，已绑定的工作继续使用原版本。</div>
      </section>
    </Sheet>
  );
}
