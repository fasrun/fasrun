// @fasrun/plugin-governance-web frontend plugin manifest (C6 Budgets, C7 Audit, C8 Security Policies) (SF-8 T011, D-9).
import {
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  type FrontendPluginManifest,
} from '@fasrun/frontend-plugin-api';
import { AdminAuditPage, type AdminAuditPageProps } from './AdminAuditPage.js';
import { AdminBudgetsPage, type AdminBudgetsPageProps } from './AdminBudgetsPage.js';
import { AdminPluginsPage, pendingPluginReviews, type AdminPluginsPageProps } from './AdminPluginsPage.js';
import { AdminSecurityPoliciesPage, type AdminSecurityPoliciesPageProps } from './AdminSecurityPoliciesPage.js';

export interface CreateGovernanceWebPluginOptions {
  readonly getBudgetsProps?: () => AdminBudgetsPageProps;
  readonly getAuditProps?: () => AdminAuditPageProps;
  readonly getSecurityPoliciesProps?: () => AdminSecurityPoliciesPageProps;
  readonly getPluginsProps?: () => AdminPluginsPageProps;
}

export function createGovernanceWebPlugin(options: CreateGovernanceWebPluginOptions = {}): FrontendPluginManifest {
  return createFrontendPlugin({
    id: 'fasrun.plugin.governance',
    displayName: '治理与合规中心',
    version: '0.1.0',
    isBuiltIn: true,
    extensions: [
      createNavItemExtension({
        id: 'governance.nav.admin.plugins',
        surface: 'admin',
        group: 'main',
        label: '适配器',
        path: '/admin/plugins',
        order: 45,
        requiredPermissions: ['plugin.view'],
        badgeCount: () => {
          const requests = options.getPluginsProps?.().initialRequests;
          return requests && pendingPluginReviews(requests);
        },
      }),
      createPageExtension({
        id: 'governance.page.admin.plugins',
        surface: 'admin',
        path: '/admin/plugins',
        title: '适配器',
        requiredPermissions: ['plugin.view'],
        render: (ctx) => (
          <AdminPluginsPage
            {...(options.getPluginsProps?.() ?? {})}
            currentActorName={ctx.memberDisplayName}
            canSecurityReview={ctx.effectivePermissions.has('plugin.security_review')}
            canApprove={ctx.effectivePermissions.has('plugin.approve')}
          />
        ),
      }),
      createNavItemExtension({
        id: 'governance.nav.admin.budgets',
        surface: 'admin',
        group: 'main',
        label: '预算与成本',
        path: '/admin/budgets',
        order: 50,
        requiredPermissions: ['cost.view'],
      }),
      createPageExtension({
        id: 'governance.page.admin.budgets',
        surface: 'admin',
        path: '/admin/budgets',
        title: '预算与成本',
        requiredPermissions: ['cost.view'],
        render: (ctx) => {
          const { onOpenCostDetails, ...props } = options.getBudgetsProps?.() ?? {};
          return (
            <AdminBudgetsPage
              canManageBudgets={ctx.effectivePermissions.has('budget.manage')}
              {...props}
              {...(ctx.hasPermission('insight.usage_view')
                ? { onOpenCostDetails: onOpenCostDetails ?? (() => ctx.navigate('/insights/costs')) }
                : {})}
            />
          );
        },
      }),
      createNavItemExtension({
        id: 'governance.nav.platform.audit',
        surface: 'admin',
        group: 'platform',
        label: '平台审计日志',
        path: '/admin/platform/audit',
        order: 60,
        requiredPermissions: ['audit.view'],
      }),
      createPageExtension({
        id: 'governance.page.platform.audit',
        surface: 'admin',
        path: '/admin/platform/audit',
        title: '平台审计日志',
        requiredPermissions: ['audit.view'],
        render: (ctx) => (
          <AdminAuditPage
            {...options.getAuditProps?.()}
            platformOnly
            canViewPlatformChain={false}
            currentActorDisplay={ctx.memberDisplayName}
          />
        ),
      }),
      createNavItemExtension({
        id: 'governance.nav.admin.audit',
        surface: 'admin',
        group: 'main',
        label: '审计日志',
        path: '/admin/audit',
        order: 60,
        requiredPermissions: ['audit.view'],
      }),
      createPageExtension({
        id: 'governance.page.admin.audit',
        surface: 'admin',
        path: '/admin/audit',
        title: '审计日志',
        requiredPermissions: ['audit.view'],
        render: (ctx) => (
          <AdminAuditPage {...(options.getAuditProps?.() ?? {})} currentActorDisplay={ctx.memberDisplayName} />
        ),
      }),
      createNavItemExtension({
        id: 'governance.nav.admin.security',
        surface: 'admin',
        group: 'main',
        label: '安全策略',
        path: '/admin/security-policies',
        order: 70,
        requiredPermissions: ['policy.propose'],
      }),
      createPageExtension({
        id: 'governance.page.admin.security',
        surface: 'admin',
        path: '/admin/security-policies',
        title: '安全策略',
        requiredPermissions: ['policy.propose'],
        render: (ctx) => (
          <AdminSecurityPoliciesPage
            {...(options.getSecurityPoliciesProps?.() ?? {})}
            currentActorName={ctx.memberDisplayName}
            canPropose={ctx.effectivePermissions.has('policy.propose')}
            canConfirm={ctx.effectivePermissions.has('policy.confirm')}
          />
        ),
      }),
    ],
  });
}
