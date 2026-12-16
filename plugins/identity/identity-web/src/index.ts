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
export { createIdentityWebPlugin, type CreateIdentityWebPluginOptions } from './plugin.js';
export { formatRoleListZh, ROLE_LABELS_ZH } from './role-labels.js';
export { ScopeSwitcher, type ScopeSwitcherProps } from './ScopeSwitcher.js';
export { UserMenu, type UserMenuProps } from './UserMenu.js';
