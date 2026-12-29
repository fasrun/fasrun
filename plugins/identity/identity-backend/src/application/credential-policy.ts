import type { AuthenticatedPrincipal } from '@fasrun/backend-plugin-api';

// Legacy host sessions omit both fields. Device credentials must not inherit
// interactive delegation merely because the member also holds a team role.
export function isRestrictedCredential(p: AuthenticatedPrincipal) {
  return (
    p.credentialKind === 'pat' ||
    (p.credentialKind !== 'oidc' &&
      (p.credentialKind !== undefined || p.scopes !== undefined) &&
      !p.scopes?.includes('openid') &&
      !p.scopes?.includes('*'))
  );
}
