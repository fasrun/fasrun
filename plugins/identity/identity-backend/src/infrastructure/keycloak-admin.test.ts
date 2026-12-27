import { it, expect } from 'vitest';
import { createKeycloakAdminClient } from './keycloak-admin.js';
it('uses global sub, preserves home attributes and never disables an account that still has memberships', async () => {
  const requests: { url: string; body: unknown }[] = [];
  let exists = false;
  const kc = createKeycloakAdminClient('https://login.example/realms/fasrun', 'sync', 'fixture', (url, options) => {
    const path = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
    const respond = (res: Response) => Promise.resolve(res);
    if (path.endsWith('/token')) {
      expect(options?.body instanceof URLSearchParams ? options.body.toString() : '').toContain(
        'grant_type=client_credentials',
      );
      return respond(Response.json({ access_token: 'fixture' }));
    }
    const body = typeof options?.body === 'string' ? (JSON.parse(options.body) as unknown) : null;
    requests.push({ url: path, body });
    if (path.includes('?exact=true'))
      return respond(
        Response.json(
          exists
            ? [{ id: 'global', email: 'a@example.org', enabled: true, attributes: { member_id: ['original'] } }]
            : [],
        ),
      );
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
  expect(await kc.ensureUser(profile)).toBe('global');
  expect(await kc.ensureUser({ ...profile, orgId: 'org_b', memberId: 'new' })).toBe('global');
  expect(requests.filter((r) => r.body)).toHaveLength(1);
  expect(requests[1]?.body).toMatchObject({ attributes: { member_id: ['original'], org_id: ['org_a'] } });
  for (const provider of ['feishu', 'slack'] as const) await kc.linkFederatedIdentity('global', provider, 'external');
  await kc.sendSetupPasswordEmail('global');
  expect(requests.at(-1)?.body).toEqual(['UPDATE_PASSWORD', 'VERIFY_EMAIL']);
  await kc.logoutAndDisableUser('global', false);
  expect(requests.at(-1)?.url).toMatch(/global\/logout$/);
  expect(requests.some((r) => JSON.stringify(r.body).includes('"enabled":false'))).toBe(false);
  await kc.logoutAndDisableUser('global', true);
  expect(requests.at(-1)?.body).toEqual({ enabled: false });
  await kc.enableUser('global');
  expect(requests.at(-1)?.body).toEqual({ enabled: true });
});
