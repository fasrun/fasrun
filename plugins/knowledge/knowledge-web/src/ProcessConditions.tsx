import { Plus, Select } from '@fasrun/ui';
import {
  PROCESS_RULES,
  PROCESS_GROUPS,
  processConditions,
  type ProcessCondition,
} from '@fasrun/plugin-knowledge-common';
import type { ProcessTemplateView } from './types.js';

export function groupsFor(flow: ProcessTemplateView) {
  const rules = processConditions(flow.frontPhaseDefinition);
  if (rules.length)
    return rules.map(({ type, rules }) => ({ type, text: rules.map((key) => PROCESS_RULES[key]).join('；') }));
  const types = flow.applicableWorkTypes;
  return [
    {
      type: types.length > 1 ? ('any' as const) : ('all' as const),
      text:
        '工单类型 = ' +
        types
          .map((t) => ({ feature: '新功能', bug: '缺陷修复', maintenance: '维护', exploration: '技术调研' })[t])
          .join('、'),
    },
  ];
}

export function Conditions({ flow }: { flow: ProcessTemplateView }) {
  return (
    <div className="process-conditions">
      {groupsFor(flow).map(({ type, text }, i) => (
        <div className="cond-line" key={i}>
          <span className={'pill pill-' + { all: 'green', any: 'blue', none: 'red' }[type]}>
            {PROCESS_GROUPS[type]}
          </span>
          <span>{text}</span>
        </div>
      ))}
    </div>
  );
}

export function RemoveRow({ label, disabled, remove }: { label: string; disabled?: boolean; remove: () => void }) {
  return (
    <button className="btn btn-ghost btn-xs" type="button" aria-label={label} disabled={disabled} onClick={remove}>
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.6"
        fill="none"
        aria-hidden="true"
      >
        <path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7" />
      </svg>
    </button>
  );
}
export type RuleDraft = { type: ProcessCondition['type']; text: string };
export function ruleDrafts(flow?: ProcessTemplateView): RuleDraft[] {
  const rows = processConditions(flow?.frontPhaseDefinition);
  if (!flow) return [{ type: 'all', text: '' }];
  return rows.map(({ type, rules }) => ({ type, text: rules.map((rule) => PROCESS_RULES[rule]).join('；') }));
}
const normalize = (text: string) => text.replace(/\s+/g, '').replaceAll('>=', '≥').replaceAll('＝', '=');
const rulesByName = new Map(
  (Object.keys(PROCESS_RULES) as (keyof typeof PROCESS_RULES)[]).map((key) => [normalize(PROCESS_RULES[key]), key]),
);
export function parseRules(rows: RuleDraft[]): ProcessCondition[] {
  return rows
    .filter((row) => row.text.trim())
    .map(({ type, text }) => {
      const entries = text.split(/[;；]/).map(normalize).filter(Boolean);
      if (!entries.length) throw Error('请填写有效的适用条件');
      const rules = entries.map((entry) => {
        const rule = rulesByName.get(entry);
        if (!rule) throw Error('无法识别条件「' + entry + '」，请从可用规则中选择');
        return rule;
      });
      return { type, rules: [...new Set(rules)] };
    });
}
export function ConditionEditor({ value, change }: { value: RuleDraft[]; change: (rows: RuleDraft[]) => void }) {
  return (
    <section className="d-card">
      <div className="k-between">
        <h3 className="d-card-title">适用条件（自动匹配规则）</h3>
        <button
          type="button"
          className="btn btn-secondary btn-xs"
          disabled={value.length >= 8}
          onClick={() => change([...value, { type: 'all', text: '' }])}
        >
          <Plus size={13} />
          添加条件
        </button>
      </div>
      {value.map(({ type, text }, i) => {
        const update = (next: string) => change(value.with(i, { type, text: next }));
        return (
          <div className="process-edit-row" key={i}>
            <Select
              className="select"
              aria-label={'条件组 ' + (i + 1)}
              value={type}
              onValueChange={(next) => change(value.with(i, { type: next as ProcessCondition['type'], text }))}
            >
              {Object.entries(PROCESS_GROUPS).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
            <div className="process-rules">
              <input
                type="text"
                aria-label={'适用条件 ' + (i + 1)}
                className="input"
                placeholder="例如：工单类型 = 缺陷；规模 = 标准"
                value={text}
                onChange={(e) => update(e.target.value)}
              />
              <div className="process-rule-list" role="group" aria-label="可用规则">
                {Object.values(PROCESS_RULES).map((name) => {
                  const items = text
                    .split(/[;；]/)
                    .map((r) => r.trim())
                    .filter(Boolean);
                  const selected = items.some((r) => normalize(r) === normalize(name));
                  return (
                    <button
                      type="button"
                      key={name}
                      aria-pressed={selected}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() =>
                        update(
                          (selected ? items.filter((r) => normalize(r) !== normalize(name)) : [...items, name]).join(
                            '；',
                          ),
                        )
                      }
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
            </div>
            <RemoveRow label={'删除条件组 ' + (i + 1)} remove={() => change(value.filter((_, j) => j !== i))} />
          </div>
        );
      })}
      {!value.length && <small className="wf-sub">未配置条件时按工单类型匹配。</small>}
    </section>
  );
}
