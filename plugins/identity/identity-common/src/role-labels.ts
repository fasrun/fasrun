// Canonical Chinese labels for all 15 Fasrun built-in roles (1.2 角色与权限, 1.6 Figma prototype).
import type { BuiltInRoleCode } from './rbac.js';

export const ROLE_LABELS_ZH: Readonly<Record<BuiltInRoleCode, string>> = {
  platform_admin: '平台管理员',
  platform_auditor: '平台审计员',
  org_admin: '组织管理员',
  org_auditor: '组织审计员',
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

// Stored role notifications may contain a legacy code or an already localized label.
export function roleNotificationLabel(value: string): string {
  const label = roleLabelZh(value.trim());
  return Object.values(ROLE_LABELS_ZH).includes(label) ? label : '自定义角色';
}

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
