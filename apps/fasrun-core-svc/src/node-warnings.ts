import { redactNodeText } from '@fasrun/plugin-environment-backend';

import type { ExecutionNodeRecord } from '@fasrun/plugin-environment-common';
export interface HealthWarning {
  title: string;
  summary: string;
  certExpiresAt?: string;
}
const day = 86400000;
export function nodeWarnings(node: Pick<ExecutionNodeRecord, 'nodeCode' | 'name' | 'status' | 'labels'>, now: number) {
  const alerts: HealthWarning[] = [];
  const certExpiresAt = node.labels['fasrun.certExpiresAt'];
  const remaining = Date.parse(certExpiresAt ?? '') - now;
  const expiring = certExpiresAt && remaining > 0 && remaining <= 14 * day;
  if (node.status !== 'offline' && !expiring) return alerts;
  const name = redactNodeText(node.name, 120).trim();
  const label = [...new Set([node.nodeCode, name])].filter(Boolean).join(' ') || '执行节点';
  if (node.status === 'offline') alerts.push({ title: '节点离线提醒', summary: `${label} 已离线，请检查节点连接。` });
  if (expiring) {
    const when = remaining <= day ? '24 小时' : `${Math.ceil(remaining / day)} 天`;
    alerts.push({
      title: '节点证书到期提醒',
      summary: `${label} 的证书将在 ${when}内到期，请及时续期。`,
      certExpiresAt,
    });
  }
  return alerts;
}
