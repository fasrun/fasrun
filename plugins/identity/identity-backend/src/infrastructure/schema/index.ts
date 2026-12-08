// Tables of the identity plugin live only in its own schema (tech plan 2.1); row types stay in this layer.
export { externalAccountLink, localAdminAccount, member, team, teamMember } from './directory.js';
export { organization } from './organization.js';
export { permissionRule, roleAssignment } from './rbac.js';
export { identitySchema } from './schema.js';
