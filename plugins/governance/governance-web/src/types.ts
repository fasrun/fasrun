// Shared UI view types for @fasrun/plugin-governance-web (C6 Budgets, C7 Audit, C8 Security Policies) (SF-8 T011, D-9).
import type {
  AuditEventView,
  BudgetMode,
  BudgetScopeType,
  SecurityPolicyCategory,
  SecurityPolicyProposalStatus,
  SecurityPolicyScopeType,
  SecurityPolicyStatus,
} from '@fasrun/plugin-governance-common';

export interface BudgetPolicyView {
  readonly id: string;
  readonly orgId: string;
  readonly scopeType: BudgetScopeType;
  readonly scopeLabel: string;
  readonly parentPolicyId: string | null;
  readonly monthlyLimitUsd: number;
  readonly teamApiSpendUsd: number;
  readonly teamApiCallCount: number;
  /** Personal subscription usage is tracked strictly as call count + tokens — NEVER displayed as money! */
  readonly personalSubscriptionCallCount: number;
  readonly personalSubscriptionTokens: number;
  readonly mode: BudgetMode;
  readonly warnThresholdPct: number;
  readonly hardThresholdPct: number;
  readonly downgradeModelProfile: string | null;
}

export interface GovernanceAuditEventView extends AuditEventView {
  readonly chain: 'organization' | 'platform';
  readonly summaryText: string;
}

export interface SecurityPolicyView {
  readonly id: string;
  readonly orgId: string;
  readonly category: SecurityPolicyCategory;
  readonly scopeType: SecurityPolicyScopeType;
  readonly scopeLabel: string;
  readonly name: string;
  readonly ruleSummary: string;
  readonly status: SecurityPolicyStatus;
  readonly proposedBy: string;
  readonly confirmedBy: string;
  readonly confirmedAt: string;
  readonly version: number;
}

export interface SecurityPolicyProposalView {
  readonly id: string;
  readonly orgId: string;
  readonly category: SecurityPolicyCategory;
  readonly scopeType: SecurityPolicyScopeType;
  readonly scopeLabel: string;
  readonly name: string;
  readonly ruleSummary: string;
  readonly status: SecurityPolicyProposalStatus;
  readonly proposedBy: string;
  readonly proposedAt: string;
  readonly confirmedBy: string | null;
  readonly decisionReason: string | null;
}
