// Unit tests for SF-9 T006 M5 knowledge: deterministic code maps, read-only external context/diagnostic sources, legacy onboarding, retrospectives, and change proposals (TC-KNW-001, TC-KNW-002, TC-EXT-003).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { FasrunError, newId } from '@fasrun/contracts-core';
import {
  BUILT_IN_DEFAULT_PROCESS_TEMPLATES,
  MISSING_TEST_LABEL,
  type ContextCacheRecord,
  type ContextSourceRecord,
  type KnowledgeChangeProposalRecord,
  type ProcessTemplateRecord,
  type RepoCodeMapRecord,
  type RetrospectiveRecord,
} from '@fasrun/plugin-knowledge-common';
import { createExternalContextSimulator } from '@fasrun/test-utils';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import type { M5KnowledgeRepository } from '../infrastructure/m5-knowledge-repository.js';
import { registerM5KnowledgeRoutes } from './m5-knowledge-routes.js';
import {
  buildOrUpdateCodeMapDocument,
  createCodeMapService,
  createUpdateCodeMapStepEntry,
  matchesCodeMapExcludedPath,
} from './code-map-engine.js';
import { createExternalContextSourceService } from './context-source-service.js';
import type { KnowledgeGovernanceService } from './knowledge-service.js';
import {
  createOnboardingAndRetrospectiveService,
  resolveLegacyOnboardingDeltaCompatibility,
} from './onboarding-retrospective-service.js';

function createMemoryAudit(): { audit: AuditService; events: Array<{ event: string; payload: unknown }> } {
  const events: Array<{ event: string; payload: unknown }> = [];
  const audit: AuditService = {
    record(_ctx, event, payload) {
      events.push({ event, payload });
      return Promise.resolve();
    },
  };
  return { audit, events };
}

function createInMemoryM5Repo(): M5KnowledgeRepository {
  const codeMaps: RepoCodeMapRecord[] = [];
  const sources = new Map<string, ContextSourceRecord>();
  const caches = new Map<string, ContextCacheRecord>();
  const retros = new Map<string, RetrospectiveRecord>();
  const proposals = new Map<string, KnowledgeChangeProposalRecord>();

  return {
    upsertCodeMap(input) {
      const now = new Date().toISOString();
      const rec: RepoCodeMapRecord = {
        id: newId('rcm'),
        orgId: input.orgId,
        repo: input.repo,
        branch: input.branch,
        commitSha: input.commitSha,
        baseCommitSha: input.baseCommitSha,
        dataRef: input.dataRef,
        mapDocument: input.mapDocument,
        excludedPatterns: [...input.excludedPatterns],
        fileCount: input.fileCount,
        symbolCount: input.symbolCount,
        createdAt: now,
        updatedAt: now,
        createdBy: input.createdBy,
        version: 1,
      };
      codeMaps.unshift(rec);
      return Promise.resolve(rec);
    },
    getLatestCodeMap(orgId, repo, branch = 'main') {
      return Promise.resolve(codeMaps.find((m) => m.orgId === orgId && m.repo === repo && m.branch === branch));
    },
    listCodeMaps(orgId, repo) {
      return Promise.resolve(codeMaps.filter((m) => m.orgId === orgId && (!repo || m.repo === repo)));
    },
    insertContextSource(input) {
      const now = new Date().toISOString();
      const rec: ContextSourceRecord = {
        id: newId('cxs'),
        orgId: input.orgId,
        name: input.name,
        sourceKind: input.sourceKind,
        adapterKey: input.adapterKey,
        endpointUrl: input.endpointUrl,
        integrationId: input.integrationId,
        readOnly: input.readOnly,
        cacheTtlSeconds: input.cacheTtlSeconds,
        enabled: true,
        config: { ...input.config },
        createdAt: now,
        updatedAt: now,
        createdBy: input.createdBy,
        version: 1,
      };
      sources.set(`${input.orgId}:${rec.id}`, rec);
      return Promise.resolve(rec);
    },
    getContextSourceById(orgId, sourceId) {
      return Promise.resolve(sources.get(`${orgId}:${sourceId}`));
    },
    listContextSources(orgId, kind) {
      return Promise.resolve(
        [...sources.values()].filter((s) => s.orgId === orgId && (!kind || s.sourceKind === kind)),
      );
    },
    getContextCache(orgId, sourceId, queryKey) {
      return Promise.resolve(caches.get(`${orgId}:${sourceId}:${queryKey}`));
    },
    upsertContextCache(input) {
      const rec: ContextCacheRecord = {
        id: newId('cxc'),
        orgId: input.orgId,
        sourceId: input.sourceId,
        queryKey: input.queryKey,
        dataRef: input.dataRef,
        sourceLabel: input.sourceLabel,
        trust: 'untrusted',
        fetchedAt: input.fetchedAt.toISOString(),
        expiresAt: input.expiresAt.toISOString(),
        payloadSummary: { ...input.payloadSummary },
        excludedCount: input.excludedCount,
        createdAt: new Date().toISOString(),
        createdBy: input.createdBy,
      };
      caches.set(`${input.orgId}:${input.sourceId}:${input.queryKey}`, rec);
      return Promise.resolve(rec);
    },
    upsertRetrospective(input) {
      const now = new Date().toISOString();
      const rec: RetrospectiveRecord = {
        id: newId('rtr'),
        orgId: input.orgId,
        workId: input.workId,
        repo: input.repo,
        workTitle: input.workTitle,
        repairReasons: [...input.repairReasons],
        clarificationQuestions: [...input.clarificationQuestions],
        rejectionReasons: [...input.rejectionReasons],
        stageDurationsMs: { ...input.stageDurationsMs },
        feedbackSummary: { ...input.feedbackSummary },
        summaryMarkdown: input.summaryMarkdown,
        evalCandidate: input.evalCandidate,
        createdAt: now,
        updatedAt: now,
        createdBy: input.createdBy,
        version: 1,
      };
      retros.set(`${input.orgId}:${rec.id}`, rec);
      return Promise.resolve(rec);
    },
    getRetrospectiveById(orgId, retrospectiveId) {
      return Promise.resolve(retros.get(`${orgId}:${retrospectiveId}`));
    },
    listRetrospectives(orgId, filter) {
      return Promise.resolve(
        [...retros.values()].filter((r) => r.orgId === orgId && (!filter?.evalCandidateOnly || r.evalCandidate)),
      );
    },
    setRetrospectiveEvalCandidate(orgId, retrospectiveId, evalCandidate) {
      const existing = retros.get(`${orgId}:${retrospectiveId}`);
      if (!existing) return Promise.resolve(undefined);
      const updated = { ...existing, evalCandidate, version: existing.version + 1 };
      retros.set(`${orgId}:${retrospectiveId}`, updated);
      return Promise.resolve(updated);
    },
    insertChangeProposal(input) {
      const now = new Date().toISOString();
      const rec: KnowledgeChangeProposalRecord = {
        id: newId('kcp'),
        orgId: input.orgId,
        retrospectiveId: input.retrospectiveId,
        workId: input.workId,
        targetKind: input.targetKind,
        targetRef: input.targetRef,
        title: input.title,
        rationale: input.rationale,
        proposedPayload: { ...input.proposedPayload },
        status: 'proposed',
        trust: 'untrusted',
        reviewedBy: null,
        reviewedAt: null,
        reviewNote: null,
        appliedResult: null,
        createdAt: now,
        updatedAt: now,
        createdBy: input.createdBy,
        version: 1,
      };
      proposals.set(`${input.orgId}:${rec.id}`, rec);
      return Promise.resolve(rec);
    },
    getChangeProposalById(orgId, proposalId) {
      return Promise.resolve(proposals.get(`${orgId}:${proposalId}`));
    },
    listChangeProposals(orgId, status) {
      return Promise.resolve(
        [...proposals.values()].filter((p) => p.orgId === orgId && (!status || p.status === status)),
      );
    },
    updateChangeProposalDecision(input) {
      const existing = proposals.get(`${input.orgId}:${input.proposalId}`);
      if (!existing) return Promise.resolve(undefined);
      const updated: KnowledgeChangeProposalRecord = {
        ...existing,
        status: input.status,
        reviewedBy: input.reviewedBy,
        reviewedAt: input.reviewedAt.toISOString(),
        reviewNote: input.reviewNote,
        appliedResult: input.appliedResult ? { ...input.appliedResult } : null,
        version: existing.version + 1,
      };
      proposals.set(`${input.orgId}:${input.proposalId}`, updated);
      return Promise.resolve(updated);
    },
  };
}

describe('SF-9 T006 M5 knowledge unit suite', () => {
  it('reuses unchanged tree-sitter results and prunes deleted or newly excluded paths', async () => {
    const service = createCodeMapService({ repository: createInMemoryM5Repo(), audit: createMemoryAudit().audit });
    const parsed: string[][] = [];
    const update = (commitSha: string, files: Record<string, string>, excludedPatterns: string[]) =>
      service.updateCodeMap({
        orgId: 'org_trunk',
        actorId: 'member',
        requestId: newId('req'),
        payload: { repo: 'org/demo', branch: 'main', commitSha, files, excludedPatterns, deletedFiles: [] },
        trunk: {
          excludedCount: 0,
          parse: (changes) => {
            parsed.push(Object.keys(changes).sort());
            return Promise.resolve(
              Object.fromEntries(
                Object.keys(changes).map((filePath) => [
                  filePath,
                  [
                    {
                      name: 'Foo',
                      kind: 'function' as const,
                      signature: 'Foo',
                      filePath,
                      line: 1,
                      exported: true as const,
                    },
                  ],
                ]),
              ),
            );
          },
        },
      });
    await update('aaaa0001', { 'src/foo.ts': 'a', 'legacy.ts': 'b', 'private/x.ts': 'c', 'secret.env': 'redacted' }, [
      '*.env',
    ]);
    const result = await update('aaaa0002', { 'src/foo.ts': 'a', 'src/bar.ts': 'new', 'private/x.ts': 'c' }, [
      'private/**',
    ]);
    expect(parsed).toEqual([['legacy.ts', 'private/x.ts', 'src/foo.ts'], ['src/bar.ts']]);
    expect(result.symbolCount).toBe(2);
    expect(Object.keys(result.mapDocument.fileHashes!).sort()).toEqual(['src/bar.ts', 'src/foo.ts']);
    expect(result.mapDocument.llmInvoked).toBe(false);
  });
  it('TC-KNW-001 deterministically builds & incrementally updates trunk code map without LLM and excludes content-excluded paths', async () => {
    expect(matchesCodeMapExcludedPath('secrets/prod.env', ['secrets/**'])).toBe(true);
    expect(matchesCodeMapExcludedPath('src/billing/invoice.ts', ['secrets/**'])).toBe(false);

    const repo = createInMemoryM5Repo();
    const { audit } = createMemoryAudit();
    const service = createCodeMapService({
      repository: repo,
      audit,
      resolveOrgExcludedPaths: () => Promise.resolve(['secrets/**', '*.env']),
    });
    const step = createUpdateCodeMapStepEntry(() => service);
    expect(step.deterministic).toBe(true);
    expect(step.kind).toBe('system');

    const orgId = newId('org');
    const stepOut = await step.execute({
      orgId,
      workId: newId('wrk'),
      actorId: newId('usr'),
      requestId: newId('req'),
      inputs: {
        repo: 'xinghe/billing-api',
        branch: 'main',
        commitSha: 'aaaa1111',
        files: {
          'package.json': JSON.stringify({ scripts: { build: 'tsc', test: 'vitest run' } }),
          'src/billing/invoice.ts': `import { taxRate } from './tax.js';\nexport function calculateInvoice(amount: number): number { return amount * taxRate; }\nexport interface InvoiceSummary { total: number; }`,
          'src/billing/invoice.test.ts': `// Covers R-billing-001.S1 and TC-BILL-001\nimport { calculateInvoice } from './invoice.js';`,
          'secrets/api-keys.ts': `export const SECRET_KEY = 'never-indexed';`,
          'prod.env': `DB_PASS=excluded`,
        },
      },
    });
    expect(stepOut.outputs['llmInvoked']).toBe(false);
    expect(stepOut.outputs['incremental']).toBe(false);

    // Incremental update on commit bbbb2222 adding a Python module
    const second = await service.updateCodeMap({
      orgId,
      actorId: newId('usr'),
      requestId: newId('req'),
      payload: {
        repo: 'xinghe/billing-api',
        branch: 'main',
        commitSha: 'bbbb2222',
        files: {
          'src/analytics/score.py': `import math\ndef compute_score(x: int) -> float:\n  return float(x)`,
        },
        deletedFiles: [],
        excludedPatterns: [],
      },
    });
    expect(second.mapDocument.incremental).toBe(true);
    expect(second.mapDocument.baseCommitSha).toBe('aaaa1111');
    expect(second.mapDocument.llmInvoked).toBe(false);
    expect(JSON.stringify(second.mapDocument)).not.toContain('secrets/api-keys.ts');
    expect(JSON.stringify(second.mapDocument)).not.toContain('prod.env');

    const queried = await service.queryCodeMap(orgId, {
      repo: 'xinghe/billing-api',
      modulePath: 'src/billing',
      specRef: 'TC-BILL-001',
    });
    expect(queried.modules).toHaveLength(1);
    expect(queried.modules[0]?.exportedSymbols.map((s) => s.name)).toContain('calculateInvoice');
    expect(queried.modules[0]?.testFiles).toContain('src/billing/invoice.test.ts');
    expect(queried.modules[0]?.specReferences).toEqual(['R-billing-001.S1', 'TC-BILL-001']);
    expect(queried.buildCommands).toContain('pnpm build');
    expect(queried.testCommands).toContain('pnpm test');

    // Verify Go symbol extraction directly
    const goMap = buildOrUpdateCodeMapDocument({
      repo: 'xinghe/go-svc',
      branch: 'main',
      commitSha: 'cccc3333',
      files: {
        'go.mod': 'module xinghe/go-svc',
        'pkg/auth/token.go': 'package auth\nfunc VerifyToken(tok string) bool { return true }\ntype Claims struct {}',
      },
    });
    expect(goMap.testCommands).toContain('go test ./...');
    const authMod = goMap.modules.find((m) => m.modulePath === 'pkg/auth');
    expect(authMod?.exportedSymbols.map((s) => s.name)).toEqual(['VerifyToken', 'Claims']);
  });

  it('TC-EXT-003 queries read-only service catalog & diagnostic sources with content exclusion, audits every diagnostic query, blocks writes (403), and produces read-only triage report', async () => {
    const sim = await createExternalContextSimulator({
      expectedBearerToken: 'ro-diag-token',
    });

    try {
      const repo = createInMemoryM5Repo();
      const { audit, events } = createMemoryAudit();
      const service = createExternalContextSourceService({
        repository: repo,
        audit,
        resolveGatewayCredential: () => Promise.resolve('ro-diag-token'),
        resolveOrgExclusions: () => Promise.resolve({ excludedPaths: ['secrets/**'], excludedRepos: [] }),
      });

      const orgId = newId('org');
      const actorId = newId('usr');

      // Diagnostic source with readOnly: false is rejected
      await expect(
        service.registerSource({
          orgId,
          actorId,
          requestId: newId('req'),
          payload: {
            name: 'Unsafe Diag',
            sourceKind: 'diagnostic_logs',
            adapterKey: 'http-readonly',
            endpointUrl: sim.diagnosticUrl,
            readOnly: false,
            cacheTtlSeconds: 60,
            config: {},
          },
        }),
      ).rejects.toThrowError(FasrunError);

      const catalogSrc = await service.registerSource({
        orgId,
        actorId,
        requestId: newId('req'),
        payload: {
          name: 'Xinghe Service Catalog',
          sourceKind: 'service_catalog',
          adapterKey: 'http-readonly',
          endpointUrl: sim.serviceCatalogUrl,
          integrationId: newId('int'),
          readOnly: true,
          cacheTtlSeconds: 60,
          config: {},
        },
      });
      const diagSrc = await service.registerSource({
        orgId,
        actorId,
        requestId: newId('req'),
        payload: {
          name: 'Prod Error Diagnostics',
          sourceKind: 'diagnostic_errors',
          adapterKey: 'http-readonly',
          endpointUrl: sim.diagnosticUrl,
          integrationId: newId('int'),
          readOnly: true,
          cacheTtlSeconds: 60,
          config: {},
        },
      });

      const catRes = await service.queryContext({
        orgId,
        actorId,
        requestId: newId('req'),
        payload: { sourceId: catalogSrc.id, operation: 'read', query: 'billing-api', bypassCache: false },
      });
      expect(catRes.trust).toBe('untrusted');
      expect(catRes.readOnly).toBe(true);
      expect(catRes.items).toHaveLength(1);

      const diagRes = await service.queryContext({
        orgId,
        actorId,
        requestId: newId('req'),
        payload: {
          sourceId: diagSrc.id,
          operation: 'read',
          query: 'CheckoutController',
          workId: newId('wrk'),
          bypassCache: false,
        },
      });
      expect(diagRes.trust).toBe('untrusted');
      expect(diagRes.excludedCount).toBe(1); // secrets/db.env stripped!
      expect(diagRes.items).toHaveLength(1);
      expect(diagRes.items[0]?.path).toBe('src/checkout/controller.ts');
      expect(events.some((e) => e.event === 'knowledge.diagnostic_context.queried')).toBe(true);

      // Any write attempt is blocked with 403 knowledge.diagnostic_source_readonly and audited
      await expect(
        service.queryContext({
          orgId,
          actorId,
          requestId: newId('req'),
          payload: { sourceId: diagSrc.id, operation: 'write', query: 'drop table', bypassCache: false },
        }),
      ).rejects.toThrowError(/read-only/i);
      expect(events.some((e) => e.event === 'knowledge.diagnostic_context.write_denied')).toBe(true);

      // Read-only triage report NEVER modifies code
      const report = await service.buildReadOnlyTriageReport({
        orgId,
        workId: newId('wrk'),
        repo: 'xinghe/billing-api',
        confidence: 'low',
        confidenceReason: 'Multiple upstream timeout errors without reproduction steps',
        contextResults: [catRes, diagRes],
        actorId,
        requestId: newId('req'),
      });
      expect(report.readOnly).toBe(true);
      expect(report.codeModified).toBe(false);
      expect(report.contextDataRefs).toHaveLength(2);
    } finally {
      await sim.close();
    }
  });

  it('TC-KNW-002 drafts legacy onboarding PRs with missing-test tags, keeps proposals unapplied until human approval, and generates weekly report without code PRs', async () => {
    expect(BUILT_IN_DEFAULT_PROCESS_TEMPLATES.map((t) => t.templateKey)).not.toContain('legacy-repo-onboarding');
    expect(BUILT_IN_DEFAULT_PROCESS_TEMPLATES.map((t) => t.templateKey)).not.toContain('weekly-retrospective');

    const repo = createInMemoryM5Repo();
    const { audit } = createMemoryAudit();
    const createdProcessTemplates: ProcessTemplateRecord[] = [];
    const mockGov = {
      listProcessTemplates: () => Promise.resolve([]),
      createProcessTemplate: (input: {
        orgId: string;
        payload: {
          templateKey: string;
          name: string;
          description?: string;
          applicableWorkTypes: readonly ('feature' | 'bug' | 'maintenance' | 'exploration')[];
          frontPhaseDefinition: Record<string, unknown>;
          gateTimeoutHours: number;
          maxReplans: number;
        };
        actorId: string;
      }): Promise<ProcessTemplateRecord> => {
        const rec: ProcessTemplateRecord = {
          id: newId('prc'),
          orgId: input.orgId,
          templateKey: input.payload.templateKey,
          templateVersion: createdProcessTemplates.length + 2,
          name: input.payload.name,
          description: input.payload.description ?? null,
          applicableWorkTypes: [...input.payload.applicableWorkTypes],
          frontPhaseDefinition: input.payload.frontPhaseDefinition,
          gateTimeoutHours: input.payload.gateTimeoutHours,
          maxReplans: input.payload.maxReplans,
          isBuiltinDefault: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          createdBy: input.actorId,
          version: 1,
        };
        createdProcessTemplates.push(rec);
        return Promise.resolve(rec);
      },
    } as unknown as KnowledgeGovernanceService;

    const svc = createOnboardingAndRetrospectiveService({
      repository: repo,
      knowledgeGovernanceService: mockGov,
      audit,
    });

    const orgId = newId('org');
    const actorId = newId('usr');

    // 1. Legacy repo onboarding
    const onboarding = await svc.runLegacyOnboarding({
      orgId,
      actorId,
      requestId: newId('req'),
      payload: {
        repo: 'xinghe/legacy-erp',
        commitSha: '1234abcd',
        files: {
          'package.json': JSON.stringify({ scripts: { build: 'tsc', test: 'vitest run', lint: 'eslint .' } }),
          '.github/workflows/ci.yml': 'name: CI',
          'src/orders/order.ts': 'export function createOrder(): void {}',
          'src/orders/order.test.ts': 'test("createOrder", () => {})',
          'src/inventory/stock.ts': 'export function adjustStock(): void {}',
        },
        excludedPatterns: [],
      },
    });
    expect(onboarding.gateTimeoutHours).toBe(72);
    expect(onboarding.acceptsWorkBeforeCompletion).toBe(true);
    expect(onboarding.fasfileDraftPr.fasfileYaml).toContain('repo: xinghe/legacy-erp');
    expect(onboarding.fasfileDraftPr.fasrunYaml).toContain('spec_root: fasrun');
    const inventoryDraft = onboarding.capabilitySpecPrs.find((c) => c.capability === 'inventory');
    const ordersDraft = onboarding.capabilitySpecPrs.find((c) => c.capability === 'orders');
    expect(inventoryDraft?.scenariosMissingTests).toHaveLength(1);
    expect(inventoryDraft?.markdown).toContain(MISSING_TEST_LABEL);
    expect(ordersDraft?.linkedTests).toContain('src/orders/order.test.ts');
    expect(ordersDraft?.scenariosMissingTests).toHaveLength(0);

    // Pre-onboarding compatibility for un-onboarded capability -> ADDED
    const compat = resolveLegacyOnboardingDeltaCompatibility({
      onboardedCapabilities: ['orders'],
      targetCapability: 'inventory',
    });
    expect(compat.acceptsWork).toBe(true);
    expect(compat.defaultDeltaSection).toBe('ADDED');

    // 2. Archive retrospective + untrusted proposals (never auto-applied!)
    const { retrospective, proposals } = await svc.createArchiveRetrospective({
      orgId,
      actorId,
      requestId: newId('req'),
      payload: {
        workId: newId('wrk'),
        repo: 'xinghe/legacy-erp',
        workTitle: 'Fix inventory race condition',
        repairReasons: ['Missing migration RLS check'],
        clarificationQuestions: ['Should negative stock be rejected?'],
        rejectionReasons: ['Missing concurrency test'],
        stageDurationsMs: { front: 1200, execution: 5400 },
        feedbackSummary: { rating: 'satisfied' },
        evalCandidate: false,
        proposals: [
          {
            targetKind: 'process_template',
            targetRef: 'std-feature-flow',
            title: 'Extend gate timeout for DB migrations',
            rationale: 'Migration reviews averaged 30h',
            proposedPayload: { gateTimeoutHours: 36, maxReplans: 3 },
          },
          {
            targetKind: 'fasfile',
            targetRef: 'xinghe/legacy-erp',
            title: 'Add RLS review rule to Fasfile',
            rationale: 'Prevent recurring missing RLS checks',
            proposedPayload: { fasfilePatch: 'review_rules:\n  - domain: database\n    severity: blocking' },
          },
        ],
      },
    });
    expect(proposals).toHaveLength(2);
    expect(proposals.every((p) => p.status === 'proposed' && p.trust === 'untrusted')).toBe(true);
    expect(createdProcessTemplates).toHaveLength(0); // NOT auto-applied!

    // Approve process_template proposal -> creates new version
    const approvedProcess = await svc.approveChangeProposal({
      orgId,
      proposalId: proposals[0]!.id,
      actorId,
      requestId: newId('req'),
      payload: { reviewNote: 'LGTM' },
    });
    expect(approvedProcess.status).toBe('approved');
    expect(createdProcessTemplates).toHaveLength(1);
    expect(approvedProcess.appliedResult?.['appliedKind']).toBe('process_template_new_version');

    // Approve fasfile proposal -> emits pending PR draft only (never mutates main branch)
    const approvedFasfile = await svc.approveChangeProposal({
      orgId,
      proposalId: proposals[1]!.id,
      actorId,
      requestId: newId('req'),
    });
    expect(approvedFasfile.status).toBe('approved');
    expect(approvedFasfile.appliedResult?.['appliedKind']).toBe('fasfile_pending_pr_draft');
    expect(approvedFasfile.appliedResult?.['directlyModifiedMainBranch']).toBe(false);

    // Mark eval candidate + generate weekly report (never opens code PR)
    const marked = await svc.markEvalCandidate({
      orgId,
      retrospectiveId: retrospective.id,
      evalCandidate: true,
      actorId,
      requestId: newId('req'),
    });
    expect(marked.evalCandidate).toBe(true);

    const weekly = await svc.runWeeklyRetrospective({
      orgId,
      actorId,
      requestId: newId('req'),
    });
    expect(weekly.opensCodePr).toBe(false);
    expect(weekly.codePrsCreated).toBe(0);
    expect(weekly.totalRetrospectives).toBe(1);
    expect(weekly.evalCandidateCount).toBe(1);
    expect(weekly.topRepairReasons[0]?.reason).toBe('Missing migration RLS check');
  });

  it('TC-KNW-001 TC-KNW-002 TC-EXT-003 exercises registerM5KnowledgeRoutes HTTP contract and error mapping', async () => {
    const repo = createInMemoryM5Repo();
    const { audit } = createMemoryAudit();
    const sim = await createExternalContextSimulator({ expectedBearerToken: 'gw-diag-token' });
    try {
      const codeMapService = createCodeMapService({ repository: repo, audit });
      const contextSourceService = createExternalContextSourceService({
        repository: repo,
        audit,
        resolveGatewayCredential: () => Promise.resolve('gw-diag-token'),
      });
      const mockGov = {
        listProcessTemplates: () => Promise.resolve([]),
        createProcessTemplate: (input: {
          orgId: string;
          actorId: string;
          payload: { templateKey: string; name: string };
        }) =>
          Promise.resolve({
            id: newId('prc'),
            orgId: input.orgId,
            templateKey: input.payload.templateKey,
            templateVersion: 2,
            name: input.payload.name,
            description: null,
            applicableWorkTypes: ['feature'],
            frontPhaseDefinition: {},
            gateTimeoutHours: 24,
            maxReplans: 2,
            isBuiltinDefault: false,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            createdBy: input.actorId,
            version: 1,
          }),
      } as unknown as KnowledgeGovernanceService;
      const onboardingRetrospectiveService = createOnboardingAndRetrospectiveService({
        repository: repo,
        knowledgeGovernanceService: mockGov,
        audit,
      });

      const orgId = newId('org');
      const actorId = newId('usr');
      let authenticated = true;
      const server = Fastify();
      server.addHook('onRequest', (req, _reply, done) => {
        if (authenticated) {
          req.fasrunPrincipal = {
            kind: 'member',
            principalId: actorId,
            memberId: actorId,
            orgId,
            scopes: [],
          };
        }
        done();
      });

      registerM5KnowledgeRoutes(server, {
        prefix: '/api/knowledge/v1',
        codeMapService,
        contextSourceService,
        onboardingRetrospectiveService,
      });

      // 401 when unauthenticated
      authenticated = false;
      expect((await server.inject({ method: 'GET', url: '/api/knowledge/v1/code-map?repo=xinghe/a' })).statusCode).toBe(
        401,
      );
      authenticated = true;

      // 422 validation error on code-map update
      expect(
        (await server.inject({ method: 'POST', url: '/api/knowledge/v1/code-map/update', payload: {} })).statusCode,
      ).toBe(422);

      // Code map update & query
      const updRes = await server.inject({
        method: 'POST',
        url: '/api/knowledge/v1/code-map/update',
        payload: {
          repo: 'xinghe/billing-api',
          branch: 'main',
          commitSha: 'c0ffee01',
          files: { 'src/app.ts': 'export const ok = true;' },
        },
      });
      expect(updRes.statusCode).toBe(200);
      expect(
        (await server.inject({ method: 'GET', url: '/api/knowledge/v1/code-map?repo=xinghe/billing-api' })).statusCode,
      ).toBe(200);
      expect((await server.inject({ method: 'GET', url: '/api/knowledge/v1/code-map' })).statusCode).toBe(422);

      // Context source register, list, query & write-rejection 403
      const srcRes = await server.inject({
        method: 'POST',
        url: '/api/knowledge/v1/context-sources',
        payload: {
          name: 'Prod Error Diagnostics',
          sourceKind: 'diagnostic_errors',
          adapterKey: 'http-readonly',
          endpointUrl: sim.diagnosticUrl,
          integrationId: newId('int'),
          readOnly: true,
          cacheTtlSeconds: 60,
          config: {},
        },
      });
      expect(srcRes.statusCode).toBe(201);
      const sourceId = srcRes.json<{ source: { id: string } }>().source.id;
      expect(
        (await server.inject({ method: 'GET', url: '/api/knowledge/v1/context-sources?sourceKind=diagnostic_errors' }))
          .statusCode,
      ).toBe(200);
      expect(
        (
          await server.inject({
            method: 'POST',
            url: '/api/knowledge/v1/context-sources/query',
            payload: { sourceId, query: 'CheckoutController', operation: 'read', bypassCache: false },
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await server.inject({
            method: 'POST',
            url: '/api/knowledge/v1/context-sources/query',
            payload: { sourceId, query: 'drop', operation: 'write', bypassCache: false },
          })
        ).statusCode,
      ).toBe(403);

      // Legacy onboarding draft
      const onbRes = await server.inject({
        method: 'POST',
        url: '/api/knowledge/v1/onboarding/draft',
        payload: {
          repo: 'xinghe/billing-api',
          commitSha: 'c0ffee01',
          files: { 'README.md': '# Billing', 'src/app.ts': 'export const ok = true;' },
        },
      });
      expect(onbRes.statusCode).toBe(200);

      // Retrospectives create, list, eval-candidate, weekly-report, and change-proposals list/approve/reject
      const retroRes = await server.inject({
        method: 'POST',
        url: '/api/knowledge/v1/retrospectives',
        payload: {
          workId: newId('wrk'),
          repo: 'xinghe/billing-api',
          workTitle: 'Archive retro',
          repairReasons: ['flaky test'],
          clarificationQuestions: ['Verify tax rounding?'],
          rejectionReasons: [],
          stageDurationsMs: { front: 1000, execution: 2500 },
          evalCandidate: false,
          proposals: [
            {
              targetKind: 'process_template',
              targetRef: 'tpl_1',
              title: 'Adjust gate',
              rationale: 'clarity',
              proposedPayload: { gateTimeoutHours: 24 },
            },
            {
              targetKind: 'fasfile',
              targetRef: 'xinghe/billing-api',
              title: 'Reject me',
              rationale: 'test reject',
              proposedPayload: { fasfilePatch: 'x: 1' },
            },
          ],
        },
      });
      expect(retroRes.statusCode).toBe(201);
      const retroBody = retroRes.json<{
        retrospective: { id: string };
        proposals: Array<{ id: string }>;
      }>();
      expect((await server.inject({ method: 'GET', url: '/api/knowledge/v1/retrospectives' })).statusCode).toBe(200);
      expect(
        (
          await server.inject({
            method: 'POST',
            url: `/api/knowledge/v1/retrospectives/${retroBody.retrospective.id}/eval-candidate`,
            payload: { evalCandidate: true },
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (await server.inject({ method: 'POST', url: '/api/knowledge/v1/retrospectives/weekly-report', payload: {} }))
          .statusCode,
      ).toBe(200);
      expect(
        (await server.inject({ method: 'GET', url: '/api/knowledge/v1/change-proposals?status=proposed' })).statusCode,
      ).toBe(200);
      expect(
        (
          await server.inject({
            method: 'POST',
            url: `/api/knowledge/v1/change-proposals/${retroBody.proposals[0]!.id}/approve`,
            payload: { reviewNote: 'approved' },
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await server.inject({
            method: 'POST',
            url: `/api/knowledge/v1/change-proposals/${retroBody.proposals[1]!.id}/reject`,
            payload: { reviewNote: 'not needed' },
          })
        ).statusCode,
      ).toBe(200);
      const waiting = await server.inject({ method: 'GET', url: '/api/knowledge/v1/change-proposals?status=pending' });
      expect(waiting.statusCode).toBe(200);
      expect(waiting.json<{ items: { status: string }[] }>().items.every((row) => row.status === 'proposed')).toBe(
        true,
      );
      expect(
        (
          await server.inject({
            method: 'POST',
            url: '/api/knowledge/v1/change-proposals/kcp_missing/approve',
            payload: {},
          })
        ).statusCode,
      ).toBe(404);

      await server.close();
    } finally {
      await sim.close();
    }
  });
});
