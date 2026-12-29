// Tables of the identity plugin live only in its own schema (tech plan 2.1); row types stay in this layer.
export { agentIdentity, authorizationRecord, authorizationRevocation } from './authorization.js';
export {
  invitation,
  revokedSession,
  externalAccountLink,
  localAdminAccount,
  member,
  team,
  teamDepartment,
  teamUserGroup,
  teamUserGroupMember,
  teamUserGroupRole,
  teamMemberDepartment,
  teamMember,
} from './directory.js';
export { organization } from './organization.js';
export {
  authorizedClient,
  memberPreference,
  personalAccessToken,
  platformBackupStatus,
  platformReleaseRecord,
  platformSetting,
} from './personal-and-platform.js';
export { permissionRule, roleAssignment } from './rbac.js';
export { identitySchema } from './schema.js';
export { directorySyncRun, serviceAccount, serviceAccountToken } from './service-account.js';

/**
 * Migration-check table exceptions:
 * - authorization_record / authorization_revocation: append-only (SF-5 D-5)
 * - platform_setting / platform_release_record / platform_backup_status: platform-level tables without org_id or tenant RLS (SF-8 D-3, R-identity-009)
 */
export const tableExceptions = {
  authorization_record: { appendOnly: true },
  authorization_revocation: { appendOnly: true },
  platform_setting: { platformLevel: true },
  platform_release_record: { platformLevel: true },
  platform_backup_status: { platformLevel: true },
} as const;
