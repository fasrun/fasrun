import { expect, it } from 'vitest';
import { createIdentityMemberSearchProvider } from './search-provider.js';
it('masks teammates consistently without allowing private email prefix probes', async () => {
  const provider = createIdentityMemberSearchProvider({
    maskEmails: (_, actor) => Promise.resolve(actor !== 'admin'),
    listMembers: () =>
      ['alice', 'bob'].map((id) => ({
        id,
        name: id,
        orgId: 'o',
        email: 'private-' + id + '@org.test',
        source: 'idp' as const,
        externalSubject: null,
        createdBy: 'sys',
        createdAt: '',
        updatedAt: '',
        version: 1,
        deactivatedAt: null,
      })),
  });
  const find = (principalId: string, query: string) => provider.search({ principalId, orgId: 'o', query, limit: 10 });
  expect((await find('alice', 'bob'))[0]?.code).toBe('***@org.test');
  expect(await find('alice', 'private-bob')).toEqual([]);
  expect((await find('alice', 'alice'))[0]?.code).toBe('private-alice@org.test');
  expect((await find('admin', 'bob'))[0]?.code).toBe('private-bob@org.test');
});
