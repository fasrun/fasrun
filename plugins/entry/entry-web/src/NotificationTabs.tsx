import { useId, useState } from 'react';
import { normalizeNotificationEventType, type NotificationItem } from '@fasrun/plugin-entry-common';
import { useFasrunLocale } from '@fasrun/ui';
import { messages } from './messages.js';

const categories = [
  ['all', '全部', '全部'],
  ['work', '工作动态', '工作'],
  ['todo', '待办与评审', '待办评审'],
  ['resource', '节点与预算', '节点预算'],
  ['account', '账号与系统', '账号系统'],
] as const;
type Category = (typeof categories)[number][0];

function categoryOf(item: NotificationItem): Category {
  const topic = normalizeNotificationEventType(item.topic ?? '');
  if (topic.startsWith('todo.')) return 'todo';
  if (/^(environment|node|budget|governance\.budget|quota)(\.|$)/.test(topic)) return 'resource';
  if (/^(security|member|account|identity|system|platform)(\.|$)/.test(topic)) return 'account';
  if (item.workId || /^(work|spec|execution|repo|orchestration)(\.|$)/.test(topic)) return 'work';
  return 'account';
}

export function useNotificationTabs(items: readonly NotificationItem[], compact = false) {
  const msg = messages(useFasrunLocale());
  const [category, setCategory] = useState<Category>('all');
  const id = useId();
  const unread = { all: 0, work: 0, todo: 0, resource: 0, account: 0 };
  const selected = items.filter((item) => {
    const type = categoryOf(item);
    if (!item.readAt) {
      unread.all++;
      unread[type]++;
    }
    return category === 'all' || category === type;
  });
  const tabs = (
    <div className="notice-types" role="tablist" aria-label={msg('通知分类')}>
      <style>{styles}</style>
      {categories.map(([type, label, short], i) => (
        <button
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
          {compact && <span aria-label={msg('未读') + ' ' + unread[type]}>{unread[type]}</span>}
        </button>
      ))}
    </div>
  );
  return { tabs, selected, category, panelProps: { id, role: 'tabpanel', 'aria-labelledby': id + category } };
}

const styles = `
.notice-types[role=tablist] {display:flex;flex:none;min-width:0;max-width:100%;overflow-x:auto;scrollbar-width:none;align-items:stretch;gap:6px}
.notice-types[role=tablist] button[role=tab] {flex:none;display:inline-flex;gap:6px;align-items:center;justify-content:center;height:48px;padding:0 8px;border:0;border-radius:0;background:transparent;color:var(--fasrun-color-text-secondary);cursor:pointer;white-space:nowrap;font-size:14px;font-weight:400;outline-offset:-3px}
.notice-types[role=tablist] button[role=tab]:is(:hover,[aria-selected=true]) {color:var(--fasrun-color-accent);background:transparent}
.notice-types[role=tablist] button[aria-selected=true] {box-shadow:inset 0 -3px currentColor}
.notice-types button span {background:var(--fasrun-bg-subtle);color:var(--fasrun-color-text-secondary);display:inline-block;font:12px/17px var(--fasrun-font-sans,sans-serif);font-variant-numeric:tabular-nums;min-width:17px;padding:0 4px;border-radius:20px;box-sizing:border-box;text-align:center}
.notice-types button[aria-selected=true] span {background:var(--fasrun-color-accent);color:var(--fasrun-color-accent-contrast,white)}
`;
