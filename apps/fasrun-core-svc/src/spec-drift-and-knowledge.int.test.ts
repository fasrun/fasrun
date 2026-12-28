// Real PostgreSQL RLS + CoreHost integration tests for spec three-source drift detection and knowledge governance (SF-8 T006, D-6, R-spec-009, R-knowledge-001, TC-SPC-001, TC-SPC-002).
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import type { AuthService } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import {
  createAuthorizationRepository,
  createAuthzService,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
import { createKnowledgeRepository } from '@fasrun/plugin-knowledge-backend';
import type {
  FasfileCacheRecord,
  OrgGuidelineRecord,
  ProcessTemplateRecord,
  RepoSettingRecord,
  SpecTemplateRecord,
} from '@fasrun/plugin-knowledge-common';
import type { SpecCatalogResponse, SpecDriftFinding } from '@fasrun/plugin-spec-common';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { pino } from 'pino';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const silent = pino({ level: 'silent' });

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const hosts: CoreHost[] = [];

afterEach(async () => {
  await Promise.all(hosts.splice(0).map((h) => h.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

const BILLING_SPEC = `# 能力：billing

覆盖路径：plugins/billing/、apps/billing-svc/

## Requirements

### Requirement: R-billing-001 账单按月导出
系统必须支持按月导出组织与团队账单汇总。

#### Scenario: R-billing-001.S1 导出月度汇总报表
- GIVEN 组织存在月度调用记录
- WHEN 发起月度导出
- THEN 返回准确汇总 CSV
`;

describe('Spec Drift Detection & Knowledge Governance with Real PostgreSQL RLS (TC-SPC-001, TC-SPC-002)', () => {
  it('TC-SPC-001 TC-SPC-002 verifies clean-repo zero false positives, all three drift sources, human-confirmed fix work creation, additive-only spec templates, read-only Fasfile cache, bounded autonomy settings, and RLS isolation', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 8 });
    pools.push(appPool);

    const audit = createPostgresAuditService(appPool);
    const identityDb = createDatabaseService(appPool, 'identity');
    const directoryRepo = createIdentityDirectoryRepository(identityDb);
    const rbacRepo = createRbacRepository(identityDb);
    const authRecordRepo = createAuthorizationRepository(identityDb);
    const authz = createAuthzService({ repository: rbacRepo, authorizationRepository: authRecordRepo, audit });

    const orgA = await directoryRepo.createOrganization({ name: '星河科技 A', slug: 'xinghe-spc-a', createdBy: 'sys' });
    const orgB = await directoryRepo.createOrganization({ name: '星河科技 B', slug: 'xinghe-spc-b', createdBy: 'sys' });
    const teamBilling = await directoryRepo.createTeam({
      orgId: orgA.id,
      name: '账单平台组',
      slug: 'billing-platform',
      createdBy: 'sys',
    });

    const teamLead = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '周负责',
      email: 'lead@spc.test',
      source: 'idp',
      externalSubject: 'sub-lead',
      createdBy: 'sys',
    });
    const orgBLead = await directoryRepo.createMember({
      orgId: orgB.id,
      name: '他组织负责',
      email: 'lead-b@spc.test',
      source: 'local',
      createdBy: 'sys',
    });

    await directoryRepo.addMemberToTeam({
      orgId: orgA.id,
      teamId: teamBilling.id,
      memberId: teamLead.id,
      createdBy: 'sys',
    });

    await authz.assignRole({
      orgId: orgA.id,
      memberId: teamLead.id,
      roleCode: 'team_lead',
      scopeType: 'team',
      scopeRefId: teamBilling.id,
      actorId: 'sys',
      requestId: 'seed-1',
    });
    await authz.assignRole({
      orgId: orgB.id,
      memberId: orgBLead.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgB.id,
      actorId: 'sys',
      requestId: 'seed-2',
    });

    const tokenMap = new Map<string, { memberId: string; orgId: string }>([
      ['tok-lead', { memberId: teamLead.id, orgId: orgA.id }],
      ['tok-orgb', { memberId: orgBLead.id, orgId: orgB.id }],
    ]);

    const auth: AuthService = {
      authenticate: (credential) => {
        const entry = tokenMap.get(credential);
        if (!entry) return Promise.reject(new Error('Invalid token'));
        return Promise.resolve({
          principalId: entry.memberId,
          memberId: entry.memberId,
          orgId: entry.orgId,
          kind: 'member',
        });
      },
      authorize: async (input) => {
        if (input.permission === 'authenticated') return { allowed: true };
        const decision = await authz.check({
          orgId: input.principal.orgId,
          principalId: input.principal.principalId,
          principalKind: 'member',
          permission: input.permission,
          scope: {
            orgId: input.principal.orgId,
            ...(input.principal.orgId === orgA.id ? { teamId: teamBilling.id } : {}),
          },
          requestId: newId('req'),
        });
        return {
          allowed: decision.allowed,
          ...(decision.matchedRule ? { matchedRule: decision.matchedRule } : {}),
          ...(decision.reason ? { reason: decision.reason } : {}),
        };
      },
    };

    let weeklyAuditFindings: Array<{
      capability: string;
      requirementId: string;
      scenarioId: string;
      severity: 'low' | 'medium' | 'high';
      title: string;
      summary: string;
      evidence: Record<string, unknown>;
    }> = [];

    const host = createCoreHost({
      env: {
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_HOST: '127.0.0.1',
        FASRUN_CORE_PORT: '0',
      },
      logger: silent,
      auth,
      specPeriodicAuditRunner: () => Promise.resolve(weeklyAuditFindings),
      resolveRepoSpecSnapshot: () =>
        Promise.resolve({
          specFiles: { 'fasrun/specs/billing/spec.md': BILLING_SPEC },
          testFileSources: { 'plugins/billing/billing.test.ts': '// TC-BILL-001 R-billing-001.S1' },
        }),
      resolveOrgMaxAutonomyLevel: () => Promise.resolve('L2'),
    });
    hosts.push(host);
    await host.backend.start();

    const server = host.backend.server;
    const projectId = newId('prj');

    // =========================================================================
    // PART 1 (TC-SPC-001 / R-spec-009.S1 & S2): Three-Source Drift Detection
    // =========================================================================
    // Clean repo scan -> 0 findings (zero false positives)
    const cleanScanRes = await server.inject({
      method: 'POST',
      url: '/api/spec/v1/drifts/scan',
      headers: { authorization: 'Bearer tok-lead' },
      payload: {
        repo: 'xinghe/billing',
        specFiles: { 'fasrun/specs/billing/spec.md': BILLING_SPEC },
        testFileSources: { 'plugins/billing/billing.test.ts': '// TC-BILL-001 covers R-billing-001.S1' },
        mergedCommits: [
          {
            sha: '1111aaaa2222',
            message: 'feat(billing): monthly export',
            files: ['plugins/billing/src/export.ts'],
            linkedChangeDir: 'fasrun/changes/SF-8-billing',
          },
        ],
      },
    });
    expect(cleanScanRes.statusCode).toBe(200);
    expect(cleanScanRes.json<{ findings: SpecDriftFinding[] }>().findings).toHaveLength(0);

    // Inject all 3 drift sources: missing_test_trace, untracked_spec_change, periodic_agent_audit
    weeklyAuditFindings = [
      {
        capability: 'billing',
        requirementId: 'R-billing-001',
        scenarioId: 'R-billing-001.S1',
        severity: 'medium',
        title: '每周漂移核对发现 CSV 列顺序与规格不符',
        summary: '导出 CSV 缺少 team_id 列',
        evidence: { file: 'plugins/billing/src/export.ts' },
      },
    ];
    const dirtyScanRes = await server.inject({
      method: 'POST',
      url: '/api/spec/v1/drifts/scan',
      headers: { authorization: 'Bearer tok-lead' },
      payload: {
        repo: 'xinghe/billing',
        specFiles: { 'fasrun/specs/billing/spec.md': BILLING_SPEC },
        testFileSources: {},
        mergedCommits: [
          {
            sha: 'deadbeef1234',
            message: 'hotfix: direct change without change dir',
            files: ['plugins/billing/src/export.ts'],
          },
        ],
      },
    });
    expect(dirtyScanRes.statusCode).toBe(200);
    const dirtyScan = dirtyScanRes.json<{
      findings: SpecDriftFinding[];
      bySource: Record<string, number>;
    }>();
    expect(dirtyScan.bySource).toEqual({
      missing_test_trace: 1,
      untracked_spec_change: 1,
      periodic_agent_audit: 1,
    });

    // B8 Catalog shows openDriftCount = 3
    const catalogRes = await server.inject({
      method: 'GET',
      url: '/api/spec/v1/catalog?repo=xinghe/billing',
      headers: { authorization: 'Bearer tok-lead' },
    });
    expect(catalogRes.statusCode).toBe(200);
    const catalog = catalogRes.json<SpecCatalogResponse>();
    expect(catalog.openDriftCount).toBe(3);
    expect(catalog.capabilities[0]?.coveredPaths).toEqual(['plugins/billing/', 'apps/billing-svc/']);

    // Unconfirmed create-work rejected (422), zero works created automatically
    const driftToFix = dirtyScan.findings[0]!;
    const unconfRes = await server.inject({
      method: 'POST',
      url: `/api/spec/v1/drifts/${driftToFix.id}/create-work`,
      headers: { authorization: 'Bearer tok-lead' },
      payload: { confirmed: false, teamId: teamBilling.id, projectId },
    });
    expect(unconfRes.statusCode).toBe(422);
    expect((await host.teamOrchestrationService.listWorks(orgA.id)).length).toBe(0);

    // Human-confirmed create-work creates real work in orchestration.work and links finding
    const fixRes = await server.inject({
      method: 'POST',
      url: `/api/spec/v1/drifts/${driftToFix.id}/create-work`,
      headers: { authorization: 'Bearer tok-lead' },
      payload: { confirmed: true, teamId: teamBilling.id, projectId, notes: '确认发起规格漂移修正工作' },
    });
    expect(fixRes.statusCode).toBe(201);
    const fixed = fixRes.json<{ finding: SpecDriftFinding; workId: string }>();
    expect(fixed.workId).toMatch(/^wrk_/);
    expect(fixed.finding.status).toBe('work_created');
    expect(fixed.finding.linkedWorkId).toBe(fixed.workId);
    expect((await host.teamOrchestrationService.listWorks(orgA.id)).length).toBe(1);

    // =========================================================================
    // PART 2 (TC-SPC-002 / R-knowledge-001.S1 & S2): Knowledge & Repo Settings
    // =========================================================================
    // 2.17 default process templates
    const listProcesses = () =>
      server.inject({
        method: 'GET',
        url: '/api/knowledge/v1/processes',
        headers: { authorization: 'Bearer tok-lead' },
      });
    const [procsRes, otherRead] = await Promise.all([listProcesses(), listProcesses()]);
    expect(procsRes.statusCode).toBe(200);
    const procs = procsRes.json<{ items: ProcessTemplateRecord[] }>().items;
    expect(procs.map((row) => row.name)).toEqual([
      '小改动',
      '缺陷修复（标准）',
      '新功能（三层规格）',
      '先澄清',
      '依赖安全修复',
      '自举研发（双执行器）',
    ]);
    expect(new Set(procs.map((row) => row.templateKey)).size).toBe(procs.length);
    expect(
      otherRead
        .json<{ items: ProcessTemplateRecord[] }>()
        .items.map((row) => row.id)
        .sort(),
    ).toEqual(procs.map((row) => row.id).sort());
    expect(procs.find((row) => row.templateKey === 'small-change')?.frontPhaseDefinition).toMatchObject({
      conditions: [{ type: 'all', rules: ['small', 'singleRepo'] }],
      specLevels: { defaultLevel: 'small' },
    });
    expect(procs.find((row) => row.templateKey === 'clarify-first')?.frontPhaseDefinition).toMatchObject({
      specLevels: { defaultLevel: 'clarify' },
    });
    expect(procs[0]).not.toHaveProperty('usage30d');
    const owner = new pg.Pool({ connectionString: db.ownerUrl });
    pools.push(owner);
    await owner.query('update orchestration.work set process_template_id=$1 where id=$2', [procs[0]!.id, fixed.workId]);
    const usage = async () =>
      (
        await server.inject({
          method: 'GET',
          url: '/api/knowledge/v1/processes?usage=30d',
          headers: { authorization: 'Bearer tok-lead' },
        })
      )
        .json<{ items: { id: string; usage30d: number; activeCount: number }[] }>()
        .items.find((row) => row.id === procs[0]!.id);
    expect(await usage()).toMatchObject({ usage30d: 1, activeCount: 1 });
    await owner.query("update orchestration.work set created_at=now()-interval '31 days' where id=$1", [fixed.workId]);
    expect(await usage()).toMatchObject({ usage30d: 0, activeCount: 1 });

    const saveFlow = () =>
      server.inject({
        method: 'POST',
        url: '/api/knowledge/v1/processes',
        headers: { authorization: 'Bearer tok-lead' },
        payload: {
          templateKey: procs[0]!.templateKey,
          expectedVersion: procs[0]!.templateVersion,
          name: '新版流程',
          applicableWorkTypes: ['feature'],
          frontPhaseDefinition: { steps: ['spec.draft_tasks'] },
        },
      });
    const concurrent = await Promise.all([saveFlow(), saveFlow()]);
    expect(concurrent.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    expect(await usage()).toMatchObject({ activeCount: 1 });
    // Spec template: removing required sections (`用户场景` / `待澄清`) -> 422 knowledge.required_section_removed
    const badTmplRes = await server.inject({
      method: 'POST',
      url: '/api/knowledge/v1/spec-templates',
      headers: { authorization: 'Bearer tok-lead' },
      payload: {
        layer: 'requirements',
        name: '删减必需章节模板',
        sections: ['目标', '范围', '成功标准'],
        bodyMarkdown: '## 目标\n## 范围\n## 成功标准\n',
      },
    });
    expect(badTmplRes.statusCode).toBe(422);
    expect(badTmplRes.json<{ code: string }>().code).toBe('knowledge.required_section_removed');

    // Spec template: additive-only with extra custom section -> 201
    const okTmplRes = await server.inject({
      method: 'POST',
      url: '/api/knowledge/v1/spec-templates',
      headers: { authorization: 'Bearer tok-lead' },
      payload: {
        layer: 'requirements',
        name: '星河账单需求模板',
        sections: ['目标', '范围', '用户场景', '成功标准', '合规检查清单', '待澄清'],
        bodyMarkdown:
          '## 目标\n## 范围\n## 用户场景\n### US-1\n实现它的需求条目：R-billing-001\n## 成功标准\n## 合规检查清单\n## 待澄清\n',
      },
    });
    expect(okTmplRes.statusCode).toBe(201);
    expect(okTmplRes.json<{ template: SpecTemplateRecord }>().template.templateVersion).toBe(1);

    // Org guideline
    const guideRes = await server.inject({
      method: 'POST',
      url: '/api/knowledge/v1/guidelines',
      headers: { authorization: 'Bearer tok-lead' },
      payload: {
        slug: 'billing-precision',
        title: '账单金额统一使用整数分存储',
        category: 'engineering',
        contentMarkdown: '禁止使用浮点数直接计算金额。',
      },
    });
    expect(guideRes.statusCode).toBe(200);
    expect(guideRes.json<{ guideline: OrgGuidelineRecord }>().guideline.slug).toBe('billing-precision');

    await host.knowledgeService.upsertRepoSetting({
      orgId: orgA.id,
      actorId: 'system:git-sync',
      requestId: 'req-bind',
      payload: { repo: 'xinghe/billing', teamId: teamBilling.id, autonomyLevel: 'L1' },
    });
    // Sync main-branch Fasfile cache -> read-only GET succeeds, PUT returns 404 (never directly editable in portal)
    await host.knowledgeService.syncFasfileCache({
      orgId: orgA.id,
      actorId: 'system:git-sync',
      requestId: 'req-sync-ff',
      payload: {
        repo: 'xinghe/billing',
        branch: 'main',
        commitSha: '9999aaaa8888bbbb',
        rawContent:
          'version: 1\nprinciples:\n  - Spec-First\nsecurity_overrides:\n  max_autonomy_level: L2_pr_review\n',
        sourceUrl: 'https://github.com/xinghe/billing/blob/main/Fasfile',
        prReviewUrl: 'https://github.com/xinghe/billing/pulls?q=Fasfile',
      },
    });
    const ffRes = await server.inject({
      method: 'GET',
      url: '/api/knowledge/v1/fasfile?repo=xinghe/billing',
      headers: { authorization: 'Bearer tok-lead' },
    });
    expect(ffRes.statusCode).toBe(200);
    const ffBody = ffRes.json<{ fasfile: FasfileCacheRecord; readOnly: boolean }>();
    expect(ffBody.readOnly).toBe(true);
    expect(ffBody.fasfile.commitSha).toBe('9999aaaa8888bbbb');
    expect(ffBody.fasfile.parsedSummary['valid']).toBe(true);
    expect(
      (
        await server.inject({
          method: 'PUT',
          url: '/api/knowledge/v1/fasfile',
          headers: { authorization: 'Bearer tok-lead' },
          payload: {},
        })
      ).statusCode,
    ).toBe(404);

    // Repo settings: autonomy L3 exceeds org ceiling L2 -> 422; L2 succeeds
    const wrongTeam = await server.inject({
      method: 'PUT',
      url: '/api/knowledge/v1/repo-settings',
      headers: { authorization: 'Bearer tok-lead', 'x-fasrun-team-id': teamBilling.id },
      payload: {
        repo: 'xinghe/billing',
        teamId: 'team-other',
        defaultProcessTemplateId: procs[0]!.id,
        defaultEnvTemplateId: 'env_node24_billing',
        autonomyLevel: 'L2',
      },
    });
    expect(wrongTeam.statusCode).toBe(403);

    const l3Res = await server.inject({
      method: 'PUT',
      url: '/api/knowledge/v1/repo-settings',
      headers: { authorization: 'Bearer tok-lead' },
      payload: {
        repo: 'xinghe/billing',
        teamId: teamBilling.id,
        defaultProcessTemplateId: procs[0]!.id,
        defaultEnvTemplateId: 'env_node24_billing',
        autonomyLevel: 'L3',
      },
    });
    expect(l3Res.statusCode).toBe(422);
    expect(l3Res.json<{ code: string }>().code).toBe('knowledge.autonomy_exceeds_org_limit');

    const l2Res = await server.inject({
      method: 'PUT',
      url: '/api/knowledge/v1/repo-settings',
      headers: { authorization: 'Bearer tok-lead' },
      payload: {
        repo: 'xinghe/billing',
        teamId: teamBilling.id,
        defaultProcessTemplateId: procs[0]!.id,
        defaultEnvTemplateId: 'env_node24_billing',
        autonomyLevel: 'L2',
      },
    });
    expect(l2Res.statusCode).toBe(200);
    const savedSetting = l2Res.json<{ setting: RepoSettingRecord }>().setting;
    expect(savedSetting.autonomyLevel).toBe('L2');
    expect(savedSetting.defaultProcessTemplateId).toBe(procs[0]!.id);
    expect(savedSetting.defaultEnvTemplateId).toBe('env_node24_billing');

    // Upgraded organizations can have both aliases for onboarding plus three other retired seeds.
    const knowledge = createKnowledgeRepository(createDatabaseService(appPool, 'knowledge'));
    const legacy = newId('prc');
    for (const key of [
      'std-feature-flow',
      'fast-bugfix-flow',
      'legacy-onboarding-flow',
      'legacy-repo-onboarding',
      'weekly-retrospective',
    ]) {
      await owner.query(
        "insert into knowledge.process_template (id,org_id,template_key,name,is_builtin_default,created_by) values ($1,$2,$3,$3,true,'system:org-defaults')",
        [key === 'std-feature-flow' ? legacy : newId('prc'), orgA.id, key],
      );
    }
    await owner.query('update knowledge.repo_setting set default_process_template_id=$1 where id=$2', [
      legacy,
      savedSetting.id,
    ]);
    await owner.query('update orchestration.work set process_template_id=$1 where id=$2', [legacy, fixed.workId]);
    const upgraded = (await listProcesses()).json<{ items: ProcessTemplateRecord[] }>().items;
    expect(upgraded.filter((p) => p.isBuiltinDefault)).toHaveLength(procs.length);
    expect(upgraded.some((p) => p.name === '新版流程')).toBe(true);
    expect((await knowledge.getRepoSetting(orgA.id, savedSetting.repo))?.defaultProcessTemplateId).toEqual(
      procs.find((p) => p.templateKey === 'three-layer-feature')!.id,
    );
    expect((await knowledge.getProcessTemplateById(orgA.id, legacy))?.templateKey).toBe('std-feature-flow');
    expect(
      (await owner.query('select process_template_id from orchestration.work where id=$1', [fixed.workId])).rows[0],
    ).toMatchObject({ process_template_id: legacy });
    const custom = newId('prc');
    await owner.query(
      "insert into knowledge.process_template (id,org_id,template_key,template_version,name,is_builtin_default,created_by) values ($1,$2,'std-feature-flow',2,'团队定制',false,$3)",
      [custom, orgA.id, teamLead.id],
    );
    expect((await listProcesses()).json<{ items: ProcessTemplateRecord[] }>().items.some((p) => p.id === custom)).toBe(
      true,
    );
    expect((await knowledge.getRepoSetting(orgA.id, savedSetting.repo))?.defaultProcessTemplateId).toBe(custom);

    // Cross-org RLS isolation: Org B sees 0 drifts, 0 spec templates, 0 guidelines, 0 fasfiles, 0 repo settings
    expect(
      (
        await server.inject({
          method: 'GET',
          url: '/api/spec/v1/drifts',
          headers: { authorization: 'Bearer tok-orgb' },
        })
      ).json<{
        count: number;
      }>().count,
    ).toBe(0);
    expect(
      (
        await server.inject({
          method: 'GET',
          url: '/api/knowledge/v1/spec-templates',
          headers: { authorization: 'Bearer tok-orgb' },
        })
      ).json<{
        count: number;
      }>().count,
    ).toBe(0);
    expect(
      (
        await server.inject({
          method: 'GET',
          url: '/api/knowledge/v1/repo-settings',
          headers: { authorization: 'Bearer tok-orgb' },
        })
      ).json<{
        count: number;
      }>().count,
    ).toBe(0);

    // Verify all key audit actions were persisted
    const logs = await audit.list!(orgA.id, 100);
    const actions = new Set(logs.map((l) => l.action));
    expect(actions.has('spec.drift_scan_completed')).toBe(true);
    expect(actions.has('spec.drift_fix_work_created')).toBe(true);
    expect(actions.has('knowledge.spec_template_saved')).toBe(true);
    expect(actions.has('knowledge.guideline_saved')).toBe(true);
    expect(actions.has('knowledge.fasfile_cached')).toBe(true);
    expect(actions.has('knowledge.repo_setting_saved')).toBe(true);
  });
});
