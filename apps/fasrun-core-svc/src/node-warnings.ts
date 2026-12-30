import { DEFAULT_HEARTBEAT_TIMEOUT_MS, redactNodeText } from '@fasrun/plugin-environment-backend';

import type { ExecutionNodeRecord } from '@fasrun/plugin-environment-common';
export interface HealthWarning {
  title: string;
  summary: string;
  certExpiresAt?: string;
  actionLabel: string;
  warningKey: string;
  since: Date;
}
const day = 86400000;

// Use the start of the current milestone window, even if a scan missed its first hour.
function milestone(expiresAt: string, now: number, days: number[]) {
  const end = Date.parse(expiresAt);
  if (!(end > now)) return;
  const window = days.find((n) => end - now <= n * day);
  if (window) return new Date(end - window * day);
}

export function patWarning(
  token: { id: string; name: string; expiresAt: string; revokedAt: string | null },
  now: number,
): HealthWarning | undefined {
  if (token.revokedAt) return;
  const since = milestone(token.expiresAt, now, [1, 7]);
  if (!since) return;
  const days = Math.ceil((Date.parse(token.expiresAt) - now) / day);
  return {
    title: '访问令牌即将到期',
    summary: `令牌「${token.name}」将于 ${days} 天后到期，请及时轮换。`,
    actionLabel: '管理访问令牌',
    warningKey: 'pat:' + token.id + ':' + token.expiresAt,
    since,
  };
}

export function nodeWarnings(
  node: Pick<ExecutionNodeRecord, 'id' | 'createdAt' | 'nodeCode' | 'name' | 'status' | 'labels'> & {
    lastSeenAt?: string | null;
  },
  now: number,
  timeoutMs: number = DEFAULT_HEARTBEAT_TIMEOUT_MS,
) {
  const alerts: HealthWarning[] = [];
  const certExpiresAt = node.labels['fasrun.certExpiresAt'];
  const remaining = Date.parse(certExpiresAt ?? '') - now;
  const expiring = certExpiresAt && milestone(certExpiresAt, now, [1, 3, 14]);
  // Registration can seed lastSeenAt with createdAt before the first heartbeat.
  const created = Date.parse(node.createdAt);
  const heartbeat = Date.parse(node.lastSeenAt ?? '');
  const since = Number.isFinite(heartbeat) ? heartbeat : created;
  const stale = now - since > timeoutMs;
  const offline = (node.status === 'offline' && (heartbeat > created || stale)) || (node.status === 'online' && stale);
  if (!offline && !expiring) return alerts;
  const name = redactNodeText(node.name, 120).trim();
  const label = [...new Set([node.nodeCode, name])].filter(Boolean).join(' ') || '执行节点';
  if (offline)
    alerts.push({
      title: '节点离线提醒',
      actionLabel: '查看执行节点',
      warningKey: 'offline:' + node.id,
      since: new Date(since),
      summary: `${label} 已离线，请检查节点连接。`,
    });
  if (expiring) {
    const when = remaining <= day ? '24 小时' : `${Math.ceil(remaining / day)} 天`;
    alerts.push({
      title: '节点证书到期提醒',
      warningKey: 'cert:' + node.id + ':' + certExpiresAt,
      actionLabel: '查看节点证书',
      since: expiring,
      summary: `${label} 的证书将在 ${when}内到期，请及时续期。`,
      certExpiresAt,
    });
  }
  return alerts;
}
