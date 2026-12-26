import { expect, it, vi } from 'vitest';
import { createModelCallRepository } from './model-call-repository.js';

it('skips the tenant transaction for an empty work selection', async () => {
  const withOrg = vi.fn();
  const repo = createModelCallRepository({
    schema: 'connect',
    get db(): never {
      throw Error('Unexpected query');
    },
    withOrg,
  });
  expect(await repo.listRecords('org', [])).toEqual([]);
  expect(withOrg).not.toHaveBeenCalled();
});
