// @fasrun/plugin-governance-web: C6 Budgets & Costs, C7 Audit Logs, C8 Security Policies (SF-8 T011, D-9).
export { AdminAuditPage, type AdminAuditPageProps } from './AdminAuditPage.js';
export { AdminBudgetsPage, type AdminBudgetsPageProps } from './AdminBudgetsPage.js';
export { AdminSecurityPoliciesPage, type AdminSecurityPoliciesPageProps } from './AdminSecurityPoliciesPage.js';
export { createGovernanceWebPlugin, type CreateGovernanceWebPluginOptions } from './plugin.js';
export type {
  BudgetPolicyView,
  GovernanceAuditEventView,
  SecurityPolicyProposalView,
  SecurityPolicyView,
} from './types.js';
export {
  XINGHE_AUDIT_EVENTS,
  XINGHE_BUDGET_POLICIES,
  XINGHE_SECURITY_POLICIES,
  XINGHE_SECURITY_PROPOSALS,
} from './xinghe-governance-data.js';
