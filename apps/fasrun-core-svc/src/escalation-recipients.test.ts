import { it, expect } from 'vitest';
import { escalationRecipients } from './escalation-recipients.js';
it('filters suspended and departed approvers at both levels and enforces independent approval except in a solo org', async () => {
  const members = ['trigger', 'other', 'left', 'disabled'].map((id) => ({
    id,
    suspended: id === 'disabled',
    deactivatedAt: id === 'left' ? 'yesterday' : null,
  }));
  const roles = members.flatMap(({ id: memberId }) => [
    { memberId, roleCode: 'team_lead', scopeType: 'team', scopeRefId: 'team' },
    { memberId, roleCode: 'org_admin', scopeType: 'organization', scopeRefId: 'org' },
  ]);
  for (const solo of [false, true]) {
    const scan = escalationRecipients(
      roles,
      () => Promise.resolve(members.filter((m) => !solo || m.id !== 'other')),
      () => Promise.resolve('trigger'),
    );
    for (const kind of ['merge_approval', 'spec_review', 'release_approval', 'needs_human'] as const) {
      const todo = { kind, workId: 'work' };
      const expected = solo ? ['trigger'] : kind === 'needs_human' ? ['trigger', 'other'] : ['other'];
      expect(await scan.resolveTeamLeadIds('team', todo)).toEqual(expected);
      expect(await scan.resolveOrgAdminIds(todo)).toEqual(expected);
      expect(await scan.resolveTeamLeadIds('other', todo)).toEqual([]);
    }
  }
});
