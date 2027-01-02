import { useMemo, useEffect, useState } from 'react';
import type { PortalAuthSession } from '../auth.js';
import { adminApi, workbenchApi } from './api/portal-api.js';
import { PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import { Alert, Button, Clock, Progress, SlideOverDrawer, Badge, Tag } from '@fasrun/ui';
import { LoginRedirect, ScopeChanged } from './api/login.js';
function accessLost(error: unknown) {
  return (
    error instanceof ScopeChanged ||
    error instanceof LoginRedirect ||
    (typeof error === 'object' && error !== null && 'status' in error && (error.status === 401 || error.status === 403))
  );
}
const states = { queued: '排队中', running: '进行中', succeeded: '已完成', failed: '失败', cancelled: '已取消' };
const types = {
  audit_export: '审计',
  connector_reconcile: '连接器',
  config_bundle_apply: '配置迁移',
  config_bundle_rollback: '回滚',
  notification_retry: '通知',
};
export interface TaskRow {
  id: string;
  title: string;
  kind: keyof typeof types;
  progress: number;
  summary: string;
  finishedAt: string | null;
  status: keyof typeof states;
}
const active = (row: TaskRow) => row.status === 'running' || row.status === 'queued';
export function ScopedTaskTray({ session, admin = false }: { session: PortalAuthSession; admin?: boolean }) {
  const { orgId, teamId } = session;
  const api = useMemo(() => (admin ? adminApi : workbenchApi)({ orgId, teamId }), [admin, orgId, teamId]);
  return session.apiBacked && orgId !== PLATFORM_ORG_ID ? (
    <TaskTray key={[orgId, teamId, session.user.memberId].join('/')} api={api} />
  ) : null;
}
export function TaskTray({
  api,
}: {
  api: {
    listTasks: (signal: AbortSignal) => Promise<{ items: TaskRow[] }>;
    cancelTask: (id: string) => Promise<unknown>;
  };
}) {
  const [open, show] = useState(false),
    [items, set] = useState<TaskRow[]>([]),
    [revision, bump] = useState(0),
    [blocked, block] = useState(false),
    [busy, mark] = useState(''),
    [error, fail] = useState('');
  const count = items.filter(active).length;
  function deny() {
    block(true);
    set([]);
    fail('会话或权限已变更，请重新登录或切换到有权访问的范围。');
  }
  useEffect(() => {
    if (blocked) return;
    const c = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        if (document.hidden) return;
        const result = await api.listTasks(c.signal);
        if (!c.signal.aborted) {
          if (!Array.isArray(result.items)) throw Error();
          set(result.items);
          fail('');
        }
      } catch (err) {
        if (c.signal.aborted) return;
        if (accessLost(err)) {
          c.abort();
          deny();
          return;
        }
        fail('任务列表加载失败，请刷新重试。');
      } finally {
        if (!c.signal.aborted) timer = setTimeout(() => void refresh(), open ? 5000 : 30000);
      }
    }
    void refresh();
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, [api, revision, open, blocked]);
  async function cancel(id: string) {
    mark(id);
    try {
      await api.cancelTask(id);
      bump((v) => v + 1);
    } catch (err) {
      if (accessLost(err)) deny();
      else fail('任务已结束或无法取消，请刷新。');
    } finally {
      mark('');
    }
  }
  return (
    <>
      <Button aria-expanded={open} aria-label="任务进度" title="任务进度" onClick={() => show(true)}>
        <Clock size={16} />
        {count > 0 && <Badge count={count} size="small" />}
      </Button>
      {open && (
        <SlideOverDrawer title="任务进度" size="detail" onClose={() => show(false)}>
          <div className="fr-panel-stack">
            <div className="pa-actions">
              <strong>最近任务 · {count} 项进行中</strong>
              <Button
                onClick={() => {
                  block(false);
                  bump((v) => v + 1);
                }}
              >
                刷新
              </Button>
            </div>
            {error && <Alert tone="danger">{error}</Alert>}
            {!items.length && !error && <p>暂无任务</p>}
            {items.map((row) => (
              <section key={row.id} className="pa-panel">
                <div className="pa-actions">
                  <strong>{row.title}</strong>
                  <Tag>{types[row.kind]}</Tag>
                  <span>{states[row.status]}</span>
                  {active(row) && (
                    <Button disabled={!!busy} loading={busy === row.id} onClick={() => void cancel(row.id)}>
                      取消任务
                    </Button>
                  )}
                </div>
                <Progress percent={row.progress} status={row.status === 'failed' ? 'failed' : 'normal'} />
                <small>
                  {row.summary} {row.finishedAt && new Date(row.finishedAt).toLocaleString()}
                </small>
              </section>
            ))}
          </div>
        </SlideOverDrawer>
      )}
    </>
  );
}
