import { Button, Plus, Select } from '@fasrun/ui';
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
    <Button
      variant="rimless"
      embedded
      className="btn btn-ghost btn-xs"
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={remove}
    >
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
    </Button>
  );
}
export function ruleDrafts(flow?: ProcessTemplateView): ProcessCondition[] {
  return flow ? processConditions(flow.frontPhaseDefinition) : [{ type: 'all', rules: [] }];
}
export function ConditionEditor({
  value,
  change,
  simulate,
}: {
  value: ProcessCondition[];
  change: (rows: ProcessCondition[]) => void;
  simulate: () => void;
}) {
  return (
    <div className="flow-stack">
      <div className="k-between">
        <strong>适用条件 · 各组需同时满足</strong>
        <div className="k-row">
          <Button
            variant="rimless"
            embedded
            type="button"
            className="btn btn-secondary btn-xs verify-route"
            onClick={simulate}
          >
            🧪 试运行验证
          </Button>
          <Button
            variant="rimless"
            embedded
            type="button"
            className="btn btn-secondary btn-xs"
            disabled={value.length >= 8}
            onClick={() => change([...value, { type: 'all', rules: [] }])}
          >
            <Plus size={13} />
            添加条件组
          </Button>
        </div>
      </div>
      {value.map(({ type, rules }, i) => (
        <div key={i} className="process-rules">
          <div className="k-between">
            <Select
              aria-label={'条件组 ' + (i + 1)}
              value={type}
              onValueChange={(next) => change(value.with(i, { type: next as ProcessCondition['type'], rules }))}
            >
              {Object.entries(PROCESS_GROUPS).map(([k, name]) => (
                <option key={k} value={k}>
                  {name}
                </option>
              ))}
            </Select>
            <RemoveRow label={'删除条件组 ' + (i + 1)} remove={() => change(value.filter((_, j) => i !== j))} />
          </div>
          <div className="process-rule-list" role="group" aria-label="可用规则">
            {(Object.keys(PROCESS_RULES) as (keyof typeof PROCESS_RULES)[]).map((key) => {
              const selected = rules.includes(key);
              return (
                <Button
                  variant="rimless"
                  embedded
                  type="button"
                  key={key}
                  data-rule={key}
                  aria-pressed={selected}
                  onClick={() =>
                    change(value.with(i, { type, rules: selected ? rules.filter((r) => r !== key) : [...rules, key] }))
                  }
                >
                  {selected ? '✓ ' : ''}
                  {PROCESS_RULES[key]}
                </Button>
              );
            })}
          </div>
        </div>
      ))}
      {!value.some((g) => g.rules.length) && (
        <small className="wf-sub">未配置条件时按工单类型匹配，空组不会保存。</small>
      )}
    </div>
  );
}
