import { useState } from 'react';
import { ChevronLeft, ChevronRight, Select } from '@fasrun/ui';

const sizes = [10, 20, 50];

export function useSpecPagination() {
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  return { page, size, setPage, setSize };
}

export function SpecPager({
  total,
  unit = '条需求',
  scope,
  page,
  size,
  setPage,
  setSize,
}: ReturnType<typeof useSpecPagination> & {
  total: number;
  unit?: string;
  scope?: { kind: string; name: string; count: number } | undefined;
}) {
  const pages = Math.ceil(total / size) || 1;
  const start = page * size;
  return (
    <footer className="table-footer tabular">
      <span>
        显示 {total ? start + 1 : 0}–{Math.min(start + size, total)} /{' '}
        {scope
          ? '当前' + scope.kind + '共 ' + scope.count + ' ' + unit + '（' + scope.name + '）'
          : '共 ' + total + ' ' + unit}
      </span>
      <div className="pager-group">
        <Select
          aria-label="每页条数"
          value={String(size)}
          onValueChange={(value) => {
            if (Number(value) === size) return;
            setSize(Number(value));
            setPage(0);
          }}
        >
          {sizes.map((n) => (
            <option key={n} value={String(n)}>
              {n} 条/页
            </option>
          ))}
        </Select>
        <div className="pager-btns">
          <button
            type="button"
            aria-label="上一页"
            className="pager-btn"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft size={14} />
          </button>
          {page + 1} / {pages}
          <button
            type="button"
            aria-label="下一页"
            className="pager-btn"
            disabled={page + 1 >= pages}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
    </footer>
  );
}
