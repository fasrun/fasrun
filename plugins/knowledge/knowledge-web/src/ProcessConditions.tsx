import { Plus, Select, X } from '@fasrun/ui';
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

export function ConditionEditor({
  value,
  change,
}: {
  value: ProcessCondition[];
  change: (rows: ProcessCondition[]) => void;
}) {
  return (
    <section className="d-card">
      <div className="k-between">
        <h3 className="d-card-title">适用条件</h3>
        <button
          type="button"
          className="btn btn-secondary btn-xs"
          disabled={value.length >= 8}
          onClick={() => change([...value, { type: 'all', rules: [] }])}
        >
          <Plus size={13} />
          添加条件组
        </button>
      </div>
      {!value.length && <p className="wf-sub">未配置条件组时，按所选工单类型展示适用条件。</p>}
      {value.map(({ type, rules }, i) => (
        <div className="process-condition-edit" key={i}>
          <div className="k-between">
            <Select
              aria-label={'条件组 ' + (i + 1)}
              value={type}
              onValueChange={(next) => change(value.with(i, { type: next as ProcessCondition['type'], rules }))}
            >
              {Object.entries(PROCESS_GROUPS).map(([id, text]) => (
                <option key={id} value={id}>
                  {text}
                </option>
              ))}
            </Select>
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              aria-label={'删除条件组 ' + (i + 1)}
              onClick={() => change(value.filter((_, index) => index !== i))}
            >
              <X size={14} />
            </button>
          </div>
          <div className="k-row">
            {(Object.keys(PROCESS_RULES) as (keyof typeof PROCESS_RULES)[]).map((rule) => (
              <label key={rule} className="chapter-chip">
                <input
                  type="checkbox"
                  checked={rules.includes(rule)}
                  onChange={(e) =>
                    change(
                      value.with(i, {
                        type,
                        rules: e.target.checked ? [...rules, rule] : rules.filter((r) => r !== rule),
                      }),
                    )
                  }
                />
                {PROCESS_RULES[rule]}
              </label>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
