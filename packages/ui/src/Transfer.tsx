import { useState, type CSSProperties, type ReactNode } from 'react';
import { User as UserIcon, UserPlus, X } from 'lucide-react';
import { Input } from './Input.js';
import { Checkbox } from './Checkbox.js';
import { Button } from './components.js';
import { Action } from './Action.js';
import { Select, type SelectProps } from './Select.js';
import { Avatar } from './UserAvatar.js';
import { Highlight } from './Highlight.js';
import { Empty } from './Primitives.js';
import { Loading } from './Loading.js';
import { useFasrunLocale } from './locale.js';

export interface OptionProps {
  content: string;
  avatarContent?: ReactNode;
  keyword?: string;
  icon?: ReactNode;
  description?: string;
  extra?: string;
  tag?: ReactNode;
  className?: string;
  style?: CSSProperties;
  descWrapPrefix?: string;
  descWrapSuffix?: string;
  showHighlightOnDescription?: boolean;
  showHighlightOnExtra?: boolean;
}
export function Option({
  content,
  keyword = '',
  icon,
  avatarContent,
  description,
  extra,
  tag,
  className,
  style,
  descWrapPrefix = '(',
  descWrapSuffix = ')',
  showHighlightOnDescription,
  showHighlightOnExtra,
}: OptionProps) {
  const en = useFasrunLocale() === 'en';
  return (
    <span className={['fr-option', className].filter(Boolean).join(' ')} style={style}>
      {icon}
      <span>
        <span>
          {avatarContent ?? <Highlight keyword={keyword}>{content}</Highlight>}
          {description && (
            <small>
              {descWrapPrefix}
              <Highlight keyword={showHighlightOnDescription ? keyword : ''}>{description}</Highlight>
              {descWrapSuffix}
            </small>
          )}
          {tag && <em>{tag === 'self' ? (en ? 'Me' : '自己') : tag}</em>}
        </span>
        {extra && (
          <small>
            <Highlight keyword={showHighlightOnExtra ? keyword : ''}>{extra}</Highlight>
          </small>
        )}
      </span>
    </span>
  );
}
type Member = {
  value: string;
  label: string;
  avatar?: string;
  disabled?: boolean;
  description?: string;
  tag?: ReactNode;
};
export interface UserSelectProps extends Omit<SelectProps, 'options'> {
  options: readonly Member[];
  showModal?: boolean;
  modalTooltip?: string;
  onShowModal?: () => void;
}
export function UserSelect({ options, showModal, onShowModal, modalTooltip, ...props }: UserSelectProps) {
  const en = useFasrunLocale() === 'en';
  const select = (
    <Select
      searchable
      placeholder={en ? 'Select member' : '选择成员'}
      groupLabel={en ? 'Members' : '成员'}
      options={options}
      renderOption={(v, text) => {
        const o = options.find((o) => o.value === v);
        return o ? (
          <Option
            icon={<Avatar content={o.label} size="nano" src={o.avatar} tooltipProps={false} />}
            content={o.label}
            tag={o.tag}
            {...(o.description ? { description: o.description } : {})}
          />
        ) : (
          text
        );
      }}
      {...props}
    />
  );
  return showModal ? (
    <span className="fr-user-select">
      {select}
      <Button
        iconOnly
        disabled={props.disabled}
        title={modalTooltip ?? (en ? 'Select members, groups or departments' : '选择成员、用户组、部门')}
        onClick={onShowModal}
      >
        <UserPlus size={16} />
      </Button>
    </span>
  ) : (
    select
  );
}
export interface TransferItem {
  id: string;
  content?: string;
  name?: string;
  title?: string;
  label?: string;
  description?: string;
  email?: string;
  avatar?: string;
  icon?: ReactNode;
  tag?: ReactNode;
  disabled?: boolean;
  children?: readonly TransferItem[];
}
export interface TransferTab {
  key: string;
  label?: ReactNode;
  title?: ReactNode;
  name?: string;
  nodeData?: readonly TransferItem[];
  data?: readonly TransferItem[];
}
export interface TransferPanelConfig {
  title?: ReactNode;
  style?: CSSProperties;
  showHeader?: boolean;
  showSearch?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
}
export interface TransferProps {
  dataSource?: readonly TransferItem[] | readonly TransferTab[];
  tabs?: readonly TransferTab[];
  value?: readonly TransferItem[];
  defaultKeys?: readonly string[];
  requiredSelectedValue?: readonly TransferItem[];
  disabled?: boolean;
  loading?: boolean;
  maxCheckedSize?: number;
  onExceed?: (limit: number) => void;
  style?: CSSProperties;
  className?: string;
  leftConfig?: TransferPanelConfig & { showSelectAll?: boolean };
  rightConfig?: TransferPanelConfig & { allowClear?: boolean };
  height?: CSSProperties['height'];
  allowClear?: boolean;
  showSearch?: boolean;
  title?: ReactNode;
  activeTabKey?: string;
  onSearch?: (keyword: string, tab?: TransferTab) => void;
  onTabChange?: (key: string) => void;
  onChange?: (items: TransferItem[]) => void;
}
function nameOf(o: TransferItem) {
  return o.content ?? o.name ?? o.label ?? o.title ?? o.id;
}
function nodes(o: TransferItem): TransferItem[] {
  return o.children?.length ? o.children.flatMap(nodes) : [o];
}
function TransferPanels({
  members,
  dataSource = [],
  tabs,
  value,
  defaultKeys = [],
  requiredSelectedValue = [],
  disabled,
  loading,
  maxCheckedSize = Infinity,
  onExceed,
  style,
  className,
  leftConfig,
  rightConfig,
  height,
  allowClear = rightConfig?.allowClear ?? true,
  showSearch = leftConfig?.showSearch ?? true,
  title = rightConfig?.title,
  activeTabKey,
  onSearch,
  onTabChange,
  onChange,
}: TransferProps & { members: boolean }) {
  const en = useFasrunLocale() === 'en';
  const groups =
    tabs ??
    (dataSource[0] && 'key' in dataSource[0]
      ? (dataSource as readonly TransferTab[])
      : [{ key: 'all', nodeData: dataSource as readonly TransferItem[] }]);
  const [tab, setTab] = useState(groups[0]?.key),
    [query, filter] = useState(''),
    [selectedQuery, searchSelected] = useState('');
  const active = groups.find((g) => g.key === (activeTabKey ?? tab)) ?? groups[0];
  const items = (g: TransferTab) => g.nodeData ?? g.data ?? [];
  function matches(o: TransferItem, keyword: string) {
    return [nameOf(o), o.description, o.email].join(' ').toLowerCase().includes(keyword.trim().toLowerCase());
  }
  const all = new Map(groups.flatMap((g) => items(g).flatMap(nodes)).map((o) => [o.id, o]));
  const [keys, set] = useState(defaultKeys);
  const selected = new Map(
    [...(value ?? keys.flatMap((k) => all.get(k) ?? [])), ...requiredSelectedValue].map((o) => [o.id, o]),
  );
  const locked = (o: TransferItem) => !!disabled || o.disabled || requiredSelectedValue.some((v) => v.id === o.id);
  function update(next: Map<string, TransferItem>) {
    if (disabled || loading) return;
    if (next.size > maxCheckedSize && next.size > selected.size) {
      onExceed?.(maxCheckedSize);
      return;
    }
    if (value === undefined) set([...next.keys()]);
    onChange?.([...next.values()]);
  }
  function member(o: TransferItem, keyword = '') {
    const name = nameOf(o),
      desc = o.description ?? o.email;
    return (
      <Option
        keyword={keyword}
        content={name}
        icon={
          o.icon ??
          (members || o.avatar ? <Avatar content={name} size="mini" src={o.avatar} tooltipProps={false} /> : null)
        }
        {...(desc ? { description: desc } : {})}
        tag={o.tag}
        showHighlightOnDescription
      />
    );
  }
  function render(o: TransferItem): ReactNode {
    if (o.children?.length && !query)
      return (
        <details key={o.id} open>
          <summary>{nameOf(o)}</summary>
          {o.children.map(render)}
        </details>
      );
    return (
      <Checkbox
        key={o.id}
        checked={selected.has(o.id)}
        disabled={locked(o) || !!loading}
        onChange={(e) => {
          const next = new Map(selected);
          if (e.currentTarget.checked) next.set(o.id, o);
          else next.delete(o.id);
          update(next);
        }}
      >
        {member(o, query)}
      </Checkbox>
    );
  }
  const source = active ? items(active) : [];
  const visible = query ? source.flatMap(nodes).filter((o) => matches(o, query)) : source;
  const results = [...selected.values()].filter((o) => matches(o, selectedQuery));
  const available = visible.flatMap(nodes).filter((o) => !locked(o));
  const checkedCount = available.filter((o) => selected.has(o.id)).length;
  const selectAll = (checked: boolean) => {
    const next = new Map(selected);
    for (const o of available) {
      if (checked) next.set(o.id, o);
      else next.delete(o.id);
    }
    update(next);
  };
  return (
    <div className={['fr-transfer', className].filter(Boolean).join(' ')} style={{ height, ...style }}>
      <section style={leftConfig?.style}>
        {(leftConfig?.showHeader !== false || groups.length > 1) && (
          <div className="fr-section-title">
            {groups.length > 1 ? (
              <span>
                {groups.map((g) => (
                  <Action
                    key={g.key}
                    type={g === active ? 'primary' : 'text'}
                    aria-pressed={g === active}
                    onClick={() => {
                      setTab(g.key);
                      filter('');
                      if (query) onSearch?.('', g);
                      onTabChange?.(g.key);
                    }}
                  >
                    {g.label ?? g.title ?? g.name ?? g.key}
                  </Action>
                ))}
              </span>
            ) : (
              <strong>
                {leftConfig?.title ?? (en ? 'All' : '全部')} ({source.flatMap(nodes).length})
              </strong>
            )}
          </div>
        )}
        {showSearch && (
          <Input.Search
            aria-label={en ? 'Search' : '搜索待选项'}
            placeholder={leftConfig?.searchPlaceholder ?? (en ? 'Search' : '搜索')}
            value={query}
            onChange={(e) => {
              filter(e.currentTarget.value);
              onSearch?.(e.currentTarget.value, active);
            }}
          />
        )}
        {leftConfig?.showSelectAll && (
          <Checkbox
            disabled={!available.length || !!loading}
            checked={checkedCount > 0 && checkedCount === available.length}
            indeterminate={checkedCount > 0 && checkedCount < available.length}
            onChange={(e) => selectAll(e.currentTarget.checked)}
          >
            {en ? 'Select all' : '全选'}
          </Checkbox>
        )}
        <div>
          {loading ? (
            <Loading />
          ) : visible.length ? (
            visible.map(render)
          ) : (
            <Empty compact title={leftConfig?.emptyText} />
          )}
        </div>
      </section>
      <section style={rightConfig?.style}>
        {rightConfig?.showHeader !== false && (
          <div className="fr-section-title">
            <strong>
              {title ?? (en ? 'Selected' : '已选')} ({selected.size})
            </strong>
            {allowClear && (
              <Action
                disabled={!!loading || [...selected.values()].every(locked)}
                onClick={() => update(new Map([...selected].filter(([, o]) => locked(o))))}
              >
                {en ? 'Clear' : '清空'}
              </Action>
            )}
          </div>
        )}
        {rightConfig?.showSearch && (
          <Input.Search
            aria-label={en ? 'Search selected' : '搜索已选项'}
            placeholder={rightConfig.searchPlaceholder ?? (en ? 'Search selected' : '搜索已选项')}
            value={selectedQuery}
            onChange={(e) => searchSelected(e.currentTarget.value)}
          />
        )}
        <div>
          {results.length ? (
            results.map((o) => (
              <div key={o.id}>
                {member(o, selectedQuery)}
                <Button
                  size="sm"
                  variant="rimless"
                  iconOnly
                  aria-label={(en ? 'Remove ' : '移除') + nameOf(o)}
                  disabled={locked(o) || !!loading}
                  onClick={() => {
                    const next = new Map(selected);
                    next.delete(o.id);
                    update(next);
                  }}
                >
                  <X size={14} />
                </Button>
              </div>
            ))
          ) : (
            <Empty compact title={rightConfig?.emptyText} />
          )}
        </div>
      </section>
    </div>
  );
}
export function Transfer(props: TransferProps) {
  return <TransferPanels {...props} members={false} />;
}
export function UserTransfer(props: TransferProps) {
  return <TransferPanels {...props} members />;
}
// Keep the existing User icon callable without mutating the Lucide export.
export const User = Object.assign(
  function User(props: React.ComponentProps<typeof UserIcon>) {
    return <UserIcon {...props} />;
  },
  { Select: UserSelect, Transfer: UserTransfer },
);
