// Tables of the identity plugin live only in its own schema (tech plan 2.1); row types stay in this layer.
export { agentIdentity, authorizationRecord, authorizationRevocation } from './authorization.js';
export { externalAccountLink, localAdminAccount, member, team, teamMember } from './directory.js';
export { organization } from './organization.js';
export { permissionRule, roleAssignment } from './rbac.js';
export { identitySchema } from './schema.js';
export { directorySyncRun, serviceAccount, serviceAccountToken } from './service-account.js';

/** Migration-check table exceptions: authorization_record and authorization_revocation are append-only (SF-5 D-5). */
export const tableExceptions = {
  authorization_record: { appendOnly: true },
  authorization_revocation: { appendOnly: true },
} as const;
