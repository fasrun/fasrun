import notificationsCss from './Notifications.module.css';
import { FormError, Button, RefreshCw, Select, useFasrunLocale } from '@fasrun/ui';
// B17 Notifications Panel ("通知") separated from actionable todos, with unread/saved filters & channel delivery status badges (SF-7 T008, D-4, D-8, 1.6 Figma).
import { useEffect, useState } from 'react';
import type { NotificationItem, NotificationCounts, NotificationCategory } from '@fasrun/plugin-entry-common';
import { messages } from './messages.js';
import { NotificationContent, notificationDestination, useNotificationTabs } from './NotificationTabs.js';
import type { WorkbenchActions, WorkbenchStateSnapshot } from './types.js';

type NotificationFilter = 'all' | 'unread' | 'saved' | 'archived';

function DeliveryFailures({ item }: { item: NotificationItem }) {
  const msg = messages(useFasrunLocale());
  const failures = (['feishu', 'email'] as const).filter((channel) => item.channelDeliveryStatus[channel] === 'failed');
  if (!failures.length) return null;
  return (
    <div className="notice-delivery">
      {failures.map((channel) => (
        <span key={channel} data-testid={`notif-channel-${item.id}-${channel}`} data-failed="true">
          {msg(channel === 'feishu' ? '飞书未送达' : '邮件未送达')}
        </span>
      ))}
    </div>
  );
}

export interface NotificationsPageProps {
  counts?: NotificationCounts | undefined;
  admin?: boolean;
  loading?: boolean;
  error?: string;
  onMore?: (() => void) | undefined;
  onFilter?: (filter: string) => void;
  onReadAll?: (category: NotificationCategory) => void;
  onChange?: (id: string, action: 'unread' | 'archive' | 'restore') => void;
  readonly onReadTeam?: (ids: string[]) => void;
  readonly currentTeamId?: string | null;
  readonly state: Pick<WorkbenchStateSnapshot, 'notifications' | 'navigateOnNotificationClick'>;
  readonly busy?: boolean;
  readonly onRefresh?: () => void;
  readonly onOpenWork?: ((id: string) => void) | undefined;
  readonly actions: Pick<
    WorkbenchActions,
    'markNotificationRead' | 'markAllNotificationsRead' | 'toggleNotificationSaved'
  >;
  readonly onNavigate: (path: string) => void;
}

export function NotificationsPage({
  state,
  counts,
  loading,
  error,
  onMore,
  onFilter,
  onReadAll,
  onChange,
  onReadTeam,
  currentTeamId,
  actions,
  onNavigate,
  busy,
  onRefresh,
  onOpenWork,
}: NotificationsPageProps) {
  const locale = useFasrunLocale();
  const msg = messages(locale);
  const [filter, setFilter] = useState<NotificationFilter>('all');

  const [alertsOnly, setAlertsOnly] = useState(false);
  const archived = filter === 'archived';
  const items = state.notifications.filter(
    (n) =>
      (!currentTeamId || !n.teamId || n.teamId === currentTeamId) &&
      (!alertsOnly || n.severity === 'warning' || n.severity === 'error'),
  );
  const { tabs, selected, category, panelProps } = useNotificationTabs(items, false, counts);
  useEffect(() => {
    const params = new URLSearchParams();
    if (category !== 'all') params.set('category', category);
    if (alertsOnly) params.set('alertsOnly', 'true');
    if (filter !== 'all') params.set(filter + 'Only', 'true');
    // Earlier Core versions support includeArchived but ignore archivedOnly.
    if (filter === 'archived') params.set('includeArchived', 'true');
    onFilter?.(params.toString());
  }, [category, filter, alertsOnly, onFilter]);
  const navigateOnClick = state.navigateOnNotificationClick !== false;
  function open(item: NotificationItem) {
    if (!item.readAt) actions.markNotificationRead(item.id);
    if (!navigateOnClick) return;
    const target = notificationDestination(item);
    if (!item.actionUrl && item.workId && onOpenWork) onOpenWork(item.workId);
    else if (target) onNavigate(target);
  }
  const active = selected.filter((n) => !n.archivedAt);
  const unread = active.filter((n) => !n.readAt);
  const saved = active.filter((n) => n.savedAt);
  const visible = { all: active, unread, saved, archived: selected.filter((n) => n.archivedAt) }[filter];
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long' });
  const groups = new Map<string, NotificationItem[]>();
  for (const item of visible.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))) {
    const day = date.format(new Date(item.createdAt));
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day)!.push(item);
  }
  function markRead() {
    if (onReadAll) onReadAll(category);
    else if (!currentTeamId && category === 'all') actions.markAllNotificationsRead();
    else if (onReadTeam) onReadTeam(unread.map((n) => n.id));
    else unread.forEach((n) => actions.markNotificationRead(n.id));
  }

  return (
    <div className={['notice-history', notificationsCss['page']].join(' ')} data-testid="page-notifications">
      <header>
        {tabs}
        <div className="notice-tools">
          <Button
            variant="rimless"
            embedded
            type="button"
            aria-pressed={alertsOnly}
            onClick={() => setAlertsOnly(!alertsOnly)}
          >
            {msg('仅看告警')}
          </Button>
          <Select
            aria-label={msg('通知筛选')}
            value={filter}
            onValueChange={(value) => setFilter(value as NotificationFilter)}
          >
            <option value="all">{msg('全部通知')}</option>
            <option value="unread">
              {msg('未读')} ({counts?.[category] ?? unread.length})
            </option>
            <option value="saved">{msg('已收藏')}</option>
            <option value="archived">{msg('已归档')}</option>
          </Select>
          {!archived && (
            <Button
              variant="rimless"
              embedded
              type="button"
              data-testid="mark-all-notifications-read"
              disabled={busy || !(counts?.[category] ?? unread.length)}
              onClick={markRead}
            >
              {msg('全部标为已读')}
            </Button>
          )}
          <Button variant="rimless" embedded type="button" onClick={() => onNavigate('/todos')}>
            {msg('前往待我处理')}
          </Button>
          {onRefresh && (
            <Button
              variant="rimless"
              embedded
              type="button"
              aria-label={msg('刷新')}
              title={msg('刷新')}
              onClick={onRefresh}
              disabled={busy}
            >
              <RefreshCw size={14} aria-hidden="true" />
            </Button>
          )}
        </div>
      </header>
      <div
        key={JSON.stringify([currentTeamId, category, filter, alertsOnly])}
        {...panelProps}
        tabIndex={0}
        className="notice-days"
        aria-busy={busy || loading}
      >
        {loading && !groups.size && (
          <div className="notice-skeleton" aria-label={msg('加载中')}>
            {[1, 2, 3].map((i) => (
              <div key={i} />
            ))}
          </div>
        )}
        {error && (
          <FormError as="p">
            {error}{' '}
            <Button variant="rimless" embedded onClick={onRefresh}>
              {msg('重试')}
            </Button>
          </FormError>
        )}
        {[...groups].map(([day, entries]) => (
          <section key={day}>
            <h2>{day}</h2>
            {entries.map((item) => (
              <article
                key={item.id}
                data-unread={!item.readAt}
                onClick={(e) => {
                  if (!(e.target as Element).closest('button')) open(item);
                }}
                data-testid={`notification-item-${item.id}`}
              >
                <NotificationContent item={item} />
                <DeliveryFailures item={item} />
                <div className="notice-actions">
                  {navigateOnClick && notificationDestination(item) && (
                    <Button variant="rimless" embedded type="button" onClick={() => open(item)}>
                      {item.actionLabel ?? msg(item.workId && !item.actionUrl ? '查看工作' : '查看详情')}
                    </Button>
                  )}
                  {archived ? (
                    onChange && (
                      <Button
                        variant="rimless"
                        embedded
                        disabled={busy}
                        onClick={() => onChange(item.id, 'restore')}
                        data-testid={`notif-restore-${item.id}`}
                      >
                        {msg('恢复')}
                      </Button>
                    )
                  ) : (
                    <>
                      {onChange && item.readAt && (
                        <Button variant="rimless" embedded disabled={busy} onClick={() => onChange(item.id, 'unread')}>
                          {msg('标为未读')}
                        </Button>
                      )}
                      {onChange && (
                        <Button
                          variant="rimless"
                          embedded
                          disabled={busy}
                          onClick={() => onChange(item.id, 'archive')}
                          data-testid={`notif-archive-${item.id}`}
                        >
                          {msg('归档')}
                        </Button>
                      )}
                      {!item.readAt && (
                        <Button
                          variant="rimless"
                          embedded
                          type="button"
                          disabled={busy}
                          data-testid={`notif-read-${item.id}`}
                          onClick={() => actions.markNotificationRead(item.id)}
                        >
                          {msg('标为已读')}
                        </Button>
                      )}
                      <Button
                        variant="rimless"
                        embedded
                        type="button"
                        disabled={busy}
                        aria-pressed={!!item.savedAt}
                        data-testid={`notif-save-${item.id}`}
                        onClick={() => actions.toggleNotificationSaved(item.id)}
                      >
                        {item.savedAt ? msg('取消收藏') : msg('收藏')}
                      </Button>
                    </>
                  )}
                </div>
              </article>
            ))}
          </section>
        ))}
        {onMore && (
          <footer>
            <Button variant="rimless" embedded type="button" disabled={busy} onClick={onMore}>
              {msg('加载更多')}
            </Button>
          </footer>
        )}
        {!groups.size && !error && !loading && !onMore && (
          <div className="notice-empty">
            <strong>
              {msg(
                filter === 'unread'
                  ? '未读已清空'
                  : filter === 'saved'
                    ? '暂无收藏'
                    : archived
                      ? '暂无归档通知'
                      : '暂无通知',
              )}
            </strong>
            <p>{msg(filter === 'all' ? '新的工作动态和待办提醒会显示在这里。' : '当前筛选条件下没有通知记录。')}</p>
          </div>
        )}
      </div>
    </div>
  );
}
