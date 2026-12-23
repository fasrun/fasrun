import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import { BUILT_IN_DEFAULT_PROCESS_TEMPLATES, REQUIRED_SPEC_TEMPLATE_SECTIONS } from '@fasrun/plugin-knowledge-common';
import { sql } from 'drizzle-orm';
import { processTemplate, specTemplate, orgGuideline } from '../infrastructure/schema/index.js';

const createdBy = 'system:org-defaults';
const templates = {
  requirements: ['标准需求', '用户场景', '### US-1 用户目标\n实现它的需求条目：R-capability-001'],
  design: ['标准设计', '方案', '### D-1 实现方案\n对应需求：R-capability-001'],
  tasks: ['标准任务', '任务', '- [ ] T001 实现并验证 D-1（R-capability-001）'],
} as const;
const guidelines = [
  [
    'secure-development',
    '安全开发规范',
    '凭据仅使用安全存储，禁止提交或记录密钥。所有数据访问必须验证组织范围和操作权限。',
  ],
  ['code-review', '代码评审规范', '变更须关联需求和验收用例。合并前由独立评审人核对测试结果、兼容性和回退方案。'],
] as const;
const environments: { name: string; labels: Record<string, string>; key: string }[] = [
  { key: 'node', name: 'Node 24 标准沙箱', labels: { node: '24' } },
  { key: 'node-pg', name: 'Node 24 + PG 17 标准沙箱', labels: { node: '24', postgres: '17' } },
  { key: 'go-offline', name: 'Go 1.24 零外网安全沙箱', labels: { go: '1.24', network: 'offline' } },
  { key: 'node-chrome', name: 'Node 24 + Chrome 无障碍校验环境', labels: { node: '24', chrome: 'true' } },
];
function sandbox(orgId: string, env: (typeof environments)[number]) {
  return {
    orgId,
    createdBy: env.key === 'node' ? createdBy : createdBy + ':' + env.key,
    insertOnly: true,
    template: {
      name: env.name,
      templateVersion: '1.0.0',
      executorChain: [{ executor: 'codex' as const, maxAttempts: 2 }],
      callModePreference: 'api_only' as const,
      allowApiFallback: false,
      requiredLabels: env.labels,
      allowedDomains: [],
      allowedTools: [],
      allowedModels: [],
      preHooks: [],
      postHooks: [],
      timeoutSeconds: 3600,
    },
  };
}
function budget(orgId: string, monthlyLimit: number) {
  return {
    orgId,
    actorId: createdBy,
    insertOnly: true,
    scopeType: 'organization' as const,
    scopeRefId: orgId,
    parentPolicyId: null,
    currency: 'USD',
    monthlyLimit,
    mode: 'warn_only' as const,
    warnThresholdPct: 80,
    hardThresholdPct: 100,
    downgradeModelProfile: null,
  };
}
function policy(orgId: string) {
  return {
    orgId,
    scopeType: 'organization' as const,
    scopeRefId: orgId,
    targetPolicyId: null,
    category: 'content_exclusion' as const,
    name: '组织安全基线',
    rulePayload: { maxAutonomyLevel: 'L2', excludedPaths: ['.env', '**/*.pem'] },
    proposedBy: 'system:baseline',
  };
}
// Hosts inject schema owners. All repositories share this transaction, never another tenant's context.
interface Owners {
  createEnvironmentRepository(db: OrgScopedDatabaseService): {
    listEnvTemplates(orgId: string): Promise<readonly { name: string; createdBy: string }[]>;
    createEnvTemplate(input: ReturnType<typeof sandbox>): Promise<unknown>;
  };
  createGovernanceRepository(db: OrgScopedDatabaseService): {
    listBudgetPolicies(orgId: string): Promise<readonly { scopeType: string }[]>;
    upsertBudgetPolicy(input: ReturnType<typeof budget>): Promise<unknown>;
    listActiveSecurityPolicies(
      orgId: string,
    ): Promise<readonly { scopeType: string; name: string; rulePayload: Readonly<Record<string, unknown>> }[]>;
    createSecurityPolicyProposal(input: ReturnType<typeof policy>): Promise<{ id: string }>;
    confirmSecurityPolicyProposal(input: {
      orgId: string;
      proposalId: string;
      confirmedBy: string;
      reason: string;
      now: Date;
    }): Promise<unknown>;
  };
}
export async function withOrganizationLock<T>(
  database: OrgScopedDatabaseService,
  orgId: string,
  key: string,
  run: (db: (schema: string) => OrgScopedDatabaseService) => Promise<T>,
) {
  return database.withOrg(orgId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${orgId + ':' + key},0))`);
    return run((schema) => ({
      ...database,
      schema,
      withOrg: (scope, fn) => {
        if (scope !== orgId) throw new Error('Organization mismatch');
        return fn(tx);
      },
    }));
  });
}
export async function bootstrapOrganizationDefaults(
  database: OrgScopedDatabaseService,
  orgId: string,
  owners: Owners,
  monthlyLimit = 500,
) {
  return withOrganizationLock(database, orgId, 'org-defaults', async (db) => {
    return db('knowledge').withOrg(orgId, async (tx) => {
      const env = owners.createEnvironmentRepository(db('environment'));
      const governance = owners.createGovernanceRepository(db('governance'));
      for (const item of BUILT_IN_DEFAULT_PROCESS_TEMPLATES) {
        const key = item.templateKey === 'legacy-repo-onboarding' ? 'legacy-onboarding-flow' : item.templateKey;
        await tx
          .insert(processTemplate)
          .values({
            ...item,
            id: newId('prc'),
            orgId,
            templateKey: key,
            name:
              (
                {
                  'std-feature-flow': '标准功能开发',
                  'fast-bugfix-flow': '缺陷快速修复',
                  'legacy-onboarding-flow': '存量项目接入',
                } as Record<string, string>
              )[key] ?? item.name,
            isBuiltinDefault: true,
            createdBy,
          })
          .onConflictDoNothing();
      }
      for (const layer of Object.keys(templates) as (keyof typeof templates)[]) {
        const [name, section, text] = templates[layer];
        const sections = [...REQUIRED_SPEC_TEMPLATE_SECTIONS[layer]];
        await tx
          .insert(specTemplate)
          .values({
            id: newId('spt'),
            orgId,
            layer,
            name,
            sections,
            bodyMarkdown: sections.map((s) => '## ' + s + '\n' + (s === section ? text : '')).join('\n'),
            createdBy,
          })
          .onConflictDoNothing();
      }
      for (const [slug, title, contentMarkdown] of guidelines)
        await tx
          .insert(orgGuideline)
          .values({ id: newId('ogl'), orgId, slug, title, contentMarkdown, createdBy })
          .onConflictDoNothing();
      const existing = await env.listEnvTemplates(orgId);
      for (const definition of environments) {
        const initial = sandbox(orgId, definition);
        if (!existing.some((t) => t.name === initial.template.name || t.createdBy === initial.createdBy))
          await env.createEnvTemplate(initial);
      }
      if (!(await governance.listBudgetPolicies(orgId)).some((p) => p.scopeType === 'organization'))
        await governance.upsertBudgetPolicy(budget(orgId, monthlyLimit));
      const baseline = policy(orgId);
      if (
        !(await governance.listActiveSecurityPolicies(orgId)).some(
          (p) => p.scopeType === 'organization' && (p.name === baseline.name || p.rulePayload.maxAutonomyLevel),
        )
      ) {
        const proposal = await governance.createSecurityPolicyProposal(baseline);
        await governance.confirmSecurityPolicyProposal({
          orgId,
          proposalId: proposal.id,
          confirmedBy: createdBy,
          reason: '初始组织安全基线',
          now: new Date(),
        });
      }
    });
  });
}
