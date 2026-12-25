// Canonical Xinghe Tech fixed dataset for B9 Knowledge & Processes and B10 Repositories (SF-8 T010, R-knowledge-001, TC-UI-005).
import type {
  FasfileCacheView,
  OrgGuidelineView,
  ProcessTemplateView,
  RepoSettingView,
  SpecTemplateView,
} from './types.js';

export const XINGHE_ORG_GUIDELINES: readonly OrgGuidelineView[] = [
  {
    id: 'ogl_01J0XINGHE0000000000000001',
    slug: 'spec-first-engineering',
    title: '星河科技先规格后代码工程规范',
    category: 'engineering',
    contentMarkdown:
      '所有生产代码改动必须先在 fasrun/changes/ 评审需求、设计与任务清单，并通过自动化测试追溯每个 R-* 场景。',
    updatedAt: '2026-05-30T09:00:00.000Z',
  },
  {
    id: 'ogl_01J0XINGHE0000000000000002',
    slug: 'security-redlines',
    title: '凭据隔离与数据库多租户红线',
    category: 'security',
    contentMarkdown: '外部凭据仅允许在接入网关经信封加密解密；所有组织表必须启用 ENABLE + FORCE ROW LEVEL SECURITY。',
    updatedAt: '2026-05-27T14:20:00.000Z',
  },
];

export const XINGHE_PROCESS_TEMPLATES: readonly ProcessTemplateView[] = [
  {
    id: 'prc_01J0XINGHE0000000000000001',
    templateKey: 'std-feature-flow',
    templateVersion: 2,
    name: '标准功能交付工作流（2.17 默认）',
    description: '需求→设计→任务三层人工审批，适合核心业务与跨模块功能交付。',
    applicableWorkTypes: ['feature', 'maintenance'],
    gateTimeoutHours: 24,
    maxReplans: 2,
    isBuiltinDefault: true,
  },
  {
    id: 'prc_01J0XINGHE0000000000000002',
    templateKey: 'fast-bugfix-flow',
    templateVersion: 1,
    name: '快速缺陷修复工作流',
    description: '根因定位与回归测试优先，适用于线上高优 Bug 修复。',
    applicableWorkTypes: ['bug'],
    gateTimeoutHours: 8,
    maxReplans: 1,
    isBuiltinDefault: true,
  },
  {
    id: 'prc_01J0XINGHE0000000000000003',
    templateKey: 'tech-exploration-flow',
    templateVersion: 1,
    name: '只读技术调研工作流',
    description: '只读分析仓库与规格输出技术评估报告，不触发代码合并。',
    applicableWorkTypes: ['exploration'],
    gateTimeoutHours: 48,
    maxReplans: 2,
    isBuiltinDefault: false,
  },
];

export const XINGHE_SPEC_TEMPLATES: readonly SpecTemplateView[] = [
  {
    id: 'spt_01J0XINGHE0000000000000001',
    layer: 'requirements',
    templateVersion: 2,
    name: '需求规格模板（R-* 必填）',
    sections: ['背景与目标', '需求条目', '验收场景'],
    bodyMarkdown: '## 背景与目标\n## 需求条目\n### Requirement: R-domain-001\n## 验收场景\n- GIVEN / WHEN / THEN',
  },
  {
    id: 'spt_01J0XINGHE0000000000000002',
    layer: 'design',
    templateVersion: 1,
    name: '技术设计模板（D-* 必填）',
    sections: ['关键决策', '接口与数据', '风险与回退'],
    bodyMarkdown: '## 关键决策\n### D-1 架构方案\n## 接口与数据\n## 风险与回退',
  },
  {
    id: 'spt_01J0XINGHE0000000000000003',
    layer: 'tasks',
    templateVersion: 1,
    name: '实施任务模板（T001 / TC-* 必填）',
    sections: ['任务清单', '验证说明'],
    bodyMarkdown: '## 任务清单\n- [ ] T001 实现核心能力（用例 TC-DOMAIN-001）\n## 验证说明',
  },
];

export const XINGHE_FASFILE_CACHES: readonly FasfileCacheView[] = [
  {
    repo: 'xinghe/trade-core',
    branch: 'main',
    commitSha: '9f4a21c',
    reviewPrUrl: 'https://github.com/xinghe-tech/trade-core/compare/main...spec/update-fasfile',
    rawYaml: `version: 1\nconstraints:\n  - "结算写操作必须携带幂等键并通过分布式锁保护"\n  - "禁止在测试中触及真实第三方支付网关"\nautonomy:\n  max_level: L2\n  protected_paths:\n    - "src/settlement/**"\n    - "migrations/**"`,
    syncedAt: '2026-06-01T08:00:00.000Z',
  },
  {
    repo: 'xinghe/pay-gateway',
    branch: 'main',
    commitSha: '3b8d10e',
    reviewPrUrl: 'https://github.com/xinghe-tech/pay-gateway/compare/main...spec/update-fasfile',
    rawYaml: `version: 1\nconstraints:\n  - "所有回调验签支持双版本密钥宽限期"\n  - "禁止输出任何原始私钥或签名密文到日志"\nautonomy:\n  max_level: L2`,
    syncedAt: '2026-05-31T21:15:00.000Z',
  },
];

export const XINGHE_REPO_SETTINGS: readonly RepoSettingView[] = [
  {
    repo: 'xinghe/trade-core',
    teamName: '业务研发组',
    defaultProcessTemplateKey: 'std-feature-flow',
    defaultEnvTemplateName: 'Node 24 + PG 17 标准沙箱',
    autonomyLevel: 'L2',
    activeWorksCount: 3,
    updatedAt: '2026-06-01T08:00:00.000Z',
  },
  {
    repo: 'xinghe/pay-gateway',
    teamName: '平台研发组',
    defaultProcessTemplateKey: 'std-feature-flow',
    defaultEnvTemplateName: 'Go 1.24 零外网安全沙箱',
    autonomyLevel: 'L1',
    activeWorksCount: 2,
    updatedAt: '2026-05-30T19:00:00.000Z',
  },
  {
    repo: 'xinghe/portal-web',
    teamName: '业务研发组',
    defaultProcessTemplateKey: 'fast-bugfix-flow',
    defaultEnvTemplateName: 'Node 24 + Chrome 无障碍校验环境',
    autonomyLevel: 'L2',
    activeWorksCount: 1,
    updatedAt: '2026-05-29T15:30:00.000Z',
  },
];
