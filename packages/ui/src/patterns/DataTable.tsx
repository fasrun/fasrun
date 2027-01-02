import { useState, type ReactNode, type ComponentProps, type CSSProperties } from 'react';
import { TablePagination, usePagedRows } from '../TablePagination.js';
import { Button } from '../components.js';
import { Checkbox } from '../Checkbox.js';
import { Empty } from '../Primitives.js';
import { createMessages, useFasrunLocale } from '../locale.js';
const messages = createMessages({
  选择本页: ['Select this page', '選擇本頁'],
  选择: ['Select', '選擇'],
  操作: ['Actions', '操作'],
});
type Key = string | number;
export interface DataColumn<T> {
  key: string;
  title: ReactNode;
  width?: CSSProperties['width'];
  align?: 'left' | 'right' | 'center';
  numeric?: boolean;
  sortable?: boolean | ((a: T, b: T) => number);
  render?: (row: T, index: number) => ReactNode;
}
export interface TableSort {
  key: string;
  direction: 'asc' | 'desc';
}
export interface DataTableProps<T> {
  columns: readonly DataColumn<T>[];
  rows: readonly T[];
  rowKey: ((row: T) => Key) | keyof T;
  loading?: boolean;
  empty?: ReactNode;
  selectable?: boolean;
  selectedKeys?: readonly Key[];
  onSelectionChange?: (keys: Key[]) => void;
  sort?: TableSort | null;
  onSortChange?: (sort: TableSort) => void;
  rowActions?: (row: T) => ReactNode;
  onRowClick?: (row: T) => void;
  stickyHeader?: boolean;
  /** true paginates locally. A pagination object represents an already paged server result. */
  pagination?: boolean | ComponentProps<typeof TablePagination>;
}
function value<T>(row: T, key: string) {
  return row[key as keyof T];
}
// Compound mode keeps custom row groups, merged cells and existing row event handlers.
export function DataTable<T>(props: DataTableProps<T> | (ComponentProps<'table'> & { children: ReactNode })) {
  if ('children' in props) return <TableFrame {...props} />;
  return <ColumnTable {...props} />;
}
function ColumnTable<T>({
  columns,
  rows,
  rowKey,
  loading,
  empty,
  selectable,
  selectedKeys,
  onSelectionChange,
  rowActions,
  onRowClick,
  stickyHeader,
  pagination,
  sort,
  onSortChange,
}: DataTableProps<T>) {
  const t = messages(useFasrunLocale());
  const [localSort, order] = useState<TableSort>();
  const [localKeys, select] = useState<Key[]>([]);
  const active = sort === undefined ? localSort : sort;
  const col = columns.find((c) => c.key === active?.key);
  const sorted =
    active && col?.sortable && typeof pagination !== 'object'
      ? [...rows].sort((a, b) => {
          const av = value(a, col.key),
            bv = value(b, col.key);
          const diff =
            typeof col.sortable === 'function'
              ? col.sortable(a, b)
              : typeof av === 'number' && typeof bv === 'number'
                ? av - bv
                : String(av ?? '').localeCompare(String(bv ?? ''), undefined, { numeric: true });
          return active.direction === 'asc' ? diff : -diff;
        })
      : rows;
  const page = usePagedRows(sorted);
  const visible = pagination === true ? page.rows : sorted;
  const keyOf = (row: T) => (typeof rowKey === 'function' ? rowKey(row) : (row[rowKey] as Key));
  const keys = new Set(selectedKeys ?? localKeys);
  const ids = visible.map(keyOf);
  const checked = ids.filter((id) => keys.has(id)).length;
  function toggle(targets: Key[], add: boolean) {
    const next = new Set(keys);
    for (const id of targets)
      if (add) next.add(id);
      else next.delete(id);
    select([...next]);
    onSelectionChange?.([...next]);
  }
  function change(key: string) {
    const next: TableSort = { key, direction: active?.key === key && active.direction === 'asc' ? 'desc' : 'asc' };
    order(next);
    if (pagination === true) page.reset();
    onSortChange?.(next);
  }
  return (
    <div className="fr-datatable" aria-busy={!!loading}>
      <div className="fr-datatable-scroll">
        <TableFrame data-sticky={stickyHeader}>
          <thead>
            <tr>
              {selectable && (
                <th scope="col">
                  <Checkbox
                    aria-label={t('选择本页')}
                    disabled={loading || !ids.length}
                    indeterminate={checked > 0 && checked < ids.length}
                    checked={!!checked && checked === ids.length}
                    onChange={(e) => toggle(ids, e.target.checked)}
                  />
                </th>
              )}
              {columns.map((c) => (
                <th
                  scope="col"
                  key={c.key}
                  style={{ width: c.width }}
                  data-align={c.align ?? (c.numeric ? 'right' : 'left')}
                  aria-sort={
                    active?.key === c.key ? (active.direction === 'asc' ? 'ascending' : 'descending') : undefined
                  }
                >
                  {c.sortable ? (
                    <Button variant="rimless" onClick={() => change(c.key)}>
                      {c.title}
                      <span aria-hidden>{active?.key === c.key ? (active.direction === 'asc' ? '↑' : '↓') : '↕'}</span>
                    </Button>
                  ) : (
                    c.title
                  )}
                </th>
              ))}
              {rowActions && (
                <th scope="col" data-align="right">
                  {t('操作')}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 4 }, (_, n) => (
                <tr key={n}>
                  <td colSpan={columns.length + Number(!!selectable) + Number(!!rowActions)}>
                    <span className="fr-pulse-line" />
                  </td>
                </tr>
              ))
            ) : visible.length ? (
              visible.map((row, i) => {
                const id = keyOf(row);
                return (
                  <tr
                    key={id}
                    aria-selected={selectable ? keys.has(id) : undefined}
                    tabIndex={onRowClick ? 0 : undefined}
                    onKeyDown={(e) => {
                      if (!onRowClick || e.target !== e.currentTarget) return;
                      if (e.key === ' ') e.preventDefault();
                      if (e.key === ' ' || e.key === 'Enter') onRowClick(row);
                    }}
                    onClick={(e) => {
                      if (!(e.target as Element).closest('button,a,label,input,select,textarea,[role=button]'))
                        onRowClick?.(row);
                    }}
                  >
                    {selectable && (
                      <td>
                        <Checkbox
                          aria-label={t('选择') + ' ' + id}
                          checked={keys.has(id)}
                          onChange={(e) => toggle([id], e.target.checked)}
                        />
                      </td>
                    )}
                    {columns.map((c) => (
                      <td
                        key={c.key}
                        data-align={c.align ?? (c.numeric ? 'right' : 'left')}
                        className={c.numeric ? 'fasrun-tabular-nums' : undefined}
                      >
                        {c.render ? c.render(row, i) : String(value(row, c.key) ?? '')}
                      </td>
                    ))}
                    {rowActions && (
                      <td data-align="right" onClick={(e) => e.stopPropagation()}>
                        {rowActions(row)}
                      </td>
                    )}
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={columns.length + Number(!!selectable) + Number(!!rowActions)}>
                  {empty ?? <Empty compact />}
                </td>
              </tr>
            )}
          </tbody>
        </TableFrame>
      </div>
      {pagination && <TablePagination {...(pagination === true ? page.pagination : pagination)} />}
    </div>
  );
}

function TableFrame({ children, ...props }: ComponentProps<'table'>) {
  return (
    <>
      {/* fasrun-ds-exempt: DataTable 负责原生表格语义与键盘交互 */}
      <table {...props} data-fr-table="true">
        {children}
      </table>
    </>
  );
}
