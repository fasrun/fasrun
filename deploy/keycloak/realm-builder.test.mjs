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
