import { VariableLibrary } from '@fasrun/plugin-connect-web';
import { ConfigBundlePanel } from '@fasrun/plugin-governance-web';
import { DeliveryFailures, NotificationRoutingPanel } from '@fasrun/plugin-identity-web';
import { WorkflowStudio } from '@fasrun/plugin-workflow-react';
import { type workflowStudioApi, adminApi, type memberApi } from './api/portal-api.js';
import { AssistantPersonaSettings } from './AssistantPersonaSettings.js';

import { RolePermissions, OrganizationPermissions } from '@fasrun/plugin-identity-web';
import { permissionDescription } from './shell/RolePermissions.js';
import type { configWindow } from './config-window.js';
import type { useAdminBindings } from './TenantPage.js';
import type { PortalAuthSession } from '../auth.js';
import { SafeFilterBar } from '@fasrun/frontend-app';
import { createFrontendPlugin, createNavItemExtension, createPageExtension } from '@fasrun/frontend-plugin-api';
import { useEffect } from 'react';
import { PageHeader, UiSpecimenPage, type UiSpecimenPageProps } from '@fasrun/ui';
import { createGovernanceWebPlugin } from '@fasrun/plugin-governance-web';
import { createConnectWebPlugin } from '@fasrun/plugin-connect-web';
function SpecimenRoute(props: UiSpecimenPageProps) {
  useEffect(() => {
    void import('@fasrun/ui/specimen.css');
  }, []);
  return <UiSpecimenPage {...props} />;
}
interface ConfigOptions {
  center: ReturnType<typeof configWindow>;
  teamAdmin: boolean;
  platformAdmin: boolean;
  live: boolean;
  allowEventRetry: boolean;
  allowSharedViews: boolean;
  adminRef: { current: ReturnType<typeof useAdminBindings> };
  settingsApi: ReturnType<typeof adminApi>;
  configApi: ReturnType<typeof adminApi>;
  studio: ReturnType<typeof workflowStudioApi> | undefined;
  directoryApi: (ReturnType<typeof memberApi> & { refreshScopes: () => Promise<void> }) | undefined;
  authSession: PortalAuthSession | undefined;
  pageSession: PortalAuthSession | undefined;
  markDirty: (dirty: boolean) => void;
  navigate: (path: string) => void;
  notify: (message: string, tone?: 'success' | 'error') => void;
}
export function configCenterPages({
  center,
  teamAdmin,
  platformAdmin,
  live,
  allowEventRetry,
  allowSharedViews,
  adminRef,
  settingsApi,
  configApi,
  studio,
  directoryApi,
  authSession,
  pageSession,
  markDirty,
  navigate,
  notify,
}: ConfigOptions) {
  const workbenchTeams = center.session?.scopes.workbenchScopes.find((o) => o.orgId === center.orgId)?.teams;
  const team = teamAdmin ? center.team?.teamId : undefined;
  // Saved views fall back to the request scope when teamId is omitted.
  const canReadTeamViews = (id: string) =>
    center.roles.includes('org_admin') || workbenchTeams?.some((t) => t.teamId === id);
  const viewRequest =
    team && !canReadTeamViews(team) && center.session
      ? adminApi({ ...center.session, teamId: null }).operations
      : configApi.operations;
  const independent = [
    ...(live && !team && pageSession
      ? [
          [
            'roles',
            '组织权限',
            'roles.view',
            <RolePermissions
              api={settingsApi}
              describe={(key) => permissionDescription(key, 'zh-CN')}
              assignments={
                directoryApi && (
                  <OrganizationPermissions
                    api={directoryApi}
                    orgName={pageSession.orgName}
                    orgId={pageSession.orgId}
                    actorId={pageSession.user.memberId}
                  />
                )
              }
            />,
          ] as const,
        ]
      : []),
    [
      'workflows',
      team ? '团队工作流中心' : '工作流中心',
      'automation.manage',
      studio && <WorkflowStudio onDirtyChange={markDirty} api={studio} teams={center.teams} teamId={team} />,
    ],
    [
      'variables',
      team ? '团队变量覆写' : '变量与密钥库',
      'variables.view',
      <VariableLibrary api={settingsApi} {...(team ? { team } : {})} />,
    ],
    [
      'ai-employees',
      team ? '团队 AI 助手知识绑定' : 'AI 专职助手',
      'personas.view',
      <AssistantPersonaSettings teams={center.teams} scope={team ?? 'organization'} api={settingsApi} />,
    ],
    ['config-migration', '配置迁移包', 'migration.view', <ConfigBundlePanel api={settingsApi} />],
    [
      'notifications',
      team ? '团队通知值班路由' : '通知路由与外发日志',
      'routing.view',
      directoryApi && (
        <>
          <NotificationRoutingPanel api={directoryApi} {...(team ? { team } : {})} />
          {!team &&
            (['email', 'feishu'] as const).map((channel) => (
              <section key={channel}>
                <h3>{channel === 'email' ? '邮件' : '飞书'}</h3>
                <DeliveryFailures api={directoryApi} channel={channel} />
              </section>
            ))}
        </>
      ),
    ],
  ] as const;
  const portalCorePlugin = createFrontendPlugin({
    id: 'fasrun.portal.core',
    displayName: 'Fasrun 帆驭门户内置扩展',
    version: '0.1.0',
    isBuiltIn: true,
    extensions: [
      ...independent.flatMap(([slug, title, permission, content]) => {
        const base = { surface: 'admin' as const, path: '/admin/' + slug, requiredPermissions: [permission] };
        return [
          createNavItemExtension({ ...base, id: 'portal.nav.' + slug, group: 'main', label: title, order: 58 }),
          createPageExtension({
            ...base,
            id: 'portal.page.' + slug,
            title,
            render: () => (
              <section
                key={[center.orgId, team, slug].join('/')}
                data-testid={'page-admin-' + slug}
                className="org-settings fr-panel-stack"
              >
                {(!live || (slug !== 'roles' && slug !== 'variables' && slug !== 'config-migration')) && (
                  <PageHeader level={2} title={title} />
                )}
                {live ? content : <p>请登录后管理此配置。</p>}
              </section>
            ),
          }),
        ];
      }),
      createNavItemExtension({
        id: 'portal.nav.specimen',
        surface: 'workbench',
        group: 'footer',
        label: '组件样张',
        path: '/specimen',
        order: 95,
        requiredPermissions: [],
      }),
      createPageExtension({
        id: 'portal.page.specimen',
        surface: 'workbench',
        path: '/specimen',
        title: '组件样张',
        requiredPermissions: [],
        render: (ctx) => <SpecimenRoute embedded initialTheme={ctx.theme} />,
      }),
    ],
  });

  const auditRequests =
    live && pageSession
      ? {
          verifyOrganizationAudit: configApi.verifyOrganizationAudit.bind(null, pageSession.orgId),
          queryOrganizationAudit: configApi.queryOrganizationAudit.bind(null, pageSession.orgId),
          downloadOrganizationAudit: configApi.downloadOrganizationAudit.bind(null, pageSession.orgId),
        }
      : {};
  const governancePlugin = createGovernanceWebPlugin({
    ...(pageSession
      ? {
          getAuditProps: () => ({
            notify,
            ...(live && !platformAdmin
              ? {
                  ...(team
                    ? { lockedTeam: team }
                    : {
                        eventRequest: configApi.operations,
                        canRetryEvents: allowEventRetry,
                      }),
                  renderViews: (selected, apply) => {
                    const target = team || selected;
                    const viewTeam = target && canReadTeamViews(target) ? target : undefined;
                    return (
                      <SafeFilterBar
                        target="audit"
                        teamId={viewTeam}
                        lockedTeam={!!team}
                        canShare={!!viewTeam && allowSharedViews}
                        request={viewRequest}
                        onApply={(ast) => apply(ast ? JSON.stringify(ast) : '')}
                      />
                    );
                  },
                }
              : {}),
            ...auditRequests,
            orgId: pageSession.orgId,
            teams: pageSession.scopes.adminScopes.find((o) => o.orgId === pageSession.orgId)?.teams ?? [],
            onNavigate: navigate,
            canNavigate: (path) => {
              const grants = adminRef.current.data?.permissions;
              if (!grants) return false;
              if (path.startsWith('/works?'))
                return (
                  authSession?.orgId === pageSession.orgId &&
                  grants.has('work.view') &&
                  (!path.includes('tab=traces') || grants.has('observe.view')) &&
                  pageSession.scopes.workbenchScopes.some((o) => o.orgId === pageSession.orgId)
                );
              if (path === '/admin/plugins') return grants.has('plugin.view');
              if (path === '/admin/security-policies')
                return grants.has('policy.propose') || grants.has('policy.confirm');
              return path === '/admin/budgets' && grants.has('cost.view');
            },
            orgName: pageSession.orgName,
            canViewPlatformChain: false,
          }),
          getBudgetsProps: () => ({
            ...adminRef.current.data?.admin.budgetContext,
            onCreatePolicy: async ({ monthlyLimitUsd, ...policy }) => {
              await configApi.saveBudget({
                ...policy,
                currency: 'USD',
                monthlyLimit: monthlyLimitUsd,
                hardThresholdPct: 100,
              });
              adminRef.current.refresh();
              notify('预算策略已创建', 'success');
            },
            team: !!pageSession.teamId,
            canManageBudgets: adminRef.current.data?.permissions.has('budget.manage') ?? false,
            onUpdatePolicy: async (id, changes) => {
              const policy = adminRef.current.data?.admin.budgets?.find((p) => p.id === id);
              if (!policy) throw new Error('预算策略已变更，请刷新重试。');
              const { scopeType, scopeRefId, parentPolicyId, currency, hardThresholdPct, downgradeModelProfile } =
                policy;
              await configApi.saveBudget({
                scopeType,
                scopeRefId,
                parentPolicyId,
                currency,
                hardThresholdPct,
                downgradeModelProfile,
                monthlyLimit: changes.monthlyLimitUsd,
                mode: changes.mode,
                warnThresholdPct: changes.warnThresholdPct,
              });
              adminRef.current.refresh();
              notify('预算策略已保存', 'success');
            },
            policies: adminRef.current.data?.admin.budgets ?? [],
          }),
          getSecurityPoliciesProps: () => ({
            orgId: pageSession.orgId,
            orgName: pageSession.orgName,
            policies: adminRef.current.data?.securityPolicies ?? [],
            proposals: adminRef.current.data?.securityProposals ?? [],
            team: teamAdmin,
            currentActorName: pageSession.user.name,
            canPropose: !teamAdmin && !!adminRef.current.data?.permissions.has('policy.propose'),
            teams: adminRef.current.data?.securityTeams ?? [],
            onProposePolicy: async (payload) => {
              await configApi.proposeSecurityPolicy(payload);
              adminRef.current.refresh();
              notify('已提交安全策略提议，等待另一位安全管理员在收件箱确认', 'success');
            },
            onProposeLevel: async (level) => {
              const baseline = adminRef.current.data?.baseline;
              if (!baseline) throw Error('未找到组织自主等级上限');
              await configApi.proposeLevel(baseline, level);
              adminRef.current.refresh();
              notify('已提交上限变更提案，等待另一位安全管理员在收件箱确认', 'success');
            },
          }),
        }
      : { getSecurityPoliciesProps: () => ({ team: teamAdmin }), getAuditProps: () => ({ notify }) }),
    getPluginsProps: () => ({ ...adminRef.current.data?.admin.plugins, live: !!pageSession, notify }),
  });
  const connectPlugin = createConnectWebPlugin(
    pageSession
      ? {
          getIntegrationsProps: () => ({
            ...(adminRef.current.integration ?? { integrations: [] }),
            webhookRequest: configApi.operations,
            webhookScope: pageSession.orgId,
          }),
          getAccessProps: () => adminRef.current.access ?? { mcpClients: [] },
        }
      : {},
  );

  return { governancePlugin, connectPlugin, portalCorePlugin };
}
