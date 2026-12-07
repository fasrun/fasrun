// Type definitions owned by the Xinghe Tech dataset module (SF-1 T017, D-15, R-platform-011).

export interface XingheOrganization {
  readonly id: string;
  readonly orgId: string;
  readonly name: string;
  readonly slug: string;
  readonly deactivatedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface XingheTeam {
  readonly id: string;
  readonly orgId: string;
  readonly slug: string;
  readonly name: string;
  readonly leadMemberId: string;
  readonly syncSource: 'identity_provider' | 'manual';
}

export interface XingheMember {
  readonly id: string;
  readonly orgId: string;
  readonly name: string;
  readonly email: string;
  readonly teamIds: readonly string[];
  readonly active: boolean;
}

export type RoleScope = 'platform' | 'organization' | 'team' | 'project' | 'personal';

export interface XingheBuiltInRole {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly scope: RoleScope;
  readonly summary: string;
}

export interface XingheRoleAssignment {
  readonly id: string;
  readonly orgId: string;
  readonly memberId: string;
  readonly roleCode: string;
  readonly scope: RoleScope;
  readonly scopeRefId: string;
}

export interface XingheMachine {
  readonly id: string;
  readonly orgId: string;
  readonly hostname: string;
  readonly ownerMemberId: string;
  readonly teamIds: readonly string[];
  readonly status: 'online' | 'busy' | 'offline';
  readonly billingMode: 'personal_subscription' | 'team_api';
}

export type WorkStatus = 'received' | 'awaiting_input' | 'in_progress' | 'in_review' | 'needs_human' | 'completed';

export interface XingheWork {
  readonly id: string;
  readonly orgId: string;
  readonly key: string;
  readonly title: string;
  readonly teamId: string;
  readonly repository: string;
  readonly triggerMemberId: string;
  readonly status: WorkStatus;
  readonly autonomyLevel: 'L1' | 'L2' | 'L3';
}

export type ExecutionStatus = 'running' | 'awaiting_input' | 'succeeded' | 'failed' | 'cancelled';

export interface XingheExecution {
  readonly id: string;
  readonly orgId: string;
  readonly workId: string;
  readonly workKey: string;
  readonly attempt: number;
  readonly machineId: string;
  readonly status: ExecutionStatus;
  readonly durationSeconds: number;
  readonly tokenUsage: number;
  readonly summary: string;
}

export interface XingheBudget {
  readonly id: string;
  readonly orgId: string;
  readonly scope: 'organization' | 'team' | 'project';
  readonly scopeRefId: string;
  readonly name: string;
  readonly enforcement: 'alert_only' | 'hard_limit';
  readonly monthlyTokenLimit: number;
  readonly monthlyDurationMinutesLimit: number;
}

export type SecurityPolicyCategory = 'content_exclusion' | 'model_provider' | 'mcp_tools' | 'egress_network';

export interface XingheSecurityPolicy {
  readonly id: string;
  readonly orgId: string;
  readonly category: SecurityPolicyCategory;
  readonly name: string;
  readonly status: 'active' | 'draft';
  readonly proposedByMemberId: string;
  readonly confirmedByMemberId: string;
  readonly summary: string;
}

export interface XinghePlugin {
  readonly id: string;
  readonly orgId: string;
  readonly pluginId: string;
  readonly name: string;
  readonly version: string;
  readonly status: 'enabled' | 'pending_security_review';
  readonly permissions: readonly string[];
}

export interface XingheDataset {
  readonly name: 'xinghe';
  readonly organizations: readonly XingheOrganization[];
  readonly teams: readonly XingheTeam[];
  readonly members: readonly XingheMember[];
  readonly builtInRoles: readonly XingheBuiltInRole[];
  readonly roleAssignments: readonly XingheRoleAssignment[];
  readonly machines: readonly XingheMachine[];
  readonly works: readonly XingheWork[];
  readonly executions: readonly XingheExecution[];
  readonly budgets: readonly XingheBudget[];
  readonly securityPolicies: readonly XingheSecurityPolicy[];
  readonly plugins: readonly XinghePlugin[];
}
