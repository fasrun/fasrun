// @fasrun/plugin-identity-web: Scope Switcher, User Menu, B19 Settings, B20 About Fasrun & C4 Admin Members/Roles (SF-8 T011, D-9).
export { AboutFasrunPage, type AboutFasrunPageProps } from './AboutFasrunPage.js';
export {
  AdminMembersRolesPage,
  XINGHE_DIRECTORY_SYNC_RUNS,
  XINGHE_ORG_MEMBERS,
  XINGHE_PENDING_EXTERNAL_LINKS,
  XINGHE_SERVICE_ACCOUNTS,
  type AdminMembersRolesPageProps,
  type DirectorySyncRunView,
  type OrgMemberView,
  type PendingExternalLinkView,
  type ServiceAccountView,
} from './AdminMembersRolesPage.js';
export {
  PersonalSettingsPage,
  type AuthorizedClientView,
  type PersonalPatView,
  type PersonalSettingsPageProps,
} from './PersonalSettingsPage.js';
export { PlatformBackupsPage, type PlatformBackupsPageProps } from './PlatformBackupsPage.js';
export { PlatformOrganizationsPage, type PlatformOrganizationsPageProps } from './PlatformOrganizationsPage.js';
export { PlatformReleasesPage, type PlatformReleasesPageProps } from './PlatformReleasesPage.js';
export { PlatformSettingsPage, type PlatformSettingsPageProps } from './PlatformSettingsPage.js';
export { createIdentityWebPlugin, type CreateIdentityWebPluginOptions } from './plugin.js';
export {
  formatRoleListZh,
  ROLE_LABELS_ZH,
  roleLabelZh,
  BASE_ROLES,
  APPROVAL_ROLES,
  GOVERNANCE_ROLES,
  RESOURCE_ROLES,
} from './role-labels.js';
export { ScopeSwitcher, type ScopeSwitcherProps } from './ScopeSwitcher.js';
export { UserMenu, type UserMenuProps } from './UserMenu.js';
export {
  XINGHE_PLATFORM_BACKUP_REPORT,
  XINGHE_PLATFORM_ORGANIZATIONS,
  XINGHE_PLATFORM_RELEASES,
  XINGHE_PLATFORM_SETTINGS,
} from './xinghe-platform-data.js';

export type { MemberApi, DirectoryData } from './MemberManagement.js';
export { InviteAcceptPage } from './InviteAcceptPage.js';

export { TimezoneSelect } from './TimezoneSelect.js';
export * from './NotificationRoutingPanel.js';
export { DeliveryFailures } from './OrganizationAccounts.js';
export * from './RolePermissions.js';
export { OrganizationPermissions } from './OrganizationPermissions.js';
