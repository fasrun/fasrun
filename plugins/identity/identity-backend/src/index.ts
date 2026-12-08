export { createDirectoryService, type DirectoryService } from './application/directory-service.js';
export {
  assignmentCoversScope,
  createAuthzService,
  evaluateAuthz,
  evaluateSeparationOfDuties,
  mergePermissionRules,
  resolveDynamicDomains,
  type EvaluableRule,
} from './application/rbac-evaluator.js';
export {
  base32Decode,
  createEmergencyAuthService,
  decryptTotpSecret,
  encryptTotpSecret,
  generateTotpCode,
  hashLocalPassword,
  verifyLocalPassword,
  verifyTotpCode,
  type EmergencyAuthService,
  type EmergencyLoginResult,
  type LocalAdminRecord,
  type LocalAdminRepository,
} from './application/local-admin.js';
export {
  createOidcVerifier,
  type MemberLookup,
  type OidcVerifier,
  type OidcVerifierOptions,
} from './application/oidc-verifier.js';
export { IDENTITY_PERMISSION_MATRIX_BASE_DATA } from './infrastructure/base-data.js';
export {
  createIdentityDirectoryRepository,
  type IdentityDirectoryRepository,
} from './infrastructure/directory-repository.js';
export { createRbacRepository, type RbacRepository } from './infrastructure/rbac-repository.js';
export {
  DEFAULT_OIDC_AUDIENCE,
  DEFAULT_OIDC_ISSUER,
  identityOidcAuthPlugin,
  identityPlugin as default,
  identityPlugin,
  registerEffectivePermissionsRoute,
  registerOAuthWellKnownRoute,
  resolveOAuthMetadata,
} from './starter/plugin.js';
