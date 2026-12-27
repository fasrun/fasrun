import { expect, it } from 'vitest';
import { nodeWarnings } from './node-warnings.js';
const now = Date.parse('2026-12-28T00:00:00Z');
const node = { name: 'Ubuntu', nodeCode: 'NOD-002', status: 'offline', labels: {} } as const;
const cert = (days: number) => ({ 'fasrun.certExpiresAt': new Date(now + days * 86400000).toISOString() });
it('formats each node health issue independently with the node reference', () => {
  expect(nodeWarnings({ ...node, labels: cert(14) }, now)).toEqual([
    { title: '节点离线提醒', summary: 'NOD-002 Ubuntu 已离线，请检查节点连接。' },
    {
      title: '节点证书到期提醒',
      summary: 'NOD-002 Ubuntu 的证书将在 14 天内到期，请及时续期。',
      certExpiresAt: cert(14)['fasrun.certExpiresAt'],
    },
  ]);
});
it('uses the hostname without a code and avoids misleading deadlines', () => {
  const online = { name: 'Ubuntu', status: 'online' } as const;
  expect(nodeWarnings({ ...online, labels: cert(0.5) }, now)[0]?.summary).toBe(
    'Ubuntu 的证书将在 24 小时内到期，请及时续期。',
  );
  for (const labels of [cert(15), cert(-1), {}]) expect(nodeWarnings({ ...online, labels }, now)).toEqual([]);
});
