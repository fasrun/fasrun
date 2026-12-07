// Prefixed ULID helpers (SF-1 D-7, R-platform-007).
// TC-PLATFORM-021 — R-platform-007.S1: newId('org') produces ^org_[0-9A-HJKMNP-TV-Z]{26}$ and isId validates it.
import { describe, expect, it } from 'vitest';
import { idPattern, isId, newId, ULID_LENGTH } from './ids.js';

describe('prefixed ULID identifiers (R-platform-007)', () => {
  it('TC-PLATFORM-021 generates prefixed Crockford Base32 ULIDs matching ^org_[0-9A-HJKMNP-TV-Z]{26}$', () => {
    const id = newId('org');
    expect(id).toMatch(/^org_[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(id.slice('org_'.length)).toHaveLength(ULID_LENGTH);
    expect(isId('org', id)).toBe(true);
    expect(isId('wrk', id)).toBe(false);
    expect(idPattern('org')).toBe('^org_[0-9A-HJKMNP-TV-Z]{26}$');
  });

  it('rejects wrong prefixes, excluded Crockford letters, lowercase and non-strings', () => {
    expect(isId('org', 'org_00000000000000000000000000')).toBe(true);
    expect(isId('org', 'org_0000000000000000000000000I')).toBe(false);
    expect(isId('org', 'org_0000000000000000000000000L')).toBe(false);
    expect(isId('org', 'org_0000000000000000000000000O')).toBe(false);
    expect(isId('org', 'org_0000000000000000000000000U')).toBe(false);
    expect(isId('org', 'org_0000000000000000000000000a')).toBe(false);
    expect(isId('org', 'org_short')).toBe(false);
    expect(isId('org', null)).toBe(false);
    expect(isId('ORG', 'ORG_00000000000000000000000000')).toBe(false);
  });

  it('encodes timestamps monotonically and validates inputs', () => {
    const earlier = newId('org', 1_700_000_000_000);
    const later = newId('org', 1_700_000_000_001);
    expect(earlier.slice(0, 14) < later.slice(0, 14)).toBe(true);
    expect(newId('org', 0).startsWith('org_0000000000')).toBe(true);
    expect(() => newId('Bad_Prefix')).toThrow(RangeError);
    expect(() => newId('org', -1)).toThrow(RangeError);
  });
});
