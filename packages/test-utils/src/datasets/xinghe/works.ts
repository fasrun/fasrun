import { xingheId } from './ids.js';
import { XINGHE_MEMBER_IDS } from './members.js';
import { XINGHE_ORG_ID } from './organizations.js';
import { XINGHE_TEAM_IDS } from './teams.js';
import type { XingheWork } from './types.js';

export const XINGHE_WORK_IDS = {
  sf1048: xingheId('wrk', '0000000000001048'),
  sf1049: xingheId('wrk', '0000000000001049'),
  sf1050: xingheId('wrk', '0000000000001050'),
  sf1051: xingheId('wrk', '0000000000001051'),
  sf1052: xingheId('wrk', '0000000000001052'),
} as const;

export const XINGHE_WORKS: readonly XingheWork[] = [
  {
    id: XINGHE_WORK_IDS.sf1048,
    orgId: XINGHE_ORG_ID,
    key: 'SF-1048',
    title: '为结算接口增加幂等键校验',
    teamId: XINGHE_TEAM_IDS.product,
    repository: 'xinghe/billing-service',
    triggerMemberId: XINGHE_MEMBER_IDS.luMingchuan,
    status: 'completed',
    autonomyLevel: 'L3',
  },
  {
    id: XINGHE_WORK_IDS.sf1049,
    orgId: XINGHE_ORG_ID,
    key: 'SF-1049',
    title: '统一审计日志导出 CSV 字段脱敏规则',
    teamId: XINGHE_TEAM_IDS.security,
    repository: 'xinghe/audit-portal',
    triggerMemberId: XINGHE_MEMBER_IDS.xuZhiwei,
    status: 'in_review',
    autonomyLevel: 'L2',
  },
  {
    id: XINGHE_WORK_IDS.sf1050,
    orgId: XINGHE_ORG_ID,
    key: 'SF-1050',
    title: '支持按组织隔离检索知识库文档',
    teamId: XINGHE_TEAM_IDS.platform,
    repository: 'xinghe/knowledge-hub',
    triggerMemberId: XINGHE_MEMBER_IDS.suWanqing,
    status: 'in_progress',
    autonomyLevel: 'L2',
  },
  {
    id: XINGHE_WORK_IDS.sf1051,
    orgId: XINGHE_ORG_ID,
    key: 'SF-1051',
    title: '订单退款回调超时重试与补偿策略',
    teamId: XINGHE_TEAM_IDS.product,
    repository: 'xinghe/order-core',
    triggerMemberId: XINGHE_MEMBER_IDS.guXingchen,
    status: 'awaiting_input',
    autonomyLevel: 'L2',
  },
  {
    id: XINGHE_WORK_IDS.sf1052,
    orgId: XINGHE_ORG_ID,
    key: 'SF-1052',
    title: '升级容器镜像基础层并验证连接池超时配置',
    teamId: XINGHE_TEAM_IDS.infra,
    repository: 'xinghe/deploy-charts',
    triggerMemberId: XINGHE_MEMBER_IDS.hanYutong,
    status: 'needs_human',
    autonomyLevel: 'L1',
  },
];
