import { xingheId } from './ids.js';
import { XINGHE_ORG_ID } from './organizations.js';
import type { XinghePlugin } from './types.js';

export const XINGHE_PLUGINS: readonly XinghePlugin[] = [
  {
    id: xingheId('plg', '0000000000000001'),
    orgId: XINGHE_ORG_ID,
    pluginId: 'github-connect',
    name: 'GitHub 接入插件',
    version: '1.0.0',
    status: 'enabled',
    permissions: ['connect.webhook.receive', 'connect.pr.create', 'connect.pr.comment'],
  },
  {
    id: xingheId('plg', '0000000000000002'),
    orgId: XINGHE_ORG_ID,
    pluginId: 'feishu-connect',
    name: '飞书协作接入插件',
    version: '1.0.0',
    status: 'enabled',
    permissions: ['connect.message.send', 'connect.card.callback'],
  },
  {
    id: xingheId('plg', '0000000000000003'),
    orgId: XINGHE_ORG_ID,
    pluginId: 'jira-connect',
    name: '工单同步插件',
    version: '0.9.0',
    status: 'pending_security_review',
    permissions: ['connect.issue.read', 'connect.issue.transition'],
  },
];
