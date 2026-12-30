import { expect, it } from 'vitest';
import { nodeWarnings, patWarning } from './node-warnings.js';
const now = Date.parse('2026-12-28T00:00:00Z');
const node = {
  id: 'node',
  createdAt: new Date(now - 60000).toISOString(),
  lastSeenAt: new Date(now - 10000).toISOString(),
  name: 'Ubuntu',
  nodeCode: 'NOD-002',
  status: 'offline',
  labels: {},
} as const;
const cert = (days: number) => ({ 'fasrun.certExpiresAt': new Date(now + days * 86400000).toISOString() });
it('formats each node health issue independently with the node reference', () => {
  expect(nodeWarnings({ ...node, labels: cert(14) }, now)).toEqual([
    {
      actionLabel: '查看执行节点',
      warningKey: 'offline:node',
      since: new Date(node.lastSeenAt),
      title: '节点离线提醒',
      summary: 'NOD-002 Ubuntu 已离线，请检查节点连接。',
    },
    {
      title: '节点证书到期提醒',
      actionLabel: '查看节点证书',
      since: new Date(now),
      warningKey: 'cert:node:' + cert(14)['fasrun.certExpiresAt'],
      summary: 'NOD-002 Ubuntu 的证书将在 14 天内到期，请及时续期。',
      certExpiresAt: cert(14)['fasrun.certExpiresAt'],
    },
  ]);
});
it('uses the hostname without a code and avoids misleading deadlines', () => {
  const online = {
    createdAt: node.createdAt,
    id: 'online',
    lastSeenAt: new Date(now).toISOString(),
    name: 'Ubuntu',
    status: 'online',
  } as const;
  expect(nodeWarnings({ ...online, labels: cert(0.5) }, now)[0]?.summary).toBe(
    'Ubuntu 的证书将在 24 小时内到期，请及时续期。',
  );
  for (const labels of [cert(15), cert(-1), {}]) expect(nodeWarnings({ ...online, labels }, now)).toEqual([]);
});

it('gives registration a grace period and detects cached online status after restart', () => {
  const createdAt = new Date(now).toISOString();
  for (const lastSeenAt of [null, '', createdAt]) {
    const fresh = { ...node, createdAt, lastSeenAt };
    expect(nodeWarnings(fresh, now, 30000)).toEqual([]);
    expect(nodeWarnings(fresh, now + 30001, 30000)[0]?.since).toEqual(new Date(now));
  }
  expect(nodeWarnings({ ...node, status: 'online' }, now, 5000)[0]?.since).toEqual(new Date(node.lastSeenAt));
  expect(nodeWarnings({ ...node, status: 'revoked' }, now, 5000)).toEqual([]);
});
it('keeps a stable milestone across scans and distinguishes each token and renewal', () => {
  const day = 86400000;
  const token = {
    id: 'pat1',
    name: 'CLI 脚本访问令牌',
    revokedAt: null,
    expiresAt: new Date(now + 5 * day).toISOString(),
  };
  const alert = patWarning(token, now);
  expect(alert?.summary).toBe('令牌「CLI 脚本访问令牌」将于 5 天后到期，请及时轮换。');
  expect(alert?.since).toEqual(new Date(now - 2 * day));
  expect(patWarning(token, now + 3 * day)?.since).toEqual(alert?.since);
  expect(patWarning(token, now + 4 * day)?.since).toEqual(new Date(now + 4 * day));
  expect(patWarning({ ...token, id: 'other' }, now)?.warningKey).not.toBe(alert?.warningKey);
  expect(patWarning({ ...token, revokedAt: token.expiresAt }, now)).toBeUndefined();
  expect(patWarning(token, now + 5 * day)).toBeUndefined();
  for (const [elapsed, start] of [
    [0, 0],
    [10, 0],
    [11, 11],
    [12, 11],
    [13, 13],
  ] as const) {
    expect(nodeWarnings({ ...node, labels: cert(14) }, now + elapsed * day)[1]?.since).toEqual(
      new Date(now + start * day),
    );
  }
});
