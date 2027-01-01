import { expect, it } from 'vitest';
import { checkHistory } from './connector-management.js';

it('preserves transient flags and accepts older probe history without a flag', () => {
  const check = { at: '2026-12-31T12:00:00Z', status: 'degraded', source: 'manual' };
  const history = [{ ...check, transient: true }, check, { ...check, transient: false }];
  expect(checkHistory.parse(history)).toEqual(history);
  expect(checkHistory.safeParse([{ ...check, transient: 'true' }]).success).toBe(false);
});
