import { xingheId } from './ids.js';
import { XINGHE_MEMBER_IDS } from './members.js';
import { XINGHE_ORG_ID } from './organizations.js';
import type { XingheSecurityPolicy } from './types.js';

export const XINGHE_SECURITY_POLICIES: readonly XingheSecurityPolicy[] = [
  {
    id: xingheId('sec', '0000000000000001'),
    orgId: XINGHE_ORG_ID,
    category: 'content_exclusion',
    name: '敏感密钥与正式凭据目录排除',
    status: 'active',
    proposedByMemberId: XINGHE_MEMBER_IDS.suWanqing,
    confirmedByMemberId: XINGHE_MEMBER_IDS.xuZhiwei,
    summary: '排除 .env*、secrets/** 与证书私钥文件，禁止进入模型上下文',
  },
  {
    id: xingheId('sec', '0000000000000002'),
    orgId: XINGHE_ORG_ID,
    category: 'model_provider',
    name: '批准的模型厂商与零训练数据留存约定',
    status: 'active',
    proposedByMemberId: XINGHE_MEMBER_IDS.chenMingyuan,
    confirmedByMemberId: XINGHE_MEMBER_IDS.xuZhiwei,
    summary: '仅允许经 TokenHub 路由至已签署零训练留存协议的模型端点',
  },
  {
    id: xingheId('sec', '0000000000000003'),
    orgId: XINGHE_ORG_ID,
    category: 'mcp_tools',
    name: 'Agent 可用 MCP 工具白名单',
    status: 'active',
    proposedByMemberId: XINGHE_MEMBER_IDS.shenQinghe,
    confirmedByMemberId: XINGHE_MEMBER_IDS.xuZhiwei,
    summary: '只开放只读文档检索与受控测试环境接口，写操作须经审批关卡',
  },
  {
    id: xingheId('sec', '0000000000000004'),
    orgId: XINGHE_ORG_ID,
    category: 'egress_network',
    name: '沙箱出站网络白名单',
    status: 'active',
    proposedByMemberId: XINGHE_MEMBER_IDS.hanYutong,
    confirmedByMemberId: XINGHE_MEMBER_IDS.xuZhiwei,
    summary: '沙箱默认拒绝外网，仅放行内部依赖镜像仓与批准的模型网关',
  },
];
