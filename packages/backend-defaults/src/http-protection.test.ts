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
