import { roleLabelZh, type BuiltInRoleCode } from '@fasrun/plugin-identity-common';

export { ROLE_LABELS_ZH, roleLabelZh } from '@fasrun/plugin-identity-common';

export const BASE_ROLES = ['team_lead', 'member', 'viewer'] as const satisfies readonly BuiltInRoleCode[];
export const APPROVAL_ROLES = [
  'requirement_reviewer',
  'design_reviewer',
  'merge_approver',
] as const satisfies readonly BuiltInRoleCode[];
export const GOVERNANCE_ROLES = [
  'org_admin',
  'security_admin',
  'org_auditor',
  'budget_admin',
  'env_template_admin',
  'operator',
] as const satisfies readonly BuiltInRoleCode[];
export const RESOURCE_ROLES: readonly BuiltInRoleCode[] = ['machine_owner'];

export function formatRoleListZh(roles: readonly BuiltInRoleCode[]): string {
  if (roles.length === 0) return '未分配角色';
  return roles.map(roleLabelZh).join(' · ');
}

export function memberName(person: { name: string }) {
  const name = person.name.trim();
  return !name || name === '未设置姓名' || name === '—' || /^\*+$/.test(name) ? '待完善姓名' : name;
}
