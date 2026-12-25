import { expect, it } from 'vitest';
import { WorkLaunchSchema, executorUnavailable, eligibleModels, type WorkCreateOptions } from './index.js';

it('preserves team selection by default and rejects unknown executor keys', () => {
  const launch = { placement: 'auto', permission: 'policy', specLevel: 'standard', endMode: 'open_pr' };
  expect(WorkLaunchSchema.parse(launch).executor).toBe('auto');
  expect(WorkLaunchSchema.safeParse({ ...launch, executor: 'other' }).success).toBe(false);
});

it('requires installation, availability and login on the same online personal node', () => {
  const base = { name: 'node', online: true, owned: true, teamApi: true, active: 0, capacity: 1 };
  const nodes: WorkCreateOptions['nodes'] = [
    {
      ...base,
      id: 'cooldown',
      personal: false,
      executors: [{ executorKey: 'agy', personalSubscriptionLoggedIn: true }],
    },
    {
      ...base,
      id: 'active',
      personal: true,
      executors: [
        { executorKey: 'agy', personalSubscriptionLoggedIn: false },
        { executorKey: 'codex', personalSubscriptionLoggedIn: true },
      ],
    },
    {
      ...base,
      id: 'offline',
      personal: true,
      online: false,
      executors: [{ executorKey: 'agy', personalSubscriptionLoggedIn: true }],
    },
  ];
  expect(executorUnavailable(nodes, null, 'agy', true)).toContain('无法使用个人订阅');
  expect(executorUnavailable(nodes, 'active', 'agy', true)).toContain('未登录');
  expect(executorUnavailable(nodes, 'active', 'agy', false)).toBeUndefined();
  expect(executorUnavailable(nodes, null, 'codex', true)).toBeUndefined();
  expect(executorUnavailable(nodes, null, 'claude-code', false)).toContain('未安装');
});

it('merges online catalogs in order without restoring suggestions after policy filtering', () => {
  const node = (id: string, models: string[], online = true, login = true) => ({
    id,
    name: id,
    online,
    owned: true,
    personal: true,
    teamApi: true,
    active: 0,
    capacity: 1,
    executors: [
      {
        executorKey: 'agy' as const,
        personalSubscriptionLoggedIn: login,
        catalogReported: true,
        models: models.map((id) => ({ id })),
      },
    ],
  });
  const nodes = [
    node('one', ['b', 'a']),
    node('two', ['a', 'c'], true, false),
    node('offline', ['secret'], false),
    node('restricted', []),
  ];
  expect(eligibleModels(nodes, 'agy', null)).toEqual([{ id: 'b' }, { id: 'a' }, { id: 'c' }]);
  expect(eligibleModels(nodes, 'agy', null, true)).toEqual([{ id: 'b' }, { id: 'a' }]);
  expect(eligibleModels(nodes, 'agy', 'restricted')).toEqual([]);
  expect(eligibleModels(nodes, 'codex', null)).toBeUndefined();
});
