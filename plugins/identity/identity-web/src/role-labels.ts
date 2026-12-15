// Canonical Chinese labels for all 14 Fasrun built-in roles (1.2 角色与权限, 1.6 Figma prototype).
import type { BuiltInRoleCode } from '@fasrun/plugin-identity-common';

export const ROLE_LABELS_ZH: Readonly<Record<BuiltInRoleCode, string>> = {
  platform_admin: '平台管理员',
  platform_auditor: '平台审计员',
  org_admin: '组织管理员',
  budget_admin: '预算管理员',
  security_admin: '安全管理员',
  env_template_admin: '环境模板管理员',
  operator: '运维',
  team_lead: '团队负责人',
  member: '成员',
  viewer: '观察者',
  requirement_reviewer: '需求评审人',
  design_reviewer: '设计评审人',
  merge_approver: '合并审批人',
  machine_owner: '机器主人',
};

export function formatRoleListZh(roles: readonly BuiltInRoleCode[]): string {
  if (roles.length === 0) return '成员';
  return roles.map((r) => ROLE_LABELS_ZH[r] ?? r).join(' · ');
}
