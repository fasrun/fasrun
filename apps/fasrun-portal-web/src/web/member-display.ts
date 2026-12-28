import { ROLE_LABELS_ZH } from '@fasrun/plugin-identity-web';
import type { PortalAuthSession } from '../auth.js';

// Bootstrap accounts may be provisioned with the role label as their initial name.
const roleNames = new Set([
  ...Object.keys(ROLE_LABELS_ZH),
  ...Object.values(ROLE_LABELS_ZH),
  '应急管理员',
  '研发负责人',
  '研发成员',
  '成员',
  '观察者',
  '环境模板管理员',
  '机器主人',
  '运维',
]);
export function personName(value?: string | null) {
  const name = value?.trim();
  return name && !roleNames.has(name.toLowerCase()) ? name : undefined;
}

export function currentUserName(user: PortalAuthSession['user'], profileName?: string) {
  const account = user.email?.match(/^([^@]+)@[^@]+$/)?.[1];
  return personName(profileName) ?? personName(user.name) ?? personName(account) ?? '我';
}
