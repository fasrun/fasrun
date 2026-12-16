// @fasrun/plugin-identity-web frontend plugin manifest (SF-7 T008, D-2, D-8).
import {
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  type FrontendPluginManifest,
} from '@fasrun/frontend-plugin-api';
import type { AboutFasrunResponse } from '@fasrun/plugin-identity-common';
import { AboutFasrunPage } from './AboutFasrunPage.js';
import { AdminMembersRolesPage, type AdminMembersRolesPageProps } from './AdminMembersRolesPage.js';
import { PersonalSettingsPage } from './PersonalSettingsPage.js';

export interface CreateIdentityWebPluginOptions {
  readonly getAboutData: () => AboutFasrunResponse;
  readonly getSettingsMeta?: () => {
    readonly orgName: string;
    readonly memberEmail: string;
    readonly roleSummary: string;
  };
  readonly getAdminMembersProps?: () => AdminMembersRolesPageProps;
  readonly onToggleTheme?: () => void;
  readonly onLogout?: () => void;
}

export function createIdentityWebPlugin(options: CreateIdentityWebPluginOptions): FrontendPluginManifest {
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
            roleSummary: '团队成员',
          };
          return (
            <PersonalSettingsPage
              orgName={meta.orgName}
              memberDisplayName={ctx.memberDisplayName}
              memberEmail={meta.memberEmail}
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
      createNavItemExtension({
        id: 'identity.nav.admin.members',
        surface: 'admin',
        group: 'main',
        label: '成员与角色',
        path: '/admin/members',
        order: 40,
        requiredPermissions: ['member.manage'],
      }),
      createPageExtension({
        id: 'identity.page.admin.members',
        surface: 'admin',
        path: '/admin/members',
        title: '成员与角色',
        requiredPermissions: ['member.manage'],
        render: (ctx) => (
          <AdminMembersRolesPage
            {...(options.getAdminMembersProps?.() ?? {})}
            canManageServiceAccounts={ctx.effectivePermissions.has('service_account.manage')}
          />
        ),
      }),
    ],
  });
}
