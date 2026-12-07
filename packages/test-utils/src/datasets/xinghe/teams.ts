import { xingheId } from './ids.js';
import { XINGHE_ORG_ID } from './organizations.js';
import type { XingheTeam } from './types.js';

export const XINGHE_TEAM_IDS = {
  platform: xingheId('tem', '0000000000000001'),
  product: xingheId('tem', '0000000000000002'),
  infra: xingheId('tem', '0000000000000003'),
  security: xingheId('tem', '0000000000000004'),
} as const;

export const XINGHE_TEAMS: readonly XingheTeam[] = [
  {
    id: XINGHE_TEAM_IDS.platform,
    orgId: XINGHE_ORG_ID,
    slug: 'platform-eng',
    name: '平台研发组',
    leadMemberId: xingheId('mem', '0000000000000003'),
    syncSource: 'identity_provider',
  },
  {
    id: XINGHE_TEAM_IDS.product,
    orgId: XINGHE_ORG_ID,
    slug: 'product-eng',
    name: '业务研发组',
    leadMemberId: xingheId('mem', '0000000000000004'),
    syncSource: 'identity_provider',
  },
  {
    id: XINGHE_TEAM_IDS.infra,
    orgId: XINGHE_ORG_ID,
    slug: 'infra-ops',
    name: '基础设施与运维组',
    leadMemberId: xingheId('mem', '0000000000000005'),
    syncSource: 'identity_provider',
  },
  {
    id: XINGHE_TEAM_IDS.security,
    orgId: XINGHE_ORG_ID,
    slug: 'quality-security',
    name: '质量与安全组',
    leadMemberId: xingheId('mem', '0000000000000006'),
    syncSource: 'manual',
  },
];
