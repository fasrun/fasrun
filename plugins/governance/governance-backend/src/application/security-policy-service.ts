// Dual-control security policy service with hard propose/confirm SoD and 4-category checkpoint evaluator (SF-8 T001, D-1, R-governance-002, TC-SEC-013).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  ContentExclusionRuleSchema,
  McpToolRuleSchema,
  ModelProviderRuleSchema,
  NetworkEgressRuleSchema,
  ProposeSecurityPolicyInputSchema,
  type SecurityPolicyCategory,
  type SecurityPolicyCheckInput,
  type SecurityPolicyCheckResult,
  type SecurityPolicyRecord,
  type SecurityPolicyProposalRecord,
} from '@fasrun/plugin-governance-common';
import type { SecurityPolicyEvaluator } from '@fasrun/plugin-governance-node';
import type { GovernanceRepository } from '../infrastructure/governance-repository.js';

export interface CreateSecurityPolicyServiceOptions {
  readonly repository: GovernanceRepository;
  readonly audit: AuditService;
  readonly onProposalCreated?: (proposal: SecurityPolicyProposalRecord) => Promise<void>;
  readonly onProposalDecided?: (proposal: SecurityPolicyProposalRecord) => Promise<void>;
  readonly clock?: () => Date;
}

function validateRulePayload(
  category: SecurityPolicyCategory,
  payload: Record<string, unknown>,
): Record<string, unknown> {
  switch (category) {
    case 'content_exclusion':
      return ContentExclusionRuleSchema.parse(payload);
    case 'model_provider':
      return ModelProviderRuleSchema.parse(payload);
    case 'mcp_tool':
      return McpToolRuleSchema.parse(payload);
    case 'network_egress':
      return NetworkEgressRuleSchema.parse(payload);
  }
}

function policyCoversScope(policy: SecurityPolicyRecord, input: SecurityPolicyCheckInput): boolean {
  if (policy.scopeType === 'organization') return policy.scopeRefId === input.orgId;
  if (policy.scopeType === 'team') return input.teamId !== undefined && policy.scopeRefId === input.teamId;
  return input.projectId !== undefined && policy.scopeRefId === input.projectId;
}

function matchesWildcardPath(pattern: string, target: string): boolean {
  if (pattern === target) return true;
  if (pattern.endsWith('/**')) {
    const prefix = pattern.slice(0, -3);
    return target === prefix || target.startsWith(`${prefix}/`);
  }
  if (pattern.endsWith('*')) {
    return target.startsWith(pattern.slice(0, -1));
  }
  return false;
}

function matchesHostPattern(pattern: string, host: string): boolean {
  const normPattern = pattern.toLowerCase();
  const normHost = host.toLowerCase();
  if (normPattern === normHost) return true;
  if (normPattern.startsWith('*.')) {
    const suffix = normPattern.slice(1);
    return normHost.endsWith(suffix) && normHost.length > suffix.length;
  }
  return false;
}

function evaluateSinglePolicy(
  policy: SecurityPolicyRecord,
  input: SecurityPolicyCheckInput,
): { blocked: false } | { blocked: true; reason: string } {
  switch (policy.category) {
    case 'content_exclusion': {
      const rule = ContentExclusionRuleSchema.parse(policy.rulePayload);
      if (input.targetPath && rule.excludedPaths.some((p) => matchesWildcardPath(p, input.targetPath!))) {
        return { blocked: true, reason: `Path "${input.targetPath}" is excluded by policy "${policy.name}"` };
      }
      if (input.targetRepo && rule.excludedRepos.includes(input.targetRepo)) {
        return { blocked: true, reason: `Repository "${input.targetRepo}" is excluded by policy "${policy.name}"` };
      }
      if (input.targetEntityId && rule.excludedEntityIds.includes(input.targetEntityId)) {
        return { blocked: true, reason: `Entity "${input.targetEntityId}" is excluded by policy "${policy.name}"` };
      }
      return { blocked: false };
    }
    case 'model_provider': {
      const rule = ModelProviderRuleSchema.parse(policy.rulePayload);
      if (input.provider && rule.deniedProviders.includes(input.provider)) {
        return { blocked: true, reason: `Model provider "${input.provider}" is denied by policy "${policy.name}"` };
      }
      if (input.provider && rule.allowedProviders.length > 0 && !rule.allowedProviders.includes(input.provider)) {
        return {
          blocked: true,
          reason: `Model provider "${input.provider}" is not in allowed providers of policy "${policy.name}"`,
        };
      }
      if (input.model && rule.allowedModels.length > 0 && !rule.allowedModels.includes(input.model)) {
        return { blocked: true, reason: `Model "${input.model}" is not in allowed models of policy "${policy.name}"` };
      }
      return { blocked: false };
    }
    case 'mcp_tool': {
      const rule = McpToolRuleSchema.parse(policy.rulePayload);
      if (input.mcpToolName && rule.deniedTools.includes(input.mcpToolName)) {
        return { blocked: true, reason: `MCP tool "${input.mcpToolName}" is forbidden by policy "${policy.name}"` };
      }
      if (input.mcpToolGroup && rule.deniedGroups.includes(input.mcpToolGroup)) {
        return {
          blocked: true,
          reason: `MCP tool group "${input.mcpToolGroup}" is forbidden by policy "${policy.name}"`,
        };
      }
      return { blocked: false };
    }
    case 'network_egress': {
      const rule = NetworkEgressRuleSchema.parse(policy.rulePayload);
      if (!input.egressHost) return { blocked: false };
      if (rule.deniedHosts.some((h) => matchesHostPattern(h, input.egressHost!))) {
        return { blocked: true, reason: `Egress host "${input.egressHost}" is denied by policy "${policy.name}"` };
      }
      if (rule.allowedHosts.length > 0 && !rule.allowedHosts.some((h) => matchesHostPattern(h, input.egressHost!))) {
        return {
          blocked: true,
          reason: `Egress host "${input.egressHost}" is not allowlisted by policy "${policy.name}"`,
        };
      }
      return { blocked: false };
    }
  }
}

export function createSecurityPolicyService(options: CreateSecurityPolicyServiceOptions): SecurityPolicyEvaluator {
  const clock = options.clock ?? (() => new Date());

  return {
    async proposeChange(input) {
      const parsed = ProposeSecurityPolicyInputSchema.parse(input.payload);
      parsed.scopeRefId = parsed.scopeRefId.trim();
      parsed.name = parsed.name.trim();
      if (
        !parsed.scopeRefId ||
        !parsed.name ||
        (parsed.scopeType === 'organization' && parsed.scopeRefId !== input.orgId)
      )
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请填写有效的策略名称和本组织范围');
      const normalizedRule = validateRulePayload(parsed.category, parsed.rulePayload);

      if (parsed.targetPolicyId) {
        const existing = await options.repository.findSecurityPolicyById(input.orgId, parsed.targetPolicyId);
        if (!existing) {
          throw new FasrunError(ErrorCodes.NOT_FOUND, `Target security policy "${parsed.targetPolicyId}" not found`, {
            targetPolicyId: parsed.targetPolicyId,
            problemCode: 'governance.policy_not_found',
          });
        }
        if (
          existing.status !== 'active' ||
          existing.category !== parsed.category ||
          existing.scopeType !== parsed.scopeType ||
          existing.scopeRefId !== parsed.scopeRefId
        )
          throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '修订时不能改变安全策略的类别或范围');
        const before = existing.rulePayload['maxAutonomyLevel'];
        const after = normalizedRule['maxAutonomyLevel'];
        if (before !== undefined || after !== undefined) {
          // The organization ceiling shares the baseline with content exclusions.
          // A level-only approval must not also alter which files are protected.
          const rule = ContentExclusionRuleSchema.parse(existing.rulePayload);
          if (
            !before ||
            !after ||
            existing.status !== 'active' ||
            existing.scopeType !== 'organization' ||
            existing.scopeRefId !== input.orgId ||
            parsed.scopeType !== existing.scopeType ||
            parsed.scopeRefId !== existing.scopeRefId ||
            parsed.name !== existing.name ||
            parsed.category !== existing.category ||
            (before !== after &&
              JSON.stringify({ ...rule, maxAutonomyLevel: after }) !== JSON.stringify(normalizedRule))
          ) {
            throw new FasrunError(ErrorCodes.CONFLICT, 'Invalid organization ceiling change', {
              problemCode: 'governance.invalid_ceiling_change',
            });
          }
        }
      } else if (normalizedRule['maxAutonomyLevel'] !== undefined) {
        throw new FasrunError(ErrorCodes.CONFLICT, 'An existing organization policy is required', {
          problemCode: 'governance.missing_ceiling_target',
        });
      }

      const proposal = await options.repository.createSecurityPolicyProposal({
        orgId: input.orgId,
        targetPolicyId: parsed.targetPolicyId ?? null,
        category: parsed.category,
        scopeType: parsed.scopeType,
        scopeRefId: parsed.scopeRefId,
        name: parsed.name,
        rulePayload: normalizedRule,
        proposedBy: input.proposedBy,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.proposedBy, requestId: input.requestId },
        'governance.security_policy.proposed',
        {
          proposalId: proposal.id,
          targetPolicyId: proposal.targetPolicyId,
          category: proposal.category,
          scopeType: proposal.scopeType,
          scopeRefId: proposal.scopeRefId,
          name: proposal.name,
          after: proposal.rulePayload,
        },
      );
      await options.onProposalCreated?.(proposal);
      return proposal;
    },

    async confirmProposal(input) {
      const proposal = await options.repository.findSecurityPolicyProposalById(input.orgId, input.proposalId);
      if (!proposal) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Security policy proposal "${input.proposalId}" not found`, {
          proposalId: input.proposalId,
          problemCode: 'governance.policy_proposal_not_found',
        });
      }
      if (proposal.status !== 'proposed') {
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          `Security policy proposal "${input.proposalId}" is already ${proposal.status}`,
          { proposalId: input.proposalId, status: proposal.status, problemCode: 'governance.policy_proposal_decided' },
        );
      }

      // Hard dual-control SoD: proposer CANNOT confirm their own security policy proposal (R-governance-002.S1).
      if (proposal.proposedBy === input.confirmedBy) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.confirmedBy, requestId: input.requestId },
          'governance.security_policy.sod_violation',
          {
            proposalId: proposal.id,
            proposedBy: proposal.proposedBy,
            attemptedConfirmer: input.confirmedBy,
            reason: 'Proposer cannot confirm their own security policy proposal',
          },
        );
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          'Security policy separation of duties violation: proposer cannot confirm their own proposal',
          {
            proposalId: proposal.id,
            problemCode: 'governance.policy_sod_violation',
          },
        );
      }

      const previousPolicy = proposal.targetPolicyId
        ? await options.repository.findSecurityPolicyById(input.orgId, proposal.targetPolicyId)
        : undefined;

      const confirmed = await options.repository.confirmSecurityPolicyProposal({
        orgId: input.orgId,
        proposalId: input.proposalId,
        confirmedBy: input.confirmedBy,
        reason: input.reason ?? null,
        now: clock(),
      });
      if (!confirmed) {
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          `Security policy proposal "${input.proposalId}" could not be confirmed`,
          { proposalId: input.proposalId, problemCode: 'governance.policy_proposal_decided' },
        );
      }

      await options.audit.record(
        { orgId: input.orgId, actorId: input.confirmedBy, requestId: input.requestId },
        'governance.security_policy.confirmed',
        {
          proposalId: confirmed.proposal.id,
          policyId: confirmed.policy.id,
          name: confirmed.policy.name,
          scopeType: confirmed.policy.scopeType,
          scopeRefId: confirmed.policy.scopeRefId,
          category: confirmed.policy.category,
          proposedBy: confirmed.policy.proposedBy,
          confirmedBy: confirmed.policy.confirmedBy,
          before: previousPolicy?.rulePayload ?? null,
          after: confirmed.policy.rulePayload,
        },
      );
      await options.onProposalDecided?.(confirmed.proposal);
      return confirmed;
    },

    async rejectProposal(input) {
      const proposal = await options.repository.findSecurityPolicyProposalById(input.orgId, input.proposalId);
      if (!proposal) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Security policy proposal "${input.proposalId}" not found`, {
          proposalId: input.proposalId,
          problemCode: 'governance.policy_proposal_not_found',
        });
      }
      if (proposal.status !== 'proposed') {
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          `Security policy proposal "${input.proposalId}" is already ${proposal.status}`,
          { proposalId: input.proposalId, status: proposal.status, problemCode: 'governance.policy_proposal_decided' },
        );
      }

      if (proposal.proposedBy === input.rejectedBy) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.rejectedBy, requestId: input.requestId },
          'governance.security_policy.sod_violation',
          { proposalId: proposal.id, attemptedRejecter: input.rejectedBy },
        );
        throw new FasrunError(ErrorCodes.FORBIDDEN, '提出人不能复核自己的提议', {
          problemCode: 'governance.policy_sod_violation',
        });
      }
      const rejected = await options.repository.rejectSecurityPolicyProposal({
        orgId: input.orgId,
        proposalId: input.proposalId,
        rejectedBy: input.rejectedBy,
        reason: input.reason ?? null,
        now: clock(),
      });
      if (!rejected)
        throw new FasrunError(ErrorCodes.CONFLICT, 'Proposal already decided', {
          problemCode: 'governance.policy_proposal_decided',
        });
      await options.audit.record(
        { orgId: input.orgId, actorId: input.rejectedBy, requestId: input.requestId },
        'governance.security_policy.rejected',
        {
          proposalId: proposal.id,
          proposedBy: proposal.proposedBy,
          rejectedBy: input.rejectedBy,
          reason: input.reason ?? null,
        },
      );
      await options.onProposalDecided?.(rejected);
      return rejected;
    },

    listActivePolicies(orgId) {
      return options.repository.listActiveSecurityPolicies(orgId);
    },

    listProposals(orgId) {
      return options.repository.listSecurityPolicyProposals(orgId);
    },

    async evaluateCheck(input): Promise<SecurityPolicyCheckResult> {
      const activePolicies = await options.repository.listActiveSecurityPolicies(input.orgId);
      const applicable = activePolicies.filter(
        (policy) => policy.category === input.category && policyCoversScope(policy, input),
      );

      for (const policy of applicable) {
        const verdict = evaluateSinglePolicy(policy, input);
        if (verdict.blocked) {
          await options.audit.record(
            { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
            'governance.security_policy.blocked',
            {
              policyId: policy.id,
              policyName: policy.name,
              category: policy.category,
              reason: verdict.reason,
            },
          );
          return {
            allowed: false,
            matchedPolicyId: policy.id,
            matchedPolicyName: policy.name,
            category: input.category,
            reason: verdict.reason,
          };
        }
      }

      return { allowed: true, category: input.category };
    },
  };
}
