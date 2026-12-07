import { xingheId } from './ids.js';
import { XINGHE_ADMIN_MEMBER_ID, XINGHE_ORG_ID } from './organizations.js';
import { XINGHE_TEAM_IDS } from './teams.js';
import type { XingheMember } from './types.js';

export const XINGHE_MEMBER_IDS = {
  chenMingyuan: XINGHE_ADMIN_MEMBER_ID,
  linZhiyuan: xingheId('mem', '0000000000000002'),
  suWanqing: xingheId('mem', '0000000000000003'),
  zhouJingxing: xingheId('mem', '0000000000000004'),
  shenQinghe: xingheId('mem', '0000000000000005'),
  xuZhiwei: xingheId('mem', '0000000000000006'),
  luMingchuan: xingheId('mem', '0000000000000007'),
  guXingchen: xingheId('mem', '0000000000000008'),
  hanYutong: xingheId('mem', '0000000000000009'),
  jiangBeichen: xingheId('mem', '000000000000000A'),
} as const;

export const XINGHE_MEMBERS: readonly XingheMember[] = [
  {
    id: XINGHE_MEMBER_IDS.chenMingyuan,
    orgId: XINGHE_ORG_ID,
    name: '陈明远',
    email: 'chen.mingyuan@xinghe.example',
    teamIds: [XINGHE_TEAM_IDS.platform],
    active: true,
  },
  {
    id: XINGHE_MEMBER_IDS.linZhiyuan,
    orgId: XINGHE_ORG_ID,
    name: '林致远',
    email: 'lin.zhiyuan@xinghe.example',
    teamIds: [XINGHE_TEAM_IDS.security],
    active: true,
  },
  {
    id: XINGHE_MEMBER_IDS.suWanqing,
    orgId: XINGHE_ORG_ID,
    name: '苏晚晴',
    email: 'su.wanqing@xinghe.example',
    teamIds: [XINGHE_TEAM_IDS.platform],
    active: true,
  },
  {
    id: XINGHE_MEMBER_IDS.zhouJingxing,
    orgId: XINGHE_ORG_ID,
    name: '周景行',
    email: 'zhou.jingxing@xinghe.example',
    teamIds: [XINGHE_TEAM_IDS.product],
    active: true,
  },
  {
    id: XINGHE_MEMBER_IDS.shenQinghe,
    orgId: XINGHE_ORG_ID,
    name: '沈清河',
    email: 'shen.qinghe@xinghe.example',
    teamIds: [XINGHE_TEAM_IDS.infra],
    active: true,
  },
  {
    id: XINGHE_MEMBER_IDS.xuZhiwei,
    orgId: XINGHE_ORG_ID,
    name: '许知微',
    email: 'xu.zhiwei@xinghe.example',
    teamIds: [XINGHE_TEAM_IDS.security],
    active: true,
  },
  {
    id: XINGHE_MEMBER_IDS.luMingchuan,
    orgId: XINGHE_ORG_ID,
    name: '陆明川',
    email: 'lu.mingchuan@xinghe.example',
    teamIds: [XINGHE_TEAM_IDS.platform, XINGHE_TEAM_IDS.product],
    active: true,
  },
  {
    id: XINGHE_MEMBER_IDS.guXingchen,
    orgId: XINGHE_ORG_ID,
    name: '顾星辰',
    email: 'gu.xingchen@xinghe.example',
    teamIds: [XINGHE_TEAM_IDS.product],
    active: true,
  },
  {
    id: XINGHE_MEMBER_IDS.hanYutong,
    orgId: XINGHE_ORG_ID,
    name: '韩雨桐',
    email: 'han.yutong@xinghe.example',
    teamIds: [XINGHE_TEAM_IDS.infra],
    active: true,
  },
  {
    id: XINGHE_MEMBER_IDS.jiangBeichen,
    orgId: XINGHE_ORG_ID,
    name: '江北辰',
    email: 'jiang.beichen@xinghe.example',
    teamIds: [XINGHE_TEAM_IDS.product],
    active: true,
  },
];
