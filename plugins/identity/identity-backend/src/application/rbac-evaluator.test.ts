import { PLATFORM_ORG_ID } from '@fasrun/contracts-core';
// Unit tests for 15 built-in roles, 2.17 permission matrix, hierarchical inheritance, dynamic domains & SoD (SF-5 T005, D-4).
// TC-SEC-002 — 15 built-in roles × 2.17 permission matrix, dynamic domains, additional checks & separation of duties.
// TC-IDENTITY-007 — R-identity-003.S1: 15 built-in roles matrix & downward scope inheritance.
// TC-IDENTITY-008 — R-identity-003.S2: separation of duties constraints at evaluation time.
import {
  APPROVAL_PERMISSIONS,
  BUILT_IN_PERMISSION_MATRIX,
  BUILT_IN_ROLE_CODES,
  PERMISSION_POINTS,
  type BuiltInRoleCode,
  type RoleAssignment,
  type RoleScopeType,
} from '@fasrun/plugin-identity-common';
import { describe, expect, it } from 'vitest';
import { evaluateAuthz, mergePermissionRules } from './rbac-evaluator.js';

const ORG_ID = 'org_01J00000000000000000000001';
const TEAM_ID = 'tem_01J00000000000000000000001';
const PROJECT_ID = 'prj_01J00000000000000000000001';
const PLATFORM_ID = 'plt_01J00000000000000000000001';
const MEMBER_ID = 'mem_01J00000000000000000000001';

function makeAssignment(roleCode: BuiltInRoleCode, scopeType: RoleScopeType, scopeRefId: string): RoleAssignment {
  return {
    id: 'ras_01J00000000000000000000001',
    orgId: ORG_ID,
    memberId: MEMBER_ID,
    roleCode,
    scopeType,
    scopeRefId,
    revokedAt: null,
    createdAt: '2026-12-08T00:00:00.000Z',
    updatedAt: '2026-12-08T00:00:00.000Z',
    createdBy: 'admin_1',
    version: 1,
  };
}

const DEFAULT_SCOPE_FOR_ROLE: Readonly<Record<BuiltInRoleCode, { scopeType: RoleScopeType; scopeRefId: string }>> = {
  platform_admin: { scopeType: 'platform', scopeRefId: PLATFORM_ID },
  platform_auditor: { scopeType: 'platform', scopeRefId: PLATFORM_ID },
  org_auditor: { scopeType: 'organization', scopeRefId: ORG_ID },
  org_admin: { scopeType: 'organization', scopeRefId: ORG_ID },
  budget_admin: { scopeType: 'organization', scopeRefId: ORG_ID },
  security_admin: { scopeType: 'organization', scopeRefId: ORG_ID },
  env_template_admin: { scopeType: 'organization', scopeRefId: ORG_ID },
  operator: { scopeType: 'organization', scopeRefId: ORG_ID },
  team_lead: { scopeType: 'team', scopeRefId: TEAM_ID },
  member: { scopeType: 'team', scopeRefId: TEAM_ID },
  viewer: { scopeType: 'team', scopeRefId: TEAM_ID },
  requirement_reviewer: { scopeType: 'project', scopeRefId: PROJECT_ID },
  design_reviewer: { scopeType: 'project', scopeRefId: PROJECT_ID },
  merge_approver: { scopeType: 'project', scopeRefId: PROJECT_ID },
  machine_owner: { scopeType: 'personal', scopeRefId: MEMBER_ID },
};

describe('15 built-in roles × 2.17 permission matrix & inheritance (R-identity-003.S1)', () => {
  it('limits organization auditors to their own audit log without team or platform authority', () => {
    const check = (orgId: string, scopeType: RoleScopeType = 'organization', agent = false) =>
      evaluateAuthz({
        request: {
          orgId,
          principalId: MEMBER_ID,
          permission: 'audit.view',
          scope: { orgId, teamId: TEAM_ID },
          requestId: 'req-logs',
          principalKind: agent ? 'agent' : 'member',
        },
        assignments: [makeAssignment('org_auditor', scopeType, scopeType === 'team' ? TEAM_ID : ORG_ID)],
        rules: mergePermissionRules([]),
      }).allowed;
    expect(check(ORG_ID)).toBe(true);
    expect(check('other')).toBe(false);
    expect(check(ORG_ID, 'team')).toBe(false);
    expect(check(ORG_ID, 'organization', true)).toBe(false);
    expect(
      BUILT_IN_PERMISSION_MATRIX.filter((p) => p.grantedRoles.includes('org_auditor')).map((p) => p.permission),
    ).toEqual(['audit.view']);
  });
  it('TC-SEC-002 TC-IDENTITY-007 evaluates the complete 15 × 35 built-in permission matrix accurately', () => {
    expect(BUILT_IN_ROLE_CODES).toHaveLength(15);
    expect(PERMISSION_POINTS).toHaveLength(35);

    const rules = mergePermissionRules([]);
    const fullScope = { platformId: PLATFORM_ID, orgId: PLATFORM_ORG_ID, teamId: TEAM_ID, projectId: PROJECT_ID };

    for (const role of BUILT_IN_ROLE_CODES) {
      const { scopeType, scopeRefId } = DEFAULT_SCOPE_FOR_ROLE[role];
      const tenant = role === 'org_auditor' ? ORG_ID : PLATFORM_ORG_ID;
      const assignments = [
        {
          ...makeAssignment(role, scopeType, scopeType === 'organization' ? tenant : scopeRefId),
          orgId: tenant,
        },
      ];

      for (const perm of PERMISSION_POINTS) {
        const expected = BUILT_IN_PERMISSION_MATRIX.some((r) => r.permission === perm && r.grantedRoles.includes(role));
        const decision = evaluateAuthz({
          request: {
            orgId: tenant,
            principalId: MEMBER_ID,
            permission: perm,
            scope: { ...fullScope, orgId: tenant },
            requestId: `req-${role}-${perm}`,
          },
          assignments,
          rules,
        });
        expect(decision.allowed, `role=${role} permission=${perm}`).toBe(expected);
      }
    }

    // Tenant administration and platform operations have independent authority.
    for (const permission of ['integration.manage', 'member.manage', 'org.provision', 'telemetry.manage'] as const) {
      const tenantPermission = permission === 'integration.manage' || permission === 'member.manage';
      for (const role of ['org_admin', 'platform_admin'] as const) {
        const { scopeType, scopeRefId } = DEFAULT_SCOPE_FOR_ROLE[role];
        const orgId = role === 'platform_admin' ? PLATFORM_ORG_ID : ORG_ID;
        const assignments = [{ ...makeAssignment(role, scopeType, scopeRefId), orgId }];
        const request = {
          orgId,
          principalId: MEMBER_ID,
          permission,
          scope: { ...fullScope, orgId },
          requestId: 'role-boundary',
        };
        expect(evaluateAuthz({ request, assignments, rules }).allowed).toBe(
          tenantPermission === (role === 'org_admin'),
        );
        if (role === 'org_admin')
          expect(
            evaluateAuthz({ request: { ...request, orgId: 'other', scope: { orgId: 'other' } }, assignments, rules })
              .allowed,
          ).toBe(false);
      }
    }

    // Read-only invariant: viewer and platform_auditor hold zero mutating/approval permissions.
    const viewerPerms = PERMISSION_POINTS.filter((p) =>
      BUILT_IN_PERMISSION_MATRIX.some((r) => r.permission === p && r.grantedRoles.includes('viewer')),
    );
    expect(viewerPerms.sort()).toEqual(['insight.usage_view', 'work.view']);

    const auditorPerms = PERMISSION_POINTS.filter((p) =>
      BUILT_IN_PERMISSION_MATRIX.some((r) => r.permission === p && r.grantedRoles.includes('platform_auditor')),
    );
    expect(auditorPerms.sort()).toEqual(['audit.view', 'observe.view']);

    // Downward inheritance: org_admin at organization scope inherits into team & project scopes;
    // team_lead at team A does NOT inherit into team B or organization scope without teamId.
    const orgAdminDecision = evaluateAuthz({
      request: {
        orgId: ORG_ID,
        principalId: MEMBER_ID,
        permission: 'work.create',
        scope: { orgId: ORG_ID, teamId: TEAM_ID, projectId: PROJECT_ID },
        requestId: 'req-inh-1',
      },
      assignments: [makeAssignment('org_admin', 'organization', ORG_ID)],
      rules,
    });
    expect(orgAdminDecision.allowed).toBe(true);
    expect(orgAdminDecision.matchedRole).toBe('org_admin');

    const otherTeamDecision = evaluateAuthz({
      request: {
        orgId: ORG_ID,
        principalId: MEMBER_ID,
        permission: 'work.transfer',
        scope: { orgId: ORG_ID, teamId: 'tem_01J00000000000000000000099' },
        requestId: 'req-inh-2',
      },
      assignments: [makeAssignment('team_lead', 'team', TEAM_ID)],
      rules,
    });
    expect(otherTeamDecision.allowed).toBe(false);
  });

  it('ignores stored overrides for machine ownership', () => {
    const builtin = mergePermissionRules([]).find((r) => r.permission === 'machine.own');
    expect(
      mergePermissionRules([
        {
          id: 'prm_01J00000000000000000000099',
          orgId: ORG_ID,
          ruleKey: 'builtin.machine.own',
          permission: 'machine.own',
          grantedRoles: ['member'],
          dynamicDomains: [],
          additionalCheck: null,
          additionalCheckNote: null,
          isBuiltin: false,
          enabled: false,
          createdAt: '2026-12-08T00:00:00.000Z',
          updatedAt: '2026-12-08T00:00:00.000Z',
          version: 1,
        },
      ]).find((r) => r.permission === 'machine.own'),
    ).toEqual(builtin);
  });

  it('TC-SEC-002 resolves dynamic principal domains and evaluates additionalCheck condition expressions', () => {
    const rules = mergePermissionRules([
      {
        id: 'prm_01J00000000000000000000099',
        orgId: ORG_ID,
        ruleKey: 'custom.budget.cap',
        permission: 'budget.release',
        grantedRoles: ['member'],
        dynamicDomains: [],
        additionalCheck: { must: [{ condition: 'number.lte', params: { field: 'amountCents', max: 10_000 } }] },
        additionalCheckNote: 'Members can release micro-budgets up to 100 USD',
        isBuiltin: false,
        enabled: true,
        createdAt: '2026-12-08T00:00:00.000Z',
        updatedAt: '2026-12-08T00:00:00.000Z',
        version: 1,
      },
    ]);

    // Dynamic domain: trigger member can answer and intervene on their own work even without team_lead role.
    const triggerAnswer = evaluateAuthz({
      request: {
        orgId: ORG_ID,
        principalId: MEMBER_ID,
        permission: 'work.answer',
        resource: { triggerMemberId: MEMBER_ID },
        requestId: 'req-dyn-1',
      },
      assignments: [],
      rules,
    });
    expect(triggerAnswer.allowed).toBe(true);
    expect(triggerAnswer.matchedDynamicDomain).toBe('trigger');

    // Dynamic domain: independent_reviewer can review PR when not trigger.
    const reviewerCheck = evaluateAuthz({
      request: {
        orgId: ORG_ID,
        principalId: MEMBER_ID,
        permission: 'pr.review',
        resource: { triggerMemberId: 'mem_other', independentReviewerIds: [MEMBER_ID] },
        requestId: 'req-dyn-2',
      },
      assignments: [],
      rules,
    });
    expect(reviewerCheck.allowed).toBe(true);
    expect(reviewerCheck.matchedDynamicDomain).toBe('independent_reviewer');

    // Additional condition expression: passes when amountCents <= 10_000, fails when > 10_000.
    const memberAssignments = [makeAssignment('member', 'team', TEAM_ID)];
    const withinCap = evaluateAuthz({
      request: {
        orgId: ORG_ID,
        principalId: MEMBER_ID,
        permission: 'budget.release',
        scope: { orgId: ORG_ID, teamId: TEAM_ID },
        resource: { amountCents: 5000 },
        requestId: 'req-cond-1',
      },
      assignments: memberAssignments,
      rules,
    });
    expect(withinCap.allowed).toBe(true);
    expect(withinCap.matchedRule).toBe('custom.budget.cap');

    const overCap = evaluateAuthz({
      request: {
        orgId: ORG_ID,
        principalId: MEMBER_ID,
        permission: 'budget.release',
        scope: { orgId: ORG_ID, teamId: TEAM_ID },
        resource: { amountCents: 25_000 },
        requestId: 'req-cond-2',
      },
      assignments: memberAssignments,
      rules,
    });
    expect(overCap.allowed).toBe(false);
    expect(overCap.matchedRule).toBe('custom.budget.cap:additional_check_failed');
  });
});

describe('Separation of duties hard constraints (R-identity-003.S2)', () => {
  it('TC-SEC-002 TC-IDENTITY-008 enforces SoD for trigger, policy proposer, plugin requester, machine owner, and agent identities', () => {
    const rules = mergePermissionRules([]);
    const scope = { platformId: PLATFORM_ID, orgId: ORG_ID, teamId: TEAM_ID, projectId: PROJECT_ID };

    // Trigger cannot pr.review, pr.merge, or ci.release their own work even with design_reviewer/merge_approver/team_lead roles.
    for (const [permission, role] of [
      ['pr.review', 'design_reviewer'],
      ['pr.merge', 'merge_approver'],
      ['ci.release', 'team_lead'],
    ] as const) {
      const { scopeType, scopeRefId } = DEFAULT_SCOPE_FOR_ROLE[role];
      const res = evaluateAuthz({
        request: {
          orgId: ORG_ID,
          principalId: MEMBER_ID,
          permission,
          scope,
          resource: { triggerMemberId: MEMBER_ID },
          requestId: `req-sod-${permission}`,
        },
        assignments: [makeAssignment(role, scopeType, scopeRefId)],
        rules,
      });
      expect(res.allowed).toBe(false);
      expect(res.matchedRule).toBe('sod.trigger_cannot_review_or_merge');
    }

    // Security policy proposer cannot confirm their own proposal.
    const policySelf = evaluateAuthz({
      request: {
        orgId: ORG_ID,
        principalId: MEMBER_ID,
        permission: 'policy.confirm',
        scope,
        resource: { proposerMemberId: MEMBER_ID },
        requestId: 'req-sod-policy',
      },
      assignments: [makeAssignment('security_admin', 'organization', ORG_ID)],
      rules,
    });
    expect(policySelf.allowed).toBe(false);
    expect(policySelf.matchedRule).toBe('sod.proposer_cannot_confirm_policy');

    // Plugin requester cannot perform security review on their own request.
    const pluginSelf = evaluateAuthz({
      request: {
        orgId: ORG_ID,
        principalId: MEMBER_ID,
        permission: 'plugin.security_review',
        scope,
        resource: { requesterMemberId: MEMBER_ID },
        requestId: 'req-sod-plugin',
      },
      assignments: [makeAssignment('security_admin', 'organization', ORG_ID)],
      rules,
    });
    expect(pluginSelf.allowed).toBe(false);
    expect(pluginSelf.matchedRule).toBe('sod.requester_cannot_security_review');

    // Another member / admin cannot manage someone else's machine.
    const foreignMachine = evaluateAuthz({
      request: {
        orgId: ORG_ID,
        principalId: MEMBER_ID,
        permission: 'machine.own',
        scope,
        resource: { machineOwnerId: 'mem_someone_else' },
        requestId: 'req-sod-machine',
      },
      assignments: [makeAssignment('machine_owner', 'personal', MEMBER_ID)],
      rules,
    });
    expect(foreignMachine.allowed).toBe(false);
    expect(foreignMachine.matchedRule).toBe('sod.only_machine_owner');

    // Agent identities are forbidden from ALL approval permissions.
    for (const perm of APPROVAL_PERMISSIONS) {
      const agentCheck = evaluateAuthz({
        request: {
          orgId: ORG_ID,
          principalId: MEMBER_ID,
          principalKind: 'agent',
          permission: perm,
          scope,
          requestId: `req-agent-${perm}`,
        },
        assignments: BUILT_IN_ROLE_CODES.map((r) => {
          const def = DEFAULT_SCOPE_FOR_ROLE[r];
          return makeAssignment(r, def.scopeType, def.scopeRefId);
        }),
        rules,
      });
      expect(agentCheck.allowed, `agent must never hold ${perm}`).toBe(false);
      expect(agentCheck.matchedRule).toBe('sod.agent_cannot_approve');
    }
  });
});
