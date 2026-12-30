import { it, expect } from 'vitest';
import { createKeycloakAdminClient } from './keycloak-admin.js';
it('uses global sub, preserves home attributes and never disables an account that still has memberships', async () => {
  const requests: { url: string; body: unknown }[] = [];
  let exists = false;
  let grants = 0,
    rejected = false;
  const existing = {
    id: 'global',
    email: 'a@example.org',
    enabled: true,
    firstName: 'Alice',
    attributes: { member_id: ['original'], org_id: ['org_a'], extra: ['keep'] },
  };
  const kc = createKeycloakAdminClient('https://login.example/realms/fasrun', 'sync', 'fixture', (url, options) => {
    const path = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
    const respond = (res: Response) => Promise.resolve(res);
    if (path.endsWith('/token')) {
      expect(options?.body instanceof URLSearchParams ? options.body.toString() : '').toContain(
        'grant_type=client_credentials',
      );
      return respond(Response.json({ access_token: 'fixture' + ++grants, expires_in: 300 }));
    }
    if (!rejected) {
      rejected = true;
      return respond(new Response(null, { status: 401 }));
    }
    expect(new Headers(options?.headers).get('authorization')).toBe('Bearer fixture2');
    if (path.endsWith('/global') && options?.method === 'GET') return respond(Response.json(existing));
    const body = typeof options?.body === 'string' ? (JSON.parse(options.body) as unknown) : null;
    requests.push({ url: path, body });
    if (path.includes('?exact=true')) return respond(Response.json(exists ? [existing] : []));
    if (path.endsWith('/users')) {
      exists = true;
      return respond(new Response(null, { status: 201, headers: { location: path + '/global' } }));
    }
    if (path.endsWith('/federated-identity')) return respond(Response.json([]));
    return respond(new Response(null, { status: 204 }));
  });
  const profile = {
    email: 'A@example.org',
    name: 'Test',
    orgId: 'org_a',
    orgName: 'A',
    orgSlug: 'a',
    memberId: 'original',
    roleCode: 'member',
  };
  expect(await kc.ensureUser(profile)).toEqual({ id: 'global', created: true });
  expect(await kc.ensureUser({ ...profile, orgId: 'org_b', memberId: 'new' })).toEqual({
    id: 'global',
    created: false,
  });
  expect(requests.filter((r) => r.body)).toHaveLength(1);
  expect(requests[1]?.body).toMatchObject({ attributes: { member_id: ['original'], org_id: ['org_a'] } });
  for (const provider of ['feishu', 'slack'] as const)
    await kc.linkFederatedIdentity('global', provider, 'external', 'org_a');
  await kc.sendSetupPasswordEmail('global');
  expect(requests.at(-1)?.body).toEqual(['UPDATE_PASSWORD', 'VERIFY_EMAIL']);
  const before = requests.length;
  await expect(kc.linkFederatedIdentity('global', 'feishu', 'other', 'org_b')).rejects.toThrow();
  await expect(kc.syncProfile('global', 'org_b', 'other@example.org', 'Other')).rejects.toThrow();
  await expect(kc.logoutAndDisableUser('global', 'org_b')).rejects.toThrow();
  await expect(kc.enableUser('global', 'org_b')).rejects.toThrow();
  await expect(kc.enrollOrganization('global', 'org_b', 'other@example.org')).rejects.toThrow();
  await kc.syncProfile('global', 'org_a', 'A@example.org', 'Alice');
  expect(requests).toHaveLength(before);
  await kc.logoutAndDisableUser('global', 'org_a');
  expect(requests.at(-1)?.body).toEqual({ ...existing, enabled: false });
  existing.enabled = false;
  await kc.enableUser('global', 'org_a');
  expect(requests.at(-1)?.body).toEqual({ ...existing, enabled: true });
  expect(grants).toBe(2);
  existing.enabled = true;
  await kc.enrollOrganization('global', 'org_b', existing.email);
  expect(requests.at(-1)?.body).toMatchObject({ enabled: true, attributes: { org_ids: ['org_a', 'org_b'] } });
  Object.assign(existing.attributes, { org_ids: ['org_a', 'org_b'] });
  await kc.linkFederatedIdentity('global', 'feishu', 'other', 'org_b');
  existing.enabled = false;
  await kc.enableUser('global', 'org_b');
  expect(requests.at(-1)?.body).toEqual({ ...existing, enabled: true });
});

it('limits initial password retries to the unverified original administrator without federation', async () => {
  const user = {
    id: 'sub',
    enabled: true,
    email: 'admin@example.org',
    emailVerified: false,
    attributes: { org_id: ['org_a'], member_id: ['mem_a'] },
  };
  let linked = false;
  const kc = createKeycloakAdminClient('https://login.example/realms/fasrun', 'sync', 'fixture', (url) => {
    const path = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
    if (path.endsWith('/token')) return Promise.resolve(Response.json({ access_token: 'fixture', expires_in: 120 }));
    if (path.endsWith('/federated-identity'))
      return Promise.resolve(Response.json(linked ? [{ identityProvider: 'feishu' }] : []));
    return Promise.resolve(Response.json(user));
  });
  const eligible = () => kc.needsInitialSetup('sub', 'org_a', 'mem_a', user.email);
  expect(await eligible()).toBe(true);
  expect(await kc.needsInitialSetup('sub', 'org_b', 'mem_a', user.email)).toBe(false);
  expect(await kc.needsInitialSetup('sub', 'org_a', 'mem_b', user.email)).toBe(false);
  user.emailVerified = true;
  expect(await eligible()).toBe(false);
  user.emailVerified = false;
  linked = true;
  expect(await eligible()).toBe(false);
});

it('only emails password reset links to the verified tenant account with a local password', async () => {
  const actions: unknown[] = [];
  const account = {
    id: 'subject',
    email: 'member@example.org',
    enabled: true,
    emailVerified: false,
    attributes: { org_id: ['org'] },
  };
  let credentials: { type: string }[] = [];
  const client = createKeycloakAdminClient(
    'https://login.example/realms/fasrun',
    'sync',
    { accessToken: 'fixture' },
    (url, options) => {
      const path = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
      if (path.endsWith('/execute-actions-email')) {
        actions.push(options?.body);
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.resolve(Response.json(path.endsWith('/credentials') ? credentials : account));
    },
  );
  const send = (org = 'org', email = account.email) => client.sendPasswordResetEmail(account.id, org, email);
  await expect(send()).rejects.toThrow();
  account.emailVerified = true;
  await expect(send()).rejects.toThrow();
  credentials = [{ type: 'password' }];
  await expect(send('other')).rejects.toThrow();
  await expect(send('org', 'other@example.org')).rejects.toThrow();
  await send();
  expect(actions).toEqual(['["UPDATE_PASSWORD"]']);
});
