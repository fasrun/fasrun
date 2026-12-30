import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRealm } from './realm-builder.mjs';
test('Keycloak preserves org_ids as a multivalued admin-managed profile attribute', () => {
  const realm = buildRealm({
    plan: { organization: { name: 'Test' }, accounts: [], identityProvider: { feishu: { enabled: false } } },
    portalUrl: 'https://example.test',
    env: {},
  });
  const profile = JSON.parse(
    realm.components['org.keycloak.userprofile.UserProfileProvider'][0].config['kc.user.profile.config'][0],
  );
  const attr = profile.attributes.find((a) => a.name === 'org_ids');
  assert.equal(attr.multivalued, true);
  assert.deepEqual(attr.permissions.edit, ['admin']);
});

test('a shared login retains only platform claims, one password and the selected SSO binding', () => {
  const plan = {
    organization: { id: 'tenant', name: 'Team', slug: 'team' },
    platformOrganization: { id: 'platform', name: 'Platform', slug: 'platform' },
    team: { id: 't', name: 'Team' },
    identityProvider: { provider: 'feishu', feishu: { enabled: true } },
    accounts: [
      {
        memberId: 'super',
        subject: 'super',
        username: 'admin',
        role: 'platform_admin',
        name: '系统超级管理员',
        email: 'admin@example.org',
      },
      {
        memberId: 'first',
        subject: 'ou_123',
        username: 'org_admin',
        role: 'org_admin',
        name: '张三',
        email: 'owner@example.org',
      },
    ],
  };
  const build = (firstAdminIsPlatformAdmin) =>
    buildRealm({
      plan: { ...plan, firstAdminIsPlatformAdmin },
      portalUrl: 'https://example.org',
      env: { FASRUN_STARTUP_ADMIN_PASSWORD: 'never-inline' },
    });
  const realm = build(true);
  assert.equal(realm.users.length, 1);
  const user = realm.users[0];
  assert.equal(user.username, 'admin');
  assert.equal(user.email, 'admin@example.org');
  assert.deepEqual(user.attributes.roles, ['platform_admin']);
  assert.deepEqual(user.attributes.org_ids, ['platform', 'tenant']);
  assert.deepEqual(user.requiredActions, ['UPDATE_PASSWORD']);
  assert.equal(user.credentials[0].temporary, true);
  assert.equal(user.federatedIdentities[0].userId, 'ou_123');
  assert.equal(JSON.stringify(realm).includes('never-inline'), false);
  const isolated = build(false);
  assert.equal(isolated.users.length, 2);
  assert.equal(isolated.users[0].federatedIdentities, undefined);
  assert.equal(isolated.users[0].attributes.org_ids, undefined);
  assert.equal(isolated.users[1].federatedIdentities[0].userId, 'ou_123');
});
