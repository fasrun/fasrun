import {
  FormError,
  DataTable,
  ConfigSkeleton,
  Button,
  Select,
  Input,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
} from '@fasrun/ui';
import { Fragment, useEffect, useState } from 'react';
import type { MemberApi } from './MemberManagement.js';

const sources = { scim: 'SCIM 2.0', feishu: '飞书', slack: 'Slack' };
const states = { completed: '成功', partial: '部分异常', failed: '失败' };
const actions: Record<string, string> = { 'directory.sync': '同步通讯录' };
for (const [key, noun] of [
  ['user', '成员'],
  ['group', '团队'],
] as const)
  for (const [op, verb] of [
    ['created', '新增'],
    ['updated', '更新'],
    ['deleted', '停用'],
  ] as const)
    actions['identity.scim_' + key + '_' + op] = verb + noun;
type Log = {
  id: string;
  createdAt: string;
  source: keyof typeof sources;
  action: string;
  status: keyof typeof states;
  summary: { id?: string; method?: string; added?: number; updated?: number; deactivated?: number; pending?: number };
};
type Result = { items: Log[]; total: number };
export const formatSyncDate = (date: string) => new Date(date).toLocaleString('zh-CN', { hour12: false });
const formatSummary = (r: Log) =>
  r.source === 'scim'
    ? (r.summary.id ?? '—')
    : '新增 ' +
      r.summary.added +
      '，更新 ' +
      (r.summary.updated ?? '—') +
      '，停用 ' +
      r.summary.deactivated +
      '，待确认 ' +
      r.summary.pending;
const pageSize = 5;
const initial = { source: 'all', status: 'all', q: '', page: 1 };
function useLogs(read: MemberApi['read'], filter: typeof initial, revision: number, runId?: string) {
  const [data, set] = useState<Result>();
  const [error, fail] = useState(false);
  useEffect(() => {
    if (!read) {
      set({ items: [], total: 0 });
      return;
    }
    const ctrl = new AbortController();
    fail(false);
    const params = new URLSearchParams({ ...filter, page: String(filter.page), pageSize: String(pageSize) });
    void read<Result>('organization/directory-sync/logs?' + params.toString(), ctrl.signal)
      .then((rows) => {
        if (!ctrl.signal.aborted) set(rows);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail(true);
      });
    return () => ctrl.abort();
  }, [read, filter, revision, runId]);
  return { data, error };
}

export function useSyncSummary(api: MemberApi | undefined) {
  const [revision, refresh] = useState(0);
  const first = useLogs(api?.read, initial, revision, api?.data.runs?.[0]?.id);
  const last = first.data?.items[0];
  return {
    first,
    revision,
    refresh: () => refresh((n) => n + 1),
    latest: first.error ? (
      '无法读取最近同步记录'
    ) : !first.data ? (
      <ConfigSkeleton variant="line" />
    ) : last ? (
      '最近一次同步：' +
      formatSyncDate(last.createdAt) +
      '（' +
      sources[last.source] +
      ' · ' +
      (states[last.status] ?? last.status) +
      '）'
    ) : (
      '尚未产生同步记录'
    ),
  };
}

export function OrgSyncLogs({
  read,
  summary,
  configure,
}: {
  read: MemberApi['read'];
  summary: ReturnType<typeof useSyncSummary>;
  configure: () => void;
}) {
  const [query, type] = useState(''),
    [filter, change] = useState(initial),
    [expanded, expand] = useState('');
  const filtered = !!filter.q || filter.source !== 'all' || filter.status !== 'all';
  const useFirst = !filtered && filter.page === 1;
  const remote = useLogs(useFirst ? undefined : read, filter, summary.revision);
  const { data, error } = useFirst ? summary.first : remote;
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / pageSize));
  function update(next: Partial<typeof initial>) {
    expand('');
    change((v) => ({ ...v, page: 1, ...next }));
  }
  useEffect(() => {
    const q = query.trim();
    if (q === filter.q) return;
    const timer = setTimeout(() => {
      expand('');
      change((v) => ({ ...v, q, page: 1 }));
    }, 250);
    return () => clearTimeout(timer);
  }, [query, filter.q]);
  return (
    <div className="ods-logs">
      <div className="ods-filters">
        <label className="ods-search">
          <Search size={15} />
          <Input
            type="search"
            aria-label="搜索同步日志"
            placeholder="搜索动作、摘要或记录 ID…"
            maxLength={120}
            showCount={false}
            value={query}
            onChange={(e) => type(e.target.value)}
          />
        </label>
        <Select aria-label="同步来源" value={filter.source} onValueChange={(source) => update({ source })}>
          <option value="all">全部来源</option>
          {Object.entries(sources).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </Select>
        <Select aria-label="同步状态" value={filter.status} onValueChange={(status) => update({ status })}>
          <option value="all">全部状态</option>
          {Object.entries(states).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </Select>
        <Button
          disabled={!error && !data}
          onClick={() => {
            expand('');
            summary.refresh();
          }}
        >
          <RefreshCw size={14} />
          刷新
        </Button>
      </div>
      {error ? (
        <FormError as="p">无法读取同步日志，请刷新重试。</FormError>
      ) : !data ? (
        <ConfigSkeleton heading={false} />
      ) : !data.items.length ? (
        <div className="ods-empty">
          <strong>{filtered ? '没有符合筛选条件的日志' : '暂无同步记录'}</strong>
          {filtered || filter.page > 1 ? (
            <Button
              onClick={() => {
                type('');
                update(initial);
              }}
            >
              重置筛选
            </Button>
          ) : (
            <>
              <span>启用 SCIM 2.0 或同步飞书、Slack 通讯录后，执行记录将在此展示。</span>
              <Button onClick={configure}>前往同步配置</Button>
            </>
          )}
        </div>
      ) : (
        <div className="ods-log-results">
          <div className="ods-table">
            <DataTable>
              <thead>
                <tr>
                  {['同步时间', '来源', '同步动作', '结果摘要', '状态'].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.items.map((r) => {
                  const open = expanded === r.id;
                  return (
                    <Fragment key={r.id}>
                      <tr className="ods-log" aria-expanded={open} onClick={() => expand(open ? '' : r.id)}>
                        <td>{formatSyncDate(r.createdAt)}</td>
                        <td>
                          <span className="ods-pill" data-tone={r.source === 'scim' ? 'brand' : ''}>
                            {sources[r.source]}
                          </span>
                        </td>
                        <td>
                          <Button type="button" aria-expanded={open}>
                            {actions[r.action] ?? r.action}
                          </Button>
                        </td>
                        <td>{formatSummary(r)}</td>
                        <td>
                          <span className="ods-pill" data-tone={r.status}>
                            {states[r.status] ?? r.status}
                          </span>
                        </td>
                      </tr>
                      {open && (
                        <tr className="ods-log-detail">
                          <td colSpan={5}>
                            <div>
                              记录 ID <code>{r.id}</code>
                            </div>
                            <div>
                              同步动作 {r.summary.method} {r.action}
                            </div>
                            <div>
                              执行详情 {r.source === 'scim' ? '同步对象 ID ' : ''}
                              {formatSummary(r)}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </DataTable>
          </div>
          <div className="ods-pages">
            <span>共 {data.total} 条记录 · 点击行可展开详情</span>
            <Button disabled={filter.page === 1} onClick={() => update({ page: filter.page - 1 })}>
              <ChevronLeft size={14} />
              上一页
            </Button>
            {filter.page} / {pages}
            <Button disabled={filter.page >= pages} onClick={() => update({ page: filter.page + 1 })}>
              下一页
              <ChevronRight size={14} />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
