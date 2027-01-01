import Fastify from 'fastify';
import { it, expect } from 'vitest';
import { createInMemoryAuditService } from '@fasrun/backend-defaults';
import { registerSavedViews } from './saved-views.js';
it('rejects foreign personal edits, team writes without management and invalid AST fields', async () => {
  const server = Fastify(),
    url = '/api/entry/v1/saved-views';
  const old = { ownerMemberId: 'another', scope: 'personal', target: 'works' };
  server.addHook('onRequest', (req, _reply, done) => {
    req.fasrunPrincipal = { orgId: 'org', kind: 'member', principalId: 'me' };
    done();
  });
  const db = {
    withOrg: (_: string, f: (tx: unknown) => unknown) =>
      f({ select: () => ({ from: () => ({ where: () => [old] }) }) }),
  };
  registerSavedViews(
    server,
    db as never,
    createInMemoryAuditService(),
    () => Promise.resolve(['t']),
    () => Promise.resolve(false),
  );
  expect((await server.inject({ url: url + '/other', method: 'DELETE' })).statusCode).toBe(403);
  expect((await server.inject({ url: url + '/other', method: 'PATCH', payload: { name: 'hijack' } })).statusCode).toBe(
    403,
  );
  const payload = { target: 'works', name: 'mine', filterAst: { field: 'details.secret', op: 'eq', value: 'x' } };
  expect(
    (await server.inject({ url, method: 'POST', payload: { ...payload, scope: 'team', teamId: 't' } })).statusCode,
  ).toBe(403);
  expect((await server.inject({ url, method: 'POST', payload: { ...payload, scope: 'personal' } })).statusCode).toBe(
    422,
  );
  expect((await server.inject({ url: url + '?target=audit&teamId=other' })).statusCode).toBe(403);
  await server.close();
});
