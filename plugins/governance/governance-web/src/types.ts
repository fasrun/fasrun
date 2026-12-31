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
  readonly scopeRefId?: string;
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
  readonly businessCodes?: readonly string[];
  readonly chain: 'organization' | 'platform';
  readonly summaryText: string;
}

interface PolicyDetails {
  readonly scopeRefId?: string;
  readonly rulePayload?: Readonly<Record<string, unknown>>;
  readonly proposedByName?: string;
  readonly confirmedByName?: string | null;
  readonly targetPolicyId?: string | null;
}
export interface SecurityPolicyView extends PolicyDetails {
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

export interface SecurityPolicyProposalView extends PolicyDetails {
  readonly proposalCode?: string;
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

// --- C5 Plugin Management View Contracts (SF-9 T009, D-1, D-8, R-platform-023, R-entry-010) ---

export type PluginRuntimeModeView = 'in_process' | 'wasm_sandbox' | 'container';
export type PluginLifecycleStateView = 'installed' | 'enabled' | 'started' | 'stopped' | 'disabled';
export type PluginSourceKindView = 'npm' | 'oci' | 'offline_bundle';

export interface PluginConfigFieldSchemaView {
  readonly key: string;
  readonly label: string;
  readonly type: 'string' | 'number' | 'boolean' | 'secret';
  readonly required?: boolean;
  readonly description: string;
  readonly defaultValue: string | number | boolean;
}

export interface InstalledPluginView {
  readonly id: string;
  readonly pluginId: string;
  readonly displayName: string;
  readonly version: string;
  readonly previousVersion: string | null;
  readonly publisher: string;
  readonly trustedPublisher: boolean;
  readonly runtimeMode: PluginRuntimeModeView;
  readonly lifecycleState: PluginLifecycleStateView;
  readonly capabilities: readonly string[];
  readonly outboundDomains: readonly string[];
  readonly customPermissions: readonly string[];
  readonly permissionGrants: readonly { readonly roleCode: string; readonly permission: string }[];
  readonly upgradeStatus: 'stable' | 'upgraded' | 'rolled_back';
  readonly deprecationNotice?: {
    readonly contractVersion: string;
    readonly sunsetFasrunVersion: string;
    readonly message: string;
  };
  readonly configSchema: readonly PluginConfigFieldSchemaView[];
  readonly configValuesByScope: Readonly<
    Record<'organization' | 'team' | 'project', Readonly<Record<string, string | number | boolean>>>
  >;
}

export interface PluginReviewRequestView {
  readonly reviewCode?: string;
  readonly id: string;
  readonly pluginId: string;
  readonly displayName: string;
  readonly targetVersion: string;
  readonly currentVersion: string | null;
  readonly action: 'install' | 'upgrade';
  readonly sourceKind: PluginSourceKindView;
  readonly sourceRef: string;
  readonly contentSha256: string;
  readonly runtimeMode: PluginRuntimeModeView;
  readonly requestedBy: string;
  readonly requestedAt: string;
  readonly hasNewPermissions: boolean;
  readonly addedPermissions: readonly string[];
  readonly existingPermissions: readonly string[];
  readonly contractTestReport: {
    readonly passed: boolean;
    readonly passedCount: number;
    readonly totalCount: number;
  };
  readonly status: 'pending_security_review' | 'security_reviewed' | 'approved' | 'rejected';
  readonly securityReviewer: string | null;
  readonly approvedBy: string | null;
}
