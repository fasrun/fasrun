// Xinghe Tech ("星河科技") canonical example dataset (SF-1 T017, D-15, R-platform-011).
import { XINGHE_BUDGETS } from './budgets.js';
import { XINGHE_EXECUTIONS } from './executions.js';
import { XINGHE_MACHINES } from './machines.js';
import { XINGHE_MEMBERS } from './members.js';
import { XINGHE_ORGANIZATIONS } from './organizations.js';
import { XINGHE_PLUGINS } from './plugins.js';
import { XINGHE_BUILT_IN_ROLES, XINGHE_ROLE_ASSIGNMENTS } from './roles.js';
import { XINGHE_SECURITY_POLICIES } from './security-policies.js';
import { XINGHE_TEAMS } from './teams.js';
import type { XingheDataset } from './types.js';
import { XINGHE_WORKS } from './works.js';

export const XINGHE_DATASET_NAME = 'xinghe' as const;

export const XINGHE_DATASET: XingheDataset = {
  name: XINGHE_DATASET_NAME,
  organizations: XINGHE_ORGANIZATIONS,
  teams: XINGHE_TEAMS,
  members: XINGHE_MEMBERS,
  builtInRoles: XINGHE_BUILT_IN_ROLES,
  roleAssignments: XINGHE_ROLE_ASSIGNMENTS,
  machines: XINGHE_MACHINES,
  works: XINGHE_WORKS,
  executions: XINGHE_EXECUTIONS,
  budgets: XINGHE_BUDGETS,
  securityPolicies: XINGHE_SECURITY_POLICIES,
  plugins: XINGHE_PLUGINS,
};

/** Collects every entity ID in the dataset for prefix and uniqueness validation. */
export function collectXingheIds(dataset: XingheDataset = XINGHE_DATASET): readonly { entity: string; id: string }[] {
  return [
    ...dataset.organizations.map((item) => ({ entity: 'organization', id: item.id })),
    ...dataset.teams.map((item) => ({ entity: 'team', id: item.id })),
    ...dataset.members.map((item) => ({ entity: 'member', id: item.id })),
    ...dataset.builtInRoles.map((item) => ({ entity: 'builtInRole', id: item.id })),
    ...dataset.roleAssignments.map((item) => ({ entity: 'roleAssignment', id: item.id })),
    ...dataset.machines.map((item) => ({ entity: 'machine', id: item.id })),
    ...dataset.works.map((item) => ({ entity: 'work', id: item.id })),
    ...dataset.executions.map((item) => ({ entity: 'execution', id: item.id })),
    ...dataset.budgets.map((item) => ({ entity: 'budget', id: item.id })),
    ...dataset.securityPolicies.map((item) => ({ entity: 'securityPolicy', id: item.id })),
    ...dataset.plugins.map((item) => ({ entity: 'plugin', id: item.id })),
  ];
}

export { XINGHE_BUDGETS } from './budgets.js';
export { XINGHE_EXECUTIONS } from './executions.js';
export { isXingheId, XINGHE_ID_PATTERN, XINGHE_TIMESTAMP, XINGHE_ULID_TIME_PREFIX, xingheId } from './ids.js';
export { XINGHE_MACHINE_IDS, XINGHE_MACHINES } from './machines.js';
export { XINGHE_MEMBER_IDS, XINGHE_MEMBERS } from './members.js';
export { XINGHE_ADMIN_MEMBER_ID, XINGHE_ORG_ID, XINGHE_ORGANIZATIONS } from './organizations.js';
export { XINGHE_PLUGINS } from './plugins.js';
export {
  XINGHE_BUILT_IN_ROLES,
  XINGHE_PLATFORM_SCOPE_ID,
  XINGHE_PROJECT_ID,
  XINGHE_ROLE_ASSIGNMENTS,
} from './roles.js';
export { XINGHE_SECURITY_POLICIES } from './security-policies.js';
export { XINGHE_TEAM_IDS, XINGHE_TEAMS } from './teams.js';
export type * from './types.js';
export {
  XINGHE_EXPECTED_USAGE_METRICS,
  XINGHE_M5_EXPECTED_INSIGHT_METRICS,
  XINGHE_M5_USAGE_DATES,
  XINGHE_M5_USAGE_SOURCE_RECORDS,
  XINGHE_TELEMETRY_GROUP_SNAPSHOTS,
  XINGHE_USAGE_DATES,
  XINGHE_USAGE_PROJECT_IDS,
  XINGHE_USAGE_SOURCE_RECORDS,
  type XingheM5UsageSourceRecord,
  type XingheUsageSourceRecord,
} from './usage-insights.js';
export { XINGHE_WORK_IDS, XINGHE_WORKS } from './works.js';
