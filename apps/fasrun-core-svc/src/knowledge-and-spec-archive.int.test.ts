// End-to-end PostgreSQL + RLS + CoreHost HTTP + MCP + CLI + Simulator integration test for SF-9 T006 (TC-KNW-001, TC-KNW-002, TC-KNW-003, TC-EXT-003).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AuthService } from '@fasrun/backend-plugin-api';
import { createIdentityDirectoryRepository } from '@fasrun/plugin-identity-backend';
import { createKnowledgeRepository } from '@fasrun/plugin-knowledge-backend';
import {
  createDatabaseService,
  createLocalFileStorage,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import { MCP_PROTOCOL_VERSION_TARGET } from '@fasrun/plugin-entry-common';
import {
  MISSING_TEST_LABEL,
  type CodeMapQueryResult,
  type ContextSourceRecord,
  type KnowledgeChangeProposalRecord,
  type LegacyRepoOnboardingResult,
  type RetrospectiveRecord,
  type WeeklyRetrospectiveReport,
} from '@fasrun/plugin-knowledge-common';
import { createDataFlowEngine, createTwoPhaseController } from '@fasrun/plugin-orchestration-backend';
import { runSpecArchive as runControlPlaneSpecArchive } from '@fasrun/plugin-spec-backend';
import type { ArchivedDesignIndexRecord } from '@fasrun/plugin-spec-common';
import { createExternalContextSimulator, createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));

describe('SF-9 T006 knowledge code map, external context, onboarding/retrospective, and spec archived design index E2E', () => {
  let db: TestDatabase;
  let coreHost: CoreHost;
  let contextSim: Awaited<ReturnType<typeof createExternalContextSimulator>>;
  let storageDir: string;

  let orgId: string;
  const otherOrgId = newId('org');
  const otherMemberId = newId('mem');
  let teamId: string;
  let memberId: string;
  const memberBearer = 't006-member-token';
  const otherOrgBearer = 't006-other-org-token';

  const createWork = async (title: string, repo = 'xinghe/payment-svc') => {
    const authRec = await coreHost.orchestrationRepository.insertWork({
      orgId,
      projectId: 'prj_pay',
      sourceEventKey: `evt:${newId('evt')}`,
      title,
      status: 'front_running',
      phase: 'front',
      triggerMemberId: memberId,
      authorizationRecordId: newId('auth'),
      createdBy: memberId,
      teamId,
      repo,
    });
    return authRec.id;
  };

  beforeAll(async () => {
    db = await createTestDatabase(inject('fasrunPostgres'));
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });
    storageDir = mkdtempSync(join(tmpdir(), 'fasrun-t006-storage-'));

    contextSim = await createExternalContextSimulator({
      expectedBearerToken: 'gateway-readonly-diag-cred',
    });

    const auth: AuthService = {
      authenticate(credential) {
        if (credential === memberBearer) {
          return Promise.resolve({
            principalId: memberId,
            memberId,
            orgId,
            kind: 'member',
            actorDisplay: 'Team Lead',
          });
        }
        if (credential === otherOrgBearer) {
          return Promise.resolve({
            principalId: otherMemberId,
            memberId: otherMemberId,
            orgId: otherOrgId,
            kind: 'member',
            actorDisplay: 'Other Org Member',
          });
        }
        return Promise.reject(new Error('invalid token'));
      },
      authorize: () => Promise.resolve({ allowed: true }),
    };

    coreHost = createCoreHost({
      env: {
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_HOST: '127.0.0.1',
        FASRUN_CORE_PORT: '0',
        FASRUN_CORE_STORAGE_DIR: storageDir,
      },
      logger: pino({ level: 'silent' }),
      auth,
      resolveContextSourceGatewayCredential: () => Promise.resolve('gateway-readonly-diag-cred'),
    });
    await coreHost.backend.start();
    const seedPool = new pg.Pool({ connectionString: db.appUrl });
    try {
      const directory = createIdentityDirectoryRepository(createDatabaseService(seedPool, 'identity'));
      const createdBy = 'system:test';
      await directory.createOrganization({ id: otherOrgId, name: 'Other', slug: 'other', createdBy });
      await directory.createMember({
        orgId: otherOrgId,
        id: otherMemberId,
        name: 'Other',
        email: 'other@example.test',
        createdBy: 'sys',
      });
      orgId = (await directory.createOrganization({ name: '星河', slug: 'xinghe', createdBy })).id;
      teamId = (await directory.createTeam({ orgId, name: '开发团队', slug: 'developers', createdBy })).id;
      memberId = (
        await directory.createMember({
          orgId,
          name: '成员',
          email: 'lead@example.test',
          externalSubject: 'team-lead',
          createdBy,
        })
      ).id;
      await directory.addMemberToTeam({ orgId, memberId, teamId, createdBy });
      await createKnowledgeRepository(createDatabaseService(seedPool, 'knowledge')).upsertRepoSetting({
        orgId,
        repo: 'xinghe/fasrun-demo',
        teamId,
        defaultProcessTemplateId: null,
        defaultEnvTemplateId: null,
        autonomyLevel: 'L1',
        createdBy: memberId,
      });
    } finally {
      await seedPool.end();
    }

    // Seed org content-exclusion policy excluding `secrets/**`
    const prop = await coreHost.securityPolicyService.proposeChange({
      orgId,
      proposedBy: memberId,
      requestId: newId('req'),
      payload: {
        category: 'content_exclusion',
        scopeType: 'organization',
        scopeRefId: orgId,
        name: 'Exclude secrets path',
        rulePayload: { excludedPaths: ['secrets/**'] },
      },
    });
    await coreHost.securityPolicyService.confirmProposal({
      orgId,
      proposalId: prop.id,
      confirmedBy: newId('usr'),
      requestId: newId('req'),
    });
  });

  afterAll(async () => {
    await coreHost?.stop().catch(() => undefined);
    await contextSim?.close().catch(() => undefined);
    await db?.drop().catch(() => undefined);
    if (storageDir) rmSync(storageDir, { recursive: true, force: true });
  });

  it('TC-KNW-001 incrementally updates trunk code map without LLM, excludes secrets/**, queries via MCP, and sorts works by triage confidence', async () => {
    const updateRes = await coreHost.backend.server.inject({
      method: 'POST',
      url: '/api/knowledge/v1/code-map/update',
      headers: { authorization: `Bearer ${memberBearer}` },
      payload: {
        repo: 'xinghe/payment-svc',
        branch: 'main',
        commitSha: '1111aaaa',
        files: {
          'package.json': JSON.stringify({ scripts: { build: 'pnpm build', test: 'pnpm test' } }),
          'src/billing/charge.ts':
            'export async function chargeCard(cents: number): Promise<boolean> { return cents > 0; }',
          'src/billing/charge.test.ts':
            '// Covers R-billing-002.S1 and TC-KNW-001\nimport { chargeCard } from "./charge.js";',
          'secrets/stripe.key': 'export const LIVE_KEY = "excluded";',
        },
      },
    });
    expect(updateRes.statusCode).toBe(200);
    const updatedBody = updateRes.json<{ codeMap: { mapDocument: { llmInvoked: boolean }; dataRef: string } }>();
    expect(updatedBody.codeMap.mapDocument.llmInvoked).toBe(false);
    expect(JSON.stringify(updatedBody.codeMap)).not.toContain('secrets/stripe.key');

    // Query via MCP knowledge.query_code_map
    await coreHost.knowledgeService.upsertRepoSetting({
      orgId,
      actorId: memberId,
      requestId: newId('req'),
      payload: { repo: 'xinghe/payment-svc', teamId, autonomyLevel: 'L1' },
    });
    const mcpRes = await coreHost.backend.server.inject({
      method: 'POST',
      url: '/api/entry/v1/mcp',
      headers: {
        authorization: `Bearer ${memberBearer}`,
        'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET,
      },
      payload: {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'knowledge.query_code_map',
          arguments: { repo: 'xinghe/payment-svc', modulePath: 'src/billing' },
        },
      },
    });
    expect(mcpRes.statusCode).toBe(200);
    const mcpData = mcpRes.json<{ result?: { structuredContent?: CodeMapQueryResult } }>().result?.structuredContent;
    expect(mcpData?.modules).toHaveLength(1);
    expect(mcpData?.modules[0]?.exportedSymbols[0]?.name).toBe('chargeCard');
    expect(mcpData?.modules[0]?.specReferences).toContain('TC-KNW-001');

    // Triage confidence recording & sorting (low -> medium -> high) without reducing gates

    const wHigh = await createWork('High confidence tweak');
    const wLow = await createWork('Low confidence ambiguous ticket');
    const wMed = await createWork('Medium confidence ticket');

    await coreHost.backend.server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/works/${wHigh}/triage-confidence`,
      headers: { authorization: `Bearer ${memberBearer}` },
      payload: { confidence: 'high', reason: 'Clear spec and repro test' },
    });
    const lowRes = await coreHost.backend.server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/works/${wLow}/triage-confidence`,
      headers: { authorization: `Bearer ${memberBearer}` },
      payload: { confidence: 'low', reason: 'Missing acceptance criteria' },
    });
    expect(lowRes.statusCode).toBe(200);
    const lowBody = lowRes.json<{
      work: { status: string; triageConfidence: string };
      enteredClarificationLoop: boolean;
      canReduceRequiredGates: boolean;
    }>();
    expect(lowBody.enteredClarificationLoop).toBe(true);
    expect(lowBody.work.status).toBe('waiting_human_gate');
    expect(lowBody.canReduceRequiredGates).toBe(false);

    await coreHost.backend.server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/works/${wMed}/triage-confidence`,
      headers: { authorization: `Bearer ${memberBearer}` },
      payload: { confidence: 'medium', reason: 'Minor edge case open' },
    });

    const sortedRes = await coreHost.backend.server.inject({
      method: 'GET',
      url: '/api/orchestration/v1/works?sort=confidence',
      headers: { authorization: `Bearer ${memberBearer}` },
    });
    expect(sortedRes.statusCode).toBe(200);
    const sortedIds = sortedRes
      .json<{ items: Array<{ id: string }> }>()
      .items.filter((w) => [wHigh, wLow, wMed].includes(w.id))
      .map((w) => w.id);
    expect(sortedIds).toEqual([wLow, wMed, wHigh]);
  });

  it('TC-EXT-003 queries read-only service catalog and online diagnostic sources via MCP with exclusion, audit, and 403 write denial', async () => {
    const regDiag = await coreHost.backend.server.inject({
      method: 'POST',
      url: '/api/knowledge/v1/context-sources',
      headers: { authorization: `Bearer ${memberBearer}` },
      payload: {
        name: 'Online Diagnostics E2E',
        sourceKind: 'diagnostic_errors',
        adapterKey: 'http-readonly',
        endpointUrl: contextSim.diagnosticUrl,
        integrationId: newId('int'),
        readOnly: true,
        cacheTtlSeconds: 120,
      },
    });
    expect(regDiag.statusCode).toBe(201);
    const diagSource = regDiag.json<{ source: ContextSourceRecord }>().source;

    // Query via MCP knowledge.query_external_context
    const mcpQuery = await coreHost.backend.server.inject({
      method: 'POST',
      url: '/api/entry/v1/mcp',
      headers: {
        authorization: `Bearer ${memberBearer}`,
        'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET,
      },
      payload: {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'knowledge.query_external_context',
          arguments: {
            sourceId: diagSource.id,
            query: 'CheckoutController',
            workId: await createWork('诊断请求', 'xinghe/fasrun-demo'),
          },
        },
      },
    });
    expect(mcpQuery.statusCode).toBe(200);
    const result = mcpQuery.json<{
      result?: {
        structuredContent?: {
          trust: string;
          readOnly: boolean;
          excludedCount: number;
          items: Array<{ path?: string }>;
        };
      };
    }>().result?.structuredContent;
    expect(result?.trust).toBe('untrusted');
    expect(result?.readOnly).toBe(true);
    expect(result?.excludedCount).toBe(1);
    expect(result?.items).toHaveLength(1);

    // Attempt write operation -> 403 knowledge.diagnostic_source_readonly
    const writeAttempt = await coreHost.backend.server.inject({
      method: 'POST',
      url: '/api/knowledge/v1/context-sources/query',
      headers: { authorization: `Bearer ${memberBearer}` },
      payload: {
        sourceId: diagSource.id,
        operation: 'write',
        query: 'mutate prod config',
      },
    });
    expect(writeAttempt.statusCode).toBe(403);
    expect(writeAttempt.json<{ code: string }>().code).toBe('knowledge.diagnostic_source_readonly');

    // Verify audit records persisted in PostgreSQL governance.audit_event
    const rawPool = new pg.Pool({ connectionString: db.ownerUrl });
    try {
      const auditRows = await rawPool.query<{ action: string }>(
        `SELECT action FROM governance.audit_event WHERE org_id = $1 AND action LIKE 'knowledge.diagnostic_context.%'`,
        [orgId],
      );
      const types = new Set(auditRows.rows.map((r) => r.action));
      expect(types.has('knowledge.diagnostic_context.queried')).toBe(true);
      expect(types.has('knowledge.diagnostic_context.write_denied')).toBe(true);
    } finally {
      await rawPool.end();
    }
  });

  it('TC-KNW-002 runs legacy onboarding, retrospective summaries, human-approved knowledge proposals, and weekly report without code PRs', async () => {
    const onboardRes = await coreHost.backend.server.inject({
      method: 'POST',
      url: '/api/knowledge/v1/onboarding/draft',
      headers: { authorization: `Bearer ${memberBearer}` },
      payload: {
        repo: 'xinghe/legacy-crm',
        files: {
          'package.json': JSON.stringify({ scripts: { build: 'tsc', test: 'vitest run' } }),
          'src/leads/lead.ts': 'export function scoreLead(): number { return 1; }',
          'src/accounts/account.ts': 'export function syncAccount(): void {}',
          'src/accounts/account.test.ts': 'test("sync", () => {})',
        },
      },
    });
    expect(onboardRes.statusCode).toBe(200);
    const onboarding = onboardRes.json<{ onboarding: LegacyRepoOnboardingResult }>().onboarding;
    expect(onboarding.gateTimeoutHours).toBe(72);
    expect(onboarding.fasfileDraftPr.fasfileYaml).toContain('xinghe/legacy-crm');
    const leadsDraft = onboarding.capabilitySpecPrs.find((c) => c.capability === 'leads');
    expect(leadsDraft?.markdown).toContain(MISSING_TEST_LABEL);

    // Archive retrospective + 2 proposals
    const retroRes = await coreHost.backend.server.inject({
      method: 'POST',
      url: '/api/knowledge/v1/retrospectives',
      headers: { authorization: `Bearer ${memberBearer}` },
      payload: {
        workId: await createWork('Migrate CRM auth middleware', 'xinghe/legacy-crm'),
        repo: 'xinghe/legacy-crm',
        workTitle: 'Migrate CRM auth middleware',
        repairReasons: ['Missing migration-check validation'],
        clarificationQuestions: ['Confirm legacy token expiry'],
        rejectionReasons: ['Missing RLS negative test'],
        stageDurationsMs: { front: 3000, execution: 9000 },
        proposals: [
          {
            targetKind: 'process_template',
            targetRef: 'crm-migration-flow',
            title: 'CRM Migration Flow',
            rationale: 'Add mandatory RLS check gate',
            proposedPayload: { gateTimeoutHours: 48, maxReplans: 2, applicableWorkTypes: ['maintenance'] },
          },
          {
            targetKind: 'fasfile',
            targetRef: 'xinghe/legacy-crm',
            title: 'Require RLS test in Fasfile',
            rationale: 'Catch missing RLS tests early',
            proposedPayload: { fasfilePatch: 'review_rules:\n  - domain: security\n    severity: blocking' },
          },
        ],
      },
    });
    expect(retroRes.statusCode).toBe(201);
    const created = retroRes.json<{
      retrospective: RetrospectiveRecord;
      proposals: KnowledgeChangeProposalRecord[];
    }>();
    expect(created.proposals).toHaveLength(2);

    // Before approval: process template does NOT exist yet!
    const beforeTemplates = await coreHost.knowledgeService.listProcessTemplates(orgId);
    expect(beforeTemplates.some((t) => t.templateKey === 'crm-migration-flow')).toBe(false);

    // Human approves process_template proposal -> new process template version is created
    const approveProc = await coreHost.backend.server.inject({
      method: 'POST',
      url: `/api/knowledge/v1/change-proposals/${created.proposals[0]!.id}/approve`,
      headers: { authorization: `Bearer ${memberBearer}` },
      payload: { reviewNote: 'Approved by team lead' },
    });
    expect(approveProc.statusCode).toBe(200);
    const afterTemplates = await coreHost.knowledgeService.listProcessTemplates(orgId);
    expect(afterTemplates.some((t) => t.templateKey === 'crm-migration-flow')).toBe(true);

    // Human approves fasfile proposal -> produces pending PR draft only
    const approveFasfile = await coreHost.backend.server.inject({
      method: 'POST',
      url: `/api/knowledge/v1/change-proposals/${created.proposals[1]!.id}/approve`,
      headers: { authorization: `Bearer ${memberBearer}` },
      payload: {},
    });
    expect(approveFasfile.statusCode).toBe(200);
    expect(
      approveFasfile.json<{ proposal: KnowledgeChangeProposalRecord }>().proposal.appliedResult?.[
        'directlyModifiedMainBranch'
      ],
    ).toBe(false);

    // Mark eval candidate + weekly report (opensCodePr: false)
    const evalRes = await coreHost.backend.server.inject({
      method: 'POST',
      url: `/api/knowledge/v1/retrospectives/${created.retrospective.id}/eval-candidate`,
      headers: { authorization: `Bearer ${memberBearer}` },
      payload: { evalCandidate: true },
    });
    expect(evalRes.statusCode).toBe(200);

    const weeklyRes = await coreHost.backend.server.inject({
      method: 'POST',
      url: '/api/knowledge/v1/retrospectives/weekly-report',
      headers: { authorization: `Bearer ${memberBearer}` },
      payload: {},
    });
    expect(weeklyRes.statusCode).toBe(200);
    const report = weeklyRes.json<{ report: WeeklyRetrospectiveReport }>().report;
    expect(report.opensCodePr).toBe(false);
    expect(report.codePrsCreated).toBe(0);
    expect(report.evalCandidateCount).toBeGreaterThanOrEqual(1);
  });

  it('TC-KNW-003 indexes archived design.md across multiple capabilities, queries via HTTP & MCP, loads trusted read-only reference into planner context, and isolates orgs via RLS', async () => {
    const changeFiles: Record<string, string> = {
      'config.yaml': 'version: 1\nallowedPaths:\n  - plugins/\n',
      'changes/SF-88-ext-design/requirements.md': [
        '# 需求：归档设计索引验证',
        '## 目标',
        '验证归档后按能力索引设计决策。',
        '## 范围',
        'connect 与 orchestration。',
        '## 用户场景',
        '',
        '### US-1 检索历史设计（P1）',
        '作为研发，我要在规划新工作时读取归档历史设计。',
        '实现它的需求条目：R-connect-088、R-orchestration-088',
        '',
        '## 成功标准',
        '- 规划新工作自动加载历史设计',
        '## 待澄清',
      ].join('\n'),
      'changes/SF-88-ext-design/design.md': [
        '# 设计：归档设计索引验证',
        '## 背景与约束',
        '参考架构。',
        '## 方案',
        '### D-1 连接网关隔离设计',
        '对应需求：R-connect-088',
        '做法：连接网关无直连数据库，凭据仅以信封加密落库。',
        '### D-2 编排规划上下文历史参考',
        '对应需求：R-orchestration-088',
        '做法：规划阶段按能力加载归档 design.md 标记为 trusted_reference。',
        '## 接口与数据的变化',
        '无',
        '## 影响范围',
        'connect、orchestration',
        '## 风险与回退',
        '低风险',
        '## 项目长期约束检查',
        '通过',
      ].join('\n'),
      'changes/SF-88-ext-design/tasks.md': [
        '# 任务：归档设计索引验证',
        '- [x] T001 实现归档索引 — 对应 R-connect-088、R-orchestration-088、D-1、D-2；修改范围 plugins/spec/；用例 TC-KNW-003',
      ].join('\n'),
      'changes/SF-88-ext-design/specs/connect/spec.md': [
        '## ADDED Requirements',
        '',
        '### Requirement: R-connect-088 网关隔离',
        '网关无直连库。',
        '#### Scenario: R-connect-088.S1 隔离校验',
        '- GIVEN 网关启动',
        '- WHEN 处理事件',
        '- THEN 不直连数据库',
      ].join('\n'),
      'changes/SF-88-ext-design/specs/orchestration/spec.md': [
        '## ADDED Requirements',
        '',
        '### Requirement: R-orchestration-088 规划参考',
        '规划自动加载历史设计。',
        '#### Scenario: R-orchestration-088.S1 加载参考',
        '- GIVEN 能力已归档设计',
        '- WHEN 规划新工作',
        '- THEN 加载只读参考',
      ].join('\n'),
    };

    // 1. Archive via control-plane step -> writes spec.archived_design_index for BOTH connect & orchestration
    const archived = await runControlPlaneSpecArchive({
      orgId,
      workId: newId('wrk'),
      repo: 'xinghe/fasrun-demo',
      changeDir: 'SF-88-ext-design',
      files: changeFiles,
      date: '2026-12-17',
      actorId: memberId,
      requestId: newId('req'),
      archivedDesignIndexService: coreHost.archivedDesignIndexService,
    });
    expect(archived.ok).toBe(true);

    // 2. Query via HTTP GET /api/spec/v1/archived-designs?capability=connect & orchestration
    const connectRes = await coreHost.backend.server.inject({
      method: 'GET',
      url: '/api/spec/v1/archived-designs?capability=connect',
      headers: { authorization: `Bearer ${memberBearer}` },
    });
    expect(connectRes.statusCode).toBe(200);
    const connectItems = connectRes.json<{ items: ArchivedDesignIndexRecord[] }>().items;
    expect(connectItems).toHaveLength(1);
    expect(connectItems[0]?.changeId).toBe('SF-88');
    expect(connectItems[0]?.capabilities).toEqual(['connect', 'orchestration']);
    expect(connectItems[0]?.trust).toBe('trusted_reference');
    expect(connectItems[0]?.readOnly).toBe(true);
    expect(connectItems[0]?.mandatoryConstraint).toBe(false);

    // Other org cannot see org's archived design index (RLS)
    const otherOrgRes = await coreHost.backend.server.inject({
      method: 'GET',
      url: '/api/spec/v1/archived-designs?capability=connect',
      headers: { authorization: `Bearer ${otherOrgBearer}` },
    });
    expect(otherOrgRes.statusCode).toBe(200);
    expect(otherOrgRes.json<{ count: number }>().count).toBe(0);

    // Query via MCP spec.query_archived_designs
    const mcpDesigns = await coreHost.backend.server.inject({
      method: 'POST',
      url: '/api/entry/v1/mcp',
      headers: {
        authorization: `Bearer ${memberBearer}`,
        'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET,
      },
      payload: {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'spec.query_archived_designs',
          arguments: { capability: 'orchestration' },
        },
      },
    });
    expect(mcpDesigns.statusCode).toBe(200);
    const mcpBody = mcpDesigns.json<{
      result?: { structuredContent?: { count: number; items: ArchivedDesignIndexRecord[] } };
    }>().result?.structuredContent;
    expect(mcpBody?.count).toBe(1);
    expect(mcpBody?.items[0]?.designItems.map((d) => d.designId)).toEqual(['D-1', 'D-2']);

    // 3. Planning a new work for capability `connect` automatically loads historical design as trusted read-only reference
    const dataFlowEngine = createDataFlowEngine({
      repository: coreHost.orchestrationRepository,
      fileStorage: createLocalFileStorage(storageDir),
      audit: { record: () => Promise.resolve() },
    });
    const insertedWork = await coreHost.orchestrationRepository.insertWork({
      orgId,
      projectId: 'prj_1',
      sourceEventKey: `evt:${newId('evt')}`,
      title: 'Extend connect webhooks',
      status: 'front_running',
      phase: 'front',
      triggerMemberId: memberId,
      authorizationRecordId: newId('auth'),
      createdBy: memberId,
      repo: 'xinghe/fasrun',
    });
    const newWorkId = insertedWork.id;
    const confirmedSpec = await dataFlowEngine.confirmObject({
      orgId,
      workId: newWorkId,
      logicalId: 'req-new-connect',
      kind: 'spec_requirements',
      content: 'New connect feature requirements',
      confirmedBy: memberId,
    });
    const controller = createTwoPhaseController({
      repository: coreHost.orchestrationRepository,
      dataFlowEngine,
      authz: { check: () => Promise.resolve({ allowed: true }) } as never,
      authorizationService: {
        getRecord: () =>
          Promise.resolve({
            id: newId('auth'),
            orgId,
            policyVersion: 'v1',
            scopeType: 'project',
            scopeRefId: 'prj_1',
            requestStrength: 'explicit',
            matchedRule: 'builtin.work.create',
            principalId: memberId,
            source: 'workbench',
            grantedPermissions: ['work.create'],
            receiveScope: ['prj_1'],
            revokedAt: null,
            revokedBy: null,
            revokeReason: null,
            createdAt: new Date().toISOString(),
            createdBy: memberId,
          }),
      } as never,
      planner: { plan: () => Promise.reject(new Error('not invoked')) },
      audit: { record: () => Promise.resolve() },
      loadHistoricalDesignsByCapabilities: async (oId, caps, repo) => {
        const seen = new Map<string, ArchivedDesignIndexRecord>();
        for (const cap of caps) {
          const rows = await coreHost.archivedDesignIndexService.queryByCapability(
            oId,
            cap,
            repo ? { repo } : undefined,
          );
          for (const r of rows) seen.set(r.id, r);
        }
        return [...seen.values()].map((r) => ({
          changeId: r.changeId,
          archivedDate: r.archivedDate,
          archivePath: r.archivePath,
          capabilities: r.capabilities,
          dataRef: r.dataRef,
          trust: 'trusted_reference' as const,
          readOnly: true as const,
          mandatoryConstraint: false as const,
          summary: r.summary,
          designItems: r.designItems,
        }));
      },
    });

    const plannerCtx = await controller.buildTrustedPlannerContext({
      orgId,
      work: {
        workKey: 'WRK-1001',
        workSeq: 1001,
        id: newWorkId,
        orgId,
        projectId: 'prj_1',
        sourceEventKey: 'k2',
        title: 'New connect work',
        status: 'front_running',
        phase: 'front',
        triggerMemberId: memberId,
        authorizationRecordId: newId('auth'),
        currentCfvId: null,
        replanCount: 0,
        maxReplans: 2,
        pendingHumanItems: [],
        repo: 'xinghe/fasrun-demo',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        createdBy: memberId,
        version: 1,
      },
      workflowVersion: 'wf-1',
      envTemplateVersion: 'env-1',
      confirmedSpecRefs: [{ layer: 'requirements', dataRef: confirmedSpec.dataRef }],
      capabilities: ['connect'],
    });
    expect(plannerCtx.historicalDesignRefs).toHaveLength(1);
    expect(plannerCtx.historicalDesignRefs?.[0]?.changeId).toBe('SF-88');
    expect(plannerCtx.historicalDesignRefs?.[0]?.trust).toBe('trusted_reference');
    expect(plannerCtx.historicalDesignRefs?.[0]?.readOnly).toBe(true);
    expect(plannerCtx.historicalDesignRefs?.[0]?.mandatoryConstraint).toBe(false);
  });
});
