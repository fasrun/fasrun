// Cross-plugin Node interfaces for governance budget evaluation, dual-control security policies, and audit query/export (SF-8 T001, D-1, R-governance-001..003).
import type {
  AuditChainVerificationSummary,
  AuditExportInput,
  AuditExportResult,
  AuditQueryFilter,
  AuditQueryResponse,
  BudgetEvaluationResult,
  BudgetPolicyRecord,
  BudgetReleaseRecord,
  BudgetUsageSummary,
  DecideBudgetReleaseInput,
  EvaluateExecutionBudgetInput,
  ProposeSecurityPolicyInput,
  SecurityPolicyCheckInput,
  SecurityPolicyCheckResult,
  SecurityPolicyProposalRecord,
  SecurityPolicyRecord,
  UpsertBudgetPolicyInput,
} from '@fasrun/plugin-governance-common';

/** Pre-execution hierarchical budget evaluator consumed by orchestration, entry (assistant), and connect. */
export interface BudgetEvaluator {
  upsertBudgetPolicy(input: {
    readonly orgId: string;
    readonly payload: UpsertBudgetPolicyInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<BudgetPolicyRecord>;
  listBudgetUsageSummaries(orgId: string): Promise<readonly BudgetUsageSummary[]>;
  evaluateExecutionBudget(input: EvaluateExecutionBudgetInput): Promise<BudgetEvaluationResult>;
  listBudgetReleases(orgId: string, status?: BudgetReleaseRecord['status']): Promise<readonly BudgetReleaseRecord[]>;
  decideBudgetRelease(input: {
    readonly orgId: string;
    readonly releaseId: string;
    readonly payload: DecideBudgetReleaseInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<BudgetReleaseRecord>;
}

/** Dual-control security policy evaluator consumed by orchestration, entry (search/assistant/MCP), and connect. */
export interface SecurityPolicyEvaluator {
  proposeChange(input: {
    readonly orgId: string;
    readonly payload: ProposeSecurityPolicyInput;
    readonly proposedBy: string;
    readonly requestId: string;
  }): Promise<SecurityPolicyProposalRecord>;
  confirmProposal(input: {
    readonly orgId: string;
    readonly proposalId: string;
    readonly confirmedBy: string;
    readonly reason?: string;
    readonly requestId: string;
  }): Promise<{ readonly proposal: SecurityPolicyProposalRecord; readonly policy: SecurityPolicyRecord }>;
  rejectProposal(input: {
    readonly orgId: string;
    readonly proposalId: string;
    readonly rejectedBy: string;
    readonly reason?: string;
    readonly requestId: string;
  }): Promise<SecurityPolicyProposalRecord>;
  listActivePolicies(orgId: string): Promise<readonly SecurityPolicyRecord[]>;
  listProposals(orgId: string): Promise<readonly SecurityPolicyProposalRecord[]>;
  evaluateCheck(input: SecurityPolicyCheckInput): Promise<SecurityPolicyCheckResult>;
}

/** Audit query, hash-chain verification, and sanitized compliance export service. */
export interface GovernanceAuditQueryService {
  queryEvents(input: {
    readonly callerOrgId: string;
    readonly isPlatformAuditor: boolean;
    readonly filter: AuditQueryFilter;
  }): Promise<AuditQueryResponse>;
  verifyChain(input: {
    readonly callerOrgId: string;
    readonly isPlatformAuditor: boolean;
    readonly chain: 'organization' | 'platform';
    readonly targetOrgId?: string;
  }): Promise<AuditChainVerificationSummary>;
  exportEvents(input: {
    readonly callerOrgId: string;
    readonly isPlatformAuditor: boolean;
    readonly actorId: string;
    readonly actorDisplay?: string;
    readonly requestId: string;
    readonly payload: AuditExportInput;
  }): Promise<AuditExportResult>;
}
