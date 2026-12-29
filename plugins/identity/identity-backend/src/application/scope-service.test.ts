import { newId } from '@fasrun/contracts-core';
import { expect, it, vi } from 'vitest';
import { createScopeService, type CreateScopeServiceOptions } from './scope-service.js';

it('requires membership or organization administration even with legacy role grants', async () => {
  const orgId = newId('org'),
    memberId = newId('mem'),
    targetTeamId = newId('tem');
  const team = { id: targetTeamId, deactivatedAt: null };
  const audit = vi.fn().mockResolvedValue(undefined);
  const memberTeams = vi.fn().mockResolvedValue([]);
  const roles = vi.fn().mockResolvedValue([{ scopeType: 'team', scopeRefId: newId('tem'), roleCode: 'viewer' }]);
  const service = createScopeService({
    directoryRepository: {
      getOrganization: vi.fn().mockResolvedValue({ deactivatedAt: null, archivedAt: null }),
      getMemberById: vi.fn().mockResolvedValue({ id: memberId, deactivatedAt: null }),
      listTeams: vi.fn().mockResolvedValue([team]),
      listTeamsForMember: memberTeams,
    } as unknown as CreateScopeServiceOptions['directoryRepository'],
    rbacRepository: { listActiveRoleAssignments: roles } as unknown as CreateScopeServiceOptions['rbacRepository'],
    audit: { record: audit },
  });
  const resolve = () =>
    service.resolveRequestScope({ principalId: memberId, targetOrgId: orgId, targetTeamId, requestId: newId('req') });
  await expect(resolve()).rejects.toMatchObject({ details: { problemCode: 'identity.scope_forbidden' } });
  expect(audit).toHaveBeenCalledWith(
    expect.objectContaining({ actorId: memberId }),
    'identity.scope_switch_denied',
    expect.objectContaining({ targetTeamId }),
  );
  roles.mockResolvedValueOnce([{ roleCode: 'platform_admin', scopeType: 'platform', scopeRefId: 'platform' }]);
  await expect(resolve()).rejects.toMatchObject({ details: { problemCode: 'identity.scope_forbidden' } });
  memberTeams.mockResolvedValueOnce([team]);
  await expect(resolve()).resolves.toMatchObject({ teamId: targetTeamId });
  for (const roleCode of ['member', 'viewer', 'env_template_admin', 'security_admin']) {
    roles.mockResolvedValueOnce([{ scopeType: 'organization', scopeRefId: orgId, roleCode }]);
    await expect(resolve()).rejects.toMatchObject({ details: { problemCode: 'identity.scope_forbidden' } });
  }
  roles.mockResolvedValueOnce([{ scopeType: 'team', scopeRefId: targetTeamId, roleCode: 'viewer' }]);
  await expect(resolve()).rejects.toMatchObject({ details: { problemCode: 'identity.scope_forbidden' } });
  for (const roleCode of ['org_admin', 'budget_admin', 'operator']) {
    roles.mockResolvedValueOnce([{ scopeType: 'organization', scopeRefId: orgId, roleCode }]);
    await expect(resolve()).resolves.toMatchObject({ teamId: targetTeamId });
  }
});

it.each([undefined, { deactivatedAt: new Date(), archivedAt: null }, { deactivatedAt: null, archivedAt: new Date() }])(
  'rejects missing, deactivated and archived target organizations before resolving roles',
  async (org) => {
    const service = createScopeService({
      directoryRepository: { getOrganization: vi.fn().mockResolvedValue(org) },
    } as unknown as CreateScopeServiceOptions);
    await expect(
      service.resolveRequestScope({ principalId: newId('mem'), targetOrgId: newId('org'), requestId: newId('req') }),
    ).rejects.toMatchObject({ details: { problemCode: 'identity.organization_inactive' } });
  },
);
