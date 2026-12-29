import { BUILT_IN_ROLE_CODES, ROLE_LABELS_ZH } from '@fasrun/plugin-identity-common';
import { XINGHE_BUILT_IN_ROLES } from '@fasrun/test-utils';
import { expect, it } from 'vitest';
import { startupPlan } from './startup-bootstrap.js';

it('keeps the 15 sample roles and startup placeholders aligned with the built-in labels', () => {
  expect(Object.keys(ROLE_LABELS_ZH).sort()).toEqual([...BUILT_IN_ROLE_CODES].sort());
  expect(Object.fromEntries(XINGHE_BUILT_IN_ROLES.map((r) => [r.code, r.name]))).toEqual(ROLE_LABELS_ZH);
  expect(Object.fromEntries(startupPlan().accounts.map((a) => [a.role, a.name]))).toMatchObject({
    team_lead: '团队负责人',
    member: '普通成员',
    viewer: '只读成员',
  });
  expect(startupPlan({ accountNames: { member: '林舟' } }).accounts.find((a) => a.role === 'member')?.name).toBe(
    '林舟',
  );
});

it('seeds directory names unless an explicit account name takes priority', () => {
  const users = { org_admin: { subject: 'ou_one', name: ' 远洋 ' }, member: { subject: 'ou_two', name: '普通成员' } };
  expect(startupPlan({ users }).accounts.find((a) => a.role === 'org_admin')?.name).toBe('远洋');
  expect(
    startupPlan({ users, accountNames: { org_admin: '林舟' } }).accounts.find((a) => a.role === 'org_admin')?.name,
  ).toBe('林舟');
});
