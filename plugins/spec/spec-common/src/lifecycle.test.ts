import { it, expect } from 'vitest';
import { SpecChangeSchema } from './lifecycle.js';
it('requires a reason and migration for controlled removal', () => {
  const base = {
    operation: 'delete',
    confirmed: true,
    repo: 'org/pay',
    capability: 'pay',
    revision: 'abc',
    requirementId: 'R-pay-001',
  };
  const valid = { ...base, removalReason: ' 旧版本支付流程已经正式下线 ', migrationPath: '所有商户使用新版支付流程' };
  expect(SpecChangeSchema.parse(valid)).toMatchObject({ removalReason: valid.removalReason.trim() });
  for (const key of ['removalReason', 'migrationPath'])
    for (const value of [undefined, '   理由不足     ', 'x'.repeat(2001)])
      expect(SpecChangeSchema.safeParse({ ...valid, [key]: value }).success).toBe(false);
});
