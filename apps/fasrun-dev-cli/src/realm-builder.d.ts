declare module '*deploy/keycloak/realm-builder.mjs' {
  import type { StartupBootstrapPlan } from '@fasrun/plugin-identity-backend';
  export function buildRealm(options: {
    plan: StartupBootstrapPlan;
    portalUrl: string;
    env?: NodeJS.ProcessEnv;
  }): Record<string, unknown>;
}
declare module '*deploy/keycloak/credentials.mjs' {
  export function saveCredential(dir: string, appId: string, secret: string, env: NodeJS.ProcessEnv): Promise<void>;
  export function readOptionalCredential(
    dir: string,
    appId: string,
    env: NodeJS.ProcessEnv,
  ): Promise<string | undefined>;
  export function readCredential(dir: string, appId: string, env: NodeJS.ProcessEnv): Promise<string>;
}
