import { it, expect } from 'vitest';
import { resolvePluginConfig, sanitizeCapabilityOutput } from './plugin-cards.js';
it('filters plugin credentials and rejects a secret echoed under an innocent output key', () => {
  expect(sanitizeCapabilityOutput({ ok: true, authorization: 'sensitive', nested: { privateKey: 'other' } })).toEqual({
    ok: true,
    nested: {},
  });
  expect(() => sanitizeCapabilityOutput({ sections: [{ title: 'url=sensitive' }] }, ['sensitive'])).toThrow('禁止回显');
});
it('retains safe manifest defaults but expands only saved references', async () => {
  const values = { timeout: 30, on: false, unsafe: { nested: '${{ secrets.BAD }}' }, endpoint: '${{ vars.URL }}' };
  const result = await resolvePluginConfig(values, [{ values: { endpoint: values.endpoint } }], (input) => {
    expect(input).toEqual({ endpoint: values.endpoint });
    return Promise.resolve({ resolved: { endpoint: 'ok' }, usedSecrets: [] });
  });
  expect(result.resolved).toEqual({ timeout: 30, on: false, endpoint: 'ok' });
});
