import { it, expect } from 'vitest';
import { applyFieldRedaction } from './field-redaction.js';
it('removes sensitive fields recursively without mutating inputs', () => {
  const input = {
    items: [
      {
        callMode: 'personal_subscription',
        amountUsd: 11,
        phone: '123',
        email: 'a@b.com',
        api_key: 'private',
        child: { authorization: 'no', cookie: 'x', token: 'secret' },
      },
    ],
  };
  expect(applyFieldRedaction(input, ['cost_money', 'pii_email', 'secret_material'])).toEqual({
    items: [{ callMode: 'personal_subscription', child: {} }],
  });
  expect(input.items[0]?.amountUsd).toBe(11);
});
