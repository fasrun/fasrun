import { createHmac } from 'node:crypto';
import { it, expect } from 'vitest';
import { signedAlert } from './alert-webhook.js';
it('authenticates the exact Sentry bytes and projects only allowed fields', () => {
  const body = Buffer.from(
    JSON.stringify({
      data: {
        event: {
          title: 'failed',
          level: 'error',
          priority: 'Highest',
          project: 'web',
          culprit: 'route',
          fingerprint: 'f1',
          secret: 'private',
          repo: 'other',
        },
      },
    }),
  );
  const sig = createHmac('sha256', 'test').update(body).digest('hex');
  const input = signedAlert(body, sig, 'test');
  expect(input?.payloadSummary).toEqual({
    proactiveSignal: true,
    title: 'failed',
    severity: 'error',
    priority: 'Highest',
    project: 'web',
    culprit: 'route',
    fingerprint: 'f1',
  });
  expect(signedAlert(body, 'sha256=' + sig, 'test')).toEqual(input);
  expect(signedAlert(Buffer.concat([body, Buffer.from(' ')]), sig, 'test')).toBeUndefined();
  expect(signedAlert(body, sig, 'wrong')).toBeUndefined();
});
