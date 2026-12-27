import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from './icons.js';
import { Select } from './Select.js';
import { createMessages, useFasrunLocale } from './locale.js';

const messages = createMessages({
  分页: ['Pagination', '分頁'],
  每页条数: ['Rows per page', '每頁筆數'],
  '条/页': ['per page', '筆/頁'],
  上一页: ['Previous page', '上一頁'],
  下一页: ['Next page', '下一頁'],
});

const sizes = [10, 20, 50] as const;

/** Zero-based for both server offsets and client slicing. */
export function usePagination() {
  const [page, setPage] = useState(0);
  const [size, setSize] = useState<number>(sizes[0]);
  return { page, size, setPage, setSize };
}

export function usePagedRows<T>(items: readonly T[]) {
  const state = usePagination();
  const { page: requested, setPage, size } = state;
  const total = items.length;
  const pages = Math.ceil(total / size) || 1;
  const page = Math.min(requested, pages - 1);
  const offset = page * size;
  const scroll = useRef<HTMLTableSectionElement>(null);
  function reset() {
    setPage(0);
    if (scroll.current) scroll.current.scrollTop = 0;
  }
  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
    if (page !== requested) setPage(page);
  }, [page, requested, setPage, size]);
  return {
    rows: items.slice(offset, offset + size),
    offset,
    pages,
    scroll,
    reset,
    pagination: { ...state, page, total },
  };
}

interface TablePaginationProps {
  total: number;
  page: number;
  size: number;
  setPage: (page: number) => void;
  setSize: (size: number) => void;
  label?: string;
}
export function TablePagination({ total, page, size, setPage, setSize, label }: TablePaginationProps) {
  const msg = messages(useFasrunLocale());
  const pages = Math.ceil(total / size) || 1;
  return (
    <nav className="fr-table-pagination pager-group" aria-label={label ?? msg('分页')}>
      <Select
        aria-label={msg('每页条数')}
        value={String(size)}
        onValueChange={(v) => {
          if (Number(v) === size) return;
          setSize(Number(v));
          setPage(0);
        }}
      >
        {sizes.map((n) => (
          <option key={n} value={String(n)}>
            {n} {msg('条/页')}
          </option>
        ))}
      </Select>
      <div className="pager-btns">
        <button
          type="button"
          className="pager-btn"
          aria-label={msg('上一页')}
          disabled={page === 0}
          onClick={() => setPage(page - 1)}
        >
          <ChevronLeft size={14} />
        </button>
        <span aria-live="polite">
          {page + 1} / {pages}
        </span>
        <button
          type="button"
          className="pager-btn"
          aria-label={msg('下一页')}
          disabled={page + 1 >= pages}
          onClick={() => setPage(page + 1)}
        >
          <ChevronRight size={14} />
        </button>
      </div>
    </nav>
  );
}
