import { createHash } from 'node:crypto';
import type { RequestPluginGovernanceInput } from '@fasrun/plugin-governance-common';

export const PUBLIC_KEY_REF = 'ed25519:MCowBQYDK2VwAyEAqwU+pzaHpd416ie8b7y1/+tvTvvgNEl2Pi597oyXmnw=';
const signatures: Record<string, string> = {
  'fasrun.builtin.feishu-bitable':
    'jbpD58yza5jjN7mwR/ZGupGrA+Bm5tFI2aBFm6/qQR4QSo7EY2RMbJEBBPEpwg6eP4PTyrlJ9tRkwSfjve4oAQ==',
  'fasrun.builtin.linear-ticket':
    '4sy6Oy66fbHqw+QFjAH48H/r7vWdY82iI+f6yOisk+3znQEkrXE4wbEmv7Uwlle1z6M0Rpo0x6pw27r4BxGdDw==',
  'fasrun.builtin.custom-workbench-card':
    'lFW+Y66pq81SyX4JfWO1HOeUNs8f2rZHuu8P6PbSnqkslHumpAwARCnxvnMTXZkD+P0dKBaUKhz49EuHtORyDA==',
  'fasrun.builtin.service-catalog':
    'tGRfLWJ56wJND0vfjBmOr2o9ZD/Wuh+qF9/lkXu+Sz76w0bnUwKpEqDgJFUWOubWBC1au6vtJzWtKBG5XUAuDQ==',
  'fasrun.builtin.release-readiness':
    'nJ7PisaqH37jYU3fkp1PdJRrtpRQQ8PrNyRYkLA/owdj6ZU1c+uMEtVmbNg0X4PN84TLEjmtbzUn/OrVoZZTAg==',
  'fasrun.builtin.external-quality-gate':
    'NlyetOieqgkhrVCaV8Q0dbirP9yii2BClv+Ywn94w7/EUQ+BaJo5yAAYe0LVKkbJmwed/rY/pWbZgs9acrkmBw==',
  'pagerduty-oncall': 'U3+XufTbOstBo7Lv8aEQsSEw57WzcxjxpQJNXACVIC2u45uNFu2e1LMQNznDPWz+eitwrYl+IH3fQQFO5brxBw==',
  'sentry-context': '6o8e1cZOifXkObf28yRjnSBZLR6vGUgWwwr7ReJbJuUPCODhGKT4VKnmL4RMx1gfRPa6JQWRidSMafU/nah0AQ==',
  'enterprise-approval': 'CWwj11SSx3puxmQiEAJd4cKA4Z1P7NgkSJsg5nh6NA8kfEDUFcVPmLcoGj0hDuIBsPmwNwTkmKmjtC9YrGv3AA==',
};
export const OFFICIAL_PUBLISHER = 'Fasrun 官方';
export const SYSTEM_ACTOR = 'system:builtin-plugin';

function field(key: string, description: string, defaultValue: string | number | boolean, secret = false) {
  return {
    key,
    description,
    type: secret ? 'secret' : typeof defaultValue,
    secret,
    defaultValue,
    scopes: ['organization', 'team', 'project'],
    overridable: true,
    required: true,
  };
}

const token = field('apiTokenRef', '网关凭据引用名（secretRef）', '', true);
const endpoint = field('endpointUrl', '质量门禁服务地址', '');
function template(
  name: string,
  displayName: string,
  description: string,
  runtimeMode: 'wasm_sandbox' | 'container' | 'in_process',
  extensionPoint: string,
  method: string,
  outboundDomains: string[],
  configSchema: (ReturnType<typeof field> & { maxLength?: number; enumValues?: string[] })[],
  builtIn = false,
) {
  const key = name.split('.').at(-1)!;
  const linear = name === 'fasrun.builtin.linear-ticket';
  const capabilities = [
    { capabilityId: name + '.' + method, extensionPoint, contractVersion: '1.0', methodMap: { [method]: method } },
  ];
  if (linear)
    for (const action of ['sync', 'comment'])
      capabilities.push({
        capabilityId: name + '.' + action,
        extensionPoint: 'ticket.' + action,
        contractVersion: '1.0',
        methodMap: { [action]: action },
      });
  const manifest = {
    name,
    displayName,
    description,
    version: '1.0.0',
    publisher: OFFICIAL_PUBLISHER,
    runtimeMode,
    ...(builtIn ? { builtIn: true } : {}),
    packages: [
      { name: '@fasrun/' + key, role: extensionPoint === 'entry.workbench_card' ? 'web-module' : 'backend-module' },
    ],
    compatibility: { fasrunVersionRange: '>=1.0.0 <2.0.0' },
    capabilities,
    configSchema,
    permissionPoints: [
      {
        code: linear
          ? 'linear.ticket.sync'
          : extensionPoint === 'connect.bitable_sync'
            ? 'feishu.bitable.sync'
            : name + '.use',
        displayName: '使用' + displayName,
        description,
        suggestedRoles: linear ? ['org_admin', 'team_lead'] : ['team_lead', 'member'],
      },
    ],
    permissions: {
      platformServices: ['config', 'audit', 'logger', ...(outboundDomains.length ? ['outbound', 'secrets'] : [])],
      dataCategories: [extensionPoint === 'connect.ticket_system' ? 'ticket' : 'work'],
      dataLabels: ['untrusted'],
      outboundDomains,
      fileStorageQuotaBytes: 0,
      publishEvents: [],
      subscribeEvents: [],
      registeredSteps: [],
      extensionPoints: capabilities.map((c) => c.extensionPoint),
    },
    lifecycleHooks: ['install', 'enable', 'start', 'stop', 'disable', 'uninstall'],
  };
  // The bundled declarative template is the artifact. Integrity is detached to avoid a self-referential hash.
  const contentSha256 = createHash('sha256').update(JSON.stringify(manifest)).digest('hex');
  const integrity = { contentSha256, algorithm: 'ed25519', publisherSignature: signatures[name]! };
  return {
    kind: 'install' as const,
    source: 'offline_bundle' as const,
    artifactRef: 'builtin://extensions/' + name + '/1.0.0.json',
    description,
    manifest: { ...manifest, integrity },
  } satisfies RequestPluginGovernanceInput & { description: string };
}
export const builtIns = [
  template(
    'fasrun.builtin.feishu-bitable',
    '飞书多维表格同步适配',
    '工作状态变化时同步飞书多维表格记录。',
    'wasm_sandbox',
    'connect.bitable_sync',
    'sync',
    ['open.feishu.cn'],
    [
      field('appToken', '多维表格 App Token', ''),
      field('tableId', '数据表 ID', ''),
      field('credentialRef', '飞书应用网关凭据引用名', '', true),
      { ...field('syncDirection', '同步方向', 'outbound'), enumValues: ['outbound', 'bidirectional'] },
      field('syncOnStatusChange', '工作状态变化时同步', true),
    ],
    true,
  ),
  template(
    'fasrun.builtin.linear-ticket',
    'Linear 工单系统适配',
    '同步 Linear Issue，按配置回写评论及合并状态。',
    'wasm_sandbox',
    'connect.ticket_system',
    'fetchTicket',
    ['api.linear.app'],
    [
      field('workspaceKey', 'Linear 工作区标识（如 acme）', ''),
      { ...field('teamKey', 'Linear Team Key（如 ENG）', ''), required: false },
      field('apiKeyRef', '接入网关凭据引用名（secretRef）', '', true),
      {
        ...field('webhookSecretRef', 'Webhook 验签凭据引用名（可选）', '', true),
        required: false,
        scopes: ['organization'],
        overridable: false,
      },
      field('syncComments', '回写进度与评审评论', true),
      field('autoCloseOnMerge', '合并后自动关闭工单', false),
    ],
    true,
  ),
  template(
    'fasrun.builtin.custom-workbench-card',
    '自定义工作台卡片',
    '在仪表盘展示公告、值班信息与常用入口。',
    'in_process',
    'entry.workbench_card',
    'renderCard',
    [],
    [
      { ...field('cardTitle', '卡片标题', '团队研发公告与常用入口'), maxLength: 60 },
      { ...field('badgeText', '徽标', '官方内置卡片'), required: false, maxLength: 24 },
      {
        ...field(
          'summary',
          '说明',
          '可在「组织管理 → 扩展插件 → 自定义工作台卡片」按组织或团队自定义本卡片说明、值班信息与快捷入口。',
        ),
        maxLength: 400,
      },
      {
        ...field(
          'quickLinks',
          '快捷入口（每行 标签|链接，最多 6 条）',
          '查看排队与调度|/works?tab=queue\n查看执行节点|/machines',
        ),
        required: false,
      },
      { ...field('highlightTone', '强调色', 'info'), enumValues: ['neutral', 'info', 'warning'] },
    ],
    true,
  ),
  template(
    'fasrun.builtin.service-catalog',
    '服务目录与仓库上下文源',
    '为规格起草、工作拆解与评审提供服务归属、仓库拓扑及负责人信息。',
    'in_process',
    'context_source.query',
    'query',
    [],
    [
      field('includeDependencies', '包含上下游仓库依赖', true),
      field('maxContextEntries', '最多上下文条目数', 20),
      field('catalogManifestPath', '服务目录元数据路径', 'fasrun-service.yaml'),
    ],
    true,
  ),
  template(
    'fasrun.builtin.release-readiness',
    '发布就绪度评估卡片',
    '汇总规格验收、CI 门禁、合并风险与阻塞待办。',
    'in_process',
    'entry.workbench_card',
    'renderCard',
    [],
    [
      field('requireZeroHighRiskFindings', '要求无高风险检查项', true),
      field('warnChangedFiles', '变更文件预警阈值', 30),
      field('requireSpecFreshness', '要求现行规格无漂移', true),
    ],
    true,
  ),
  template(
    'fasrun.builtin.external-quality-gate',
    '外部质量门禁检查器',
    '接入 SonarQube 或企业静态分析门禁，配置服务地址和凭据引用后启动。',
    'wasm_sandbox',
    'connect.external_check',
    'evaluateCheck',
    ['sonar.internal'],
    [endpoint, token, field('minQualityGrade', '最低质量评级', 'B'), field('timeoutSeconds', '超时秒数', 60)],
    true,
  ),
];
export const catalog = [
  template(
    'pagerduty-oncall',
    'PagerDuty 值班告警联动',
    '将告警与值班安排关联。',
    'wasm_sandbox',
    'connect.alert_oncall',
    'onAlert',
    ['api.pagerduty.com'],
    [token],
  ),
  template(
    'sentry-context',
    'Sentry 异常堆栈上下文源',
    '为异常排查提供堆栈上下文。',
    'wasm_sandbox',
    'context_source.query',
    'query',
    ['sentry.io'],
    [token],
  ),
  template(
    'enterprise-approval',
    '企业自定义审批门禁',
    '由企业审批服务提供外部检查结果。',
    'container',
    'connect.external_approval',
    'evaluateCheck',
    ['approval.internal'],
    [token],
  ),
];
