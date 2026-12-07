import { xingheId } from './ids.js';
import { XINGHE_MEMBER_IDS } from './members.js';
import { XINGHE_ORG_ID } from './organizations.js';
import { XINGHE_TEAM_IDS } from './teams.js';
import type { XingheMachine } from './types.js';

export const XINGHE_MACHINE_IDS = {
  runner01: xingheId('mch', '0000000000000001'),
  runner02: xingheId('mch', '0000000000000002'),
  macbookLu: xingheId('mch', '0000000000000003'),
  runnerInfra: xingheId('mch', '0000000000000004'),
} as const;

export const XINGHE_MACHINES: readonly XingheMachine[] = [
  {
    id: XINGHE_MACHINE_IDS.runner01,
    orgId: XINGHE_ORG_ID,
    hostname: 'xinghe-runner-01.local',
    ownerMemberId: XINGHE_MEMBER_IDS.shenQinghe,
    teamIds: [XINGHE_TEAM_IDS.platform, XINGHE_TEAM_IDS.product],
    status: 'busy',
    billingMode: 'team_api',
  },
  {
    id: XINGHE_MACHINE_IDS.runner02,
    orgId: XINGHE_ORG_ID,
    hostname: 'xinghe-runner-02.local',
    ownerMemberId: XINGHE_MEMBER_IDS.shenQinghe,
    teamIds: [XINGHE_TEAM_IDS.platform],
    status: 'online',
    billingMode: 'team_api',
  },
  {
    id: XINGHE_MACHINE_IDS.macbookLu,
    orgId: XINGHE_ORG_ID,
    hostname: 'lu-workstation.local',
    ownerMemberId: XINGHE_MEMBER_IDS.luMingchuan,
    teamIds: [XINGHE_TEAM_IDS.product],
    status: 'online',
    billingMode: 'personal_subscription',
  },
  {
    id: XINGHE_MACHINE_IDS.runnerInfra,
    orgId: XINGHE_ORG_ID,
    hostname: 'xinghe-infra-01.local',
    ownerMemberId: XINGHE_MEMBER_IDS.hanYutong,
    teamIds: [XINGHE_TEAM_IDS.infra, XINGHE_TEAM_IDS.security],
    status: 'offline',
    billingMode: 'team_api',
  },
];
