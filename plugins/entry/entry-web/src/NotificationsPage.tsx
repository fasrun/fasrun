import { useFasrunLocale } from '@fasrun/ui';
import { messages } from './messages.js';
// B17 Notifications Panel ("通知") separated from actionable todos, with unread/saved filters & channel delivery status badges (SF-7 T008, D-4, D-8, 1.6 Figma).
import { useState } from 'react';
import type { NotificationItem } from '@fasrun/plugin-entry-common';
import { AlertTriangle, Bell, Button, Card, CheckCircle2, TabBar } from '@fasrun/ui';
import type { WorkbenchActions, WorkbenchStateSnapshot } from './types.js';

type NotificationFilter = 'all' | 'unread' | 'saved';

const CHANNEL_LABELS: Readonly<Record<string, string>> = {
  workbench: '工作台',
  feishu: '飞书',
  email: '邮件',
  github: '工单/PR',
};

export interface NotificationsPageProps {
  readonly onReadTeam?: (ids: string[]) => void;
  readonly currentTeamId?: string | null;
  readonly state: Pick<WorkbenchStateSnapshot, 'notifications'>;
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

  const [currentOnly, setCurrentOnly] = useState(false);
  const filtered = !!currentTeamId && currentOnly;
  const items = filtered ? state.notifications.filter((n) => n.teamId === currentTeamId) : state.notifications;
  const unreadItems = items.filter((n) => n.readAt === null);
  const savedItems = items.filter((n) => n.savedAt !== null);
  const visibleItems: readonly NotificationItem[] =
    filter === 'unread' ? unreadItems : filter === 'saved' ? savedItems : items;

  return (
    <div
      data-testid="page-notifications"
      style={{
        display: 'grid',
        gap: 'var(--fasrun-space-4)',
        maxWidth: '940px',
        overflowWrap: 'anywhere',
        gridTemplateColumns: 'minmax(0,1fr)',
      }}
    >
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '12px',
        }}
      >
        <div style={{ display: 'grid', gap: '4px' }}>
          <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 700, color: 'var(--fasrun-color-text-primary)' }}>
            {msg('通知')}
          </h1>
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
            {msg(
              '仅作状态知会（与「待我处理」分离）；普通非紧急通知在 5 分钟窗口内合并投递，外部渠道失败项会在此醒目标注',
            )}
          </p>
        </div>

        <div data-fasrun-page-actions="" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {onRefresh && (
            <Button onClick={onRefresh} disabled={busy}>
              {msg('刷新')}
            </Button>
          )}
          <Button variant="secondary" onClick={() => onNavigate('/todos')}>
            {msg('前往待我处理')}
          </Button>
          <Button
            variant="ghost"
            data-testid="mark-all-notifications-read"
            disabled={busy || unreadItems.length === 0}
            onClick={() =>
              filtered
                ? onReadTeam
                  ? onReadTeam(unreadItems.map((n) => n.id))
                  : unreadItems.forEach((n) => actions.markNotificationRead(n.id))
                : actions.markAllNotificationsRead()
            }
          >
            {msg('全部标为已读')}
          </Button>
        </div>
      </header>

      {currentTeamId && (
        <div role="group" aria-label="通知范围" style={{ display: 'flex', gap: 8 }}>
          {[true, false].map((v) => (
            <Button
              key={String(v)}
              variant={currentOnly === v ? 'primary' : 'secondary'}
              aria-pressed={currentOnly === v}
              onClick={() => setCurrentOnly(v)}
            >
              {v ? '当前团队' : '全部团队'}
            </Button>
          ))}
        </div>
      )}
      <TabBar
        label={msg('通知筛选')}
        activeKey={filter}
        onSelect={(k) => setFilter(k as NotificationFilter)}
        tabs={[
          { key: 'all', label: msg('全部通知'), badgeCount: items.length },
          { key: 'unread', label: msg('未读'), badgeCount: unreadItems.length },
          { key: 'saved', label: msg('已保存'), badgeCount: savedItems.length },
        ]}
      />

      {visibleItems.length === 0 ? (
        <Card title={msg('暂无通知')}>
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
            {msg('当前筛选条件下没有通知记录。')}
          </p>
        </Card>
      ) : (
        <div style={{ display: 'grid', gap: 'var(--fasrun-space-3)' }}>
          {visibleItems.map((item) => {
            const isUnread = item.readAt === null;
            const isSaved = item.savedAt !== null;
            const channels = Object.entries(item.channelDeliveryStatus);

            return (
              <div
                key={item.id}
                data-testid={`notification-item-${item.id}`}
                style={{
                  padding: 'var(--fasrun-space-4)',
                  borderRadius: 'var(--fasrun-radius-lg)',
                  border: isUnread ? '1px solid var(--fasrun-color-accent)' : '1px solid var(--fasrun-color-border)',
                  backgroundColor: 'var(--fasrun-color-surface)',
                  display: 'grid',
                  gap: '8px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                    {item.severity === 'warning' || item.severity === 'error' ? (
                      <AlertTriangle size={16} aria-hidden="true" style={{ color: 'var(--fasrun-color-warning)' }} />
                    ) : (
                      <Bell size={16} aria-hidden="true" style={{ color: 'var(--fasrun-color-info)' }} />
                    )}
                    <strong style={{ fontSize: '14px', color: 'var(--fasrun-color-text-primary)' }}>
                      {item.title}
                    </strong>
                    {item.teamId && <span className="pill pill-neutral">{item.teamName ?? item.teamId}</span>}
                    {isUnread ? (
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 600,
                          padding: '1px 6px',
                          borderRadius: 'var(--fasrun-radius-full)',
                          backgroundColor: 'var(--fasrun-color-info-bg)',
                          color: 'var(--fasrun-color-info)',
                        }}
                      >
                        {msg('未读')}
                      </span>
                    ) : null}
                    {isSaved ? (
                      <span
                        style={{
                          fontSize: '11px',
                          padding: '1px 6px',
                          borderRadius: 'var(--fasrun-radius-full)',
                          backgroundColor: 'var(--fasrun-color-success-bg)',
                          color: 'var(--fasrun-color-success)',
                        }}
                      >
                        {msg('已保存')}
                      </span>
                    ) : null}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {isUnread ? (
                      <Button
                        variant="secondary"
                        disabled={busy}
                        data-testid={`notif-read-${item.id}`}
                        onClick={() => actions.markNotificationRead(item.id)}
                      >
                        {msg('标为已读')}
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      disabled={busy}
                      data-testid={`notif-save-${item.id}`}
                      onClick={() => actions.toggleNotificationSaved(item.id)}
                    >
                      {isSaved ? msg('取消保存') : msg('保存')}
                    </Button>
                  </div>
                </div>

                <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
                  {item.summary}
                </p>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', fontSize: '12px' }}>
                  {item.workId && onOpenWork && (
                    <Button variant="secondary" onClick={() => onOpenWork(item.workId!)}>
                      {msg('查看工作')}
                    </Button>
                  )}
                  {channels.map(([channel, delivery]) => {
                    const failed = delivery === 'failed';
                    return (
                      <span
                        key={`${item.id}-${channel}`}
                        data-testid={`notif-channel-${item.id}-${channel}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '2px 8px',
                          borderRadius: 'var(--fasrun-radius-full)',
                          backgroundColor: failed
                            ? 'var(--fasrun-color-danger-bg)'
                            : 'var(--fasrun-color-surface-elevated)',
                          color: failed ? 'var(--fasrun-color-danger)' : 'var(--fasrun-color-text-secondary)',
                          fontWeight: failed ? 600 : 400,
                        }}
                      >
                        {failed ? (
                          <AlertTriangle size={12} aria-hidden="true" />
                        ) : (
                          <CheckCircle2 size={12} aria-hidden="true" />
                        )}
                        <span>
                          {msg(CHANNEL_LABELS[channel] ?? channel)} ·{' '}
                          {delivery === 'delivered'
                            ? msg('已送达')
                            : delivery === 'failed'
                              ? msg('未送达')
                              : msg('投递中')}
                        </span>
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
