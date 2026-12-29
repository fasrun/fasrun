// 15 built-in roles, 2.17 permission matrix (35 permission points), and RBAC contracts (SF-5 T005, D-4, R-identity-003).
import type { ConditionExpression } from '@fasrun/plugin-orchestration-common';

/** All 15 built-in roles defined in requirements 1.2 & tech plan 2.17. */
export const BUILT_IN_ROLE_CODES = [
  'platform_admin',
  'platform_auditor',
  'org_admin',
  'org_auditor',
  'budget_admin',
  'security_admin',
  'env_template_admin',
  'operator',
  'team_lead',
  'member',
  'viewer',
  'requirement_reviewer',
  'design_reviewer',
  'merge_approver',
  'machine_owner',
] as const;

export type BuiltInRoleCode = (typeof BUILT_IN_ROLE_CODES)[number];

export type RoleScopeType = 'platform' | 'organization' | 'team' | 'project' | 'personal';

/** Dynamic principal domains resolved against the target object (tech plan 2.6, SF-5 D-4). */
export const DYNAMIC_PRINCIPAL_DOMAINS = [
  'trigger',
  'requirement_reviewer',
  'design_reviewer',
  'independent_reviewer',
  'machine_owner',
  'subscriber',
] as const;

export type DynamicPrincipalDomain = (typeof DYNAMIC_PRINCIPAL_DOMAINS)[number];

/** Complete 2.17 permission matrix permission points (35 points). */
export const PERMISSION_POINTS = [
  'work.view',
  'work.create',
  'work.answer',
  'work.intervene',
  'work.transfer',
  'spec.approve_requirements',
  'spec.approve_design',
  'pr.review',
  'pr.merge',
  'ci.release',
  'budget.release',
  'machine.own',
  'knowledge.edit',
  'repo.settings',
  'automation.manage',
  'merge.auto_rule',
  'insight.usage_view',
  'telemetry.manage',
  'platform.upgrade',
  'platform.backup_view',
  'schedule.dispatch',
  'observe.view',
  'member.manage',
  'budget.manage',
  'cost.view',
  'policy.propose',
  'policy.confirm',
  'env_template.manage',
  'plugin.request',
  'plugin.security_review',
  'plugin.approve',
  'integration.manage',
  'org.provision',
  'service_account.manage',
  'audit.view',
] as const;

export type PermissionPoint = (typeof PERMISSION_POINTS)[number];

export const PLATFORM_ONLY_PERMISSIONS: ReadonlySet<string> = new Set<PermissionPoint>([
  'org.provision',
  'platform.upgrade',
  'platform.backup_view',
  'telemetry.manage',
]);

/** Hardcoded list of approval/release permissions strictly forbidden for short-lived Agent identities (R-identity-005, 2.17). */
export const TEAM_SERVICE_SCOPES: ReadonlySet<string> = new Set<PermissionPoint>([
  'work.view',
  'work.create',
  'work.answer',
  'work.intervene',
  'work.transfer',
]);

export const APPROVAL_PERMISSIONS: ReadonlySet<string> = new Set<PermissionPoint>([
  'spec.approve_requirements',
  'spec.approve_design',
  'pr.review',
  'pr.merge',
  'ci.release',
  'budget.release',
  'policy.confirm',
  'plugin.security_review',
  'plugin.approve',
  'platform.upgrade',
]);

export interface BuiltInPermissionRuleDefinition {
  readonly ruleKey: string;
  readonly permission: PermissionPoint;
  readonly grantedRoles: readonly BuiltInRoleCode[];
  readonly dynamicDomains: readonly DynamicPrincipalDomain[];
  readonly additionalCheck?: ConditionExpression;
  readonly pendingObjectChecks?: readonly string[];
  readonly note?: string;
}

export const PERMISSION_MATRIX_VERSION = '2.19.0';

const WORK_VIEW_ROLES: readonly BuiltInRoleCode[] = [
  'org_admin',
  'budget_admin',
  'security_admin',
  'env_template_admin',
  'operator',
  'team_lead',
  'member',
  'viewer',
  'requirement_reviewer',
  'design_reviewer',
  'merge_approver',
];

/** Authoritative 2.17 permission matrix covering all 35 permission points and 15 built-in roles. */
export const BUILT_IN_PERMISSION_MATRIX: readonly BuiltInPermissionRuleDefinition[] = [
  {
    ruleKey: 'builtin.work.view',
    permission: 'work.view',
    grantedRoles: WORK_VIEW_ROLES,
    dynamicDomains: ['trigger', 'subscriber', 'requirement_reviewer', 'design_reviewer', 'independent_reviewer'],
    pendingObjectChecks: ['content_exclusion', 'data_scope'],
    note: '受内容排除与数据范围限制；平台管理员默认不查看组织工作内容',
  },
  {
    ruleKey: 'builtin.work.create',
    permission: 'work.create',
    grantedRoles: ['member', 'team_lead', 'org_admin'],
    dynamicDomains: [],
  },
  {
    ruleKey: 'builtin.work.answer',
    permission: 'work.answer',
    grantedRoles: ['team_lead', 'org_admin'],
    dynamicDomains: ['trigger'],
  },
  {
    ruleKey: 'builtin.work.intervene',
    permission: 'work.intervene',
    grantedRoles: ['team_lead', 'org_admin'],
    dynamicDomains: ['trigger'],
  },
  {
    ruleKey: 'builtin.work.transfer',
    permission: 'work.transfer',
    grantedRoles: ['team_lead', 'org_admin'],
    dynamicDomains: [],
  },
  {
    ruleKey: 'builtin.spec.approve_requirements',
    permission: 'spec.approve_requirements',
    grantedRoles: ['requirement_reviewer'],
    dynamicDomains: ['requirement_reviewer'],
    pendingObjectChecks: ['not_agent', 'project_trigger_coholding_policy'],
  },
  {
    ruleKey: 'builtin.spec.approve_design',
    permission: 'spec.approve_design',
    grantedRoles: ['design_reviewer'],
    dynamicDomains: ['design_reviewer'],
    pendingObjectChecks: ['not_agent'],
  },
  {
    ruleKey: 'builtin.pr.review',
    permission: 'pr.review',
    grantedRoles: ['design_reviewer', 'member'],
    dynamicDomains: ['design_reviewer', 'independent_reviewer'],
    pendingObjectChecks: ['not_trigger', 'not_agent'],
  },
  {
    ruleKey: 'builtin.pr.merge',
    permission: 'pr.merge',
    grantedRoles: ['merge_approver'],
    dynamicDomains: [],
    pendingObjectChecks: ['not_trigger', 'not_agent', 'project_req_reviewer_coholding_policy'],
  },
  {
    ruleKey: 'builtin.ci.release',
    permission: 'ci.release',
    grantedRoles: ['team_lead', 'design_reviewer'],
    dynamicDomains: ['design_reviewer'],
    pendingObjectChecks: ['not_trigger', 'not_agent'],
  },
  {
    ruleKey: 'builtin.budget.release',
    permission: 'budget.release',
    grantedRoles: ['team_lead', 'budget_admin'],
    dynamicDomains: [],
    pendingObjectChecks: ['not_agent'],
  },
  {
    ruleKey: 'builtin.machine.own',
    permission: 'machine.own',
    grantedRoles: ['machine_owner'],
    dynamicDomains: ['machine_owner'],
    pendingObjectChecks: ['only_machine_owner'],
  },
  {
    ruleKey: 'builtin.knowledge.edit',
    permission: 'knowledge.edit',
    grantedRoles: ['team_lead', 'org_admin'],
    dynamicDomains: [],
  },
  {
    ruleKey: 'builtin.repo.settings',
    permission: 'repo.settings',
    grantedRoles: ['team_lead', 'org_admin'],
    dynamicDomains: [],
    pendingObjectChecks: ['autonomy_within_org_cap'],
  },
  {
    ruleKey: 'builtin.automation.manage',
    permission: 'automation.manage',
    grantedRoles: ['team_lead', 'org_admin'],
    dynamicDomains: [],
    pendingObjectChecks: ['stricter_than_org'],
  },
  {
    ruleKey: 'builtin.merge.auto_rule',
    permission: 'merge.auto_rule',
    grantedRoles: ['team_lead', 'org_admin'],
    dynamicDomains: [],
    pendingObjectChecks: ['stricter_than_org', 'observation_record_required'],
  },
  {
    ruleKey: 'builtin.insight.usage_view',
    permission: 'insight.usage_view',
    grantedRoles: ['org_admin', 'team_lead', 'member', 'viewer'],
    dynamicDomains: [],
    pendingObjectChecks: ['scope_bounded_view', 'export_audited'],
  },
  {
    ruleKey: 'builtin.telemetry.manage',
    permission: 'telemetry.manage',
    grantedRoles: ['platform_admin'],
    dynamicDomains: [],
    pendingObjectChecks: ['data_agreement_for_level_2'],
  },
  {
    ruleKey: 'builtin.platform.upgrade',
    permission: 'platform.upgrade',
    grantedRoles: ['platform_admin'],
    dynamicDomains: [],
    pendingObjectChecks: ['staging_acceptance_required', 'not_agent'],
  },
  {
    ruleKey: 'builtin.platform.backup_view',
    permission: 'platform.backup_view',
    grantedRoles: ['platform_admin', 'operator'],
    dynamicDomains: [],
  },
  {
    ruleKey: 'builtin.schedule.dispatch',
    permission: 'schedule.dispatch',
    grantedRoles: ['team_lead', 'operator', 'org_admin'],
    dynamicDomains: [],
  },
  {
    ruleKey: 'builtin.observe.view',
    permission: 'observe.view',
    grantedRoles: ['operator', 'team_lead', 'platform_auditor', 'org_admin'],
    dynamicDomains: [],
  },
  {
    ruleKey: 'builtin.member.manage',
    permission: 'member.manage',
    grantedRoles: ['org_admin'],
    dynamicDomains: [],
    pendingObjectChecks: ['sod_on_assignment'],
  },
  {
    ruleKey: 'builtin.budget.manage',
    permission: 'budget.manage',
    grantedRoles: ['budget_admin'],
    dynamicDomains: [],
    pendingObjectChecks: ['child_not_exceed_parent'],
  },
  {
    ruleKey: 'builtin.cost.view',
    permission: 'cost.view',
    grantedRoles: ['org_admin', 'budget_admin', 'team_lead'],
    dynamicDomains: [],
    pendingObjectChecks: ['export_audited'],
  },
  {
    ruleKey: 'builtin.policy.propose',
    permission: 'policy.propose',
    grantedRoles: ['org_admin', 'security_admin'],
    dynamicDomains: [],
  },
  {
    ruleKey: 'builtin.policy.confirm',
    permission: 'policy.confirm',
    grantedRoles: ['security_admin'],
    dynamicDomains: [],
    pendingObjectChecks: ['not_proposer', 'not_agent'],
  },
  {
    ruleKey: 'builtin.env_template.manage',
    permission: 'env_template.manage',
    grantedRoles: ['env_template_admin'],
    dynamicDomains: [],
  },
  {
    ruleKey: 'builtin.plugin.request',
    permission: 'plugin.request',
    grantedRoles: ['team_lead', 'org_admin'],
    dynamicDomains: [],
  },
  {
    ruleKey: 'builtin.plugin.security_review',
    permission: 'plugin.security_review',
    grantedRoles: ['security_admin'],
    dynamicDomains: [],
    pendingObjectChecks: ['not_requester', 'not_agent'],
  },
  {
    ruleKey: 'builtin.plugin.approve',
    permission: 'plugin.approve',
    grantedRoles: ['org_admin'],
    dynamicDomains: [],
    pendingObjectChecks: ['security_review_passed', 'not_agent'],
  },
  {
    ruleKey: 'builtin.integration.manage',
    permission: 'integration.manage',
    grantedRoles: ['org_admin'],
    dynamicDomains: [],
  },
  {
    ruleKey: 'builtin.org.provision',
    permission: 'org.provision',
    grantedRoles: ['platform_admin'],
    dynamicDomains: [],
  },
  {
    ruleKey: 'builtin.service_account.manage',
    permission: 'service_account.manage',
    grantedRoles: ['org_admin'],
    dynamicDomains: [],
  },
  {
    ruleKey: 'builtin.audit.view',
    permission: 'audit.view',
    grantedRoles: ['platform_auditor', 'org_admin', 'security_admin', 'org_auditor'],
    dynamicDomains: [],
    pendingObjectChecks: ['auditor_not_platform_admin'],
  },
];

export const TEAM_GROUP_ROLES = [
  'team_lead',
  'member',
  'viewer',
  'requirement_reviewer',
  'design_reviewer',
  'merge_approver',
] as const;
export interface RoleAssignment {
  readonly source?: 'direct' | 'group';
  readonly groupId?: string;
  readonly groupName?: string;
  readonly id: string;
  readonly orgId: string;
  readonly memberId: string;
  readonly roleCode: BuiltInRoleCode;
  readonly scopeType: RoleScopeType;
  readonly scopeRefId: string;
  readonly revokedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface PermissionRule {
  readonly isCustomized?: boolean;
  readonly id: string;
  readonly orgId: string;
  readonly ruleKey: string;
  readonly permission: string;
  readonly grantedRoles: readonly BuiltInRoleCode[];
  readonly dynamicDomains: readonly DynamicPrincipalDomain[];
  readonly additionalCheck: ConditionExpression | null;
  readonly additionalCheckNote: string | null;
  readonly isBuiltin: boolean;
  readonly enabled: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
}

export interface AuthzResourceContext {
  readonly triggerMemberId?: string;
  readonly proposerMemberId?: string;
  readonly requesterMemberId?: string;
  readonly requirementReviewerIds?: readonly string[];
  readonly designReviewerIds?: readonly string[];
  readonly independentReviewerIds?: readonly string[];
  readonly machineOwnerId?: string;
  readonly subscriberIds?: readonly string[];
  readonly [key: string]: unknown;
}

export interface AuthzCheckRequest {
  readonly orgId: string;
  readonly principalId: string;
  readonly principalKind?: 'member' | 'agent' | 'service' | 'local_admin';
  readonly permission: string;
  /** Scope chain from narrowest to broadest, e.g. { projectId, teamId, orgId, platformId }. */
  readonly scope?: {
    readonly platformId?: string;
    readonly orgId?: string;
    readonly teamId?: string;
    readonly projectId?: string;
  };
  readonly resource?: AuthzResourceContext;
  /** Optional authorization record checked live against append-only revocations (D-5, R-identity-004). */
  readonly authorizationRecordId?: string;
  readonly requestId: string;
}

export interface AuthzDecision {
  readonly allowed: boolean;
  readonly permission: string;
  readonly matchedRule?: string;
  readonly matchedRole?: BuiltInRoleCode;
  readonly matchedDynamicDomain?: DynamicPrincipalDomain;
  readonly reason?: string;
}

export interface EffectivePermissionEntry {
  readonly permission: string;
  readonly allowed: boolean;
  readonly matchedRule?: string;
  readonly pendingObjectChecks: readonly string[];
}

export interface EffectivePermissionsResponse {
  readonly principalId: string;
  readonly orgId: string;
  readonly scopeType: RoleScopeType;
  readonly scopeRefId: string;
  readonly roles: readonly BuiltInRoleCode[];
  readonly permissions: readonly EffectivePermissionEntry[];
}
