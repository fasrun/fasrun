import { BUILT_IN_ROLE_CODES, ROLE_LABELS_ZH } from '@fasrun/plugin-identity-common';
import { XINGHE_BUILT_IN_ROLES } from '@fasrun/test-utils';
import { expect, it } from 'vitest';
import { startupPlan, validStartupPassword } from './startup-bootstrap.js';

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

it('normalizes the platform login and keeps the stable platform subject across customizations', () => {
  const preset = startupPlan().accounts[0]!;
  expect(preset).toMatchObject({ name: '系统超级管理员', username: 'fasrun-admin' });
  const plan = startupPlan({
    adminUsername: ' Admin ',
    adminEmail: 'Admin@Example.org',
    firstAdminIsPlatformAdmin: true,
  });
  expect(plan.accounts[0]).toMatchObject({ username: 'admin', email: 'admin@example.org', memberId: preset.memberId });
  expect(plan.accounts[1]?.email).toBe('admin@example.org');
  expect(
    startupPlan({ adminEmail: 'admin@example.org', firstAdminIsPlatformAdmin: false }).accounts[1]?.email,
  ).not.toBe('admin@example.org');
  for (const adminUsername of ['org_admin', 'service-account-sync', ' bad id ', '../admin', ''])
    expect(() => startupPlan({ adminUsername })).toThrow();
  for (const adminEmail of ['invalid', 'bad@a.invalid', 'a@example.com\nfoo'])
    expect(() => startupPlan({ adminEmail })).toThrow();
});

it('accepts both administrator password length boundaries and preserves internal spaces only', () => {
  expect(validStartupPassword('a'.repeat(16))).toBe(true);
  expect(validStartupPassword('a'.repeat(256))).toBe(true);
  expect(validStartupPassword('a'.repeat(8) + ' ' + 'b'.repeat(8))).toBe(true);
  for (const value of [
    'a'.repeat(15),
    'a'.repeat(257),
    '\u3000' + 'a'.repeat(16),
    'a'.repeat(16) + ' ',
    'a'.repeat(8) + '\u0085' + 'b'.repeat(8),
  ]) {
    expect(validStartupPassword(value)).toBe(false);
  }
});
