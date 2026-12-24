// Four-category security policy with mandatory dual-control (propose/confirm SoD) contracts (SF-8 T001, D-1, R-governance-002).
import { z } from 'zod';

export const SECURITY_POLICY_CATEGORIES = [
  'content_exclusion',
  'model_provider',
  'mcp_tool',
  'network_egress',
] as const;
export type SecurityPolicyCategory = (typeof SECURITY_POLICY_CATEGORIES)[number];

export const SECURITY_POLICY_SCOPE_TYPES = ['organization', 'team', 'project'] as const;
export type SecurityPolicyScopeType = (typeof SECURITY_POLICY_SCOPE_TYPES)[number];

export const SECURITY_POLICY_STATUSES = ['active', 'superseded'] as const;
export type SecurityPolicyStatus = (typeof SECURITY_POLICY_STATUSES)[number];

export const SECURITY_POLICY_PROPOSAL_STATUSES = ['proposed', 'confirmed', 'rejected'] as const;
export type SecurityPolicyProposalStatus = (typeof SECURITY_POLICY_PROPOSAL_STATUSES)[number];

export const ContentExclusionRuleSchema = z
  .object({
    maxAutonomyLevel: z.enum(['L1', 'L2', 'L3']).optional(),
    excludedPaths: z.array(z.string().min(1)).default([]),
    excludedRepos: z.array(z.string().min(1)).default([]),
    excludedEntityIds: z.array(z.string().min(1)).default([]),
  })
  .strict();

export const ModelProviderRuleSchema = z
  .object({
    allowedProviders: z.array(z.string().min(1)).default([]),
    deniedProviders: z.array(z.string().min(1)).default([]),
    allowedModels: z.array(z.string().min(1)).default([]),
  })
  .strict();

export const McpToolRuleSchema = z
  .object({
    deniedTools: z.array(z.string().min(1)).default([]),
    deniedGroups: z.array(z.string().min(1)).default([]),
  })
  .strict();

export const NetworkEgressRuleSchema = z
  .object({
    allowedHosts: z.array(z.string().min(1)).default([]),
    deniedHosts: z.array(z.string().min(1)).default([]),
  })
  .strict();

export const ProposeSecurityPolicyInputSchema = z
  .object({
    targetPolicyId: z.string().min(1).max(200).nullable().optional(),
    category: z.enum(SECURITY_POLICY_CATEGORIES),
    scopeType: z.enum(SECURITY_POLICY_SCOPE_TYPES).default('organization'),
    scopeRefId: z.string().min(1).max(200),
    name: z.string().min(1).max(200),
    rulePayload: z.record(z.string(), z.unknown()),
  })
  .strict();

export type ProposeSecurityPolicyInput = z.infer<typeof ProposeSecurityPolicyInputSchema>;

export const SecurityPolicyDecisionInputSchema = z
  .object({
    reason: z.string().min(1).max(500).optional(),
  })
  .strict();

export type SecurityPolicyDecisionInput = z.infer<typeof SecurityPolicyDecisionInputSchema>;

export interface SecurityPolicyProposalRecord {
  readonly proposalCode?: string;
  readonly id: string;
  readonly orgId: string;
  readonly targetPolicyId: string | null;
  readonly category: SecurityPolicyCategory;
  readonly scopeType: SecurityPolicyScopeType;
  readonly scopeRefId: string;
  readonly name: string;
  readonly rulePayload: Readonly<Record<string, unknown>>;
  readonly status: SecurityPolicyProposalStatus;
  readonly proposedBy: string;
  readonly confirmedBy: string | null;
  readonly confirmedAt: string | null;
  readonly decisionReason: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface SecurityPolicyRecord {
  readonly id: string;
  readonly orgId: string;
  readonly category: SecurityPolicyCategory;
  readonly scopeType: SecurityPolicyScopeType;
  readonly scopeRefId: string;
  readonly name: string;
  readonly rulePayload: Readonly<Record<string, unknown>>;
  readonly status: SecurityPolicyStatus;
  readonly proposedBy: string;
  readonly confirmedBy: string;
  readonly confirmedAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export const SecurityPolicyCheckInputSchema = z
  .object({
    orgId: z.string().min(1),
    teamId: z.string().min(1).optional(),
    projectId: z.string().min(1).optional(),
    category: z.enum(SECURITY_POLICY_CATEGORIES),
    targetPath: z.string().optional(),
    targetRepo: z.string().optional(),
    targetEntityId: z.string().optional(),
    provider: z.string().optional(),
    model: z.string().optional(),
    mcpToolName: z.string().optional(),
    mcpToolGroup: z.string().optional(),
    egressHost: z.string().optional(),
    actorId: z.string().min(1),
    requestId: z.string().min(1),
  })
  .strict();

export type SecurityPolicyCheckInput = z.infer<typeof SecurityPolicyCheckInputSchema>;

export interface SecurityPolicyCheckResult {
  readonly allowed: boolean;
  readonly matchedPolicyId?: string;
  readonly matchedPolicyName?: string;
  readonly category: SecurityPolicyCategory;
  readonly reason?: string;
}
