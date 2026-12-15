export type { AboutService, DeviceAuthService, ScopeService } from '@fasrun/plugin-identity-node';
export {
  createAboutService,
  DEFAULT_PRODUCT_VERSION,
  DEFAULT_SOURCE_REPO_URL,
  FASRUN_DOCS_URL,
  type CreateAboutServiceOptions,
  type MemberNodeSnapshot,
} from './application/about-service.js';
export {
  createAgentIdentityService,
  DEFAULT_AGENT_MAX_TTL_SECONDS,
  DEFAULT_AGENT_TOKEN_AUDIENCE,
  DEFAULT_AGENT_TOKEN_ISSUER,
  type CreateAgentIdentityServiceOptions,
} from './application/agent-identity-service.js';
export {
  createAuthorizationService,
  type CreateAuthorizationServiceOptions,
} from './application/authorization-service.js';
export {
  createDeviceAuthService,
  DEFAULT_DEVICE_ACCESS_TOKEN_TTL_SECONDS,
  DEFAULT_DEVICE_CODE_TTL_SECONDS,
  DEFAULT_DEVICE_POLL_INTERVAL_SECONDS,
  DEFAULT_DEVICE_TOKEN_AUDIENCE,
  DEFAULT_DEVICE_TOKEN_ISSUER,
  type CreateDeviceAuthServiceOptions,
} from './application/device-auth-service.js';
export { createDirectoryService, type DirectoryService } from './application/directory-service.js';
export { createIdentityMemberSearchProvider } from './application/search-provider.js';
export {
  createScopeService,
  FASRUN_ORG_HEADER,
  FASRUN_TEAM_HEADER,
  installRequestScopeHook,
  installScopeAwareAuthGuard,
  type CreateScopeServiceOptions,
} from './application/scope-service.js';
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
  createAuthorizationRepository,
  type AuthorizationRepository,
} from './infrastructure/authorization-repository.js';
export {
  createIdentityDirectoryRepository,
  type IdentityDirectoryRepository,
  type OrganizationRecord,
} from './infrastructure/directory-repository.js';
export { createRbacRepository, type RbacRepository } from './infrastructure/rbac-repository.js';
export {
  createIdentityAuthProvider,
  DEFAULT_OIDC_AUDIENCE,
  DEFAULT_OIDC_ISSUER,
  identityOidcAuthPlugin,
  identityPlugin as default,
  identityPlugin,
  registerAboutRoute,
  registerAuthorizationRevocationRoute,
  registerDeviceAuthRoutes,
  registerEffectivePermissionsRoute,
  registerOAuthWellKnownRoute,
  registerScopesRoute,
  resolveOAuthMetadata,
} from './starter/plugin.js';
