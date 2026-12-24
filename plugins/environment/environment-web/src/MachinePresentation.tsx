import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Server } from '@fasrun/ui';
import type { MemberMachineItem as Node } from './MemberMachinesPage.js';

export function systemName(value: string) {
  return (
    value
      .split(/\s*[/·]\s*/)
      .filter(Boolean)
      .map(
        (part) =>
          (({ darwin: 'macOS', macos: 'macOS', linux: 'Linux', win32: 'Windows' }) as Record<string, string>)[
            part.toLowerCase()
          ] ?? part,
      )
      .join(' · ') || '—'
  );
}
export function MachineIcon({ node }: { node: Node }) {
  return (node.deviceType ? node.deviceType === 'laptop' : /macbook|\bmbp\b|laptop|thinkpad/i.test(node.hostname)) ? (
    <svg
      width="15"
      height="15"
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16" />
    </svg>
  ) : (
    <Server size={15} />
  );
}
export function machineStatus(n: Node) {
  if (n.status === 'incompatible') return { tone: 'amber', label: '不兼容' };
  if (n.status !== 'online' && n.status !== 'busy') return { tone: 'neutral', label: '离线' };
  return n.paused ? { tone: 'amber', label: '已暂停接收' } : { tone: 'green', label: '在线' };
}

const Clock = createContext<number | null>(null);
export function HeartbeatClock({ children }: { children: ReactNode }) {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const update = () => {
      if (!document.hidden) tick(Date.now());
    };
    const timer = setInterval(update, 1000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return <Clock.Provider value={now}>{children}</Clock.Provider>;
}
export function Heartbeat({ value, prefix = '' }: { value: string | undefined; prefix?: string }) {
  const now = useContext(Clock) ?? Date.now();
  if (!value || !Number.isFinite(Date.parse(value))) return <>未采集心跳</>;
  const age = Math.max(0, Math.floor((now - Date.parse(value)) / 1000));
  const elapsed =
    age === 0
      ? '刚刚'
      : age < 60
        ? age + ' 秒前'
        : age < 3600
          ? Math.floor(age / 60) + ' 分钟前'
          : age < 86400
            ? Math.floor(age / 3600) + ' 小时前'
            : Math.floor(age / 86400) + ' 天前';
  return (
    <time dateTime={value} title={new Date(value).toLocaleString('zh-CN', { hour12: false })}>
      {prefix}
      {elapsed}
    </time>
  );
}
