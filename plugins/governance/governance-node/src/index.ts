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
  PluginConfigRecord,
  PluginInstallationRecord,
  PluginLifecycleTransitionInput,
  PluginReviewRequestRecord,
  ProposeSecurityPolicyInput,
  RegisterTrustedPublisherInput,
  RequestPluginGovernanceInput,
  SecurityPolicyCheckInput,
  SecurityPolicyCheckResult,
  SecurityPolicyProposalRecord,
  SecurityPolicyRecord,
  SecurityReviewPluginInput,
  TrustedPublisherRecord,
  UpsertBudgetPolicyInput,
  UpsertPluginConfigInput,
  ApprovePluginRequestInput,
} from '@fasrun/plugin-governance-common';

/** Pre-execution hierarchical budget evaluator consumed by orchestration, entry (assistant), and connect. */
export interface BudgetEvaluator {
  upsertBudgetPolicy(input: {
    readonly orgId: string;
    readonly payload: UpsertBudgetPolicyInput;
    /** Check both the existing and the requested parent before upserting a project. */
    readonly canManageProject?: (parentTeamId: string | null) => Promise<boolean>;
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

/** Third-party plugin distribution, security-review SoD, approval, lifecycle, config hierarchy, and trusted publisher governance service (SF-9 T001, D-1, R-platform-023). */
export interface PluginGovernanceService {
  seedBuiltInPlugins(orgId: string): Promise<void>;
  listCatalog(
    orgId: string,
  ): Promise<readonly (RequestPluginGovernanceInput & { description: string; installed: boolean })[]>;
  listInstallations(orgId: string): Promise<readonly PluginInstallationRecord[]>;
  listReviewRequests(orgId: string): Promise<readonly PluginReviewRequestRecord[]>;
  submitRequest(input: {
    readonly orgId: string;
    readonly payload: RequestPluginGovernanceInput;
    readonly requestedBy: string;
    readonly requestId: string;
  }): Promise<PluginReviewRequestRecord>;
  securityReviewRequest(input: {
    readonly orgId: string;
    readonly reviewRequestId: string;
    readonly payload: SecurityReviewPluginInput;
    readonly reviewerId: string;
    readonly requestId: string;
  }): Promise<PluginReviewRequestRecord>;
  approveRequest(input: {
    readonly orgId: string;
    readonly reviewRequestId: string;
    readonly payload: ApprovePluginRequestInput;
    readonly approverId: string;
    readonly requestId: string;
  }): Promise<{ readonly request: PluginReviewRequestRecord; readonly installation?: PluginInstallationRecord }>;
  transitionLifecycle(input: {
    readonly orgId: string;
    readonly installationId: string;
    readonly payload: PluginLifecycleTransitionInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<PluginInstallationRecord>;
  upsertConfig(input: {
    readonly orgId: string;
    readonly installationId: string;
    readonly payload: UpsertPluginConfigInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<PluginConfigRecord>;
  resolveEffectiveConfig(input: {
    readonly orgId: string;
    readonly installationId: string;
    readonly teamId?: string;
    readonly projectId?: string;
  }): Promise<{
    readonly effectiveValues: Readonly<Record<string, unknown>>;
    readonly records: readonly PluginConfigRecord[];
  }>;
  listTrustedPublishers(): Promise<readonly TrustedPublisherRecord[]>;
  registerTrustedPublisher(input: {
    readonly payload: RegisterTrustedPublisherInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<TrustedPublisherRecord>;
}
