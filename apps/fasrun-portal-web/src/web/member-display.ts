import { personName } from '@fasrun/plugin-identity-common';
import type { PortalAuthSession } from '../auth.js';

export { personName };

export function currentUserName(user: PortalAuthSession['user'], profileName?: string) {
  const account = user.email?.match(/^([^@]+)@[^@]+$/)?.[1];
  return personName(profileName) ?? personName(user.name) ?? personName(account) ?? '我';
}
