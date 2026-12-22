declare module '*deploy/keycloak/realm-builder.mjs' {
  import type { StartupBootstrapPlan } from '@fasrun/plugin-identity-backend';
  export function buildRealm(options: { plan: StartupBootstrapPlan; portalUrl: string }): Record<string, unknown>;
}
