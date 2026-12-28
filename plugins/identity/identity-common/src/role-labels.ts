// Canonical Chinese labels for all 14 Fasrun built-in roles (1.2 角色与权限, 1.6 Figma prototype).
import type { BuiltInRoleCode } from './rbac.js';

export const ROLE_LABELS_ZH: Readonly<Record<BuiltInRoleCode, string>> = {
  platform_admin: '平台管理员',
  platform_auditor: '平台审计员',
  org_admin: '组织管理员',
  budget_admin: '预算管理员',
  security_admin: '安全管理员',
  env_template_admin: '环境管理员',
  operator: '运维人员',
  team_lead: '团队负责人',
  member: '普通成员',
  viewer: '只读成员',
  requirement_reviewer: '需求评审人',
  design_reviewer: '设计评审人',
  merge_approver: '合并审批人',
  machine_owner: '节点所有人',
};

export function roleLabelZh(code: string): string {
  return Object.hasOwn(ROLE_LABELS_ZH, code) ? ROLE_LABELS_ZH[code as BuiltInRoleCode] : code;
}
