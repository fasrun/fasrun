import { FormError, Select, Button, Input, DataTable } from '@fasrun/ui';
import { workTracePath as tracePath } from '@fasrun/plugin-orchestration-web';
import { useEffect, useState } from 'react';
import { AdminTracesPage } from '@fasrun/plugin-insight-web';
import type { ExecutionScope, ExecutionRuntime } from './ExecutionScope.js';
import type { TenantData } from './api/portal-api.js';

export { tracePath };
interface Props {
  scope: ExecutionScope;
  exec: ExecutionRuntime;
  permissions: TenantData['permissions'];
  tab: 'queue' | 'traces';
  query: URLSearchParams;
  navigate: (path: string) => void;
  openWork: (id: string) => void;
}
const duration = (ms: number) =>
  ms < 1000
    ? ms + ' ms'
    : ms < 60000
      ? Math.round(ms / 1000) + ' 秒'
      : Math.floor(ms / 60000) + ' 分 ' + Math.floor((ms % 60000) / 1000) + ' 秒';
const reasons: Record<string, string> = {
  budget_hold: '超预算待放行',
  no_online_node: '等待机器',
  no_matching_labels: '等待机器 · 执行器或标签不匹配',
  quota_exhausted: '等待个人额度恢复',
  concurrency_full: '并发上限',
};

export function ExecutionViews(props: Props) {
  const [mine, setMine] = useState(false);
  const controls = (
    <>
      <Select
        native
        aria-label="归属筛选"
        value={mine ? 'mine' : 'all'}
        onChange={(e) => setMine(e.target.value === 'mine')}
      >
        <option value="all">全部</option>
        <option value="mine">我的</option>
      </Select>
      {props.scope.filter}
    </>
  );
  const visible = (r: { triggerMemberId?: string | undefined }) =>
    !mine || r.triggerMemberId === props.scope.session.user.memberId;
  return (
    <section
      className="execution-grid"
      style={{
        overflow: 'auto',
        height: '100%',
        minHeight: 0,
        flex: 1,
        background: 'var(--fasrun-bg-surface)',
      }}
    >
      {props.tab === 'queue' ? (
        <Queue {...props} controls={controls} visible={visible} />
      ) : (
        <TracesWorkbenchView {...props} controls={controls} visible={visible} />
      )}
    </section>
  );
}
type TableProps = Props & {
  controls: React.ReactNode;
  visible: (r: { triggerMemberId?: string | undefined }) => boolean;
};
function Queue({ scope, exec, navigate, openWork, permissions, controls, visible }: TableProps) {
  const [q, search] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { runtime: r, refresh } = exec;
  if (exec.error)
    return (
      <FormError as="p">
        {exec.error}
        <Button onClick={refresh}>重试</Button>
      </FormError>
    );
  if (!r) return <div aria-busy="true" />;
  const matches = (...parts: string[]) => parts.join(' ').toLowerCase().includes(q.trim().toLowerCase());
  const rows = r.dispatchQueue.filter(
    (x) => visible(x) && matches(x.workTitle, x.workKey, x.teamName, x.executor ?? ''),
  );
  const escalations = r.escalations.filter((x) => visible(x) && matches(x.title, x.workKey, x.teamName, x.escalatedTo));
  const ids = r.dispatchQueue.filter((x) => x.canDispatch).map((x) => x.workId);
  async function pin(id: string) {
    setBusy(true);
    setError('');
    try {
      await scope.api.reorder([...new Set([id, ...ids])]);
      refresh();
    } catch {
      setError('置顶失败，请刷新队列后重试。');
    } finally {
      setBusy(false);
    }
  }
  const trace = (x: { teamId: string; workId?: string; traceId?: string | null; canObserve?: boolean }) =>
    x.canObserve &&
    x.workId && (
      <Button onClick={() => navigate(tracePath(x.workId!, x.traceId, x.teamId || scope.token))}>执行链路</Button>
    );
  return (
    <>
      <div className="ex-tools">
        {controls}
        <Input
          type="search"
          aria-label="搜索调度队列"
          placeholder="搜索工作标题、编号、团队"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <Button onClick={refresh}>刷新</Button>
      </div>
      {error && <FormError as="p">{error}</FormError>}
      <DataTable aria-label="排队与调度">
        <thead>
          <tr>
            {['工作标题与编号', '团队', '执行器与调用方式', '等待原因', '已排队', '优先级', '操作'].map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((x) => {
            const hold = x.queueReason === 'budget_hold';
            const release = r.budgetReleases?.find(
              (b) => b.canDecide && b.workId === x.workId && (!b.executionId || b.executionId === x.executionId),
            );
            return (
              <tr key={x.id}>
                <td>
                  <Button onClick={() => openWork(x.workId)}>
                    {x.workKey} · {x.workTitle}
                  </Button>
                </td>
                <td>{x.teamName}</td>
                <td>
                  {x.executor ?? '—'} · {x.callMode === 'team_api' ? '团队 API' : '个人订阅'}
                </td>
                <td>{reasons[x.queueReason] ?? x.queueReason}</td>
                <td>{duration(x.queuedDurationMs)}</td>
                <td>
                  {x.priority}
                  {x.released && ' · 已置顶'}
                </td>
                <td>
                  {hold ? (
                    release && permissions.has('budget.release') ? (
                      <Button
                        onClick={() =>
                          navigate(scope.href('/todos?filter=budget_release&release=' + encodeURIComponent(release.id)))
                        }
                      >
                        超预算放行
                      </Button>
                    ) : (
                      '等待预算管理员/负责人放行'
                    )
                  ) : (
                    x.canDispatch &&
                    permissions.has('schedule.dispatch') && (
                      <Button disabled={busy || x.released} onClick={() => void pin(x.workId)}>
                        优先置顶
                      </Button>
                    )
                  )}
                  {trace(x)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </DataTable>
      {!rows.length && <p>暂无排队项</p>}
      {r.operational && (
        <>
          <h3>L1 / L2 超时升级</h3>
          {!escalations.length ? (
            <p>暂无超时升级</p>
          ) : (
            <DataTable>
              <thead>
                <tr>
                  <th>工作</th>
                  <th>团队</th>
                  <th>升级目标</th>
                  <th>超时时长</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {escalations.map((x) => (
                  <tr key={x.todoId}>
                    <td>
                      {x.workKey} · {x.title}
                    </td>
                    <td>{x.teamName}</td>
                    <td>
                      L{x.escalationLevel} · {x.escalatedTo}
                    </td>
                    <td>{duration(x.overdueDurationMs)}</td>
                    <td>{trace(x)}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </>
      )}
    </>
  );
}
function TracesWorkbenchView({ scope, navigate, query, controls, visible, openWork }: TableProps) {
  const { session, api } = scope;
  const work = query.get('work') ?? '',
    trace = query.get('trace');
  const [hours, windowSize] = useState(24);
  const [status, setStatus] = useState(query.get('status') ?? 'all');
  const [rev, reload] = useState(0);
  const [result, set] = useState<{
    rows: Awaited<ReturnType<typeof api.searchTraces>>;
    metrics: Awaited<ReturnType<typeof api.gateMetrics>>;
  } | null>();
  useEffect(() => {
    const c = new AbortController();
    set(undefined);
    const filter = trace
      ? { key: 'traceId' as const, value: trace }
      : work
        ? { key: 'workId' as const, value: work }
        : undefined;
    void Promise.all([
      api.searchTraces(session, filter, c.signal, Date.now() - hours * 3600000),
      api.gateMetrics(c.signal),
    ])
      .then(([rows, metrics]) => {
        if (!c.signal.aborted) set({ rows, metrics });
      })
      .catch(() => {
        if (!c.signal.aborted) set(null);
      });
    return () => c.abort();
  }, [api, session, work, trace, hours, rev]);
  const metrics = result?.metrics;
  const matches = (t: NonNullable<typeof result>['rows'][number]) =>
    visible(t) &&
    (status === 'all' || (status === 'timeout' ? t.timedOut : t.status === (status === 'failed' ? 'error' : status)));
  const traces = result?.rows.filter(matches) ?? [];
  return (
    <div style={{ padding: 14 }}>
      <div className="ex-tools">
        {controls}
        {(work || trace) && <Button onClick={() => navigate(scope.href('/works?tab=traces'))}>全部链路</Button>}
        <Select
          native
          disabled={!!(work || trace)}
          aria-label="时间窗"
          value={hours}
          onChange={(e) => windowSize(Number(e.target.value))}
        >
          <option value={6}>最近 6 小时</option>
          <option value={24}>最近 24 小时</option>
          <option value={168}>最近 7 天</option>
        </Select>
        <Select native aria-label="链路状态" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">全部</option>
          <option value="running">执行中</option>
          <option value="failed">失败</option>
          <option value="timeout">超时</option>
        </Select>
        <Button onClick={() => reload(rev + 1)}>刷新</Button>
        {metrics && (
          <span>
            关卡等待 P95 {metrics.sampleCount ? duration(metrics.p95WaitMs) : '—'} · 平均人工阻塞耗时{' '}
            {metrics.sampleCount ? duration(metrics.avgWaitMs) : '—'}
          </span>
        )}
      </div>
      {result === null ? (
        <FormError as="p">链路或关卡指标加载失败，请刷新重试。</FormError>
      ) : result ? (
        <AdminTracesPage
          embedded
          state={{
            orgId: session.orgId,
            orgName: session.orgName,
            teamId: session.teamId,
            teamName: session.teamName ?? '全部可见团队',
            traces,
          }}
          onOpenWork={openWork}
          actions={{
            loadTrace: api.loadTrace,
            searchTraces: async (filter, signal) => (await api.searchTraces(session, filter, signal)).filter(matches),
          }}
          initialTraceId={trace ?? (work ? (traces[0]?.traceId ?? null) : null)}
          initialWorkFilter={work}
        />
      ) : (
        <div aria-busy="true" />
      )}
    </div>
  );
}
