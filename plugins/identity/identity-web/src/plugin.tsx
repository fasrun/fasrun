import { FormError, Button, ConfigSkeleton } from '@fasrun/ui';
// @fasrun/plugin-identity-web frontend plugin manifest (SF-7 T008, D-2, D-8).
import {
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  type FrontendPluginManifest,
} from '@fasrun/frontend-plugin-api';
import type { AboutFasrunResponse } from '@fasrun/plugin-identity-common';
import { OrganizationPermissions } from './OrganizationPermissions.js';
import { OrganizationCredentials } from './OrganizationCredentials.js';
import { OrganizationAccounts } from './OrganizationAccounts.js';
import { OrganizationMail } from './OrganizationMail.js';
import { OrganizationSecurity } from './OrganizationSecurity.js';
import { TeamUserGroups } from './TeamUserGroups.js';
import { ScopeInfoPage, OrganizationTimezone, type OrganizationInfoProps } from './ScopeInfoPage.js';
import { TeamPermissions } from './TeamPermissions.js';
import { TeamInfoPage, type TeamInfoProps } from './TeamInfoPage.js';
import { AboutFasrunPage } from './AboutFasrunPage.js';
import { ROLE_LABELS_ZH } from './role-labels.js';
import { AdminMembersRolesPage, type AdminMembersRolesPageProps } from './AdminMembersRolesPage.js';
import { PersonalSettingsPage } from './PersonalSettingsPage.js';
import { PlatformBackupsPage, type PlatformBackupsPageProps } from './PlatformBackupsPage.js';
import { PlatformOrganizationsPage, type PlatformOrganizationsPageProps } from './PlatformOrganizationsPage.js';
import { PlatformReleasesPage, type PlatformReleasesPageProps } from './PlatformReleasesPage.js';
import { PlatformSettingsPage, type PlatformSettingsPageProps } from './PlatformSettingsPage.js';

export interface CreateIdentityWebPluginOptions {
  readonly getAboutData: () => AboutFasrunResponse;
  readonly getSettingsMeta?: () => {
    readonly orgName: string;
    readonly memberEmail: string;
    readonly provider?: 'feishu' | 'slack' | 'local_admin';
    readonly roleSummary: string;
  };
  readonly teamLead?: boolean;
  readonly externalRolePage?: boolean;
  readonly organizationInfo?: OrganizationInfoProps;
  readonly teamInfo?: TeamInfoProps;
  readonly getAdminMembersProps?: () => AdminMembersRolesPageProps;
  readonly getPlatformOrgsProps?: () => PlatformOrganizationsPageProps;
  readonly getPlatformSettingsProps?: () => PlatformSettingsPageProps;
  readonly getPlatformReleasesProps?: () => PlatformReleasesPageProps;
  readonly getPlatformBackupsProps?: () => PlatformBackupsPageProps;
  readonly onToggleTheme?: () => void;
  readonly onLogout?: () => void;
}

export function createIdentityWebPlugin(options: CreateIdentityWebPluginOptions): FrontendPluginManifest {
  const { teamInfo, organizationInfo } = options;
  return createFrontendPlugin({
    id: 'fasrun.plugin.identity',
    displayName: '身份与范围管理',
    version: '0.1.0',
    isBuiltIn: true,
    extensions: [
      createNavItemExtension({
        id: 'identity.nav.about',
        surface: 'workbench',
        group: 'footer',
        label: '关于 Fasrun',
        path: '/about',
        order: 90,
        requiredPermissions: [],
      }),
      createPageExtension({
        id: 'identity.page.settings',
        surface: 'workbench',
        path: '/settings',
        title: '个人设置',
        requiredPermissions: [],
        render: (ctx) => {
          const meta = options.getSettingsMeta?.() ?? {
            orgName: '星河科技',
            memberEmail: 'member@xinghe.tech',
            roleSummary: ROLE_LABELS_ZH.member,
          };
          return (
            <PersonalSettingsPage
              orgName={meta.orgName}
              memberDisplayName={ctx.memberDisplayName}
              memberEmail={meta.memberEmail}
              {...(meta.provider ? { provider: meta.provider } : {})}
              roleSummary={meta.roleSummary}
              effectivePermissions={ctx.effectivePermissions}
              theme={ctx.theme}
              onToggleTheme={() => options.onToggleTheme?.()}
              onLogout={() => options.onLogout?.()}
            />
          );
        },
      }),
      createPageExtension({
        id: 'identity.page.about',
        surface: 'workbench',
        path: '/about',
        title: '关于 Fasrun',
        requiredPermissions: [],
        render: () => <AboutFasrunPage about={options.getAboutData()} />,
      }),
      ...(organizationInfo
        ? (
            [
              ['organization', '组织信息', null],
              ['roles', '组织权限', null],
              ['timezone', '时区', null],
              ['teams', '团队管理', 'teams'],
              ['credentials', 'API 凭据', null],
              ['accounts', '账号集成', null],
              ['member-security', '成员安全设置', null],
              ['watermark', '安全水印', null],
              ['mail', '邮件设置', null],
              ['sms', '短信设置', null],
            ] as const
          ).flatMap(([page, label, view], order) => {
            if (page === 'roles' && options.externalRolePage) return [];
            const path = '/admin/' + page;
            return [
              createNavItemExtension({
                id: 'identity.nav.admin.' + page,
                surface: 'admin',
                group: 'main',
                path,
                label,
                order: 30 + order,
                requiredPermissions: [page === 'credentials' ? 'service_account.manage' : 'member.manage'],
              }),
              createPageExtension({
                id: 'identity.page.admin.' + page,
                surface: 'admin',
                path,
                title: label,
                requiredPermissions: [page === 'credentials' ? 'service_account.manage' : 'member.manage'],
                render: (ctx) =>
                  page === 'accounts' ? (
                    <OrganizationAccounts {...organizationInfo} />
                  ) : view ? (
                    <AdminMembersRolesPage
                      {...options.getAdminMembersProps?.()}
                      orgId={organizationInfo.orgId}
                      initialView={view}
                      canAdmin={ctx.effectivePermissions.has('member.manage')}
                      canManageServiceAccounts={ctx.effectivePermissions.has('service_account.manage')}
                    />
                  ) : page === 'roles' ? (
                    <OrganizationPermissions {...organizationInfo} />
                  ) : page === 'credentials' ? (
                    <OrganizationCredentials key={organizationInfo.orgId} {...organizationInfo} />
                  ) : page === 'mail' ? (
                    <OrganizationMail key={organizationInfo.orgId} {...organizationInfo} />
                  ) : page === 'watermark' || page === 'member-security' || page === 'sms' ? (
                    <OrganizationSecurity key={organizationInfo.orgId + page} {...organizationInfo} page={page} />
                  ) : page === 'timezone' ? (
                    <OrganizationTimezone {...organizationInfo} />
                  ) : (
                    <ScopeInfoPage {...organizationInfo} />
                  ),
              }),
            ];
          })
        : []),
      ...(teamInfo
        ? [
            createNavItemExtension({
              id: 'identity.nav.admin.team-info',
              surface: 'admin',
              group: 'main',
              label: '团队信息',
              path: '/admin/info',
              order: 39,
              requiredPermissions: [options.teamLead ? 'work.view' : 'member.manage'],
            }),
            createPageExtension({
              id: 'identity.page.admin.team-info',
              surface: 'admin',
              path: '/admin/info',
              title: '团队信息',
              requiredPermissions: [options.teamLead ? 'work.view' : 'member.manage'],
              render: () => <TeamInfoPage key={JSON.stringify([teamInfo.orgId, teamInfo.teamId])} {...teamInfo} />,
            }),
            createNavItemExtension({
              id: 'identity.nav.admin.team-permissions',
              surface: 'admin',
              group: 'main',
              label: '团队权限',
              path: '/admin/permissions',
              order: 40,
              requiredPermissions: [options.teamLead ? 'work.view' : 'member.manage'],
            }),
            createPageExtension({
              id: 'identity.page.admin.team-permissions',
              surface: 'admin',
              path: '/admin/permissions',
              title: '团队权限',
              requiredPermissions: [options.teamLead ? 'work.view' : 'member.manage'],
              render: () => {
                const memberProps = options.getAdminMembersProps?.();
                const api = memberProps?.liveDirectory;
                if (api === null || (teamInfo.api && !api))
                  return memberProps?.directoryFailed ? (
                    <FormError as="div">
                      团队权限加载失败。<Button onClick={memberProps.retryDirectory}>重试</Button>
                    </FormError>
                  ) : (
                    <ConfigSkeleton />
                  );
                if (api && (api.data.teamId !== teamInfo.teamId || (teamInfo.orgId && api.orgId !== teamInfo.orgId)))
                  return <FormError as="p">成员目录与当前团队不一致，请刷新</FormError>;
                const team = { id: teamInfo.teamId, name: teamInfo.teamName };
                return (
                  <TeamPermissions
                    key={JSON.stringify([teamInfo.orgId, team.id])}
                    team={team}
                    {...(api ? { api } : {})}
                    members={api?.data.members ?? []}
                  />
                );
              },
            }),
            createNavItemExtension({
              id: 'identity.nav.admin.user-groups',
              surface: 'admin',
              group: 'main',
              path: '/admin/user-groups',
              label: '用户组',
              order: 41,
              requiredPermissions: [options.teamLead ? 'work.view' : 'member.manage'],
            }),
            createPageExtension({
              id: 'identity.page.admin.user-groups',
              surface: 'admin',
              path: '/admin/user-groups',
              title: '用户组',
              requiredPermissions: [options.teamLead ? 'work.view' : 'member.manage'],
              render: () => <TeamUserGroups key={JSON.stringify([teamInfo.orgId, teamInfo.teamId])} {...teamInfo} />,
            }),
          ]
        : []),
      createNavItemExtension({
        id: 'identity.nav.admin.members',
        surface: 'admin',
        group: 'main',
        label: '成员与角色',
        path: '/admin/members',
        order: 40,
        requiredPermissions: [options.teamLead ? 'work.view' : 'member.manage'],
      }),
      createPageExtension({
        id: 'identity.page.admin.members',
        surface: 'admin',
        path: '/admin/members',
        title: '成员与角色',
        requiredPermissions: [options.teamLead ? 'work.view' : 'member.manage'],
        render: (ctx) => (
          <AdminMembersRolesPage
            organizationDirectory={!!organizationInfo}
            {...(options.getAdminMembersProps?.() ?? {})}
            canAdmin={ctx.effectivePermissions.has('member.manage')}
            canManageServiceAccounts={ctx.effectivePermissions.has('service_account.manage')}
          />
        ),
      }),
      createNavItemExtension({
        id: 'identity.nav.platform.orgs',
        surface: 'admin',
        group: 'platform',
        label: '组织与开通',
        path: '/admin/platform/orgs',
        order: 10,
        requiredPermissions: ['org.provision'],
      }),
      createPageExtension({
        id: 'identity.page.platform.orgs',
        surface: 'admin',
        path: '/admin/platform/orgs',
        title: '组织与开通',
        requiredPermissions: ['org.provision'],
        render: () => <PlatformOrganizationsPage {...(options.getPlatformOrgsProps?.() ?? {})} />,
      }),
      createNavItemExtension({
        id: 'identity.nav.platform.settings',
        surface: 'admin',
        group: 'platform',
        label: '平台基础设置',
        path: '/admin/platform/settings',
        order: 20,
        requiredPermissions: ['platform.upgrade'],
      }),
      createPageExtension({
        id: 'identity.page.platform.settings',
        surface: 'admin',
        path: '/admin/platform/settings',
        title: '平台基础设置',
        requiredPermissions: ['platform.upgrade'],
        render: () => <PlatformSettingsPage {...(options.getPlatformSettingsProps?.() ?? {})} />,
      }),
      createNavItemExtension({
        id: 'identity.nav.platform.releases',
        surface: 'admin',
        group: 'platform',
        label: '版本与升级放行',
        path: '/admin/platform/releases',
        order: 40,
        requiredPermissions: ['platform.upgrade'],
      }),
      createPageExtension({
        id: 'identity.page.platform.releases',
        surface: 'admin',
        path: '/admin/platform/releases',
        title: '版本与升级放行',
        requiredPermissions: ['platform.upgrade'],
        render: () => <PlatformReleasesPage {...(options.getPlatformReleasesProps?.() ?? {})} />,
      }),
      createNavItemExtension({
        id: 'identity.nav.platform.backups',
        surface: 'admin',
        group: 'platform',
        label: '备份与恢复演练',
        path: '/admin/platform/backups',
        order: 50,
        requiredPermissions: ['platform.backup_view'],
      }),
      createPageExtension({
        id: 'identity.page.platform.backups',
        surface: 'admin',
        path: '/admin/platform/backups',
        title: '备份与恢复演练',
        requiredPermissions: ['platform.backup_view'],
        render: () => <PlatformBackupsPage {...(options.getPlatformBackupsProps?.() ?? {})} />,
      }),
    ],
  });
}
