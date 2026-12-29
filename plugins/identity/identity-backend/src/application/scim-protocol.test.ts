import { describe, expect, it } from 'vitest';
import { operations, page, ScimError } from './scim-protocol.js';

describe('SCIM 2.0 list and PATCH inputs', () => {
  const users = [
    { id: 'b', externalId: 'B', userName: 'bravo' },
    { id: 'a', externalId: 'A', userName: 'Alpha' },
  ];
  it('sorts before 1-based paging, filters usernames case-insensitively and preserves external identifier case', () => {
    expect(page(users, { startIndex: '2', count: '1' }, 'userName')).toMatchObject({
      totalResults: 2,
      itemsPerPage: 1,
      Resources: [users[0]],
    });
    expect(page(users, { filter: 'userName eq "ALPHA"' }, 'userName').Resources).toEqual([users[1]]);
    expect(page(users, { filter: 'externalId eq "a"' }, 'userName').totalResults).toBe(0);
    expect(() => page(users, { filter: 'displayName eq "Alpha"' }, 'userName')).toThrow(ScimError);
  });
  it('normalizes Operations in order and rejects missing values and unbounded removals', () => {
    expect(
      operations({
        Operations: [
          { op: 'Add', value: { active: true } },
          { op: 'REPLACE', path: 'displayName', value: 'Name' },
        ],
      }),
    ).toEqual([
      { op: 'add', path: 'active', value: true },
      { op: 'replace', path: 'displayName', value: 'Name' },
    ]);
    for (const bad of [{ op: 'add', path: 'active' }, { op: 'remove' }, { op: 'replace', value: {} }])
      expect(() => operations({ Operations: [bad] })).toThrow(ScimError);
  });
});
