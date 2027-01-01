import { useState, useRef, type CSSProperties } from 'react';
import { ChevronRight, ChevronDown, X } from 'lucide-react';
import { Input } from './Input.js';
import { Checkbox } from './Checkbox.js';
import { Empty } from './Primitives.js';
import { Popover } from './Popover.js';
import { useFasrunConfig } from './ConfigProvider.js';
type Key = string | number;
export type TreeSelectNode = {
  key: Key;
  title: string;
  children?: readonly TreeSelectNode[];
  disabled?: boolean;
  selectable?: boolean;
};
export type CascaderOption = {
  value: Key;
  label: string;
  children?: readonly CascaderOption[];
  disabled?: boolean;
  selectable?: boolean;
};
interface Common {
  placeholder?: string;
  disabled?: boolean;
  showSearch?: boolean;
  allowClear?: boolean;
  className?: string;
  style?: CSSProperties;
  status?: 'error' | 'warning';
  bordered?: boolean;
  onSearch?: (text: string) => void;
  onClear?: () => void;
  'aria-label'?: string;
}
export type CascaderProps = Common & {
  options: readonly CascaderOption[];
  changeOnSelect?: boolean;
  expandTrigger?: 'click' | 'hover';
  tree?: boolean;
} & (
    | {
        multiple?: false;
        value?: readonly Key[];
        defaultValue?: readonly Key[];
        onChange?: (path: Key[], options: CascaderOption[]) => void;
      }
    | {
        multiple: true;
        value?: readonly (readonly Key[])[];
        defaultValue?: readonly (readonly Key[])[];
        onChange?: (paths: Key[][], options: CascaderOption[][]) => void;
      }
  );
type Path = CascaderOption[];
const keys = (path: Path) => path.map((o) => o.value);
const text = (path: Path) => path.map((o) => o.label).join(' / ');
function paths(options: readonly CascaderOption[], parents: Path = []): Path[] {
  return options.flatMap((o) => {
    const path = [...parents, o];
    return [path, ...paths(o.children ?? [], path)];
  });
}
function matches(path: Path, values: readonly Key[]) {
  return path.length === values.length && path.every((o, i) => o.value === values[i]);
}
export function Cascader(props: CascaderProps) {
  const { locale, icons } = useFasrunConfig(),
    en = locale === 'en';
  const {
    options,
    tree,
    showSearch,
    disabled,
    allowClear = true,
    status,
    placeholder = en ? 'Please select' : '请选择',
  } = props;
  const [one, set] = useState<readonly Key[]>(props.multiple ? [] : (props.defaultValue ?? [])),
    [many, setMany] = useState<readonly (readonly Key[])[]>(props.multiple ? (props.defaultValue ?? []) : []);
  const [branch, expand] = useState<Path>([]),
    [query, search] = useState(''),
    [open, show] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const all = paths(options);
  const selected = (props.multiple ? (props.value ?? many) : [props.value ?? one]).flatMap((v) =>
    all.filter((p) => matches(p, v)),
  );
  function update(next: Path[]) {
    if (props.multiple) {
      setMany(next.map(keys));
      props.onChange?.(next.map(keys), next);
    } else {
      const path = next[0] ?? [];
      set(keys(path));
      props.onChange?.(keys(path), path);
    }
  }
  function choose(path: Path) {
    const last = path.at(-1)!;
    const parent = !!last.children?.length;
    if (parent) expand(path);
    if (
      last.selectable === false ||
      path.some((v) => v.disabled) ||
      (parent && !props.changeOnSelect && !tree && !props.multiple)
    )
      return;
    if (props.multiple) {
      const leaves =
        parent && !tree
          ? all.filter((p) => !p.at(-1)?.children?.length && p.includes(last) && !p.some((v) => v.disabled))
          : [path];
      const rest = selected.filter((p) => !leaves.includes(p));
      update(leaves.every((p) => selected.includes(p)) ? rest : [...rest, ...leaves]);
    } else {
      update([path]);
      if (!parent || tree) {
        show(false);
        button.current?.focus();
      }
    }
  }
  function row(path: Path) {
    const item = path.at(-1)!;
    const children = !!item.children?.length,
      active = branch.includes(item),
      checked = selected.includes(path);
    const blocked = path.some((o) => o.disabled);
    const label = query ? text(path) : item.label;
    const toggle = () => expand(active && tree ? path.slice(0, -1) : path);
    return (
      <span
        key={JSON.stringify(keys(path))}
        data-active={active || checked}
        className="fr-tree-row"
        style={tree && !query ? { paddingInlineStart: 8 + 16 * (path.length - 1) } : undefined}
        onMouseEnter={() => {
          if (!blocked && props.expandTrigger === 'hover') expand(path);
        }}
      >
        {tree && children && (
          <button type="button" disabled={blocked} aria-expanded={active} aria-label={item.label} onClick={toggle}>
            {active ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        )}
        {props.multiple && (
          <Checkbox
            aria-label={label}
            checked={
              checked ||
              (!tree &&
                children &&
                all
                  .filter((p) => p.includes(item) && !p.at(-1)?.children?.length && !p.some((o) => o.disabled))
                  .every((p) => selected.includes(p)))
            }
            disabled={blocked || item.selectable === false}
            onChange={() => choose(path)}
          />
        )}
        <button
          type="button"
          disabled={blocked || (!children && item.selectable === false)}
          aria-pressed={checked}
          onClick={() =>
            children && ((!tree && props.multiple) || item.selectable === false) ? toggle() : choose(path)
          }
        >
          {label}
          {!tree && children && (icons.expand ?? <ChevronRight size={14} />)}
        </button>
      </span>
    );
  }
  const filtered = all.filter(
    (p) =>
      text(p).toLowerCase().includes(query.trim().toLowerCase()) &&
      (tree || props.changeOnSelect || !p.at(-1)?.children?.length),
  );
  const cols = [...Array(branch.length + 1).keys()]
    .map((depth) =>
      all.filter((path) => path.length === depth + 1 && path.slice(0, -1).every((o, i) => branch[i] === o)),
    )
    .filter((c) => c.length);
  const label = selected.map((p) => (tree ? p.at(-1)?.label : text(p))).join('、');
  return (
    <span
      className={['fr-path-picker', props.className].filter(Boolean).join(' ')}
      style={props.style}
      data-borderless={props.bordered === false || undefined}
      data-status={status}
    >
      <Popover
        open={open && !disabled}
        onOpenChange={(next) => {
          search('');
          show(next);
          if (next) expand(selected[0]?.slice(0, -1) ?? []);
        }}
        placement="bottomLeft"
        arrow={false}
        content={
          <span className="fr-path-panel">
            {showSearch && (
              <Input.Search
                autoFocus
                aria-label={en ? 'Search' : '搜索'}
                value={query}
                onChange={(e) => {
                  search(e.target.value);
                  props.onSearch?.(e.target.value);
                }}
              />
            )}
            {!filtered.length ? (
              <Empty compact />
            ) : (
              <span>
                {query ? (
                  <span>{filtered.map(row)}</span>
                ) : tree ? (
                  <span>{all.filter((p) => p.slice(0, -1).every((o) => branch.includes(o))).map(row)}</span>
                ) : (
                  cols.map((col, i) => <span key={i}>{col.map(row)}</span>)
                )}
              </span>
            )}
          </span>
        }
      >
        <button
          ref={button}
          type="button"
          aria-label={props['aria-label'] ?? (label || placeholder)}
          disabled={disabled}
          aria-expanded={open && !disabled}
          aria-haspopup="dialog"
          aria-invalid={status === 'error'}
          data-empty={!label}
        >
          <span title={label}>{label || placeholder}</span>
          <ChevronDown size={14} />
        </button>
      </Popover>
      {allowClear && !disabled && selected.length > 0 && (
        <button
          type="button"
          aria-label={en ? 'Clear' : '清空'}
          onClick={() => {
            update([]);
            props.onClear?.();
            button.current?.focus();
          }}
        >
          <X size={14} />
        </button>
      )}
    </span>
  );
}
export interface TreeSelectProps extends Common {
  treeData: readonly TreeSelectNode[];
  value?: Key | readonly Key[];
  defaultValue?: Key | readonly Key[];
  multiple?: boolean;
  treeCheckable?: boolean;
  onChange?: (value: Key | Key[] | undefined) => void;
}
function convert(nodes: readonly TreeSelectNode[]): CascaderOption[] {
  return nodes.map(({ key, title, children, ...rest }) => ({
    label: title,
    value: key,
    ...rest,
    ...(children ? { children: convert(children) } : {}),
  }));
}
export function TreeSelect({
  treeData,
  value,
  defaultValue,
  multiple,
  treeCheckable,
  onChange,
  ...rest
}: TreeSelectProps) {
  const [draft, set] = useState(defaultValue);
  const options = convert(treeData),
    all = paths(options);
  const path = (key: Key | undefined) => keys(all.find((p) => p.at(-1)?.value === key) ?? []);
  const v = value ?? draft;
  function commit(next: Key | Key[] | undefined) {
    if (value === undefined) set(next);
    onChange?.(next);
  }
  return multiple || treeCheckable ? (
    <Cascader
      {...rest}
      tree
      multiple
      options={options}
      value={(Array.isArray(v) ? v : []).map(path)}
      onChange={(values) => commit(values.map((p) => p.at(-1)!))}
    />
  ) : (
    <Cascader
      {...rest}
      tree
      options={options}
      value={path(typeof v === 'object' ? v[0] : v)}
      onChange={(values) => commit(values.at(-1))}
    />
  );
}
