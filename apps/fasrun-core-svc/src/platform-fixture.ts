import { PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import { createIdentityDirectoryRepository, createRbacRepository } from '@fasrun/plugin-identity-backend';
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
export async function platformMember(
  database: OrgScopedDatabaseService,
  roleCode: 'platform_admin' | 'platform_auditor' = 'platform_admin',
) {
  const directory = createIdentityDirectoryRepository(database);
  if (!(await directory.getOrganization(PLATFORM_ORG_ID)))
    await directory.createOrganization({
      id: PLATFORM_ORG_ID,
      name: 'Platform',
      slug: 'fasrun-platform',
      createdBy: 'sys',
    });
  const member = await directory.createMember({
    orgId: PLATFORM_ORG_ID,
    name: roleCode,
    email: roleCode + '@platform.test',
    createdBy: 'sys',
  });
  await createRbacRepository(database).insertRoleAssignment({
    orgId: PLATFORM_ORG_ID,
    memberId: member.id,
    roleCode,
    scopeType: 'platform',
    scopeRefId: PLATFORM_ORG_ID,
    createdBy: 'fixture',
  });
  return member;
}
