// Deterministic 14-role RBAC evaluator, hierarchical scope inheritance, separation of duties, and AuthzService (SF-5 T005, D-4, R-identity-003, TC-SEC-002).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import {
  PLATFORM_ONLY_PERMISSIONS,
  isPlatformRole,
  APPROVAL_PERMISSIONS,
  BUILT_IN_PERMISSION_MATRIX,
  isHumanOnlyRole,
  PERMISSION_POINTS,
  type AuthzCheckRequest,
  type AuthzDecision,
  type AuthzResourceContext,
  type BuiltInRoleCode,
  type DynamicPrincipalDomain,
  type EffectivePermissionEntry,
  type EffectivePermissionsResponse,
  type PermissionRule,
  type RoleAssignment,
} from '@fasrun/plugin-identity-common';
import type { AuthzService } from '@fasrun/plugin-identity-node';
import {
  evaluateConditionExpression,
  type ConditionExpression,
  type ConditionResolver,
} from '@fasrun/plugin-orchestration-common';
import type { AuthorizationRepository } from '../infrastructure/authorization-repository.js';
import type { RbacRepository } from '../infrastructure/rbac-repository.js';

export interface EvaluableRule {
  readonly ruleKey: string;
  readonly permission: string;
  readonly grantedRoles: readonly BuiltInRoleCode[];
  readonly dynamicDomains: readonly DynamicPrincipalDomain[];
  readonly additionalCheck?: ConditionExpression | null;
  readonly pendingObjectChecks?: readonly string[];
  readonly enabled: boolean;
}

const DEFAULT_CONDITION_RESOLVER: ConditionResolver = (key) => {
  if (key === 'field.equals') {
    return (params, ctx) => {
      const field = typeof params.field === 'string' ? params.field : '';
      return ctx[field] === params.value;
    };
  }
  if (key === 'field.in') {
    return (params, ctx) => {
      const field = typeof params.field === 'string' ? params.field : '';
      const values = Array.isArray(params.values) ? params.values : [];
      return values.includes(ctx[field]);
    };
  }
  if (key === 'number.lte') {
    return (params, ctx) => {
      const field = typeof params.field === 'string' ? params.field : '';
      const val = ctx[field];
      const max = params.max;
      return typeof val === 'number' && typeof max === 'number' && val <= max;
    };
  }
  return undefined;
};

/** Checks whether a role assignment applies to the requested hierarchical scope (`platform > organization > team > project`). */
export function assignmentCoversScope(
  assignment: RoleAssignment,
  target: {
    readonly orgId: string;
    readonly principalId: string;
    readonly scope?: AuthzCheckRequest['scope'];
  },
): boolean {
  if (assignment.revokedAt !== null || assignment.orgId !== target.orgId) return false;
  if (
    (assignment.scopeType === 'platform' ||
      assignment.roleCode === 'platform_admin' ||
      assignment.roleCode === 'platform_auditor') &&
    (target.orgId !== PLATFORM_ORG_ID ||
      assignment.scopeType !== 'platform' ||
      assignment.scopeRefId !== PLATFORM_ORG_ID ||
      !isPlatformRole(assignment.roleCode))
  )
    return false;
  if (
    assignment.roleCode === 'org_auditor' &&
    (assignment.scopeType !== 'organization' ||
      assignment.scopeRefId !== target.orgId ||
      target.orgId === PLATFORM_ORG_ID)
  )
    return false;
  switch (assignment.scopeType) {
    case 'platform':
      return !target.scope?.platformId || assignment.scopeRefId === target.scope.platformId;
    case 'organization':
      return assignment.scopeRefId === (target.scope?.orgId ?? target.orgId);
    case 'team':
      return Boolean(target.scope?.teamId && assignment.scopeRefId === target.scope.teamId);
    case 'project':
      return Boolean(target.scope?.projectId && assignment.scopeRefId === target.scope.projectId);
    case 'personal':
      return assignment.scopeRefId === target.principalId;
    default:
      return false;
  }
}

/** Resolves all dynamic principal domains that `principalId` satisfies on `resource`. */
export function resolveDynamicDomains(
  principalId: string,
  resource?: AuthzResourceContext,
): ReadonlySet<DynamicPrincipalDomain> {
  const domains = new Set<DynamicPrincipalDomain>();
  if (!resource) return domains;
  if (resource.triggerMemberId === principalId) domains.add('trigger');
  if (resource.requirementReviewerIds?.includes(principalId)) domains.add('requirement_reviewer');
  if (resource.designReviewerIds?.includes(principalId)) domains.add('design_reviewer');
  if (resource.independentReviewerIds?.includes(principalId)) domains.add('independent_reviewer');
  if (resource.machineOwnerId === principalId) domains.add('machine_owner');
  if (resource.subscriberIds?.includes(principalId)) domains.add('subscriber');
  return domains;
}

/** Hard separation-of-duties evaluation independent of role grants (R-identity-003.S2, TC-SEC-002). */
export function evaluateSeparationOfDuties(
  request: AuthzCheckRequest,
  effectiveRoles: ReadonlySet<BuiltInRoleCode>,
): { violated: false } | { violated: true; rule: string; reason: string } {
  if (request.principalKind === 'agent' && APPROVAL_PERMISSIONS.has(request.permission)) {
    return {
      violated: true,
      rule: 'sod.agent_cannot_approve',
      reason: `Agent identities are forbidden from holding approval permission "${request.permission}"`,
    };
  }

  if (request.principalKind === 'service' && APPROVAL_PERMISSIONS.has(request.permission)) {
    return {
      violated: true,
      rule: 'sod.service_account_cannot_approve',
      reason: `Service accounts are forbidden from holding human approval permission "${request.permission}"`,
    };
  }

  if (
    (request.permission === 'pr.review' || request.permission === 'pr.merge' || request.permission === 'ci.release') &&
    request.resource?.triggerMemberId === request.principalId
  ) {
    return {
      violated: true,
      rule: 'sod.trigger_cannot_review_or_merge',
      reason: `Trigger member cannot satisfy "${request.permission}" on their own work`,
    };
  }

  if (request.permission === 'policy.confirm' && request.resource?.proposerMemberId === request.principalId) {
    return {
      violated: true,
      rule: 'sod.proposer_cannot_confirm_policy',
      reason: 'Security policy proposer cannot confirm their own proposal',
    };
  }

  if (request.permission === 'plugin.security_review' && request.resource?.requesterMemberId === request.principalId) {
    return {
      violated: true,
      rule: 'sod.requester_cannot_security_review',
      reason: 'Plugin install requester cannot perform security review on their own request',
    };
  }

  if (
    request.permission === 'machine.own' &&
    request.resource?.machineOwnerId !== undefined &&
    request.resource.machineOwnerId !== request.principalId
  ) {
    return {
      violated: true,
      rule: 'sod.only_machine_owner',
      reason: 'Only the machine owner can manage their own machine; administrators cannot act on their behalf',
    };
  }

  if (
    request.permission === 'audit.view' &&
    effectiveRoles.has('platform_admin') &&
    effectiveRoles.has('platform_auditor')
  ) {
    return {
      violated: true,
      rule: 'sod.platform_admin_auditor_conflict',
      reason: 'A single principal cannot hold both platform_admin and platform_auditor roles',
    };
  }

  return { violated: false };
}

/** Merges the authoritative 2.17 built-in permission matrix with organization-level custom/override rules. */
export function mergePermissionRules(orgRules: readonly PermissionRule[]): readonly EvaluableRule[] {
  const byKey = new Map<string, EvaluableRule>();
  for (const builtin of BUILT_IN_PERMISSION_MATRIX) {
    byKey.set(builtin.ruleKey, {
      ruleKey: builtin.ruleKey,
      permission: builtin.permission,
      grantedRoles: builtin.grantedRoles,
      dynamicDomains: builtin.dynamicDomains,
      additionalCheck: builtin.additionalCheck ?? null,
      ...(builtin.pendingObjectChecks ? { pendingObjectChecks: builtin.pendingObjectChecks } : {}),
      enabled: true,
    });
  }
  for (const custom of orgRules) {
    const existing = byKey.get(custom.ruleKey);
    if (existing) {
      // A tenant override can only replace the static grants and the switch.
      if (!PLATFORM_ONLY_PERMISSIONS.has(existing.permission) && existing.permission !== 'machine.own')
        byKey.set(custom.ruleKey, { ...existing, grantedRoles: custom.grantedRoles, enabled: custom.enabled });
      continue;
    }
    byKey.set(custom.ruleKey, {
      ruleKey: custom.ruleKey,
      permission: custom.permission,
      grantedRoles: custom.grantedRoles,
      dynamicDomains: custom.dynamicDomains,
      additionalCheck: custom.additionalCheck,

      enabled: custom.enabled,
    });
  }
  return [...byKey.values()];
}

export function approvalRoles(rules: readonly PermissionRule[], permission: 'pr.merge' | 'budget.release') {
  const rule = mergePermissionRules(rules).find((r) => r.ruleKey === 'builtin.' + permission);
  return new Set<string>(rule?.enabled ? rule.grantedRoles : []);
}

/** Pure deterministic RBAC decision evaluator (SF-5 D-4, R-identity-003). */
export function evaluateAuthz(input: {
  readonly request: AuthzCheckRequest;
  readonly assignments: readonly RoleAssignment[];
  readonly rules: readonly EvaluableRule[];
  readonly conditionResolver?: ConditionResolver;
}): AuthzDecision {
  const { request, assignments, rules } = input;
  const effectiveRoles = new Set<BuiltInRoleCode>();
  for (const assignment of assignments) {
    if (assignment.roleCode === 'org_auditor' && request.principalKind && request.principalKind !== 'member') continue;
    if (assignmentCoversScope(assignment, request)) {
      effectiveRoles.add(assignment.roleCode);
    }
  }

  const sod = evaluateSeparationOfDuties(request, effectiveRoles);
  if (sod.violated) {
    return {
      allowed: false,
      permission: request.permission,
      matchedRule: sod.rule,
      reason: sod.reason,
    };
  }

  if (request.orgId !== PLATFORM_ORG_ID && PLATFORM_ONLY_PERMISSIONS.has(request.permission))
    return { allowed: false, permission: request.permission, matchedRule: 'identity.platform_scope_required' };
  const dynamicDomains = resolveDynamicDomains(request.principalId, request.resource);
  const matchingRules = rules.filter((r) => r.enabled && r.permission === request.permission);
  const resolver = input.conditionResolver ?? DEFAULT_CONDITION_RESOLVER;
  let failedCheckRule: string | undefined;

  for (const rule of matchingRules) {
    const matchedRole = rule.grantedRoles.find((role) => effectiveRoles.has(role));
    const matchedDynamicDomain = rule.dynamicDomains.find((domain) => dynamicDomains.has(domain));
    if (!matchedRole && !matchedDynamicDomain) continue;

    if (rule.additionalCheck) {
      const ctx: Record<string, unknown> = {
        orgId: request.orgId,
        principalId: request.principalId,
        permission: request.permission,
        ...(request.resource ?? {}),
      };
      const checkPassed = evaluateConditionExpression(rule.additionalCheck, ctx, resolver);
      if (!checkPassed) {
        failedCheckRule = rule.ruleKey;
        continue;
      }
    }

    return {
      allowed: true,
      permission: request.permission,
      matchedRule: rule.ruleKey,
      ...(matchedRole ? { matchedRole } : {}),
      ...(matchedDynamicDomain ? { matchedDynamicDomain } : {}),
    };
  }

  if (failedCheckRule) {
    return {
      allowed: false,
      permission: request.permission,
      matchedRule: `${failedCheckRule}:additional_check_failed`,
      reason: `Additional condition check failed on rule "${failedCheckRule}"`,
    };
  }

  return {
    allowed: false,
    permission: request.permission,
    matchedRule: 'rbac.default_deny',
    reason: `Principal "${request.principalId}" lacks permission "${request.permission}"`,
  };
}

/** Creates the live PostgreSQL-backed AuthzService with SoD enforcement, live revocation checks, and denial auditing. */
export function createAuthzService(options: {
  readonly repository: RbacRepository;
  readonly audit: AuditService;
  readonly authorizationRepository?: AuthorizationRepository;
  readonly conditionResolver?: ConditionResolver;
  readonly clock?: () => Date;
}): AuthzService {
  const clock = options.clock ?? (() => new Date());
  return {
    async assignRole(input) {
      if (input.roleCode === 'org_auditor' && (input.scopeType !== 'organization' || input.orgId === PLATFORM_ORG_ID))
        throw new FasrunError(ErrorCodes.FORBIDDEN, '组织审计员仅适用于当前组织');
      const platform =
        input.scopeType === 'platform' || input.roleCode === 'platform_admin' || input.roleCode === 'platform_auditor';
      if (platform || (input.scopeType === 'organization' && input.scopeRefId !== input.orgId)) {
        const allowed =
          platform &&
          input.orgId === PLATFORM_ORG_ID &&
          input.scopeRefId === PLATFORM_ORG_ID &&
          isPlatformRole(input.roleCode) &&
          input.scopeType === 'platform' &&
          (await options.repository.listActiveRoleAssignments(PLATFORM_ORG_ID, input.actorId)).some(
            (a) =>
              a.scopeType === 'platform' &&
              a.scopeRefId === PLATFORM_ORG_ID &&
              a.roleCode === 'platform_admin' &&
              a.revokedAt === null,
          );
        if (!allowed) {
          await options.audit.record(
            { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
            'identity.role_assignment_denied_platform_escalation',
            {
              memberId: input.memberId,
              roleCode: input.roleCode,
              scopeType: input.scopeType,
              scopeRefId: input.scopeRefId,
            },
          );
          throw new FasrunError(ErrorCodes.FORBIDDEN, 'Role assignment outside authorized scope', {
            problemCode: 'identity.scope_forbidden',
          });
        }
      }
      if (input.memberId.startsWith('sac_') && isHumanOnlyRole(input.roleCode)) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'identity.service_account_human_role_denied',
          {
            serviceAccountId: input.memberId,
            attemptedRole: input.roleCode,
            scopeType: input.scopeType,
            scopeRefId: input.scopeRefId,
          },
        );
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Service account "${input.memberId}" cannot be assigned human-judgment role "${input.roleCode}"`,
          {
            serviceAccountId: input.memberId,
            roleCode: input.roleCode,
            problemCode: 'identity.service_account_human_role_forbidden',
          },
        );
      }

      const active = await options.repository.listActiveRoleAssignments(input.orgId, input.memberId);
      const activeCodes = new Set(active.map((a) => a.roleCode));

      const conflictsWithPlatformSod =
        (input.roleCode === 'platform_admin' && activeCodes.has('platform_auditor')) ||
        (input.roleCode === 'platform_auditor' && activeCodes.has('platform_admin'));

      if (conflictsWithPlatformSod) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'identity.role_assignment_denied_sod',
          {
            memberId: input.memberId,
            attemptedRole: input.roleCode,
            conflictingRoles: [...activeCodes],
            matchedRule: 'sod.platform_admin_auditor_conflict',
          },
        );
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          `Separation of duties violation: member "${input.memberId}" cannot hold both platform_admin and platform_auditor`,
          {
            memberId: input.memberId,
            roleCode: input.roleCode,
            problemCode: 'identity.sod_violation',
          },
        );
      }

      const created = await options.repository.insertRoleAssignment({
        orgId: input.orgId,
        memberId: input.memberId,
        roleCode: input.roleCode,
        scopeType: input.scopeType,
        scopeRefId: input.scopeRefId,
        createdBy: input.actorId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.role_assigned',
        {
          assignmentId: created.id,
          memberId: created.memberId,
          roleCode: created.roleCode,
          scopeType: created.scopeType,
          scopeRefId: created.scopeRefId,
        },
      );
      return created;
    },

    async revokeRoleAssignment(input) {
      const revoked = await options.repository.revokeRoleAssignment(input.orgId, input.assignmentId);
      if (!revoked) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Role assignment "${input.assignmentId}" not found`, {
          assignmentId: input.assignmentId,
          problemCode: 'identity.role_assignment_not_found',
        });
      }
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.role_revoked',
        {
          assignmentId: revoked.id,
          memberId: revoked.memberId,
          roleCode: revoked.roleCode,
          scopeType: revoked.scopeType,
          scopeRefId: revoked.scopeRefId,
        },
      );
    },

    async check(request) {
      // Short-lived Agent identities never receive role grants; they are strictly bounded by their persisted intersection & live revocation state (D-6, R-identity-005).
      if (request.principalKind === 'agent') {
        if (APPROVAL_PERMISSIONS.has(request.permission)) {
          const decision: AuthzDecision = {
            allowed: false,
            permission: request.permission,
            matchedRule: 'sod.agent_cannot_approve',
            reason: `Agent identities are forbidden from holding approval permission "${request.permission}"`,
          };
          await options.audit.record(
            { orgId: request.orgId, actorId: request.principalId, requestId: request.requestId },
            'authz.denied',
            { permission: request.permission, matchedRule: decision.matchedRule, reason: decision.reason },
          );
          return decision;
        }
        if (options.authorizationRepository) {
          const agent = await options.authorizationRepository.findAgentIdentityById(request.orgId, request.principalId);
          const now = clock();
          if (!agent || agent.revokedAt !== null || new Date(agent.expiresAt).getTime() <= now.getTime()) {
            const decision: AuthzDecision = {
              allowed: false,
              permission: request.permission,
              matchedRule: 'agent.identity_revoked_or_expired',
              reason: `Agent identity "${request.principalId}" is missing, revoked, or expired`,
            };
            await options.audit.record(
              { orgId: request.orgId, actorId: request.principalId, requestId: request.requestId },
              'authz.denied',
              { permission: request.permission, matchedRule: decision.matchedRule, reason: decision.reason },
            );
            return decision;
          }
          const revocation = await options.authorizationRepository.findRevocationByRecordId(
            request.orgId,
            agent.authorizationRecordId,
          );
          if (revocation) {
            const decision: AuthzDecision = {
              allowed: false,
              permission: request.permission,
              matchedRule: 'authorization.revoked',
              reason: `Authorization record "${agent.authorizationRecordId}" has been revoked`,
            };
            await options.audit.record(
              { orgId: request.orgId, actorId: request.principalId, requestId: request.requestId },
              'authz.denied',
              {
                permission: request.permission,
                authorizationRecordId: agent.authorizationRecordId,
                revocationId: revocation.id,
                matchedRule: decision.matchedRule,
                reason: decision.reason,
              },
            );
            return decision;
          }
          if (!agent.grantedPermissions.includes(request.permission)) {
            const decision: AuthzDecision = {
              allowed: false,
              permission: request.permission,
              matchedRule: 'agent.permission_out_of_scope',
              reason: `Agent identity "${request.principalId}" lacks permission "${request.permission}"`,
            };
            await options.audit.record(
              { orgId: request.orgId, actorId: request.principalId, requestId: request.requestId },
              'authz.denied',
              { permission: request.permission, matchedRule: decision.matchedRule, reason: decision.reason },
            );
            return decision;
          }
          return {
            allowed: true,
            permission: request.permission,
            matchedRule: 'agent.granted_intersection',
          };
        }
      }

      // Live check on immutable authorization record revocation before evaluating member roles (D-5, R-identity-004).
      if (request.authorizationRecordId && options.authorizationRepository) {
        const [record, revocation] = await Promise.all([
          options.authorizationRepository.findAuthorizationRecordById(request.orgId, request.authorizationRecordId),
          options.authorizationRepository.findRevocationByRecordId(request.orgId, request.authorizationRecordId),
        ]);
        if (!record) {
          const decision: AuthzDecision = {
            allowed: false,
            permission: request.permission,
            matchedRule: 'authorization.record_not_found',
            reason: `Authorization record "${request.authorizationRecordId}" not found`,
          };
          await options.audit.record(
            { orgId: request.orgId, actorId: request.principalId, requestId: request.requestId },
            'authz.denied',
            {
              permission: request.permission,
              authorizationRecordId: request.authorizationRecordId,
              matchedRule: decision.matchedRule,
              reason: decision.reason,
            },
          );
          return decision;
        }
        if (revocation) {
          const decision: AuthzDecision = {
            allowed: false,
            permission: request.permission,
            matchedRule: 'authorization.revoked',
            reason: `Authorization record "${record.id}" was revoked: ${revocation.reason}`,
          };
          await options.audit.record(
            { orgId: request.orgId, actorId: request.principalId, requestId: request.requestId },
            'authz.denied',
            {
              permission: request.permission,
              authorizationRecordId: record.id,
              revocationId: revocation.id,
              matchedRule: decision.matchedRule,
              reason: decision.reason,
            },
          );
          return decision;
        }
        if (!record.grantedPermissions.includes(request.permission)) {
          const decision: AuthzDecision = {
            allowed: false,
            permission: request.permission,
            matchedRule: 'authorization.permission_not_granted',
            reason: `Authorization record "${record.id}" does not grant "${request.permission}"`,
          };
          await options.audit.record(
            { orgId: request.orgId, actorId: request.principalId, requestId: request.requestId },
            'authz.denied',
            {
              permission: request.permission,
              authorizationRecordId: record.id,
              matchedRule: decision.matchedRule,
              reason: decision.reason,
            },
          );
          return decision;
        }
      }

      if (
        (!request.principalKind || request.principalKind === 'member') &&
        options.repository.isMemberActive &&
        !(await options.repository.isMemberActive(request.orgId, request.principalId))
      )
        return { allowed: false, permission: request.permission, matchedRule: 'identity.member_inactive' };
      const [assignments, orgRules] = await Promise.all([
        options.repository.listActiveRoleAssignments(request.orgId, request.principalId),
        options.repository.listOrgPermissionRules(request.orgId),
      ]);
      const rules = mergePermissionRules(orgRules);
      const decision = evaluateAuthz({
        request,
        assignments,
        rules,
        ...(options.conditionResolver ? { conditionResolver: options.conditionResolver } : {}),
      });

      if (!decision.allowed) {
        await options.audit.record(
          { orgId: request.orgId, actorId: request.principalId, requestId: request.requestId },
          'authz.denied',
          {
            permission: request.permission,
            matchedRule: decision.matchedRule,
            reason: decision.reason,
          },
        );
      }
      return decision;
    },

    async getEffectivePermissions(query): Promise<EffectivePermissionsResponse> {
      if (
        (!query.principalKind || query.principalKind === 'member') &&
        options.repository.isMemberActive &&
        !(await options.repository.isMemberActive(query.orgId, query.principalId))
      )
        return {
          orgId: query.orgId,
          principalId: query.principalId,
          scopeType: query.scopeType,
          scopeRefId: query.scopeRefId,
          roles: [],
          permissions: PERMISSION_POINTS.map((permission) => ({
            permission,
            allowed: false,
            matchedRule: 'identity.member_inactive',
            pendingObjectChecks: [],
          })),
        };
      const [assignments, orgRules] = await Promise.all([
        options.repository.listActiveRoleAssignments(query.orgId, query.principalId),
        options.repository.listOrgPermissionRules(query.orgId),
      ]);
      const rules = mergePermissionRules(orgRules);
      const scope: AuthzCheckRequest['scope'] = {
        orgId: query.orgId,
        ...(query.platformId ? { platformId: query.platformId } : {}),
        ...(query.scopeType === 'team' ? { teamId: query.scopeRefId } : query.teamId ? { teamId: query.teamId } : {}),
        ...(query.scopeType === 'project'
          ? { projectId: query.scopeRefId }
          : query.projectId
            ? { projectId: query.projectId }
            : {}),
      };

      const activeRoles = new Set<BuiltInRoleCode>();
      for (const a of assignments) {
        if (assignmentCoversScope(a, { orgId: query.orgId, principalId: query.principalId, scope })) {
          activeRoles.add(a.roleCode);
        }
      }

      const permissions: EffectivePermissionEntry[] = PERMISSION_POINTS.map((permission) => {
        const decision = evaluateAuthz({
          request: {
            orgId: query.orgId,
            principalId: query.principalId,
            ...(query.principalKind ? { principalKind: query.principalKind } : {}),
            permission,
            scope,
            requestId: 'effective-permissions',
          },
          assignments,
          rules,
          ...(options.conditionResolver ? { conditionResolver: options.conditionResolver } : {}),
        });
        const pendingChecks = [
          ...new Set(
            rules.filter((r) => r.enabled && r.permission === permission).flatMap((r) => r.pendingObjectChecks ?? []),
          ),
        ];
        return {
          permission,
          allowed: decision.allowed,
          ...(decision.matchedRule ? { matchedRule: decision.matchedRule } : {}),
          pendingObjectChecks: pendingChecks,
        };
      });

      return {
        principalId: query.principalId,
        orgId: query.orgId,
        scopeType: query.scopeType,
        scopeRefId: query.scopeRefId,
        roles: [...activeRoles].sort(),
        permissions,
      };
    },
  };
}
