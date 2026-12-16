// @fasrun/plugin-identity-web: Scope Switcher, User Menu, and B20 About Fasrun frontend plugin (SF-7 T008, D-2, D-8).
export { AboutFasrunPage, type AboutFasrunPageProps } from './AboutFasrunPage.js';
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
