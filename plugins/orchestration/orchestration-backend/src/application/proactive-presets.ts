import type { AuthorizationService } from '@fasrun/plugin-identity-node';
import type { ProactiveWorkService } from '@fasrun/plugin-orchestration-node';
import { PERMISSION_MATRIX_VERSION } from '@fasrun/plugin-identity-common';
import { BUILTIN_PROACTIVE_RULE_PRESETS } from '@fasrun/plugin-orchestration-common';
import type { ProactiveWorkRepository } from '../infrastructure/proactive-work-repository.js';
import type { CreateProactiveWorkServiceOptions } from './proactive-work-service.js';

export function authorizeRule(
  authorizationService: AuthorizationService,
  {
    orgId,
    teamId,
    actorId,
    requestId,
    projectId,
  }: { orgId: string; teamId: string; actorId: string; requestId: string; projectId: string },
) {
  const system = actorId.startsWith('system:');
  return authorizationService.createRecord({
    orgId,
    policyVersion: PERMISSION_MATRIX_VERSION,
    scopeType: 'team',
    scopeRefId: teamId,
    requestStrength: system ? 'inferred' : 'explicit',
    matchedRule: 'builtin.automation.manage',
    principalId: actorId,
    source: 'proactive_rule_pre_authorization',
    grantedPermissions: system ? [] : ['work.create', 'work.view'],
    receiveScope: [teamId, projectId],
    actorId,
    requestId,
  });
}

export async function ensureObservePolicy(
  repo: ProactiveWorkRepository,
  orgId: string,
  actorId: string,
  requestId: string,
  teamId?: string,
) {
  if (repo.ensureObservePolicy) return repo.ensureObservePolicy(orgId, actorId, requestId, teamId);
  const scopeType = teamId ? 'team' : 'organization';
  const scopeRefId = teamId ?? orgId;
  if (!(await repo.getPolicy(orgId, scopeType, scopeRefId)))
    await repo.upsertPolicy({
      orgId,
      scopeType,
      scopeRefId,
      mode: 'observe',
      actorId,
      auditRequestId: requestId,
      orgAdminConfirmedBy: null,
      orgAdminConfirmedAt: null,
    });
}

// The host serializes imports per organization. Existing names, including disabled or customized rules, are untouched.
export async function seedProactiveTeamPresets(
  {
    proactiveRepository: repo,
    authorizationService,
    audit,
  }: Pick<CreateProactiveWorkServiceOptions, 'proactiveRepository' | 'authorizationService' | 'audit'>,
  { orgId, teamId, actorId, requestId, onlyKeys }: Parameters<ProactiveWorkService['seedTeamPresets']>[0],
) {
  await ensureObservePolicy(repo, orgId, actorId, requestId);
  // A new team must opt in independently, even if the organization later raises its ceiling.
  if (actorId.startsWith('system:') || (await repo.getPolicy(orgId, 'organization', orgId))?.mode === 'auto')
    await ensureObservePolicy(repo, orgId, actorId, requestId, teamId);
  const names = new Set((await repo.listRules(orgId, { teamId })).map((r) => r.name));
  const presets = BUILTIN_PROACTIVE_RULE_PRESETS.filter((p) => (onlyKeys ? onlyKeys.includes(p.key) : p.autoSeed));
  let created = 0;
  for (const { key, rule } of presets) {
    if (names.has(rule.name)) continue;
    const auth = await authorizeRule(authorizationService, {
      orgId,
      teamId,
      actorId,
      requestId,
      projectId: rule.projectId,
    });
    const saved = await repo.insertRule({
      ...rule,
      orgId,
      teamId,
      createdBy: actorId,
      processTemplateId: null,
      preAuthorizedBy: actorId,
      preAuthorizationRecordId: auth.id,
    });
    await audit.record({ orgId, actorId, requestId }, 'orchestration.proactive_rule.created', {
      teamId,
      ruleId: saved.id,
      name: rule.name,
      presetKey: key,
      preAuthorizationRecordId: auth.id,
    });
    created++;
  }
  return { created, skipped: presets.length - created };
}
