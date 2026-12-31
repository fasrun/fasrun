import type { createEnvironmentRepository } from '@fasrun/plugin-environment-backend';
import type { createOrchestrationRepository } from '@fasrun/plugin-orchestration-backend';

export function resolveEffectiveEnvTemplateId(
  repoOverride: string | null | undefined,
  teamDefault: string | null | undefined,
  orgDefault: string | undefined,
) {
  return repoOverride ?? teamDefault ?? orgDefault;
}

// Use the calling transaction's repositories for both the policy and template lookup.
export async function resolveWorkEnvironment(
  environments: Pick<ReturnType<typeof createEnvironmentRepository>, 'listEnvTemplates' | 'findEnvTemplateById'>,
  policies: Pick<ReturnType<typeof createOrchestrationRepository>, 'getTeamExecutionPolicy'>,
  orgId: string,
  teamId: string | null | undefined,
  repoOverride: string | null | undefined,
) {
  const teamDefault =
    !repoOverride && teamId ? (await policies.getTeamExecutionPolicy(orgId, teamId))?.defaultEnvTemplateId : null;
  const id = resolveEffectiveEnvTemplateId(repoOverride, teamDefault, undefined);
  return id ? environments.findEnvTemplateById(orgId, id) : (await environments.listEnvTemplates(orgId))[0];
}
