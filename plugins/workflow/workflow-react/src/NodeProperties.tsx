import { useState } from 'react';
import { FormError, Button, Checkbox, Input, Select, Textarea } from '@fasrun/ui';
import {
  WorkflowNodeSchema,
  ConditionExpressionSchema,
  WorkflowNodeErrorStrategySchema,
  type ApprovalForm,
  type ConditionExpression,
  type VariableSelector,
  type WorkflowNode,
} from '@fasrun/plugin-workflow-common';
import type { CatalogStep, StudioDefinition } from './studio-api.js';
import { nodeTypes } from './viewer.js';

export const option = (value: string, label = value) => ({ value, label });
export function Choice<T extends string>({
  title,
  value,
  options,
  set,
}: {
  title: string;
  value: T;
  options: readonly (readonly [T, string])[];
  set: (value: T) => void;
}) {
  return (
    <div className="wfs-field">
      {title}
      <Select
        aria-label={title}
        value={value}
        options={options.map(([k, v]) => option(k, v))}
        onChange={(k) => {
          const match = options.find(([id]) => id === k);
          if (match) set(match[0]);
        }}
      />
    </div>
  );
}
function Selector({ v, ids, set }: { v: VariableSelector; ids: string[]; set: (v: VariableSelector) => void }) {
  return (
    <>
      <Choice
        title="变量来源"
        value={v.scope}
        options={[
          ['input', '运行输入'],
          ['node', '节点输出'],
          ['sys', '系统'],
          ['env', '环境'],
          ['loop', '循环'],
        ]}
        set={(scope) => set(scope === 'node' ? { scope, nodeId: ids[0] ?? '', key: v.key } : { scope, key: v.key })}
      />
      {v.scope === 'node' && (
        <Choice
          title="来源节点"
          value={v.nodeId ?? ''}
          options={ids.map((id) => [id, id])}
          set={(nodeId) => set({ ...v, nodeId })}
        />
      )}
      <label>
        变量键
        <Input value={v.key} onChange={(e) => set({ ...v, key: e.target.value })} />
      </label>
    </>
  );
}
type Selectors = Record<string, VariableSelector>;
function Mapping({
  title,
  items,
  ids,
  set,
}: {
  title: string;
  items: Selectors;
  ids: string[];
  set: (value: Selectors) => void;
}) {
  const rows = Object.entries(items);
  const [issue, report] = useState('');
  return (
    <fieldset className="wfs-form">
      <legend>{title}</legend>
      {rows.map(([key, v], index) => (
        <div key={index} className="wfs-form">
          <label>
            参数名
            <Input
              value={key}
              onChange={(e) => {
                const name = e.target.value;
                if (key !== name && Object.hasOwn(items, name)) {
                  report('参数名不可重复');
                  return;
                }
                report('');
                set(Object.fromEntries(rows.map(([k, x]) => [k === key ? name : k, x])));
              }}
            />
          </label>
          <Selector ids={ids} v={v} set={(x) => set({ ...items, [key]: x })} />
          <Button danger onClick={() => set(Object.fromEntries(rows.filter(([k]) => k !== key)))}>
            移除参数
          </Button>
        </div>
      ))}
      {issue && <FormError as="small">{issue}</FormError>}
      <Button
        onClick={() => {
          let n = rows.length + 1;
          while (Object.hasOwn(items, 'arg' + n)) n++;
          set({ ...items, ['arg' + n]: { scope: 'input', key: 'value' } });
        }}
      >
        添加{title}
      </Button>
    </fieldset>
  );
}
function splitOptions(text: string) {
  return text
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}
// Keep line breaks during editing while exposing only normalized, non-empty options to the graph.
function ApprovalOptions({ options, set }: { options: string[]; set: (values: string[]) => void }) {
  const [text, edit] = useState(options.join('\n'));
  return (
    <Textarea
      value={splitOptions(text).join('\n') === options.join('\n') ? text : options.join('\n')}
      onChange={(e) => {
        edit(e.target.value);
        set(splitOptions(e.target.value));
      }}
    />
  );
}
function LimitInput({ value, max, set }: { value: number | undefined; max: number; set: (n: number) => void }) {
  const [empty, clear] = useState(false);
  return (
    <Input
      type="number"
      min={1}
      max={max}
      value={empty ? '' : (value ?? '')}
      onBlur={() => clear(false)}
      onChange={(e) => {
        const raw = e.target.value;
        clear(!raw);
        if (raw) set(Number(raw));
      }}
    />
  );
}
function ApprovalFields({ fields, set }: { fields: ApprovalForm; set: (fields: ApprovalForm) => void }) {
  return (
    <fieldset className="wfs-form">
      <legend>人工审批表单 · {fields.length}/16</legend>
      {fields.map((f, i) => {
        const patch = (values: Partial<typeof f>) => set(fields.map((x, j) => (i === j ? { ...f, ...values } : x)));
        return (
          <div key={i} className="wfs-form wfs-panel">
            <label>
              字段键
              <Input value={f.key} onChange={(e) => patch({ key: e.target.value })} />
            </label>
            <label>
              显示名称
              <Input value={f.label} onChange={(e) => patch({ label: e.target.value })} />
            </label>
            <Choice
              title="字段类型"
              value={f.type}
              options={[
                ['string', '文本'],
                ['number', '数字'],
                ['boolean', '布尔'],
                ['select', '单选'],
              ]}
              set={(type) => patch({ type, options: type === 'select' ? ['通过', '退回'] : undefined })}
            />
            {f.type === 'select' && (
              <label>
                选项（每行一项）
                <ApprovalOptions options={f.options ?? []} set={(options) => patch({ options })} />
              </label>
            )}
            <Checkbox checked={f.required} onChange={(e) => patch({ required: e.target.checked })}>
              必填
            </Checkbox>
            <Button danger onClick={() => set(fields.filter((_, j) => i !== j))}>
              删除字段
            </Button>
          </div>
        );
      })}
      <Button
        disabled={fields.length >= 16}
        onClick={() => {
          const keys = new Set(fields.map((f) => f.key));
          let next = 1;
          while (keys.has('field' + next)) next++;
          set([...fields, { key: 'field' + next, label: '审批意见', type: 'string', required: true }]);
        }}
      >
        添加审批字段
      </Button>
    </fieldset>
  );
}
function JsonEditor({ title, value, commit }: { title: string; value: unknown; commit: (raw: unknown) => void }) {
  const [text, set] = useState(() => JSON.stringify(value, null, 2));
  const [error, fail] = useState(false);
  return (
    <label>
      {title}
      <Textarea
        rows={5}
        value={text}
        onChange={(e) => {
          set(e.target.value);
          try {
            commit(JSON.parse(e.target.value));
            fail(false);
          } catch {
            fail(true);
          }
        }}
      />
      {error && (
        <FormError data-invalid-json as="small">
          请修正 JSON 格式或字段
        </FormError>
      )}
    </label>
  );
}
function Predicate({ value, set }: { value: ConditionExpression; set: (x: ConditionExpression) => void }) {
  const [advanced, toggle] = useState(!('must' in value && value.must.length === 1 && 'condition' in value.must[0]!));
  const leaf = 'must' in value ? value.must[0] : undefined;
  const params = leaf && 'condition' in leaf ? leaf.params : undefined;
  const key = leaf && 'condition' in leaf ? leaf.condition : 'field.equals';
  const defaults: Record<string, Record<string, unknown>> = {
    'number.gte': { min: 0 },
    'number.lte': { max: 0 },
    'field.in': { values: [] },
    'path.matches_prefix': { prefix: 'src/' },
  };
  return (
    <fieldset className="wfs-form">
      <legend>判定条件</legend>
      {advanced ? (
        <JsonEditor title="条件表达式 JSON" value={value} commit={(x) => set(ConditionExpressionSchema.parse(x))} />
      ) : (
        <>
          <Choice
            title="条件"
            value={key}
            options={[
              'field.equals',
              'number.gte',
              'number.lte',
              'list.contains',
              'field.in',
              'path.matches_prefix',
            ].map((k) => [k, k])}
            set={(condition) =>
              set({
                must: [
                  {
                    condition,
                    params: { field: params?.field ?? 'value', ...(defaults[condition] ?? { value: true }) },
                  },
                ],
              })
            }
          />
          <label>
            输入字段
            <Input
              value={typeof params?.field === 'string' ? params.field : ''}
              onChange={(e) => set({ must: [{ condition: key, params: { ...params, field: e.target.value } }] })}
            />
          </label>
          <JsonEditor
            key={key}
            title="条件参数 JSON"
            value={Object.fromEntries(Object.entries(params ?? {}).filter(([k]) => k !== 'field'))}
            commit={(x) => {
              if (!x || typeof x !== 'object' || Array.isArray(x)) throw Error();
              set({ must: [{ condition: key, params: { ...x, field: params?.field ?? 'value' } }] });
            }}
          />
          <Button onClick={() => toggle(true)}>编辑组合条件</Button>
        </>
      )}
    </fieldset>
  );
}
function Members({
  ids,
  value,
  set,
  title,
}: {
  ids: string[];
  value: string[];
  set: (rows: string[]) => void;
  title: string;
}) {
  return (
    <fieldset className="wfs-form">
      <legend>{title}</legend>
      {!ids.length && <small>先添加其他节点</small>}
      {ids.map((id) => (
        <Checkbox
          key={id}
          checked={value.includes(id)}
          onChange={(e) => set(e.target.checked ? [...value, id] : value.filter((v) => v !== id))}
        >
          {id}
        </Checkbox>
      ))}
    </fieldset>
  );
}
export function stepFields(s: CatalogStep) {
  const waitKind =
    s.key === 'workflow.human' ? ('human' as const) : s.key === 'workflow.timer' ? ('timer' as const) : undefined;
  return {
    catalogKey: s.key,
    catalogVersion: s.version,
    waitKind,
    approvalFormSchema: undefined,
    resumeAt: undefined,
    delaySec: waitKind === 'timer' ? 60 : undefined,
  };
}
export function NodeProperties({
  node: n,
  ids,
  steps,
  childrenDefs,
  set,
}: {
  node: WorkflowNode;
  ids: string[];
  steps: CatalogStep[];
  childrenDefs: StudioDefinition[];
  set: (next: WorkflowNode) => void;
}) {
  const target = (title: string, value: string, change: (id: string) => void, optional = false) => (
    <Choice
      title={title}
      value={value}
      set={change}
      options={[...(optional ? [['', '无'] as const] : []), ...ids.map((id) => [id, id] as const)]}
    />
  );
  const defaults = (
    value: unknown,
    apply: (
      value: Extract<
        NonNullable<Extract<WorkflowNode, { kind: 'step' }>['errorStrategy']>,
        { mode: 'default_value' }
      >['defaultOutputs'],
    ) => void,
  ) => (
    <JsonEditor
      title="默认输出 JSON"
      value={value ?? {}}
      commit={(x) => {
        const parsed = WorkflowNodeErrorStrategySchema.parse({ mode: 'default_value', defaultOutputs: x });
        if (parsed.mode === 'default_value') apply(parsed.defaultOutputs);
      }}
    />
  );
  return (
    <div className="wfs-form">
      <strong>
        {nodeTypes[n.kind]} · {n.id}
      </strong>
      {n.kind === 'step' && (
        <>
          <Choice
            title="步骤与版本"
            value={n.catalogKey + '@' + n.catalogVersion}
            options={steps.map((s) => [s.key + '@' + s.version, s.key + ' @ ' + s.version])}
            set={(key) => {
              const s = steps.find((x) => x.key + '@' + x.version === key);
              if (s) set({ ...n, ...stepFields(s) });
            }}
          />
          <Choice
            title="等待类型"
            value={n.waitKind ?? ''}
            options={
              n.catalogKey === 'workflow.human' || n.catalogKey === 'workflow.timer'
                ? [
                    ['human', '人工审批'],
                    ['timer', '定时唤醒'],
                  ]
                : [
                    ['', '无'],
                    ['human', '人工审批'],
                    ['timer', '定时唤醒'],
                    ['webhook', 'Webhook'],
                    ['external_check', '外部检查'],
                  ]
            }
            set={(kind) => {
              const builtin =
                (n.catalogKey === 'workflow.human' || n.catalogKey === 'workflow.timer') &&
                steps.find((s) => s.key === 'workflow.' + kind);
              set({
                ...n,
                ...(builtin ? stepFields(builtin) : {}),
                waitKind: kind || undefined,
                approvalFormSchema: undefined,
                resumeAt: undefined,
                delaySec: kind === 'timer' ? 60 : undefined,
              });
            }}
          />
          {n.waitKind === 'human' && (
            <ApprovalFields
              fields={n.approvalFormSchema ?? []}
              set={(approvalFormSchema) => set({ ...n, approvalFormSchema })}
            />
          )}
          {n.waitKind === 'timer' && (
            <>
              <Choice
                title="唤醒方式"
                options={[
                  ['delay', '延迟'],
                  ['fixed', '指定时间'],
                ]}
                value={n.resumeAt === undefined ? 'delay' : 'fixed'}
                set={(mode) =>
                  set({
                    ...n,
                    delaySec: mode === 'delay' ? 60 : undefined,
                    resumeAt: mode === 'fixed' ? new Date(Date.now() + 3600000).toISOString() : undefined,
                  })
                }
              />
              {n.resumeAt === undefined ? (
                <label>
                  延迟秒数
                  <LimitInput max={604800} value={n.delaySec} set={(delaySec) => set({ ...n, delaySec })} />
                </label>
              ) : (
                <label>
                  唤醒时间（ISO 8601）
                  <Input value={n.resumeAt} onChange={(e) => set({ ...n, resumeAt: e.target.value })} />
                </label>
              )}
            </>
          )}
          <Choice
            title="失败策略"
            value={n.errorStrategy?.mode ?? 'abort'}
            options={[
              ['abort', '中止'],
              ['default_value', '使用默认值'],
              ['fail_branch', '转失败分支'],
            ]}
            set={(mode) =>
              set({
                ...n,
                errorStrategy:
                  mode === 'abort'
                    ? { mode }
                    : mode === 'default_value'
                      ? { mode, defaultOutputs: {} }
                      : { mode, targetStepId: ids[0] ?? '' },
              })
            }
          />
          {n.errorStrategy?.mode === 'fail_branch' &&
            target('失败目标', n.errorStrategy.targetStepId, (targetStepId) =>
              set({ ...n, errorStrategy: { mode: 'fail_branch', targetStepId } }),
            )}
          {n.errorStrategy?.mode === 'default_value' &&
            defaults(n.errorStrategy.defaultOutputs, (defaultOutputs) =>
              set({ ...n, errorStrategy: { mode: 'default_value', defaultOutputs } }),
            )}
        </>
      )}
      {n.kind === 'sub_workflow' && (
        <>
          <Choice
            title="已发布子流程"
            value={n.definitionId}
            options={childrenDefs.map((d) => [d.id, d.name + ' · v' + d.version])}
            set={(definitionId) => set({ ...n, definitionId })}
          />
          {target('完成后转入', n.next ?? '', (next) => set({ ...n, next: next || undefined }), true)}
          <Choice
            title="子流程失败"
            value={n.onError ?? 'abort'}
            options={[
              ['abort', '中止'],
              ['default_value', '使用默认值'],
            ]}
            set={(onError) => set({ ...n, onError })}
          />
          {n.onError === 'default_value' &&
            defaults(n.defaultValue, (defaultValue) => set(WorkflowNodeSchema.parse({ ...n, defaultValue })))}
        </>
      )}
      {n.kind === 'branch' && (
        <>
          <Predicate value={n.condition} set={(condition) => set({ ...n, condition })} />
          {target('命中分支', n.trueTarget, (trueTarget) => set({ ...n, trueTarget }))}
          {target('未命中分支', n.falseTarget, (falseTarget) => set({ ...n, falseTarget }))}
        </>
      )}
      {n.kind === 'parallel' && (
        <>
          {n.branches.map((branch, i) => (
            <div key={i}>
              <Members
                title={'分支 ' + (i + 1)}
                ids={ids}
                value={branch}
                set={(next) => set({ ...n, branches: n.branches.map((b, j) => (i === j ? next : b)) })}
              />
              <Button
                disabled={n.branches.length === 1}
                onClick={() => set({ ...n, branches: n.branches.filter((_, j) => i !== j) })}
              >
                移除分支
              </Button>
            </div>
          ))}
          <Button disabled={n.branches.length >= 20} onClick={() => set({ ...n, branches: [...n.branches, []] })}>
            添加分支
          </Button>
          <Mapping title="聚合变量" items={n.aggregator} ids={ids} set={(aggregator) => set({ ...n, aggregator })} />
        </>
      )}
      {(n.kind === 'bounded_loop' || n.kind === 'iteration') && (
        <Members title="循环体" ids={ids} value={n.body} set={(body) => set({ ...n, body })} />
      )}
      {n.kind === 'bounded_loop' && (
        <>
          <label>
            最大循环次数
            <LimitInput max={50} value={n.maxIterations} set={(maxIterations) => set({ ...n, maxIterations })} />
          </label>
          <Mapping
            title="循环变量"
            items={n.loopVariables}
            ids={ids}
            set={(loopVariables) => set({ ...n, loopVariables })}
          />
          <Mapping title="循环更新" items={n.updates} ids={ids} set={(updates) => set({ ...n, updates })} />
          <Predicate value={n.exitCondition} set={(exitCondition) => set({ ...n, exitCondition })} />
        </>
      )}
      {n.kind === 'iteration' && (
        <>
          <Choice
            title="异常处理"
            value={n.errorMode}
            options={[
              ['terminated', '终止'],
              ['continue_on_error', '继续并保留空值'],
              ['remove_abnormal_output', '移除异常项'],
            ]}
            set={(errorMode) => set({ ...n, errorMode })}
          />
          <fieldset className="wfs-form">
            <legend>输入数组</legend>
            <Selector ids={ids} v={n.source} set={(source) => set({ ...n, source })} />
          </fieldset>
          <fieldset className="wfs-form">
            <legend>迭代输出</legend>
            <Selector ids={ids} v={n.output} set={(output) => set({ ...n, output })} />
          </fieldset>
        </>
      )}
      <Mapping title="输入参数" items={n.inputs} ids={ids} set={(inputs) => set({ ...n, inputs })} />
      <Members title="依赖连线" ids={ids} value={n.dependsOn} set={(dependsOn) => set({ ...n, dependsOn })} />
    </div>
  );
}
