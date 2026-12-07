import { xingheId } from './ids.js';
import { XINGHE_ORG_ID } from './organizations.js';
import { XINGHE_PROJECT_ID } from './roles.js';
import { XINGHE_TEAM_IDS } from './teams.js';
import type { XingheBudget } from './types.js';

export const XINGHE_BUDGETS: readonly XingheBudget[] = [
  {
    id: xingheId('bdg', '0000000000000001'),
    orgId: XINGHE_ORG_ID,
    scope: 'organization',
    scopeRefId: XINGHE_ORG_ID,
    name: '星河科技月度总预算',
    enforcement: 'hard_limit',
    monthlyTokenLimit: 50_000_000,
    monthlyDurationMinutesLimit: 12_000,
  },
  {
    id: xingheId('bdg', '0000000000000002'),
    orgId: XINGHE_ORG_ID,
    scope: 'team',
    scopeRefId: XINGHE_TEAM_IDS.platform,
    name: '平台研发组预算',
    enforcement: 'alert_only',
    monthlyTokenLimit: 15_000_000,
    monthlyDurationMinutesLimit: 4_000,
  },
  {
    id: xingheId('bdg', '0000000000000003'),
    orgId: XINGHE_ORG_ID,
    scope: 'team',
    scopeRefId: XINGHE_TEAM_IDS.product,
    name: '业务研发组预算',
    enforcement: 'hard_limit',
    monthlyTokenLimit: 20_000_000,
    monthlyDurationMinutesLimit: 5_000,
  },
  {
    id: xingheId('bdg', '0000000000000004'),
    orgId: XINGHE_ORG_ID,
    scope: 'project',
    scopeRefId: XINGHE_PROJECT_ID,
    name: 'order-core 项目预算',
    enforcement: 'hard_limit',
    monthlyTokenLimit: 8_000_000,
    monthlyDurationMinutesLimit: 2_000,
  },
];
