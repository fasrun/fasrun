import type { BuiltInRoleCode } from '@fasrun/plugin-identity-common';
import { APPROVAL_ROLES, BASE_ROLES, GOVERNANCE_ROLES, ROLE_LABELS_ZH } from './role-labels.js';

function option(role: BuiltInRoleCode) {
  return (
    <option key={role} value={role}>
      {ROLE_LABELS_ZH[role]}
    </option>
  );
}

export function RoleOptions({ canAdmin }: { canAdmin: boolean }) {
  // Team leads can invite only members and viewers in their own teams.
  return (
    <>
      <optgroup label="基础角色">{BASE_ROLES.filter((role) => canAdmin || role !== 'team_lead').map(option)}</optgroup>
      {canAdmin && <optgroup label="流程审批（可选叠加）">{APPROVAL_ROLES.map(option)}</optgroup>}
      {canAdmin && <optgroup label="组织治理">{GOVERNANCE_ROLES.map(option)}</optgroup>}
    </>
  );
}
