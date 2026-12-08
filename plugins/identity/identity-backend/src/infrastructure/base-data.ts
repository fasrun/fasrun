// Versioned base-data definition for the 2.17 built-in permission matrix (SF-5 T005, D-4, R-identity-003).
import type { BaseDataDefinition } from '@fasrun/backend-defaults';
import { PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import { BUILT_IN_PERMISSION_MATRIX, PERMISSION_MATRIX_VERSION } from '@fasrun/plugin-identity-common';

function deterministicRuleId(index: number): string {
  // Valid Crockford Base32 ULID: 10-char fixed timestamp prefix + 16-char zero-padded base32 index.
  const suffix = String(index + 1).padStart(16, '0');
  return `prm_01J0000000${suffix}`;
}

/** Synced by `fasrun migrate` into `identity.permission_rule` without overwriting organization customizations. */
export const IDENTITY_PERMISSION_MATRIX_BASE_DATA: BaseDataDefinition = {
  key: 'identity.permission_matrix',
  version: PERMISSION_MATRIX_VERSION,
  table: 'permission_rule',
  keyColumn: 'id',
  customizableColumns: ['enabled', 'additional_check', 'additional_check_note'],
  rows: BUILT_IN_PERMISSION_MATRIX.map((rule, index) => ({
    id: deterministicRuleId(index),
    org_id: PLATFORM_ORG_ID,
    rule_key: rule.ruleKey,
    permission: rule.permission,
    granted_roles: JSON.stringify(rule.grantedRoles),
    dynamic_domains: JSON.stringify(rule.dynamicDomains),
    additional_check: rule.additionalCheck ? JSON.stringify(rule.additionalCheck) : null,
    additional_check_note: rule.note ?? (rule.pendingObjectChecks ? rule.pendingObjectChecks.join(', ') : null),
    is_builtin: true,
    enabled: true,
    created_by: 'system:base_data',
  })),
};
