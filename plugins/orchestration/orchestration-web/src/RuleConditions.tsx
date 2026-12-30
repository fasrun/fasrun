import { Button, Input, Select } from '@fasrun/ui';
import {
  CONDITION_OPERATORS,
  type ProactiveConditionGroup,
  type ConditionClause,
} from '@fasrun/plugin-orchestration-common';

export const groups = { must: '全部满足', should: '任一满足', mustNot: '均不满足' };
export const operators = {
  eq: '等于',
  neq: '不等于',
  in: '属于',
  not_in: '不属于',
  contains: '包含',
  not_contains: '不包含',
  gte: '大于等于',
  lte: '小于等于',
  exists: '存在',
};
const keys = Object.keys(groups) as (keyof ProactiveConditionGroup)[];
export function RuleConditions({
  group,
  change,
}: {
  group: ProactiveConditionGroup;
  change: (g: ProactiveConditionGroup) => void;
}) {
  const total = keys.reduce((n, k) => n + group[k].length, 0);
  return (
    <section className="pw-form" aria-label="条件组">
      <small>
        可用字段包括 eventType、severity、branch、labels 和 assignee。集合值以逗号分隔，最多添加 32 个条件。
      </small>
      {keys.map((k) => {
        const rows = group[k];
        const update = (next: ConditionClause[]) => change({ ...group, [k]: next });
        return (
          <div className="pw-box pw-form" key={k}>
            <div className="pw-line">
              <strong>{groups[k]}</strong>
              <Button
                size="sm"
                disabled={total >= 32}
                onClick={() => update([...rows, { field: '', operator: 'eq', value: '' }])}
              >
                添加{groups[k]}条件
              </Button>
            </div>
            {rows.map((c, i) => {
              const patch = (p: Partial<ConditionClause>) =>
                update(rows.map((row, j) => (i === j ? { ...row, ...p } : row)));
              const name = groups[k] + (i + 1);
              return (
                <div key={i} className="pw-clause">
                  <Input
                    required
                    aria-label={name + '字段'}
                    placeholder="字段"
                    maxLength={100}
                    value={c.field}
                    onChange={(e) => patch({ field: e.target.value })}
                  />
                  <Select
                    aria-label={name + '操作符'}
                    value={c.operator}
                    onValueChange={(v) =>
                      patch({
                        operator: v as ConditionClause['operator'],
                        value:
                          v === 'exists'
                            ? undefined
                            : c.operator === 'exists'
                              ? ''
                              : Array.isArray(c.value) && !['in', 'not_in'].includes(v)
                                ? c.value.join(',')
                                : c.value,
                      })
                    }
                  >
                    {CONDITION_OPERATORS.map((op) => (
                      <option key={op} value={op}>
                        {operators[op]}
                      </option>
                    ))}
                  </Select>
                  {c.operator !== 'exists' ? (
                    <Input
                      required
                      aria-label={name + '值'}
                      placeholder="匹配值"
                      maxLength={500}
                      value={String(c.value ?? '')}
                      onChange={(e) => patch({ value: e.target.value })}
                    />
                  ) : (
                    <span />
                  )}
                  <Button size="sm" onClick={() => update(rows.filter((_, j) => j !== i))}>
                    移除
                  </Button>
                </div>
              );
            })}
          </div>
        );
      })}
    </section>
  );
}
