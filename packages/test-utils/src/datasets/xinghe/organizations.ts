import { XINGHE_TIMESTAMP, xingheId } from './ids.js';
import type { XingheOrganization } from './types.js';

export const XINGHE_ORG_ID = xingheId('org', '0000000000000001');
export const XINGHE_ADMIN_MEMBER_ID = xingheId('mem', '0000000000000001');

export const XINGHE_ORGANIZATIONS: readonly XingheOrganization[] = [
  {
    id: XINGHE_ORG_ID,
    orgId: XINGHE_ORG_ID,
    name: '星河科技',
    slug: 'xinghe',
    deactivatedAt: null,
    createdAt: XINGHE_TIMESTAMP,
    updatedAt: XINGHE_TIMESTAMP,
    createdBy: XINGHE_ADMIN_MEMBER_ID,
    version: 1,
  },
];
