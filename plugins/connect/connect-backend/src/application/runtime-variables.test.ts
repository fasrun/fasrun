import Fastify from 'fastify';
import { registerPluginGateway } from './plugin-gateway.js';
import { parseMasterKeyring, encryptSecretEnvelope } from './envelope-crypto.js';
import { it, expect } from 'vitest';
import {
  loadResolvedRuntimeVariables,
  resolveObjectReferences,
  sealRuntimeValue,
  mayOverride,
  resolveVariableReferences,
  runtimeViews,
} from './runtime-variables.js';
it('seals secrets, exposes fingerprints only and fails closed on overrides and missing references', () => {
  const values = sealRuntimeValue('secret', 'never-print', Buffer.alloc(32, 1).toString('base64'));
  const row = { ...values, kind: 'secret', key: 'API', teamId: '', allowTeamOverride: false, description: '' };
  const view = runtimeViews([row], 'team', [{ label: 'workflow', config: '${{ secrets.API }}' }]);
  expect(view[0]?.references).toEqual(['workflow']);
  expect(view[0]?.effective).toMatch(/^sha256:[a-f0-9]{64}$/);
  expect(JSON.stringify(view)).not.toMatch(/never-print|ciphertext|envelope/);
  expect(JSON.stringify(values)).not.toContain('never-print');
  expect(mayOverride(row, 'secret')).toBe(false);
  expect(
    resolveVariableReferences('${{ vars.KEY }} ${{secrets.API}}', { vars: { KEY: 'a' }, secrets: { API: 'b' } }),
  ).toBe('a b');
  expect(() => resolveVariableReferences('${{ secrets.KEY }}', { vars: { KEY: 'a' }, secrets: {} })).toThrow();
});
it('unseals only a permitted same-kind team override and resolves nested inputs', async () => {
  const masterKey = Buffer.alloc(32, 3).toString('base64');
  const rows = [
    { teamId: '', key: 'NAME', kind: 'var', valueText: 'base', allowTeamOverride: false },
    { teamId: 't', key: 'NAME', kind: 'var', valueText: 'bad' },
    ...['', 't'].map((teamId) => ({
      teamId,
      key: 'KEY',
      kind: 'secret',
      allowTeamOverride: true,
      ...sealRuntimeValue('secret', teamId ? 'override' : 'base', masterKey),
    })),
  ];
  const db = {
    withOrg: (org: string, fn: (tx: unknown) => unknown) => {
      expect(org).toBe('org');
      return fn({ select: () => ({ from: () => ({ where: () => rows }) }) });
    },
  };
  const sources = await loadResolvedRuntimeVariables(db as never, 'org', 't', { masterKey });
  expect(resolveObjectReferences({ fields: ['${{ vars.NAME }}', '${{ secrets.KEY }}'] }, sources)).toEqual({
    resolved: { fields: ['base', 'override'] },
    usedSecrets: ['override'],
  });
  rows[3]!.kind = 'var';
  expect((await loadResolvedRuntimeVariables(db as never, 'org', 't', { masterKey })).secrets.KEY).toBe('base');
});
it('rejects integration app_secret envelopes on the runtime unseal endpoint', async () => {
  const server = Fastify();
  const keyring = parseMasterKeyring(Buffer.alloc(32, 3).toString('base64'));
  registerPluginGateway(server, { keyring, internalToken: 'test-internal', store: {} } as never);
  const post = (op: string, payload: Record<string, unknown>) =>
    server.inject({
      method: 'POST',
      url: '/internal/connect/v1/runtime/' + op,
      headers: { 'x-fasrun-internal-token': 'test-internal' },
      payload,
    });
  const denied = await post('unseal', { envelope: encryptSecretEnvelope(keyring, 'app_secret', 'sensitive') });
  expect(denied.statusCode).toBe(422);
  expect(denied.body).not.toContain('sensitive');
  const sealed = await post('seal', { value: 'runtime-only' });
  expect((await post('unseal', { envelope: sealed.json<unknown>() })).json()).toEqual({ value: 'runtime-only' });
  await server.close();
});
