import { describe, expect, it } from 'vitest';
import { isPlatformRole, conflictsWithPlatformRole, PLATFORM_ROLES } from './invitation.js';
import { UpdatePlatformSettingsInputSchema } from './platform-admin.js';

describe('Platform contracts', () => {
  it('recognizes only platform roles and enforces symmetric separation of duties', () => {
    expect(isPlatformRole('org_admin')).toBe(false);
    for (const current of PLATFORM_ROLES) {
      expect(isPlatformRole(current)).toBe(true);
      for (const next of PLATFORM_ROLES)
        expect(conflictsWithPlatformRole(current, next)).toBe(
          current !== next && current !== 'operator' && next !== 'operator',
        );
    }
  });
  it.each([4, 5, 43200, 43201, 8.5])('bounds whole session minutes (%s)', (sessionTtlMinutes) => {
    expect(UpdatePlatformSettingsInputSchema.safeParse({ identityProvider: { sessionTtlMinutes } }).success).toBe(
      [5, 43200].includes(sessionTtlMinutes),
    );
  });
});
