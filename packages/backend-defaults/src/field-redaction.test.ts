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

it('keeps concurrency settings while hiding currency identifiers', () => {
  expect(
    applyFieldRedaction(
      { orgMaxConcurrency: 1, defaultTeamMaxConcurrency: 1, billingCurrency: 'USD', currency: 'USD' },
      ['cost_money'],
    ),
  ).toEqual({ orgMaxConcurrency: 1, defaultTeamMaxConcurrency: 1 });
});
it('allows only structured credential fingerprints, never raw credential data', () => {
  const meta = { secretKind: 'access_token', keyFingerprint: 'sha256:1234567890abcdef', lastRotatedAt: null };
  expect(applyFieldRedaction({ credentials: [meta], gatewaySecretsCount: 1 }, ['secret_material'])).toEqual({
    credentials: [meta],
    gatewaySecretsCount: 1,
  });
  for (const value of [
    'secret',
    [{ ...meta, token: 'raw' }],
    [{ ...meta, keyFingerprint: 'raw' }],
    [{ ...meta, secretKind: 'raw' }],
  ])
    expect(applyFieldRedaction({ credentials: value }, ['secret_material'])).toEqual({});
});
