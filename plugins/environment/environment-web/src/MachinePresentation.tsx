import { Progress } from '@fasrun/ui';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Server } from '@fasrun/ui';
import { DEFAULT_CONCURRENCY_LIMITS } from '@fasrun/plugin-environment-common';
import type { MemberMachineItem as Node, MachineList } from './MemberMachinesPage.js';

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
  if (n.paused) return { tone: 'amber', label: n.activeRuns ? '排空中' : '已暂停接单' };
  if (n.status === 'incompatible') return { tone: 'amber', label: '不兼容' };
  if (n.status !== 'online' && n.status !== 'busy') return { tone: 'neutral', label: '离线' };
  return { tone: 'green', label: n.activeRuns ? '繁忙' : '在线' };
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

export const useMachineTime = () => useContext(Clock) ?? Date.now();
export const executorNames = { 'claude-code': 'Claude Code', codex: 'Codex', agy: 'AGY' };
export function cooling(n: Node, now: number) {
  return !!n.personalQuotaCooldownUntil && Date.parse(n.personalQuotaCooldownUntil) > now;
}
export function Cooldown({ node, now }: { node: Node; now: number }) {
  if (!cooling(node, now)) return null;
  const seconds = Math.ceil((Date.parse(node.personalQuotaCooldownUntil!) - now) / 1000);
  return (
    <span className="pool-warn" title={node.personalQuotaCooldownUntil ?? ''}>
      个人额度冷却 · {Math.floor(seconds / 60)} 分 {seconds % 60} 秒
    </span>
  );
}
export function Slots({ used, total }: { used: number; total: number }) {
  if (!total) return <span>暂无可用槽位</span>;
  return (
    <div className="machine-slots">
      <Progress aria-label="并发槽位" max={total} value={used} />
      <b>
        {used}/{total}
      </b>
    </div>
  );
}
function counts(node: Node) {
  return node.executorDetails
    ? Object.fromEntries(node.executorDetails.map((e) => [e.executor, e.models?.length ?? 0]))
    : (node.executorModelCounts ?? {});
}
export function executorHealthLabel(entry: NonNullable<Node['executorDetails']>[number], now: number) {
  if (entry.availability === 'auth_required') return '登录失效';
  if (entry.availability === 'network_blocked') return '网络受限';
  if (entry.availability === 'cooldown') {
    const until = Date.parse(entry.cooldownUntil ?? '');
    if (!Number.isFinite(until)) return '额度耗尽';
    if (until > now)
      return (
        '额度耗尽 · ' +
        new Date(until).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) +
        ' 恢复'
      );
  }
  return entry.personalSubscriptionLoggedIn ? '已登录 · 可执行' : '仅团队 API 模式';
}
export function Executors({ node, now }: { node: Node; now: number }) {
  return (
    <div className="pool-tags">
      {Object.entries(counts(node)).map(([key, value]) => {
        const entry = node.executorDetails?.find((e) => e.executor === key);
        return (
          <span key={key} className="pill pill-neutral">
            {executorNames[key as keyof typeof executorNames] ?? key} {value}
            {entry?.availability && ' · ' + executorHealthLabel(entry, now)}
          </span>
        );
      })}
      <Cooldown node={node} now={now} />
    </div>
  );
}
export function Capacity({
  nodes,
  limits,
  team,
  now,
}: {
  nodes: Node[];
  limits: MachineList['concurrencyLimits'];
  team: string | null | undefined;
  now: number;
}) {
  const online = nodes.filter((n) => n.status === 'online' || n.status === 'busy');
  const offline = nodes.filter((n) => n.status === 'offline').length;
  const incompatible = nodes.filter((n) => n.status === 'incompatible').length;
  const models: Record<string, number> = { agy: 0, codex: 0, 'claude-code': 0 };
  for (const n of online) for (const [key, num] of Object.entries(counts(n))) models[key] = (models[key] ?? 0) + num;
  const caps = limits ?? DEFAULT_CONCURRENCY_LIMITS;
  const used = online.reduce((sum, n) => sum + (n.activeRuns ?? 0), 0);
  const total = online.reduce((sum, n) => sum + (n.maxConcurrency ?? 0), 0);
  const warnings = nodes.filter((n) => n.status === 'offline' || n.status === 'incompatible' || cooling(n, now)).length;
  return (
    <section className="pool-kpis fr-list-stats" aria-label="节点池健康">
      <article>
        <header>
          在线 / 繁忙节点<span className="pill pill-green">mTLS 15s 心跳</span>
        </header>
        <strong>
          {online.length} / {nodes.length}
        </strong>
        <small>繁忙 {online.filter((n) => n.activeRuns || n.status === 'busy').length} 台 · 超 45s 判离线</small>
      </article>
      <article>
        <header>
          三层并发槽位占用<span className="pill pill-blue">{total ? Math.round((100 * used) / total) : 0}%</span>
        </header>
        <Slots used={used} total={total} />
        <small>
          团队 {team && limits ? (limits.activeRunsByTeam[team] ?? 0) + '/' : '上限 '}
          {(team && limits?.teamMaxConcurrencyByTeam?.[team]) || caps.teamMaxConcurrency} · 组织{' '}
          {limits ? limits.orgActiveRuns + '/' : '上限 '}
          {caps.orgMaxConcurrency}
        </small>
      </article>
      <article>
        <header>
          在线发现可用模型<span className="pill pill-purple">自动探测</span>
        </header>
        <strong>{Object.values(models).reduce((a, b) => a + b, 0)}</strong>
        <small>
          AGY {models['agy']} · Codex {models['codex']} · Claude Code {models['claude-code']}
        </small>
      </article>
      <article>
        <header>
          离线 · 版本 · 冷却预警
          <span className={'pill ' + (incompatible ? 'pill-orange' : 'pill-green')}>{incompatible} 阻断派单</span>
        </header>
        <strong className={warnings ? 'pool-warn' : ''}>
          {warnings} <small>台节点需关注</small>
        </strong>
        <small>
          离线 {offline} · 不兼容 {incompatible} · 冷却 {nodes.filter((n) => cooling(n, now)).length}
        </small>
      </article>
    </section>
  );
}
