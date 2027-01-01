import Fastify from 'fastify';
import { it, expect } from 'vitest';
import { installRouteAuthGuard } from './http-protection.js';
it.each(['allowed', 'denied', 'offline'])('only exempts a verified cost reader (%s)', async (mode) => {
  const server = Fastify();
  server.addHook('onRequest', (req, _reply, done) => {
    Object.assign(req, { fasrunScope: { orgId: 'org', memberId: 'mem', teamId: 'team' } });
    done();
  });
  installRouteAuthGuard(server, {
    authenticate: () => Promise.resolve({ kind: 'member', principalId: 'mem', memberId: 'mem', orgId: 'org' }),
    authorize: ({ permission, scopeType, scopeId }) => {
      if (permission === 'cost.view' && mode === 'offline') return Promise.reject(Error('offline'));
      return Promise.resolve({
        allowed: permission === 'authenticated' || (mode === 'allowed' && scopeType === 'team' && scopeId === 'team'),
      });
    },
  });
  server.get(
    '/',
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          redactPolicies: ['secret_material', { policy: 'cost_money', skipIfPermission: 'cost.view' }],
          risk: { readOnly: true, destructive: false, idempotent: true },
        },
      },
    },
    () => ({ safe: true, costUsd: 10, secret: 'private' }),
  );
  const res = await server.inject({ url: '/', headers: { authorization: 'Bearer user' } });
  expect(res.json()).toEqual(mode === 'allowed' ? { safe: true, costUsd: 10 } : { safe: true });
  await server.close();
});
it('uses the authorized resource instead of an unrelated team header and limits self exemptions', async () => {
  const app = Fastify();
  app.addHook('onRequest', (req, _res, done) => {
    Object.assign(req, { fasrunScope: { orgId: 'org', memberId: 'mem', teamId: req.headers['x-fasrun-team-id'] } });
    done();
  });
  installRouteAuthGuard(app, {
    authenticate: () => Promise.resolve({ kind: 'member', principalId: 'mem', memberId: 'mem', orgId: 'org' }),
    authorize: ({ permission, scopeType, scopeId }) =>
      Promise.resolve({ allowed: permission === 'authenticated' || (scopeType === 'team' && scopeId === 'allowed') }),
  });
  const auth = {
    permission: 'authenticated',
    risk: { readOnly: true, destructive: false, idempotent: true },
    redactPolicies: ['secret_material', { policy: 'cost_money', skipIfPermission: 'cost.view' }],
  } as const;
  const data = { costUsd: 9, secret: 'hidden' };
  app.get('/org', { config: { fasrunAuth: { ...auth, scopeMode: 'organization' } } }, () => data);
  app.get('/teams/:id', { config: { fasrunAuth: auth } }, (req) => {
    req.fasrunRedactionScope = { teamId: (req.params as { id: string }).id };
    return data;
  });
  app.get('/me/costs', { config: { fasrunAuth: auth } }, (req) => {
    req.fasrunRedactionScope = { skipPolicies: ['cost_money', 'secret_material'] };
    return data;
  });
  const read = async (url: string, team: string) =>
    (await app.inject({ url, headers: { authorization: 'Bearer user', 'x-fasrun-team-id': team } })).json<unknown>();
  expect(await read('/org', 'allowed')).toEqual({});
  expect(await read('/teams/other', 'allowed')).toEqual({});
  expect(await read('/teams/allowed', 'other')).toEqual({ costUsd: 9 });
  expect(await read('/me/costs', 'other')).toEqual({ costUsd: 9 });
  await app.close();
});
