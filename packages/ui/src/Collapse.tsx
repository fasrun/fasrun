import { Children, isValidElement, useId, useState, type ReactNode, type CSSProperties } from 'react';
import { ChevronRight } from 'lucide-react';
type Key = number | string;
export interface CollapsePanelProps {
  header: ReactNode;
  children?: ReactNode;
  showArrow?: boolean;
  extra?: ReactNode;
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
  forceRender?: boolean;
}
export interface CollapseProps {
  children?: ReactNode;
  items?: readonly (CollapsePanelProps & { key: Key })[];
  accordion?: boolean;
  activeKey?: Key | readonly Key[];
  defaultActiveKey?: Key | readonly Key[];
  onChange?: (key: string | string[]) => void;
  expandIconPosition?: 'start' | 'end';
  expandIcon?: (panel: CollapsePanelProps & { isActive: boolean }) => ReactNode;
  destroyInactivePanel?: boolean;
  className?: string;
  style?: CSSProperties;
}
function Panel({ children }: CollapsePanelProps) {
  return <>{children}</>;
}
function Section({
  item,
  open,
  toggle,
  options,
}: {
  item: CollapsePanelProps;
  open: boolean;
  toggle: () => void;
  options: CollapseProps;
}) {
  const id = useId();
  const [visited, setVisited] = useState(open);
  if (open && !visited) setVisited(true);
  const end = options.expandIconPosition === 'end';
  return (
    <div className={item.className} style={item.style}>
      <div className="fr-collapse-head">
        <button
          id={id}
          type="button"
          aria-controls={id + '-body'}
          aria-expanded={open}
          disabled={item.disabled}
          onClick={toggle}
        >
          {item.showArrow !== false && (
            <span aria-hidden="true">
              {options.expandIcon ? options.expandIcon({ ...item, isActive: open }) : <ChevronRight size={16} />}
            </span>
          )}
          {item.header}
        </button>
        {!end && item.extra}
      </div>
      <div id={id + '-body'} role="region" aria-labelledby={id} hidden={!open}>
        {(open || item.forceRender || (visited && !options.destroyInactivePanel)) && item.children}
      </div>
    </div>
  );
}
function normalize(keys: Key | readonly Key[]) {
  return Array.isArray(keys) ? keys.map(String) : [String(keys)];
}
function Panels(props: CollapseProps) {
  const { accordion, children, items, defaultActiveKey, activeKey, onChange, className, style } = props;
  const list = items ? [...items] : [];
  if (!items)
    Children.forEach(children, (c, i) => {
      if (isValidElement<CollapsePanelProps>(c)) list.push({ ...c.props, key: c.key ?? i });
    });
  const [state, set] = useState(() => normalize(defaultActiveKey ?? (accordion && list[0] ? [list[0].key] : [])));
  const keys = activeKey === undefined ? state : normalize(activeKey);
  return (
    <div
      className={['fr-collapse', className].filter(Boolean).join(' ')}
      style={style}
      data-position={props.expandIconPosition}
    >
      {list.map((item) => {
        const id = String(item.key),
          open = accordion ? keys[0] === id : keys.includes(id);
        return (
          <Section
            key={id}
            item={item}
            options={props}
            open={open}
            toggle={() => {
              const next = accordion ? (open ? [] : [id]) : open ? keys.filter((k) => k !== id) : [...keys, id];
              if (activeKey === undefined) set(next);
              onChange?.(accordion ? (next[0] ?? '') : next);
            }}
          />
        );
      })}
    </div>
  );
}
export const Collapse = Object.assign(Panels, { Panel });
