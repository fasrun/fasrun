import notificationTabsCss from './NotificationTabs.module.css';
import { Button, ExternalLink, overflowTooltip, useFasrunLocale } from '@fasrun/ui';
import { useId, useState, type ReactNode } from 'react';
import {
  notificationCategory,
  NotificationActionUrlSchema,
  type NotificationCounts,
  type NotificationItem,
} from '@fasrun/plugin-entry-common';
import { roleNotificationLabel } from '@fasrun/plugin-identity-common';
import { messages } from './messages.js';

const categories = [
  ['all', '全部', '全部'],
  ['work', '工作动态', '工作'],
  ['todo', '待办与评审', '待办评审'],
  ['resource', '节点与预算', '节点预算'],
  ['account', '账号与系统', '账号系统'],
] as const;
type Category = (typeof categories)[number][0];

export function notificationDestination(item: NotificationItem) {
  if (item.actionUrl === '/') return undefined;
  if (NotificationActionUrlSchema.safeParse(item.actionUrl).success) return item.actionUrl!;
  return item.workId ? '/works/detail?work=' + encodeURIComponent(item.workId) : undefined;
}

function formatLegacyAlert(item: NotificationItem, msg: (label: string) => string) {
  if (!item.actionLabel && (item.topic === 'identity.role_assigned' || item.topic === 'identity.role_revoked')) {
    return { ...item, summary: roleNotificationLabel(item.summary) };
  }
  // Legacy alerts stored the node link but did not distinguish the two triggers.
  if (
    item.topic !== 'environment.node' ||
    item.title !== '节点离线或证书即将过期' ||
    item.summary !== '请登录工作台核查'
  )
    return item;
  const code = item.actionUrl?.match(/^\/machines\?node=(NOD-\d+)$/)?.[1];
  return {
    ...item,
    title: msg('节点健康提醒'),
    summary: (code ? code + ' · ' : '') + msg('节点离线或证书临近到期，请查看节点详情。'),
  };
}

function notificationTime(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function NotificationContent({
  item,
  showUnreadDot = true,
  onOpen,
  children,
}: {
  item: NotificationItem;
  showUnreadDot?: boolean;
  onOpen?: () => void;
  children?: ReactNode;
}) {
  const msg = messages(useFasrunLocale());
  const { title, summary } = formatLegacyAlert(item, msg);
  const distinct = summary.trim() && summary.trim() !== title.trim();
  const label =
    distinct && title.trim() ? title : msg(categories.find(([id]) => id === notificationCategory(item))?.[1] ?? '全部');
  const text = summary.trim() || title;
  return (
    <>
      <header className="notice-heading">
        <span
          className="notice-source"
          title={item.severity === 'error' ? msg('严重告警') : item.severity === 'warning' ? msg('警告') : undefined}
        >
          {showUnreadDot && !item.readAt && <span className="notice-unread" role="img" aria-label={msg('未读')} />}
          {item.teamName && item.teamName + ' · '}
          {label}
        </span>
        <time dateTime={item.createdAt}>{notificationTime(item.createdAt)}</time>
        {children}
      </header>
      {onOpen ? (
        <Button
          variant="rimless"
          embedded
          className="fr-notice-link notice-summary"
          type="button"
          title={item.actionLabel ?? msg('前往关联页面')}
          onClick={onOpen}
        >
          <span className="notice-body" ref={overflowTooltip} title="">
            {text}
          </span>
          <ExternalLink size={16} strokeWidth={2.5} aria-hidden="true" />
        </Button>
      ) : (
        <p className="notice-summary notice-body" ref={overflowTooltip}>
          {text}
        </p>
      )}
    </>
  );
}

export function useNotificationTabs(items: readonly NotificationItem[], compact = false, counts?: NotificationCounts) {
  const msg = messages(useFasrunLocale());
  const [category, setCategory] = useState<Category>('all');
  const id = useId();
  const unread = { all: 0, work: 0, todo: 0, resource: 0, account: 0 };
  const selected = items.filter((item) => {
    const type = notificationCategory(item);
    if (!item.readAt && !item.archivedAt) {
      unread.all++;
      unread[type]++;
    }
    return category === 'all' || category === type;
  });
  const tabs = (
    <div
      className={['notice-types', notificationTabsCss['tabs']].join(' ')}
      data-fasrun-page-tabs=""
      role="tablist"
      aria-label={msg('通知分类')}
    >
      {categories.map(([type, label, short], i) => (
        <Button
          variant="rimless"
          embedded
          type="button"
          key={type}
          role="tab"
          id={id + type}
          data-testid={'notification-tab-' + type}
          aria-selected={category === type}
          aria-controls={id}
          tabIndex={category === type ? 0 : -1}
          onClick={() => setCategory(type)}
          onKeyDown={(event) => {
            const next = (
              { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: categories.length - 1 } as Record<string, number>
            )[event.key];
            if (next === undefined) return;
            event.preventDefault();
            const key = categories[(next + categories.length) % categories.length]![0];
            setCategory(key);
            document.getElementById(id + key)?.focus();
          }}
        >
          {msg(compact ? short : label)}
          <span aria-label={msg('未读') + ' ' + (counts ?? unread)[type]}>{(counts ?? unread)[type]}</span>
        </Button>
      ))}
    </div>
  );
  return { tabs, selected, category, panelProps: { id, role: 'tabpanel', 'aria-labelledby': id + category } };
}
