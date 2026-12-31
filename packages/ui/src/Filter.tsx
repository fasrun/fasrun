import { Fragment, useId, useRef, useState } from 'react';
import { CircleMinus, CirclePlus, Plus } from 'lucide-react';
import { Button } from './components.js';
import { Input } from './Input.js';
import { Select } from './Select.js';
import { DatePicker } from './DatePicker.js';
import { Tag } from './Tag.js';
import { useFasrunLocale } from './locale.js';

export interface FilterField {
  key: string;
  label: string;
  type: 'text' | 'number' | 'tags' | 'members' | 'options' | 'date' | 'duration';
  options?: readonly { label: string; value: string }[];
}
const operators = {
  contains: ['包含', 'contains'],
  notContains: ['不包含', 'does not contain'],
  eq: ['等于', 'is'],
  ne: ['不等于', 'is not'],
  gte: ['大于等于', 'greater than or equal to'],
  lte: ['小于等于', 'less than or equal to'],
  between: ['介于', 'is between'],
};
type Operator = keyof typeof operators;
export interface FilterCondition {
  id: string;
  field: string;
  operator: Operator;
  /** Ranges have two entries. Relative dates use today±N. Durations use [days, hours, minutes, sign]. */
  values: readonly string[];
}
export type FilterGroup = readonly FilterCondition[];
export interface FilterProps {
  fields: readonly FilterField[];
  value: readonly FilterGroup[];
  onValueChange: (groups: FilterGroup[]) => void;
  resultCount?: number;
}
function choices(field: FilterField): Operator[] {
  switch (field.type) {
    case 'duration':
      return ['eq', 'gte', 'lte'];
    case 'date':
    case 'number':
      return ['eq', 'ne', 'gte', 'lte', 'between'];
    default:
      return ['contains', 'notContains', 'eq', 'ne'];
  }
}
function describe(field: FilterField, values: readonly string[], en: boolean) {
  if (field.type === 'duration')
    return (values[3] ?? '') + [0, 1, 2].map((i) => (values[i] || '0') + (['d', 'h', 'm'][i] ?? '')).join(' ');
  return values
    .map(
      (v) =>
        field.options?.find((o) => o.value === v)?.label ??
        (field.type === 'date' ? v.replace(/^today/, en ? 'Today' : '今天') : v),
    )
    .join(en ? ', ' : '、');
}
function ConditionValue({
  field,
  row,
  update,
  en,
}: {
  field: FilterField;
  row: FilterCondition;
  update: (v: string[]) => void;
  en: boolean;
}) {
  const { values } = row;
  const [draft, setDraft] = useState('');
  const set = (i: number, v: string) => {
    const next = Array.from({ length: Math.max(i + 1, values.length) }, (_, n) => values[n] ?? '');
    next[i] = v;
    update(next);
  };
  const toggle = (v: string) => update(values.includes(v) ? values.filter((item) => item !== v) : [...values, v]);
  const options = field.options ?? [];
  if (field.type === 'options')
    return (
      <div className="fr-filter-checks">
        {options.map((o) => (
          <label key={o.value}>
            <input type="checkbox" checked={values.includes(o.value)} onChange={() => toggle(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    );
  if (field.type === 'members' || field.type === 'tags') {
    const add = () => {
      const v = draft.trim();
      if (v && !values.includes(v)) toggle(v);
      setDraft('');
    };
    return (
      <div className="fr-filter-tags">
        {values.map((v) => {
          const label = options.find((o) => o.value === v)?.label ?? v;
          return (
            <Tag
              key={v}
              variant="selector"
              {...(field.type === 'members' ? { avatar: { name: label } } : {})}
              onRemove={() => toggle(v)}
            >
              {label}
            </Tag>
          );
        })}
        {field.options ? (
          <Select
            aria-label={field.label}
            value=""
            searchable
            placeholder={en ? 'Add' : '添加'}
            onValueChange={(v) => {
              if (v) toggle(v);
            }}
          >
            {options
              .filter((o) => !values.includes(o.value))
              .map((o) => (
                <option value={o.value} key={o.value}>
                  {o.label}
                </option>
              ))}
          </Select>
        ) : (
          <Input
            aria-label={field.label}
            variant="embedded"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={add}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                add();
              }
            }}
          />
        )}
      </div>
    );
  }
  if (field.type === 'duration')
    return (
      <div className="fr-filter-duration">
        <label>
          <input type="checkbox" checked={values[3] === '-'} onChange={(e) => set(3, e.target.checked ? '-' : '')} />
          {en ? 'Negative' : '负值'}
        </label>
        {(en ? ['d', 'h', 'm'] : ['天', '时', '分']).map((unit, i) => (
          <label key={unit}>
            <Input type="number" min={0} value={values[i] ?? ''} onChange={(e) => set(i, e.target.value)} />
            {unit}
          </label>
        ))}
      </div>
    );
  return (
    <div className="fr-filter-values">
      {(row.operator === 'between' ? [0, 1] : [0]).map((i) => {
        const v = values[i] ?? '',
          relative = v.startsWith('today');
        const label = field.label + ' ' + (i + 1);
        return (
          <div className="fr-filter-item" key={i}>
            {field.type === 'date' ? (
              <>
                <Select
                  aria-label={label + (en ? ' type' : '类型')}
                  value={relative ? 'relative' : 'exact'}
                  onValueChange={(val) => set(i, val === 'relative' ? 'today+0' : '')}
                >
                  <option value="exact">{en ? 'Exact date' : '指定日期'}</option>
                  <option value="relative">{en ? 'Dynamic date' : '相对日期'}</option>
                </Select>
                {relative ? (
                  <label>
                    {en ? 'Today' : '今天'}
                    <Input
                      aria-label={label}
                      type="number"
                      value={v.slice(5).replace(/^\+/, '')}
                      onChange={(e) => set(i, 'today' + (e.target.value.startsWith('-') ? '' : '+') + e.target.value)}
                    />
                    {en ? 'd' : '天'}
                  </label>
                ) : (
                  <DatePicker aria-label={label} value={v} onValueChange={(day) => set(i, day)} />
                )}
              </>
            ) : (
              <Input
                aria-label={label}
                type={field.type === 'number' ? 'number' : 'text'}
                value={v}
                onChange={(e) => set(i, e.target.value)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

/** AND within each group, OR across groups. Evaluation and the result count belong to the data source. */
export function Filter({ fields, value, onValueChange, resultCount }: FilterProps) {
  const uid = useId(),
    seq = useRef(0),
    en = useFasrunLocale() === 'en';
  const first = fields[0];
  if (!first) return null;
  const create = (): FilterCondition => ({
    id: uid + '-' + ++seq.current,
    field: first.key,
    operator: choices(first)[0]!,
    values: [],
  });
  const change = (i: number, rows: FilterGroup) =>
    onValueChange(value.map((g, n) => (i === n ? rows : g)).filter((g) => g.length));
  const remove = (i: number, id: string) =>
    change(
      i,
      value[i]!.filter((r) => r.id !== id),
    );
  const fieldFor = (row: FilterCondition) => fields.find((f) => f.key === row.field) ?? first;
  const or = en ? 'or' : '或';
  return (
    <div className="fr-filter">
      {value.map((group, i) => (
        <Fragment key={i}>
          {i > 0 && <div className="fr-filter-divider">{or}</div>}
          {group.map((row) => {
            const field = fieldFor(row);
            const patch = (v: Partial<FilterCondition>) =>
              change(
                i,
                group.map((r) => (r === row ? { ...row, ...v } : r)),
              );
            return (
              <div className="fr-filter-row" key={row.id}>
                <button
                  type="button"
                  aria-label={en ? 'Remove condition' : '删除条件'}
                  onClick={() => remove(i, row.id)}
                >
                  <CircleMinus size={22} strokeWidth={1} />
                </button>
                <span>{en ? 'And' : '且'}</span>
                <Select
                  aria-label={en ? 'Field' : '筛选字段'}
                  value={row.field}
                  onValueChange={(key) => {
                    const next = fields.find((f) => f.key === key);
                    if (next) patch({ field: key, operator: choices(next)[0]!, values: [] });
                  }}
                >
                  {fields.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label={en ? 'Operator' : '运算符'}
                  value={row.operator}
                  onValueChange={(op) =>
                    patch({
                      operator: op as Operator,
                      values: op !== 'between' && row.operator === 'between' ? row.values.slice(0, 1) : row.values,
                    })
                  }
                >
                  {choices(field).map((op) => (
                    <option key={op} value={op}>
                      {operators[op][en ? 1 : 0]}
                    </option>
                  ))}
                </Select>
                <div className="fr-filter-value">
                  <ConditionValue
                    key={row.field}
                    field={field}
                    row={row}
                    update={(values) => patch({ values })}
                    en={en}
                  />
                </div>
              </div>
            );
          })}
          <button type="button" className="fr-filter-add" onClick={() => change(i, [...group, create()])}>
            <CirclePlus size={22} strokeWidth={1} />
            {en ? 'Add condition' : '添加条件'}
          </button>
        </Fragment>
      ))}
      <Button variant="dashed" startIcon={<Plus />} onClick={() => onValueChange([...value, [create()]])}>
        {en ? 'Add condition group' : '添加条件组'}
      </Button>
      {resultCount !== undefined && (
        <div className="fr-filter-results">
          <span aria-live="polite">{en ? resultCount + ' matching results' : '共 ' + resultCount + ' 条结果'}</span>
          {value.map((group, i) => (
            <Fragment key={i}>
              {i > 0 && or}
              {group.map((row) => {
                const field = fieldFor(row);
                return (
                  <Tag key={row.id} variant="selector" onRemove={() => remove(i, row.id)}>
                    {field.label + ' ' + operators[row.operator][en ? 1 : 0] + ' ' + describe(field, row.values, en)}
                  </Tag>
                );
              })}
            </Fragment>
          ))}
          {!!value.length && (
            <Button variant="link" onClick={() => onValueChange([])}>
              {en ? 'Clear conditions' : '清空条件'}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
