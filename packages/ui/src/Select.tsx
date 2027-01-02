import { showLayer } from './top-layer.js';
import { useFasrunConfig } from './ConfigProvider.js';
import { Input } from './Input.js';
import {
  createContext,
  useContext,
  Children,
  isValidElement,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
} from 'react';
import { Avatar } from './UserAvatar.js';
import { LoadingIndicator } from './Loading.js';
import { Check, ChevronDown, X } from './icons.js';

export interface SelectProps {
  native?: false;
  children?: ReactNode;
  options?: readonly { value: string; label: string; disabled?: boolean; description?: string }[];
  showSearch?: boolean;
  onChange?: (value: string) => void;
  status?: 'error';
  bordered?: boolean;
  autoFocus?: boolean;
  allowClear?: boolean;
  value?: string;
  defaultValue?: string | undefined;
  onValueChange?: (value: string) => void;
  name?: string;
  required?: boolean;
  searchable?: boolean;
  /** Clear only the filter, retaining the selected option. */
  clearableSearch?: boolean;
  showArrow?: boolean;
  loading?: boolean;
  'aria-invalid'?: boolean;
  groupLabel?: string;
  openOnFocus?: boolean;
  placeholder?: string;
  renderOption?: (value: string, text: string) => ReactNode;
  hidden?: boolean;
  disabled?: boolean;
  className?: string | undefined;
  style?: CSSProperties;
  id?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'data-testid'?: string;
}
interface Option {
  'data-search'?: string;
  value?: string;
  disabled?: boolean;
  children: ReactNode;
  lang?: string;
}

/** Combobox with optional editable filtering. Option children describe the choices and are never mounted as native controls. */
export const MemberSearchOnly = createContext(false);
// Preserve native form submission, optgroups, browser validity and multiple selection.
export function Select(props: SelectProps | (React.ComponentPropsWithRef<'select'> & { native: true })) {
  if (props.native) {
    const { native, className, ...rest } = props;
    return (
      <select {...rest} data-fr-native={native} className={['fr-native-select', className].filter(Boolean).join(' ')} />
    );
  }
  return <Combobox {...props} />;
}

function Combobox({
  options: items,
  showSearch,
  onChange,
  status,
  bordered = true,
  allowClear,
  children = items?.map((item) => (
    <option key={item.value} value={item.value} disabled={item.disabled} data-search={item.description}>
      {item.label}
    </option>
  )),
  value,
  defaultValue,
  onValueChange,
  name,
  disabled: disabledProp,
  loading,
  clearableSearch,
  showArrow = true,
  required,
  hidden,
  searchable = showSearch,
  groupLabel,
  openOnFocus = true,
  placeholder,
  renderOption,
  className,
  ...props
}: SelectProps) {
  if (status === 'error') props['aria-invalid'] = true;
  const { renderEmpty } = useFasrunConfig();
  const id = useId();
  const disabled = disabledProp || loading;
  const indicator = loading ? <LoadingIndicator /> : showArrow ? <ChevronDown size={14} aria-hidden="true" /> : null;
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, filter] = useState('');
  const menu = useRef<HTMLSpanElement>(null);
  const [draft, setDraft] = useState(defaultValue);
  const [active, setActive] = useState<number | null>(null);
  const search = useRef({ time: 0, text: '' });
  const options = Children.toArray(children).flatMap((child) => {
    if (!isValidElement<Option>(child) || child.type !== 'option') return [];
    const text = Children.toArray(child.props.children)
      .filter((node) => typeof node === 'string' || typeof node === 'number')
      .join('');
    return [{ ...child.props, text, value: child.props.value ?? text }];
  });
  if (allowClear) options.unshift({ value: '', text: placeholder ?? '清空', children: placeholder ?? '清空' });
  const first = options.findIndex((o) => !o.disabled);
  const index = options.findIndex((o) => o.value === (value ?? draft));
  const current = index < 0 && !placeholder ? first : index;
  const restricted = useContext(MemberSearchOnly) && !!groupLabel;
  const matches = (text: string) =>
    !searchable || ((!restricted || !!query.trim()) && text.toLowerCase().includes(query.trim().toLowerCase()));
  const visible = options.map((o, i) => ({ ...o, i })).filter((o) => matches(o.text + ' ' + (o['data-search'] ?? '')));
  const choices = visible.filter((o) => !o.disabled);
  const cursor = choices.find((o) => o.i === active) ?? choices[0];
  const selected = options[current];
  const open = active !== null && !disabled && !hidden && first >= 0;
  const initial = selected?.disabled || current < 0 ? first : current;
  function close() {
    filter('');
    setActive(null);
  }
  function choose(i: number) {
    const next = options[i];
    if (!next || next.disabled) return;
    close();
    if (current !== i) {
      setDraft(next.value);
      onValueChange?.(next.value);
      onChange?.(next.value);
    }
    button.current?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    const el = input.current ?? button.current;
    if (!el?.form) return;
    const reset = () => {
      setDraft(defaultValue);
      close();
    };
    const form = el.form;
    form.addEventListener('reset', reset);
    return () => form.removeEventListener('reset', reset);
  }, [defaultValue]);
  useLayoutEffect(() => {
    const el = input.current ?? button.current,
      list = menu.current;
    if (!open || !el || !list) return;
    // The top layer keeps the list out of scrolling/overflow containers, including modal dialogs.
    showLayer(list);
    const control = el.closest('.fr-select-search') ?? el;
    function position() {
      if (!el || !list) return;
      const r = control.getBoundingClientRect();
      const below = window.innerHeight - r.bottom - 14,
        above = r.top - 14;
      const width = Math.min(window.innerWidth - 16, Math.max(r.width, 150));
      const limit = groupLabel ? 268 : 250;
      const flip = below < Math.min(list.scrollHeight, limit) && above > below;
      Object.assign(list.style, {
        width: width + 'px',
        maxHeight: Math.max(48, Math.min(limit, flip ? above : below)) + 'px',
        left: Math.max(8, Math.min(r.left, window.innerWidth - 8 - width)) + 'px',
        top: flip ? 'auto' : r.bottom + 3 + 'px',
        bottom: flip ? window.innerHeight - r.top + 3 + 'px' : 'auto',
      });
    }
    function outside(e: Event) {
      if (e.target instanceof Node && !list?.contains(e.target) && !control.contains(e.target)) close();
    }
    position();
    const selectedItem = list.querySelector<HTMLElement>('[aria-selected=true]');
    if (selectedItem && !groupLabel) {
      list.scrollTop = selectedItem.offsetTop - (list.clientHeight - selectedItem.offsetHeight) / 2;
    }
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      if (list.isConnected) list.hidePopover?.();
    };
  }, [open, groupLabel]);
  useLayoutEffect(() => {
    if (!open || active === null) return;
    const list = menu.current;
    const item = list?.querySelector('[data-active=true]');
    if (!list || !(item instanceof HTMLElement)) return;
    if (item === list.querySelector('[role=option]')) list.scrollTop = 0;
    else if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop;
    if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight;
  }, [open, active, query]);
  return (
    <>
      {name && <Input type="hidden" name={name} disabled={disabled} value={selected?.value ?? ''} />}
      {searchable ? (
        <span
          data-borderless={!bordered || undefined}
          className={'fr-select fr-select-search field-frame ' + (className ?? '')}
          hidden={hidden}
        >
          <Input
            variant="embedded"
            {...props}
            ref={input}
            disabled={disabled || first < 0}
            autoComplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-busy={loading}
            aria-required={required}
            aria-expanded={open}
            aria-controls={open ? id : undefined}
            aria-activedescendant={open && cursor ? id + '-' + cursor.i : undefined}
            value={open ? query : (selected?.text ?? '')}
            placeholder={placeholder ?? selected?.text}
            onFocus={openOnFocus ? () => setActive(initial) : undefined}
            onClick={() => {
              if (!open) setActive(initial);
            }}
            onBlur={close}
            onChange={(e) => {
              filter(e.target.value);
              setActive(-1);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Tab') {
                close();
                return;
              }
              if (!['Enter', 'ArrowDown', 'ArrowUp', 'Escape'].includes(e.key) || (!open && e.key === 'Escape')) return;
              e.preventDefault();
              e.stopPropagation();
              if (e.key === 'Escape') close();
              else if (!open) setActive(initial);
              else if (e.key === 'Enter') {
                if (cursor) choose(cursor.i);
              } else if (cursor) {
                const next = choices.indexOf(cursor) + (e.key === 'ArrowDown' ? 1 : -1);
                setActive(choices[next]?.i ?? cursor.i);
              }
            }}
          />
          {indicator}
          {clearableSearch && open && query && (
            <button
              type="button"
              className="fr-select-clear"
              aria-label="清空搜索"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                filter('');
                setActive(initial);
                input.current?.focus({ preventScroll: true });
              }}
            >
              <X size={11} aria-hidden="true" />
            </button>
          )}
        </span>
      ) : (
        <button
          {...props}
          ref={button}
          data-borderless={!bordered || undefined}
          type="button"
          hidden={hidden}
          className={'fr-select ' + (className ?? '')}
          role="combobox"
          aria-busy={loading}
          aria-required={required}
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          aria-activedescendant={open ? id + '-' + active : undefined}
          disabled={disabled || first < 0}
          onBlur={() => setActive(null)}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true });
            setActive(open ? null : initial);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Tab') {
              setActive(null);
              return;
            }
            if (e.key === 'Escape' && !open) return;
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            const keys = ['Enter', ' ', 'Escape', 'ArrowDown', 'ArrowUp', 'Home', 'End'];
            if (!keys.includes(e.key) && e.key.length !== 1) return;
            e.stopPropagation();
            e.preventDefault();
            if (e.key === 'Escape') setActive(null);
            else if (e.key === 'Enter' || e.key === ' ') {
              if (open && active !== null) choose(active);
              else setActive(initial);
            } else if (e.key === 'Home') setActive(first);
            else if (e.key === 'End') setActive(options.findLastIndex((o) => !o.disabled));
            else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              if (!open || active === null) {
                setActive(initial);
                return;
              }
              const delta = e.key === 'ArrowDown' ? 1 : -1;
              for (let i = active + delta; i >= 0 && i < options.length; i += delta)
                if (!options[i]?.disabled) {
                  setActive(i);
                  break;
                }
            } else {
              const now = Date.now();
              const text = (now - search.current.time < 650 ? search.current.text : '') + e.key.toLowerCase();
              search.current = { time: now, text };
              const i = options.findIndex((o) => !o.disabled && o.text.toLowerCase().startsWith(text));
              if (i >= 0) setActive(i);
            }
          }}
        >
          <span>{selected?.children ?? placeholder ?? '—'}</span>
          {indicator}
        </button>
      )}
      {open && (
        <span
          ref={menu}
          id={id}
          popover="manual"
          className={groupLabel ? 'fr-select-list fr-select-grouped' : 'fr-select-list'}
          role="listbox"
          aria-label={
            props['aria-label'] ?? (input.current ?? button.current)?.labels?.[0]?.textContent ?? selected?.text
          }
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {groupLabel && (
            <span className="fr-select-heading" aria-hidden="true">
              {groupLabel}
            </span>
          )}
          {!visible.length && (
            <span role="option" aria-disabled="true">
              {restricted && !query.trim() ? '输入姓名或邮箱搜索成员' : (renderEmpty?.('Select') ?? '无匹配项')}
            </span>
          )}
          {visible.map(({ i, ...o }) => (
            <span
              id={id + '-' + i}
              key={o.value}
              role="option"
              lang={o.lang}
              aria-selected={i === current}
              aria-disabled={o.disabled}
              data-active={cursor?.i === i}
              onClick={() => choose(i)}
            >
              {renderOption ? renderOption(o.value, o.text) : o.children}
              {i === current && !groupLabel && (
                <Check aria-hidden="true" className="fr-select-check" size={16} strokeWidth={2.5} />
              )}
            </span>
          ))}
        </span>
      )}
    </>
  );
}

type MemberOption = { id: string; name: string; email: string };
export function MemberSelect({
  members,
  ...props
}: Pick<SelectProps, 'aria-label' | 'value' | 'onValueChange' | 'placeholder' | 'disabled' | 'name' | 'id'> & {
  members: readonly MemberOption[];
}) {
  const byId = new Map(members.map((m) => [m.id, m]));
  return (
    <Select
      {...props}
      searchable
      groupLabel="成员"
      openOnFocus={false}
      renderOption={(id) => {
        const m = byId.get(id)!;
        return (
          <>
            <Avatar.Member size="option" name={m.name} memberId={id} decorative />
            <span className="fr-member-name" title={m.name}>
              {m.name}
            </span>
            <span className="fr-member-email" title={m.email}>
              ({m.email})
            </span>
          </>
        );
      }}
    >
      {members.map((m) => (
        <option key={m.id} value={m.id}>
          {m.name} {m.email}
        </option>
      ))}
    </Select>
  );
}
