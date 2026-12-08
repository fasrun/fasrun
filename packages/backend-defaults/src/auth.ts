// Pluggable AuthService registry wired by identity plugin at startup (SF-5 D-1, D-2, D-4).
import {
  createServiceRef,
  type AuthenticatedPrincipal,
  type AuthService,
  type AuthzEvaluationInput,
  type AuthzEvaluationResult,
} from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';

export interface AuthProviderRegistry {
  setProvider(provider: AuthService): void;
  getProvider(): AuthService | undefined;
}

/** Root service ref allowing the identity plugin to plug its OIDC + RBAC implementation into coreServices.auth. */
export const authProviderRegistryRef = createServiceRef<AuthProviderRegistry>({
  id: 'defaults.authProviderRegistry',
  scope: 'root',
});

export function createAuthProviderRegistry(): AuthProviderRegistry {
  let provider: AuthService | undefined;
  return {
    setProvider(next) {
      provider = next;
    },
    getProvider: () => provider,
  };
}

/** Delegates authenticate/authorize to the registered identity provider, failing closed with 401/403 when absent. */
export function createDefaultAuthService(registry: AuthProviderRegistry): AuthService {
  return {
    async authenticate(credential: string, options?: { audience?: string }): Promise<AuthenticatedPrincipal> {
      const provider = registry.getProvider();
      if (!provider) {
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Authentication provider is not configured', {
          problemCode: 'identity.auth_not_configured',
        });
      }
      return provider.authenticate(credential, options);
    },

    async authorize(input: AuthzEvaluationInput): Promise<AuthzEvaluationResult> {
      const provider = registry.getProvider();
      if (!provider?.authorize) {
        return { allowed: false, reason: 'Authorization provider is not configured' };
      }
      return provider.authorize(input);
    },
  };
}
