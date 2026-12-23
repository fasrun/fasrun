import { TablePagination, usePagination } from '@fasrun/ui';
export { usePagination as useSpecPagination };
export function SpecPager({
  total,
  unit = '条需求',
  scope,
  page,
  size,
  setPage,
  setSize,
}: ReturnType<typeof usePagination> & {
  total: number;
  unit?: string;
  scope?: { kind: string; name: string; count: number } | undefined;
}) {
  const start = page * size;
  return (
    <footer className="table-footer tabular">
      <span>
        显示 {total ? start + 1 : 0}–{Math.min(start + size, total)} /{' '}
        {scope
          ? '当前' + scope.kind + '共 ' + scope.count + ' ' + unit + '（' + scope.name + '）'
          : '共 ' + total + ' ' + unit}
      </span>
      <TablePagination total={total} page={page} size={size} setPage={setPage} setSize={setSize} />
    </footer>
  );
}
