import { PageHeader, Button, useFasrunLocale } from '@fasrun/ui';
import { managesOrg } from '../config-scope.js';
import { useExecutionScope, useExecutionRuntime } from './ExecutionScope.js';
import { governanceShortcuts, sameAdminAccess } from './config-window.js';
import type { ShellToast } from '@fasrun/ui';
import {
  notificationCategories,
  notificationCategory,
  type NotificationCounts,
  type NotificationItem,
  type NotificationCategory,
} from '@fasrun/plugin-entry-common';
import { ScopeChanged } from './api/login.js';
import { TodoConflict, WorkEditConflict } from './api/portal-api.js';
import { repositoryMessages } from './repository-messages.js';
import { CurrentSpecsPage } from '@fasrun/plugin-spec-web';
import {
  KnowledgeAndProcessesPage,
  platformName,
  platforms,
  repositoryAddress,
  RepositoriesPage,
  type KnowledgeWebStateSnapshot,
} from '@fasrun/plugin-knowledge-web';
import { MemberMachinesPage } from '@fasrun/plugin-environment-web';
import type { OpenAccessProps, AdminIntegrationsPageProps } from '@fasrun/plugin-connect-web';
import { PersonalActivityPage, PersonalAnalyticsPage, PersonalCostsPage } from '@fasrun/plugin-insight-web';
import { TenantWorks } from './TenantWorks.js';
import {
  availableWorkCallMode,
  TemplateAssignments,
  type WorkDetailTabKey,
  type WorkListPageProps,
  type OrchestrationActions,
} from '@fasrun/plugin-orchestration-web';
import { NotificationsPage } from '@fasrun/plugin-entry-web';
import { useEffect, useState, useRef, useCallback, useLayoutEffect } from 'react';
import type { PortalAuthSession } from '../auth.js';
import { scopedStreamUrl, adminApi, portalApi, type TenantData, type WorkbenchSummary } from './api/portal-api.js';

import { LoginRedirect } from './api/login.js';
import { PageSkeleton } from './shell/PageSkeleton.js';
import { TenantHome } from './TenantHome.js';
import { quickPreferences, type Draft } from './WorkComposer.js';
type Notify = (
  message: string,
  tone?: 'success' | 'info' | 'error',
  action?: { label: string; run: () => void },
) => void;
interface Props {
  wizard?: Draft;
  openAssistant?: () => void;
  rememberWizard?: (value: Draft | undefined) => void;
  startWizard?: (title: string, copy?: Draft) => void;
  onOpenQuickCreate?: (() => void) | undefined;
  notify: Notify;
  onDirtyChange: (dirty: boolean) => void;
  session: PortalAuthSession;
  path: string;
  workId: string | null;
  navigate: (path: string) => void;
  openConnections: () => void;
  syncBrowserUrl?: boolean;
  assistantRevision?: number;
  destinationQuery?: string;
  destinationRevision?: number;
  renderWorkTabs?: WorkListPageProps['renderWorkTabs'];
  workTab: WorkDetailTabKey;
  openWork: (id: string, tab?: Parameters<OrchestrationActions['onOpenWorkDetail']>[1], runId?: string) => void;
  onSummary: (summary: WorkbenchSummary | undefined) => void;
  onHomeReady: (facts: string) => void;
  inbox: ReturnType<typeof useTenantNotifications>;
}
const titles: Record<string, string> = {
  '/': '工作台',
  '/works': '我的工作',
  '/works/detail': '工作详情',
  '/works/new': '发起工作',
  '/knowledge': '知识与工作流',
  '/repos': '仓库',
  '/specs': '现行规格',
  '/todos': '待我处理',
  '/notifications': '通知中心',
  '/machines': '执行节点',
  '/insights/analytics': '组织效能',
  '/insights/costs': '成本管理',
  '/insights/activity': '近期活动',
};
type Run = (task: () => Promise<string | void>) => void;
const PullIssues = ({
  sync,
  locale,
  msg,
  id,
  repo,
  run,
}: {
  locale: ReturnType<typeof useFasrunLocale>;
  msg: (s: string) => string;
  id: string;
  repo: string;
  sync: typeof portalApi.pull;
  run: Run;
}) => {
  const [pending, show] = useState(false);
  return (
    <>
      <Button
        type="button"
        onClick={() =>
          run(async () => {
            const stats = await sync(id, repo);
            show(stats.pending > 0);
            return (
              (locale === 'en'
                ? `Created ${stats.accepted}, skipped ${stats.duplicates}, pending ${stats.pending}. `
                : locale === 'zh-TW'
                  ? `新增 ${stats.accepted} 項工作，跳過 ${stats.duplicates} 項，${stats.pending} 項待確認。`
                  : `新增 ${stats.accepted} 项工作，跳过 ${stats.duplicates} 项，${stats.pending} 项待确认。`) +
              (stats.pending ? (stats.reason ?? msg('请检查提交者的 GitHub 账号关联及工作权限。')) : '')
            );
          })
        }
      >
        {msg('同步仓库 Issue')}
      </Button>
      {pending && <a href="/settings">{msg('前往个人信息中心关联 GitHub')}</a>}
    </>
  );
};
const pull = (
  locale: ReturnType<typeof useFasrunLocale>,
  msg: (s: string) => string,
  id: string,
  repo: string,
  run: Run,
  sync: typeof portalApi.pull,
) => <PullIssues {...{ locale, msg, id, repo, run, sync }} />;
// One recipient-scoped list drives the bell, drawer, home metrics and B17.
export function useTenantNotifications(
  session: PortalAuthSession | undefined,
  path: string,
  open: boolean,
  notify: Notify,
  toast: (item: ShellToast) => void,
  navigateOnNotificationClick = true,
) {
  const msg = repositoryMessages(useFasrunLocale());
  const [page, setPage] = useState<{
    items: NotificationItem[];
    counts?: NotificationCounts | undefined;
    nextCursor?: string | null | undefined;
    key: string;
    scopeKey: string;
  }>({ items: [], key: '', scopeKey: '' });
  const [failure, setFailure] = useState<{ key: string; message: string; login: boolean }>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [filter, setFilter] = useState({ full: false, value: '' });
  const refresh = useCallback(() => setRevision((r) => r + 1), []);
  const [cursor, setCursor] = useState('');
  const writing = useRef<Promise<void> | null>(null);
  const [pendingReads, setPendingReads] = useState(() => new Map<string, string>());
  const active = session?.apiBacked ? session : undefined;
  const teamId = active?.teamId;
  const full = path === '/notifications';
  // Never carry drawer filters over to the full notification history.
  const filters = new URLSearchParams((full || open) && filter.full === full ? filter.value : '');
  if (open && !full) filters.set('unreadOnly', 'true');
  const applied = filters.toString();
  const key = JSON.stringify([active?.orgId, active?.user.memberId, teamId, applied]);
  const scopeKey = JSON.stringify([active?.orgId, active?.user.memberId, teamId]);
  const error = failure?.key === key ? failure.message : '';
  const [entryEvents] = useState(() => new EventTarget());
  const [todoRevision, refreshTodos] = useState(0);
  const latestKey = useRef(key);
  latestKey.current = key;
  const latestScope = useRef(scopeKey);
  latestScope.current = scopeKey;
  const refreshFirst = useCallback(() => {
    setCursor('');
    refresh();
  }, [refresh]);
  useEffect(() => {
    if (!active || typeof EventSource === 'undefined') return;
    const bound = active;
    const url = scopedStreamUrl('/api/entry/v1/events/stream', bound);
    let stopped = false;
    let probe: AbortController | undefined;
    let source: EventSource | undefined,
      retry: ReturnType<typeof setTimeout> | undefined,
      debounce: ReturnType<typeof setTimeout> | undefined,
      delay = 1000;
    const changed = () => {
      if (debounce) return;
      debounce = setTimeout(() => {
        debounce = undefined;
        refreshTodos((n) => n + 1);
        refreshFirst();
      }, 160);
    };
    function connect() {
      if (stopped || document.hidden) return;
      const stream = new EventSource(url);
      source = stream;
      stream.onopen = () => {
        entryEvents.dispatchEvent(new Event('open'));
        if (delay > 1000) changed();
        delay = 1000;
      };
      for (const type of [
        'notification.created',
        'notification.updated',
        'todo.updated',
        'todo.count_changed',
        'inbox.item_updated',
        'work.gate_created',
        'session.action_updated',
      ])
        stream.addEventListener(type, changed);
      // One authenticated transport for the entire workbench. The room only receives
      // invalidations and always refetches content under the active principal.
      for (const type of [
        'session.message_created',
        'session.action_updated',
        'session.participant_updated',
        'todo.updated',
        'inbox.item_updated',
        'work.gate_created',
        'execution.updated',
        'execution.status',
        'execution.log',
      ]) {
        stream.addEventListener(type, (event) => {
          if (stopped || source !== stream) return;
          entryEvents.dispatchEvent(new MessageEvent(type, { data: event.data as unknown }));
        });
      }
      stream.onerror = () => {
        // CONNECTING keeps the browser's Last-Event-ID. Probe only terminal errors.
        if (stream.readyState === 0) return;
        stream.close();
        if (source !== stream) return;
        source = undefined;
        const controller = new AbortController();
        probe = controller;
        void portalApi
          .canReconnectNotifications(bound, controller.signal)
          .catch(() => false)
          .then((canRetry) => {
            if (controller.signal.aborted) return;
            if (!canRetry) {
              stopped = true;
              clearTimeout(debounce);
              return;
            }
            retry = setTimeout(connect, delay);
            delay = Math.min(60000, delay * 2);
          });
      };
    }
    const stop = () => {
      probe?.abort();
      source?.close();
      source = undefined;
      clearTimeout(retry);
      clearTimeout(debounce);
      debounce = undefined;
    };
    function visibility() {
      stop();
      if (!stopped && !document.hidden) {
        connect();
        refreshTodos((n) => n + 1);
        refreshFirst();
      }
    }
    connect();
    document.addEventListener('visibilitychange', visibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [!!active, scopeKey, refreshFirst, entryEvents]);
  useEffect(() => {
    if (!full && !open) setFilter({ full: false, value: '' });
  }, [full, open]);
  const more = cursor.startsWith(key + '|') ? cursor.slice(key.length + 1) : '';
  // A cursor belongs to just one scope and filter, including when returning to an earlier team.
  useEffect(() => {
    setCursor('');
  }, [key]);
  const sessionRef = useRef(active);
  sessionRef.current = active;
  useEffect(() => {
    const user = sessionRef.current;
    if (!user) return;
    const ctrl = new AbortController();
    const params = new URLSearchParams(applied);
    if (teamId) {
      params.set('teamId', teamId);
      params.set('includeOrgWide', 'true');
    }
    if (more) params.set('cursor', more);
    setLoading(true);
    setFailure(undefined);
    const load = async () => {
      const category = notificationCategories.find((type) => type === params.get('category')) ?? 'all';
      // The list and counters can see different snapshots during a concurrent update.
      // Category counts include all severities and pages. Retry only an unexpectedly empty first page.
      const missingUnread = (result: Awaited<ReturnType<typeof portalApi.notifications>>) =>
        !more &&
        params.get('unreadOnly') === 'true' &&
        !params.has('severeOnly') &&
        !params.has('alertsOnly') &&
        (result.counts?.[category] ?? 0) > 0 &&
        !result.items.some(
          (item) =>
            !item.readAt &&
            !item.archivedAt &&
            (!teamId || !item.teamId || item.teamId === teamId) &&
            (category === 'all' || notificationCategory(item) === category),
        );
      let result = await portalApi.notifications(user, ctrl.signal, params);
      if (!ctrl.signal.aborted && missingUnread(result)) {
        result = await portalApi.notifications(user, ctrl.signal, params);
        if (missingUnread(result)) throw new Error(msg('通知加载失败，请重试。'));
      }
      return result;
    };
    void load()
      .then((next) => {
        if (ctrl.signal.aborted) return;
        setPage((prev) => ({
          ...next,
          key,
          scopeKey,
          items: more && prev.key === key ? [...prev.items, ...next.items] : next.items,
        }));
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        // A session warning may defer the redirect while the user saves a draft.
        const login = err instanceof LoginRedirect;
        if (login) setPage({ key: '', scopeKey: '', items: [] });
        setFailure({
          key,
          login,
          message: login
            ? msg('登录已失效，请重新登录后查看通知。')
            : (err instanceof Error && err.message) || msg('通知加载失败，请重试。'),
        });
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [key, scopeKey, revision, more, teamId, applied, !!active]);
  const archivedOnly = new URLSearchParams(applied).get('archivedOnly') === 'true';
  // Keep a pending read visible across drawer/filter changes until the server confirms it.
  const counts = scopeKey === page.scopeKey && page.counts ? { ...page.counts } : undefined;
  const items =
    pendingReads.size && scopeKey === page.scopeKey
      ? page.items.map((item) => {
          const readAt = pendingReads.get(scopeKey + '|' + item.id);
          if (!readAt || item.readAt) return item;
          if (counts && !item.archivedAt) {
            const category = notificationCategory(item);
            counts.all = Math.max(0, counts.all - 1);
            counts[category] = Math.max(0, counts[category] - 1);
          }
          return { ...item, readAt };
        })
      : page.items;
  const notifications =
    key === page.key
      ? items.filter((n) => !!n.archivedAt === archivedOnly && (!teamId || !n.teamId || teamId === n.teamId))
      : [];
  const unread = counts?.all ?? notifications.filter((n) => !n.readAt && !n.archivedAt).length;
  const mutate = (task: () => Promise<void>) => {
    // Opening another message is possible even while the previous write is in flight.
    const previous = writing.current;
    setBusy(true);
    const run = async () => {
      if (previous) await previous;
      if (latestScope.current !== scopeKey) return;
      try {
        await task();
      } catch (err) {
        if (!(err instanceof LoginRedirect))
          notify(err instanceof Error ? err.message : msg('通知加载失败，请重试。'), 'error');
      }
    };
    const result = run().finally(() => {
      if (writing.current !== result) return;
      writing.current = null;
      setBusy(false);
    });
    writing.current = result;
    return result;
  };
  const change = async (id: string, action: 'read' | 'unread' | 'save' | 'archive' | 'restore') => {
    const prior = notifications.find((n) => n.id === id);
    const readKey = scopeKey + '|' + id;
    if (action === 'read') {
      if (prior?.readAt) return;
      const now = new Date().toISOString();
      setPendingReads((prev) => new Map(prev).set(readKey, now));
    }
    await mutate(async () => {
      const updated = await (action === 'save'
        ? portalApi.save(id, !prior?.savedAt)
        : action === 'restore'
          ? portalApi.archive(id, false)
          : portalApi[action](id));
      if (
        updated.orgId !== active?.orgId ||
        updated.recipientMemberId !== active.user.memberId ||
        latestScope.current !== scopeKey
      )
        return;
      if (!prior) return;
      // A drawer close may already have started an unfiltered GET before this write committed.
      if (latestKey.current !== key) refreshFirst();
      setPage((prev) => {
        if (prev.scopeKey !== scopeKey) return prev;
        const before = prev.items.find((item) => item.id === id) ?? prior;
        const delta = Number(!updated.readAt && !updated.archivedAt) - Number(!before.readAt && !before.archivedAt);
        const next = prev.counts ? { ...prev.counts } : undefined;
        if (next) {
          next.all = Math.max(0, next.all + delta);
          const type = notificationCategory(prior);
          next[type] = Math.max(0, next[type] + delta);
        }
        return {
          ...prev,
          counts: next,
          items: prev.items.map((item) => (item.id === id ? { ...item, ...updated } : item)),
        };
      });
    });
    if (action === 'read')
      setPendingReads((prev) => {
        const next = new Map(prev);
        next.delete(readKey);
        return next;
      });
  };
  const markAll = (category: NotificationCategory = 'all') =>
    mutate(async () => {
      const result = await portalApi.readAll({ category, ...(teamId ? { teamId, includeOrgWide: true } : {}) });
      if (latestScope.current !== scopeKey) return;
      if (latestKey.current !== key) refreshFirst();
      const ids = new Set(result.updatedIds);
      const now = new Date().toISOString();
      setPage((prev) => {
        if (prev.scopeKey !== scopeKey) return prev;
        const counts = prev.counts ? { ...prev.counts } : undefined;
        if (counts) {
          if (category === 'all') Object.assign(counts, { work: 0, todo: 0, account: 0, resource: 0 });
          else counts[category] = 0;
          counts.all = result.unreadCount;
        }
        return { ...prev, counts, items: prev.items.map((n) => (ids.has(n.id) ? { ...n, readAt: now } : n)) };
      });
      if (ids.size)
        toast({
          id: 'read',
          tone: 'success',
          message: msg('已读 ') + result.updatedCount + msg(' 条通知'),
          undo: () =>
            void mutate(async () => {
              try {
                const updated = [...ids];
                for (let i = 0; i < updated.length && latestScope.current === scopeKey; i += 200) {
                  await portalApi.undoRead(updated.slice(i, i + 200));
                }
              } finally {
                refreshFirst();
              }
            }),
        });
    });
  const filterList = useCallback(
    (value: string) => {
      setCursor('');
      setFilter({ full, value });
    },
    [full],
  );
  return {
    notifications,
    entryEvents,
    todoRevision,
    navigateOnNotificationClick,
    counts,
    unread,
    loading: loading || (!!active && page.key !== key && !error),
    loginRequired: failure?.key === key && failure.login,
    loadFailed: !!error,
    error,
    busy,
    change,
    markAll,
    refresh: refreshFirst,
    filterList,
    loadMore: page.nextCursor && key === page.key ? () => setCursor(key + '|' + page.nextCursor) : undefined,
    actions: {
      markNotificationRead: (id: string) => void change(id, 'read'),
      markAllNotificationsRead: () => void markAll(),
      toggleNotificationSaved: (id: string) => void change(id, 'save'),
    },
  };
}

type DataInput = { client?: typeof portalApi } & Pick<
  Props,
  'notify' | 'path' | 'inbox' | 'onSummary' | 'assistantRevision'
> & {
    session: PortalAuthSession | undefined;
    workId?: string | null;
    onHomeReady?: Props['onHomeReady'];
  };
function useTenantData({
  client = portalApi,
  session,
  assistantRevision,
  path,
  workId = null,
  inbox,
  onSummary,
  onHomeReady,
  notify,
}: DataInput) {
  const msg = repositoryMessages(useFasrunLocale());
  const [result, setResult] = useState<{
    session: PortalAuthSession;
    path: string;
    data: TenantData;
    refreshedAt: number;
  }>();
  const data =
    result &&
    session &&
    result.path === path &&
    (result.session === session || (path.startsWith('/admin/') && sameAdminAccess(result.session, session)))
      ? result.data
      : undefined;
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const pageSignal = useRef<AbortSignal | null>(null);
  const savingRepository = useRef(false);
  const [revision, setRevision] = useState(0);
  async function loadMoreWorks() {
    const signal = pageSignal.current;
    if (!data?.workCursor || !session || !signal || signal.aborted || busy) return;
    setBusy(true);
    try {
      const next = await client.moreWorks(session, data.member, data.workCursor, signal);
      if (signal.aborted) return;
      if (next.workScopeVersion !== data.workScopeVersion) {
        setResult(undefined);
        setRevision((n) => n + 1);
        return;
      }
      const loaded = new Set(data.workList.map((w) => w.id));
      const workList = [...data.workList, ...next.workList.filter((w) => !loaded.has(w.id))];
      setResult((prev) =>
        prev?.data === data ? { ...prev, data: { ...data, workList, workCursor: next.workCursor } } : prev,
      );
    } catch {
      if (!signal.aborted) notify('加载更多工作失败，请重试。', 'error');
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  useEffect(() => {
    if (
      !session ||
      !data ||
      busy ||
      (!['/works', '/works/detail', '/todos'].includes(path) &&
        (path !== '/admin/integrations' || !data.permissions.has('integration.manage')))
    )
      return;
    const controller = new AbortController();
    const { signal } = controller;
    let pending = false;
    const update = () => {
      if (document.hidden || pending) return;
      if (path !== '/works' || !data.permissions.has('work.view')) {
        setRevision((n) => n + 1);
        return;
      }
      // A background tick updates the rows without tearing down the page or drawer.
      pending = true;
      void client
        .refreshWorks(session, data, signal)
        .then((next) => {
          if (signal.aborted) return;
          if (next.workScopeVersion !== data.workScopeVersion) {
            setResult(undefined);
            setRevision((n) => n + 1);
            return;
          }
          const summary =
            data.summary && next.activeWorks !== undefined && data.summary.activeWorks !== next.activeWorks
              ? { ...data.summary, activeWorks: next.activeWorks }
              : data.summary;
          if (summary !== data.summary) onSummary(summary);
          // Poll only the first page. Discard stale continuations when its boundary changes.
          const retain = !!next.workCursor && data.firstCursor === next.workCursor;
          const loaded = new Set(next.workList.map((w) => w.id));
          const workList = retain
            ? [...next.workList, ...data.workList.slice(data.firstPageSize).filter((w) => !loaded.has(w.id))]
            : next.workList;
          if (
            summary === data.summary &&
            data.firstCursor === next.workCursor &&
            JSON.stringify(workList) === JSON.stringify(data.workList) &&
            JSON.stringify(next.proactiveObservations) === JSON.stringify(data.proactiveObservations) &&
            JSON.stringify(next.todos) === JSON.stringify(data.todos)
          )
            return;
          setResult((prev) =>
            prev?.data === data
              ? {
                  ...prev,
                  data: {
                    ...data,
                    work: next.work,
                    todos: next.todos,
                    ...(next.proactiveObservations ? { proactiveObservations: next.proactiveObservations } : {}),
                    summary,
                    workList,
                    firstPageSize: next.workList.length,
                    firstCursor: next.workCursor,
                    workCursor: retain ? data.workCursor : next.workCursor,
                  },
                  refreshedAt: Date.now(),
                }
              : prev,
          );
        })
        .catch((error: unknown) => {
          if (!signal.aborted && !(error instanceof LoginRedirect)) setRevision((n) => n + 1);
        })
        .finally(() => {
          pending = false;
        });
    };
    const timer = setInterval(update, ['/works', '/works/detail', '/todos'].includes(path) ? 6000 : 60000);
    document.addEventListener('visibilitychange', update);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [session, path, data, busy, revision, onSummary, client]);
  useEffect(() => {
    if (!session) {
      setResult(undefined);
      return;
    }
    setLoadFailed(false);
    if (path.startsWith('/admin/')) {
      setResult((prev) => (prev?.path === path && sameAdminAccess(prev.session, session) ? prev : undefined));
    }
    const controller = new AbortController();
    pageSignal.current = controller.signal;
    savingRepository.current = false;
    void (path.startsWith('/admin/') ? adminApi(session) : client)
      .load(session, path, workId, controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        setResult({ session, path, data: next, refreshedAt: Date.now() });
        if (!path.startsWith('/admin/')) onSummary(next.summary);
        if (next.permissions.has('work.view'))
          onHomeReady?.(
            [
              (next.summary?.overview?.invitationProgress ||
                (next.admin.directory &&
                  (next.admin.directory.members.length > 1 ||
                    next.admin.directory.invitations.some((i) => i.status === 'pending')))) &&
                'invite',
              next.repos.length && 'repo',
              (next.summary?.onlineNodes ||
                next.machines?.items.some((n) => n.status === 'online' || n.status === 'busy')) &&
                'online',
              (next.summary?.currentSpecs || next.specs.length) && 'spec',
              next.workList.some((w) => w.triggerMemberId === session.user.memberId) && 'mine',
              next.workList.length && 'first',
              next.machines?.items.some((n) => n.owned) && 'local',
            ]
              .filter(Boolean)
              .join(','),
          );
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted && !(err instanceof LoginRedirect)) {
          const transient = err instanceof TypeError || ('status' in err && Number(err.status) >= 500);
          setLoadFailed(true);
          if (path !== '/' && !(path.startsWith('/admin/') && transient)) {
            setResult(undefined);
            if (!path.startsWith('/admin/')) onSummary(undefined);
          }
          if (!(err instanceof ScopeChanged)) notify(err.message, 'error');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [
    session,
    path,
    workId,
    assistantRevision,
    revision,
    onSummary,
    onHomeReady,
    notify,
    client,
    path === '/todos' || path === '/' ? inbox.todoRevision : 0,
  ]);
  const runTask: Run = (task) => {
    if (busy) return;
    setBusy(true);
    setLoadFailed(false);
    void task()
      .then((message) => {
        inbox.refresh();
        notify(message ?? msg('已更新'));
        setRevision((n) => n + 1);
      })
      .catch((err: Error) => {
        if (err instanceof LoginRedirect) return;
        if (!(err instanceof ScopeChanged)) notify(err.message, 'error');
        setBusy(false);
        if (
          err instanceof TodoConflict ||
          err instanceof WorkEditConflict ||
          path === '/admin/open-access' ||
          path === '/admin/integrations' ||
          path === '/admin/security-policies'
        )
          setRevision((n) => n + 1);
      });
  };

  // Keep inspector callbacks stable across busy transitions without capturing stale page state.
  const latestRun = useRef(runTask);
  useLayoutEffect(() => {
    latestRun.current = runTask;
  });
  const run = useCallback<Run>((task) => latestRun.current(task), []);
  const refreshInbox = inbox.refresh;
  const refresh = useCallback(() => {
    refreshInbox();
    setLoadFailed(false);
    setRevision((n) => n + 1);
  }, [refreshInbox]);

  // Repository changes leave the mounted workspace, filters and inbox intact.
  const runRepository: Run = (task) => {
    const signal = pageSignal.current;
    if (!session || !signal || signal.aborted || busy || savingRepository.current) return;
    savingRepository.current = true;
    let saved = false;
    setBusy(true);
    void task()
      .then(async (message) => {
        if (signal.aborted) return;
        notify(message ?? msg('已更新'));
        saved = true;
        const patch = await client.loadRepositories(session, signal);
        if (signal.aborted) return;
        setResult((prev) =>
          prev?.session === session && prev.path === path ? { ...prev, data: { ...prev.data, ...patch } } : prev,
        );
        onSummary(patch.summary);
      })
      .catch((err: Error) => {
        if (signal.aborted || err instanceof LoginRedirect || err instanceof ScopeChanged) return;
        notify(saved ? msg('操作已完成，列表更新失败。请重新打开仓库页。') : err.message, 'error');
      })
      .finally(() => {
        if (!signal.aborted) {
          savingRepository.current = false;
          setBusy(false);
        }
      });
  };

  const saveAndRefresh = async (task: Promise<unknown>) => {
    const signal = pageSignal.current;
    await task;
    if (signal && !signal.aborted) {
      notify(msg('已更新'));
      setRevision((n) => n + 1);
    }
  };
  return {
    data,
    loadMoreWorks,
    refreshedAt: result?.refreshedAt,
    loadFailed,
    run,
    runRepository,
    refresh,
    busy,
    saveAndRefresh,
  };
}

// The registry owns rendering. Supply only the data and commands for the selected account.
export function useAdminBindings(input: DataInput & Pick<Props, 'navigate'>): {
  data: TenantData | undefined;
  loading: boolean;
  loadFailed: boolean;
  refresh: () => void;
  access: OpenAccessProps | undefined;
  integration: AdminIntegrationsPageProps | undefined;
} {
  const { session, navigate } = input;
  const api = session ? adminApi(session) : portalApi;
  const locale = useFasrunLocale();
  const msg = repositoryMessages(locale);
  const { data, loadFailed, run, refresh, busy } = useTenantData(input);
  const access: OpenAccessProps | undefined =
    data && session && data.permissions.has('integration.manage')
      ? {
          orgId: session.orgId,
          busy: busy,
          mcpClients: data.mcpClients,
          refresh,
          onRegisterMcpClient: async (client) => {
            await api.registerMcp(client);
          },
          onToggleMcpClient: async (id, enabled) => {
            await api.toggleMcp(id, enabled);
          },
        }
      : undefined;
  const integration: AdminIntegrationsPageProps | undefined =
    data && session && data.permissions.has('integration.manage')
      ? {
          orgId: session.orgId,
          busy,
          refresh,
          teams: data.teams,
          repos: data.repos,
          onNavigate: navigate,
          canViewPlugins: ['plugin.approve', 'plugin.request', 'plugin.security_review', 'plugin.view'].some((k) =>
            data.permissions.has(k),
          ),
          onRegisterAlertWebhook: api.registerAlertWebhook,
          ...(data.overview ? { metrics: data.overview } : {}),
          onRotate: api.rotate,
          onDisable: api.disableConnector,
          onEnable: api.enableConnector,
          onSettings: api.configureConnector,
          syncSources: api.syncSources,
          onDiscoverSchema: api.discoverSchema,
          onPreviewMapping: api.previewMapping,
          onTeamBinding: api.teamBinding,
          onTestSettings: api.testConnector,
          canTestRegistration: true,
          onMappings: api.saveMappings,
          onVerify: api.verify,
          onRegisterCredential: async (provider, payload, options) => {
            if (provider === 'jira' || provider === 'feishu') {
              await api.register({ ...payload, ...options }, provider);
              return;
            }
            const normalize = (raw: string) => {
              const wildcard = raw.trim().endsWith('/*');
              const address = repositoryAddress(wildcard ? raw.trim().slice(0, -1) + 'sample' : raw, provider);
              if (!address.valid) throw Error(msg('请检查平台和仓库地址。'));
              return wildcard ? address.repo.slice(0, -6) + '*' : address.repo;
            };
            const { repo, sampleRepo, ...fields } = payload;
            const scope = (repo ?? '')
              .split(/[,\n\r]+/)
              .filter((value) => value.trim())
              .map(normalize);
            await api.register(
              {
                ...fields,
                ...options,
                ...(scope.length === 1 ? { repo: scope[0] } : { scope }),
                ...(sampleRepo ? { sampleRepo: normalize(sampleRepo) } : {}),
              },
              provider,
            );
          },
          actions: (item) => {
            if (item.provider !== 'github' || item.healthStatus === 'disabled') return null;
            const repos = item.scope.filter((repo) => !repo.endsWith('/*'));
            return repos.length ? (
              <div className="tenant-page">
                {repos.map((repo) => (
                  <div className="tenant-actions" key={repo}>
                    <code>{repo}</code>
                    {pull(locale, msg, item.id, repo, run, api.pull)}
                  </div>
                ))}
              </div>
            ) : null;
          },
          integrations: data.connections.map((c) => {
            const git = platforms.find((provider) => provider === c.provider);
            return {
              ...c,
              orgId: session.orgId,
              healthStatus: c.disabledAt ? 'disabled' : c.healthStatus,
              providerLabel: git ? platformName(git, msg) : c.provider === 'jira' ? 'Jira Cloud' : msg('飞书'),
              keyFingerprint: c.keyFingerprint ?? '—',
              envelopeMode: c.keyFingerprint ? 'AES-256-GCM' : '',
              lastSyncedAt: c.lastSyncedAt ?? '—',
              lastSyncSummary: c.lastSyncSummary ?? '',
            };
          }),
        }
      : undefined;
  return {
    data,
    loading: !!session && !data && !loadFailed,
    loadFailed: !data && loadFailed,
    refresh,
    integration,
    access,
  };
}
export function isWorkPage(path: string) {
  return ['/works', '/works/detail', '/works/new'].includes(path);
}

export function specTaskText(changeDir: string, taskId: string, text: string) {
  const title = Array.from((taskId + ' ' + text).trim());
  const goal = '按主干规格 ' + changeDir + ' 执行 ' + taskId + ' ' + text;
  return {
    title: title.length > 200 ? title.slice(0, 199).join('') + '…' : title.join(''),
    goal: goal.slice(0, 4000).replace(/[\uD800-\uDBFF]$/, ''),
  };
}

export function TenantPage(props: Props) {
  const locale = useFasrunLocale();
  const msg = repositoryMessages(locale);
  const { path, navigate, openWork, inbox } = props;
  const scope = useExecutionScope(
    props.session,
    path,
    props.destinationQuery ?? '',
    props.destinationRevision ?? 0,
    !!props.syncBrowserUrl,
  );
  const { api: client, session } = scope;
  const input = { ...props, session, client };
  const { data, loadMoreWorks, refreshedAt, loadFailed, busy, run, runRepository, refresh, saveAndRefresh } =
    useTenantData(isWorkPage(path) ? { ...input, path: '/works', workId: null } : input);
  const [auto, toggle] = useState(true);
  const exec = useExecutionRuntime(
    scope,
    path,
    !!data && (path === '/' || path === '/works' || (path === '/todos' && data.permissions.has('budget.release'))),
    path === '/' ? auto : true,
  );
  useEffect(() => {
    if (!auto || path !== '/') return;
    const timer = setInterval(() => {
      if (!document.hidden) refresh();
    }, 30000);
    return () => clearInterval(timer);
  }, [auto, path, refresh]);
  if (!data && !loadFailed) return <PageSkeleton path={path} orgId={session.orgId} memberId={session.user.memberId} />;
  if (path === '/notifications' && data)
    return (
      <NotificationsPage
        onFilter={inbox.filterList}
        loading={inbox.loading}
        error={inbox.error}
        counts={inbox.counts}
        onReadAll={(category) => void inbox.markAll(category)}
        onMore={inbox.loadMore}
        onChange={(id, action) => void inbox.change(id, action)}
        admin={session.roles.includes('org_admin')}
        currentTeamId={session.teamId}
        state={inbox}
        actions={inbox.actions}
        onRefresh={inbox.refresh}
        busy={inbox.busy || inbox.loading}
        onNavigate={navigate}
        onOpenWork={data.permissions.has('work.view') ? openWork : undefined}
      />
    );
  if (path === '/' && data)
    return (
      <TenantHome
        scope={scope}
        exec={exec}
        auto={auto}
        toggle={toggle}
        refreshedAt={refreshedAt}
        onRefresh={() => {
          refresh();
          exec.refresh();
        }}
        openAssistant={props.openAssistant}
        onOpenQuickCreate={data.permissions.has('work.create') ? props.onOpenQuickCreate : undefined}
        session={session}
        data={data}
        unreadCount={inbox.unread}
        notifications={inbox.notifications}
        navigate={navigate}
        openWork={openWork}
        onDirtyChange={props.onDirtyChange}
        busy={busy}
        resolve={(todoId, optionId, value, answer, confirmedRisk) =>
          run(async () => {
            await client.resolve(todoId, optionId, value, answer, confirmedRisk);
            exec.refresh();
            return msg('待办已处理');
          })
        }
      />
    );
  if (data && (isWorkPage(path) || path === '/todos'))
    return (
      <TenantWorks
        key={JSON.stringify([session.orgId, session.teamId, session.user.memberId, isWorkPage(path) ? '/works' : path])}
        {...props}
        session={session}
        scope={scope}
        exec={exec}
        loadMoreWorks={loadMoreWorks}
        data={data}
        refresh={refresh}
        run={run}
        busy={busy}
      />
    );

  if (data && path === '/machines') {
    const { onOpenNodeGovernance } = governanceShortcuts(session, data.permissions, navigate);
    const machines = data.machines;
    if (!machines) return <p>{msg('当前账号无权查看执行节点。')}</p>;
    return (
      <MemberMachinesPage
        teamFilter={scope.filter}
        canSimulate={data.permissions.has('schedule.dispatch')}
        canAuditNodes={machines.canAuditNodes === true}
        onAdminAction={async (id, action, reason) => {
          await client.nodeAction(id, action, reason);
          refresh();
          props.notify('节点状态已更新');
        }}
        {...(onOpenNodeGovernance ? { onOpenNodeGovernance } : {})}
        onOpenWork={openWork}
        nodeTarget={new URLSearchParams(props.destinationQuery || window.location.search).get('node')}
        key={JSON.stringify([session.orgId, session.teamId])}
        orgName={session.orgName}
        memberDisplayName={data.member}
        orgSlug={session.scopes.workbenchScopes.find((o) => o.orgId === session.orgId)?.slug}
        currentTeamId={session.teamId}
        controlPlane={
          session.controlPlane ?? document.querySelector<HTMLMetaElement>('meta[name="fasrun-control-plane"]')?.content
        }
        machines={machines.items}
        concurrencyLimits={machines.concurrencyLimits}
        pollPool={client.machinePool}
        teamOptions={machines.teams}
        availableTeams={machines.teams.map((t) => t.name)}
        policy={machines.versionPolicy}
        npm={machines.npm}
        lanAddress={machines.lanAddress}
        pollMachines={client.pollMachines}
        onRefresh={refresh}
        onIssueToken={machines.canEnroll ? client.machineJoinToken : undefined}
        onBudget={
          data.permissions.has('cost.view') && session.teamId
            ? async (signal) => {
                const row = await client.quota(session, signal);
                if (!row || row.policy.scopeType !== 'team' || row.policy.scopeRefId !== session.teamId) return;
                const usage =
                  row.teamApiSpendUsd !== undefined && row.policy.currency === 'USD'
                    ? '$' +
                      row.teamApiSpendUsd.toLocaleString('zh-CN') +
                      ' / $' +
                      row.policy.monthlyLimit.toLocaleString('zh-CN')
                    : row.usagePct + '%';
                return { teamId: row.policy.scopeRefId, usage };
              }
            : undefined
        }
        onRuns={client.machineRuns}
        onSave={(id, input) => saveAndRefresh(client.machineSave(id, input))}
        onRemove={(id, rev, reason) => saveAndRefresh(client.machineRemove(id, rev, reason))}
      />
    );
  }
  if (data && path.startsWith('/insights/')) {
    const { onOpenUsageInsights, onOpenBudgetConfig } = governanceShortcuts(session, data.permissions, navigate);
    if (
      !data.permissions.has('insight.usage_view') &&
      !(path === '/insights/costs' && data.permissions.has('cost.view'))
    )
      return <p>{msg('当前账号无权查看用量洞察。')}</p>;
    const common = {
      orgName: session.orgName,
      orgId: session.orgId,
      memberId: session.user.memberId,
      memberDisplayName: data.member,
      teamFilter: scope.filter,
      scopeLabel: session.teamName ?? msg('全部团队'),
      allowedTeamIds: session.teamId ? [session.teamId] : null,
      attributionRows: [],
      feedbacks: [],
    };
    if (data.analytics?.teamSummary)
      return (
        <PersonalAnalyticsPage
          {...(onOpenUsageInsights
            ? {
                usage: {
                  initial:
                    new URLSearchParams(props.syncBrowserUrl ? window.location.search : props.destinationQuery).get(
                      'tab',
                    ) === 'attribution',
                  teamId: session.teamId,
                  load: client.usage,
                  exportCsv: client.exportUsage,
                  onChange: (active: boolean) =>
                    navigate(scope.href(active ? '/insights/analytics?tab=attribution' : '/insights/analytics')),
                },
              }
            : {})}
          {...common}
          key={[session.orgId, session.teamId, session.user.memberId].join('/')}
          report={data.analytics}
          loadReport={client.analytics}
          onOpenWorkDetail={openWork}
        />
      );
    if (data.costReport?.teamSummary)
      return (
        <PersonalCostsPage
          {...(onOpenBudgetConfig ? { onOpenBudgetConfig } : {})}
          {...common}
          key={[session.orgId, session.teamId, session.user.memberId].join('/')}
          report={data.costReport}
          loadReport={client.costs}
          onOpenWorkDetail={openWork}
        />
      );
    if (data.activity)
      return (
        <PersonalActivityPage
          {...common}
          key={[session.orgId, session.teamId, session.user.memberId].join('/')}
          canViewAudit={
            data.permissions.has('audit.view') &&
            session.scopes.adminScopes.some((o) => o.orgId === session.orgId && managesOrg(o))
          }
          report={data.activity}
          loadReport={client.activity}
          onDecide={async (id, opt, note) => {
            await client.resolve(id, opt?.id, opt?.value ?? 'answer', note, opt?.danger);
          }}
          teamNames={new Map(data.teams.map((t) => [t.teamId, t.name]))}
          onOpenWorkDetail={openWork}
        />
      );
  }
  if (data && ['/knowledge', '/repos', '/specs'].includes(path)) {
    const empty = !data.repos.length && (
      <div className="tenant-page">
        {scope.filter}
        <article>
          <h2>{msg('还没有接入仓库')}</h2>
          <Button variant="primary" className="primary" onClick={() => navigate(scope.href('/repos'))}>
            {msg('前往仓库')}
          </Button>
        </article>
      </div>
    );
    if (path === '/specs')
      return data.specs.length ? (
        <CurrentSpecsPage
          teamFilter={scope.filter}
          onOpenWork={openWork}
          onOpenRepo={(repo) => navigate(scope.href('/repos?repo=' + encodeURIComponent(repo)))}
          key={JSON.stringify([session.orgId, session.teamId])}
          orgId={session.orgId}
          orgName={session.orgName}
          teamNames={new Map(data.teams.map((t) => [t.teamId, t.name]))}
          summaries={data.specs}
          source={client.specSource}
          onExecuteTask={async (repo, teamId, specChangeDir, task) => {
            const binding = data.repos.find((r) => r.repo === repo && r.teamId === teamId);
            if (!binding) throw Error('请先确认仓库与团队绑定');
            const { taskId, text } = task;
            const options = await client.workCreateOptions(teamId, repo, new AbortController().signal);
            const callMode = availableWorkCallMode(options, quickPreferences(session, data).callMode);
            const { work } = await client.create(
              {
                repo,
                teamId,
                projectId: binding.id,
                specChangeDir,
                targetTaskId: taskId,
                ...specTaskText(specChangeDir, taskId, text),
                callMode,
              },
              'spec-change.' + crypto.randomUUID(),
            );
            openWork(work.id);
          }}
          canCreateFixWork={data.permissions.has('work.create')}
        />
      ) : (
        empty || (
          <div className="tenant-page">
            {scope.filter}
            <article>
              <h2>{msg('当前仓库尚无现行规格或尚未同步')}</h2>
              <Button variant="primary" className="primary" onClick={() => navigate(scope.href('/repos'))}>
                {msg('前往仓库同步 / 发起存量接入')}
              </Button>
            </article>
          </div>
        )
      );
    const connections = new Map(data.connections.map((i) => [i.id, i]));
    const health = new Map(data.specs.map((s) => [s.repo, s]));
    const state: KnowledgeWebStateSnapshot = {
      orgId: session.orgId,
      orgName: session.orgName,
      orgMaxAutonomyLevel: data.orgMaxAutonomyLevel ?? 'L2',
      changeProposals: data.knowledgeProposals,
      processTemplates: data.processes.map((p) => ({ ...p, description: p.description ?? '' })),
      specTemplates: data.templates,
      guidelines: data.guidelines,
      fasfiles: data.caches
        .filter((f) => data.repos.some((r) => r.repo === f.repo))
        .map((f) => ({
          ...f,
          rawYaml: f.rawContent,
          reviewPrUrl: f.prReviewUrl?.startsWith('https://')
            ? f.prReviewUrl
            : (data.providers[f.repo] ?? 'github') === 'github'
              ? 'https://github.com/' + f.repo + '/compare'
              : 'https://' + f.repo + (data.providers[f.repo] === 'gitlab' ? '/-/merge_requests/new' : '/compare'),
        })),
      repoSettings: data.repos.map((r) => {
        const bound = data.connectors[r.repo];
        const connection = connections.get(data.bindings[r.repo] ?? '');
        const spec = health.get(r.repo);
        const sample = data.workList.filter(
          (w) => w.repo === r.repo && !['completed', 'cancelled', 'no_action_needed'].includes(w.status),
        );
        return {
          connector: connection
            ? {
                name: connection.name,
                scope: connection.scope,
                connectorCode: connection.connectorCode,
                healthStatus: connection.healthStatus,
                authKind: bound?.authKind,
                webhook: bound?.webhook,
                lastSyncedAt: bound?.lastSyncedAt ?? connection.lastSyncedAt,
                lastSyncSummary: bound?.lastSyncSummary ?? connection.lastSyncSummary,
              }
            : bound,
          specHealth: spec
            ? {
                specCount: spec.requirementCount,
                scenarioCount: spec.scenarioCount,
                passingScenarios: spec.passingScenarios ?? 0,
                failingScenarios: spec.failingScenarios ?? 0,
                traceVerified: spec.traceVerified,
                mainlineFailed: spec.mainlineFailed,
                openDriftCount: spec.openDriftCount,
              }
            : undefined,
          activeWorksSample:
            data.repositoryActivity[r.repo]?.items ??
            sample
              .flatMap((w) => (w.workKey ? [{ workKey: w.workKey, title: w.title, phase: w.phase }] : []))
              .slice(0, 10),
          repo: r.repo,
          provider: data.providers[r.repo] ?? 'github',
          teamId: r.teamId,
          defaultProcessTemplateId: r.defaultProcessTemplateId,
          defaultEnvTemplateId: r.defaultEnvTemplateId,
          teamName: data.teams.find((t) => t.teamId === r.teamId)?.name ?? '—',
          defaultProcessTemplateKey: data.processes.find((p) => p.id === r.defaultProcessTemplateId)?.templateKey ?? '',
          defaultEnvTemplateName: r.defaultEnvTemplateId
            ? (data.envs.find((e) => e.id === r.defaultEnvTemplateId)?.name ?? '—')
            : msg('继承团队默认'),
          autonomyLevel: r.autonomyLevel,
          autoMergeOnExternalApproval: r.autoMergeOnExternalApproval ?? true,
          updatedAt: r.updatedAt,
          activeWorksCount: data.repositoryActivity[r.repo]?.count ?? sample.length,
        };
      }),
    };
    if (path === '/knowledge')
      return (
        <KnowledgeAndProcessesPage
          teamFilter={scope.filter}
          onOpenWork={openWork}
          onOpenRepo={(repo) => navigate(scope.href('/repos?repo=' + encodeURIComponent(repo)))}
          loadWorkKey={async (id, signal) =>
            data.permissions.has('work.view')
              ? (await client.workSummary(session, data.member, id, signal)).workKey
              : undefined
          }
          teamName={session.teamName ?? msg('全部团队')}
          key={JSON.stringify([session.orgId, session.teamId])}
          state={state}
          actions={{
            editSteps: (value, change) => (
              <TemplateRoles
                loadOptions={client.workCreateOptions}
                target={data.repos.find((r) => r.teamId === session.teamId) ?? data.repos[0]}
                value={value}
                change={change}
              />
            ),
            saveProcess: (input) => saveAndRefresh(client.saveProcess(input)),
            saveGuideline: (input) => saveAndRefresh(client.saveGuideline(input)),
            saveTemplate: (input) => saveAndRefresh(client.saveTemplate(input)),
            reviewProposal: (id, decision, note) => saveAndRefresh(client.reviewProposal(id, decision, note)),
          }}
          canEditKnowledge={data.permissions.has('knowledge.edit')}
          canEditShared={data.canEditSharedKnowledge}
          currentTeamId={session.teamId}
          teamNames={new Map(data.teams.map((t) => [t.teamId, t.name]))}
        />
      );
    const syncRepository = (repo: string, done?: () => void) =>
      runRepository(async () => {
        try {
          const result = await client.sync(repo);
          return (
            msg('已同步 Fasfile 与 ') +
            result.specCount +
            msg(' 份规格。') +
            (result.traceVerified === false ? msg('测试追溯未采集完整，请稍后重新同步。') : '')
          );
        } finally {
          done?.();
        }
      });
    return (
      <>
        <RepositoriesPage
          teamFilter={scope.filter}
          onOpenWork={openWork}
          key={JSON.stringify([session.orgId, session.teamId])}
          onSpecs={(repo) => navigate(scope.href('/specs?repo=' + encodeURIComponent(repo)))}
          operations={{
            loadMap: client.codeMap,
            ...(data.permissions.has('knowledge.edit')
              ? {
                  updateMap: client.updateMap,
                  ...(data.permissions.has('work.create')
                    ? {
                        onboard: async (repo: string, hours: number) => {
                          const result = await client.onboard(repo, hours);
                          runRepository(() => Promise.resolve('已发起存量接入工作 ' + result.workKey));
                          return result;
                        },
                      }
                    : {}),
                }
              : {}),
            ...(data.permissions.has('repo.settings')
              ? {
                  unbind: async (repo: string) => {
                    await client.unbind(repo);
                    runRepository(() => Promise.resolve('已解绑 ' + repo));
                  },
                }
              : {}),
            ...(data.permissions.has('integration.manage')
              ? {
                  verify: async (repo: string) => {
                    const id = data.bindings[repo];
                    if (!id) throw Error('未绑定连接器');
                    await client.verify(id);
                    refresh();
                  },
                }
              : {}),
          }}
          {...(data.permissions.has('policy.propose') ? { onPolicy: () => navigate('/admin/security-policies') } : {})}
          state={state}
          actions={{}}
          canEditRepoSettings={data.permissions.has('repo.settings')}
          {...(data.permissions.has('integration.manage')
            ? { credentials: () => navigate('/admin/integrations') }
            : {})}
          {...(data.permissions.has('repo.settings')
            ? {
                management: {
                  busy,
                  teams: data.teams.filter((t) => !session.teamId || session.teamId === t.teamId),
                  integrations: data.connections.filter(
                    (i) => platforms.some((p) => p === i.provider) && !i.disabledAt,
                  ),
                  environments: data.envs,
                  onValidationError: (message) => props.notify(message, 'error'),
                  save: (input, editing, done) =>
                    runRepository(async () => {
                      if (editing) {
                        await client.configure(input);
                        done();
                        return msg('已更新仓库配置。');
                      }
                      const result = await client.connect(input);
                      done();
                      return (
                        msg('仓库已接入，已同步 ') +
                        result.specCount +
                        msg(' 份规格。') +
                        (result.traceVerified === false ? msg('测试追溯未采集完整，请稍后重新同步。') : '')
                      );
                    }),
                  sync: syncRepository,
                },
              }
            : {})}
          repoActions={(repo) => {
            const id = data.bindings[repo];
            return (
              <div className="tenant-page" data-fasrun-form="">
                <fieldset disabled={busy} aria-label={msg('仓库操作')}>
                  <div className="tenant-actions">
                    {data.permissions.has('repo.settings') && (
                      <Button type="button" onClick={() => syncRepository(repo)}>
                        {msg('同步 Fasfile 与规格')}
                      </Button>
                    )}
                    {id &&
                      (data.providers[repo] ?? 'github') === 'github' &&
                      (data.permissions.has('integration.manage') || data.permissions.has('work.create')) &&
                      pull(locale, msg, id, repo, run, client.pull)}
                  </div>
                </fieldset>
              </div>
            );
          }}
        />
      </>
    );
  }
  return (
    <section className="tenant-page">
      <PageHeader.Title>{titles[path]}</PageHeader.Title>
      <Button type="button" onClick={refresh}>
        {msg('重新加载')}
      </Button>
    </section>
  );
}
function TemplateRoles({
  loadOptions,
  target,
  value,
  change,
}: {
  loadOptions: typeof portalApi.workCreateOptions;
  target: { repo: string; teamId: string } | undefined;
  value: unknown;
  change: (next: unknown) => void;
}) {
  const [options, setOptions] = useState<Awaited<ReturnType<typeof portalApi.workCreateOptions>>>();
  useEffect(() => {
    if (!target) return;
    const ctrl = new AbortController();
    void loadOptions(target.teamId, target.repo, ctrl.signal)
      .then((result) => {
        if (!ctrl.signal.aborted) setOptions(result);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setOptions(undefined);
      });
    return () => ctrl.abort();
  }, [target, loadOptions]);
  return <TemplateAssignments personal={true} options={options} value={value} change={change} />;
}
