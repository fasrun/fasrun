import { it, expect } from 'vitest';
import { sanitizeCapabilityOutput } from './plugin-cards.js';
it('filters plugin credentials and rejects a secret echoed under an innocent output key', () => {
  expect(sanitizeCapabilityOutput({ ok: true, authorization: 'sensitive', nested: { privateKey: 'other' } })).toEqual({
    ok: true,
    nested: {},
  });
  expect(() => sanitizeCapabilityOutput({ sections: [{ title: 'url=sensitive' }] }, ['sensitive'])).toThrow('禁止回显');
});
