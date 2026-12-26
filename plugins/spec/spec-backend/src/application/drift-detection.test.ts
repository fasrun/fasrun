// Unit tests for B8 spec catalog, three-source drift detection engine, `spec.drift_check@1.0.0`, and HTTP routes (SF-8 T006, D-6, R-spec-009, TC-SPC-001).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import type { StepExecutionContext } from '@fasrun/plugin-orchestration-node';
import type { SpecDriftFinding } from '@fasrun/plugin-spec-common';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import type { DriftFindingRepository } from '../infrastructure/drift-repository.js';
import { createSpecDriftCheckStepEntry, createSpecDriftDetectionService } from './drift-detection-service.js';
import { registerSpecRoutes } from './spec-routes.js';

function createMemoryAudit(): { audit: AuditService; actions: string[] } {
  const actions: string[] = [];
  const audit: AuditService = {
    record: (_ctx, action): Promise<void> => {
      actions.push(action);
      return Promise.resolve();
    },
  };
  return { audit, actions };
}

function createMemoryDriftRepo(): { repo: DriftFindingRepository; rows: Map<string, SpecDriftFinding> } {
  const rows = new Map<string, SpecDriftFinding>();
  const now = () => new Date().toISOString();

  const repo: DriftFindingRepository = {
    insertFinding: (input) => {
      const f: SpecDriftFinding = {
        id: newId('drf'),
        orgId: input.orgId,
        repo: input.repo,
        capability: input.capability,
        sourceKind: input.sourceKind,
        severity: input.severity,
        status: 'open',
        requirementId: input.requirementId,
        scenarioId: input.scenarioId,
        title: input.title,
        summary: input.summary,
        evidence: { ...input.evidence },
        linkedWorkId: null,
        detectedAt: input.detectedAt.toISOString(),
        resolvedAt: null,
        createdAt: now(),
        updatedAt: now(),
        createdBy: input.createdBy,
        version: 1,
      };
      rows.set(f.id, f);
      return Promise.resolve(f);
    },
    getFindingById: (orgId, driftId) => {
      const f = rows.get(driftId);
      return Promise.resolve(f && f.orgId === orgId ? f : undefined);
    },
    listFindings: (orgId, filter) =>
      Promise.resolve(
        [...rows.values()].filter(
          (f) =>
            f.orgId === orgId &&
            (!filter?.repo || f.repo === filter.repo) &&
            (!filter?.capability || f.capability === filter.capability) &&
            (!filter?.sourceKind || f.sourceKind === filter.sourceKind) &&
            (!filter?.status || f.status === filter.status),
        ),
      ),
    changeDismissal(orgId, id, at, dismissal) {
      const row = rows.get(id);
      if (!row || row.orgId !== orgId || row.status !== (dismissal ? 'open' : 'dismissed'))
        return Promise.resolve(undefined);
      const updated: SpecDriftFinding = {
        ...row,
        status: dismissal ? 'dismissed' : 'open',
        updatedAt: at.toISOString(),
      };
      rows.set(id, updated);
      return Promise.resolve(updated);
    },
    markWorkCreated: (input) => {
      const existing = rows.get(input.driftId);
      if (!existing || existing.orgId !== input.orgId) return Promise.resolve(undefined);
      const updated: SpecDriftFinding = {
        ...existing,
        status: 'work_created',
        linkedWorkId: input.linkedWorkId,
        resolvedAt: input.resolvedAt.toISOString(),
        updatedAt: input.resolvedAt.toISOString(),
        version: existing.version + 1,
      };
      rows.set(updated.id, updated);
      return Promise.resolve(updated);
    },
  };
  return { repo, rows };
}

const SAMPLE_SPEC = `# 能力：billing

覆盖路径：plugins/billing/、apps/billing-svc/

## Requirements

### Requirement: R-billing-001 月度账单汇总
系统必须支持按月汇总账单并导出。

#### Scenario: R-billing-001.S1 导出月度汇总
- GIVEN 组织存在月度消费记录
- WHEN 调用月度导出接口
- THEN 返回汇总报表

#### Scenario: R-billing-001.S2 跨组织隔离
- GIVEN 两个组织分别存在账单记录
- WHEN 组织 A 查询账单
- THEN 仅返回组织 A 数据
`;

describe('SpecDriftDetectionService & spec.drift_check@1.0.0 (TC-SPC-001)', () => {
  const orgId = 'org_spec_drift_1';

  it('TC-SPC-001 produces zero false positives on a clean repo and detects all three drift sources when injected', async () => {
    const { repo } = createMemoryDriftRepo();
    const { audit, actions } = createMemoryAudit();

    let auditMismatches: Array<{
      capability: string;
      requirementId: string;
      scenarioId: string;
      severity: 'low' | 'medium' | 'high';
      title: string;
      summary: string;
      evidence: Record<string, unknown>;
    }> = [];

    const svc = createSpecDriftDetectionService({
      repository: repo,
      audit,
      periodicAuditRunner: () => Promise.resolve(auditMismatches),
      onCreateFixWork: () => Promise.resolve({ workId: 'wrk_fix_001' }),
    });

    const cleanSpecFiles = {
      'fasrun/specs/billing/spec.md': SAMPLE_SPEC,
      'README.md': 'ignored non-spec file',
    };
    const cleanTestSources = {
      'plugins/billing/src/billing.test.ts':
        '// TC-BILL-001 covers R-billing-001.S1 and R-billing-001.S2\nexpect(true).toBe(true);',
    };

    // 1) Clean repo: ZERO drift findings (zero false positives)
    const cleanScan = await svc.scanDrifts({
      orgId,
      actorId: 'mbr_lead',
      requestId: 'req_clean',
      payload: {
        repo: 'xinghe/billing',
        specFiles: cleanSpecFiles,
        testFileSources: cleanTestSources,
        mergedCommits: [
          {
            sha: 'abc1234567',
            message: 'feat(billing): monthly export',
            files: ['plugins/billing/src/export.ts'],
            linkedChangeDir: 'fasrun/changes/SF-8-billing',
          },
          {
            sha: 'def1234567',
            message: 'docs(spec): update spec wording',
            files: ['fasrun/specs/billing/spec.md'],
          },
        ],
        runPeriodicAudit: true,
      },
    });
    expect(cleanScan.findings).toHaveLength(0);
    expect(cleanScan.bySource).toEqual({
      missing_test_trace: 0,
      untracked_spec_change: 0,
      periodic_agent_audit: 0,
    });

    // Catalog shows 100% coverage and 0 open drifts
    const cleanCatalog = await svc.getSpecCatalog({
      orgId,
      repo: 'xinghe/billing',
      specFiles: cleanSpecFiles,
      testFileSources: cleanTestSources,
    });
    expect(cleanCatalog.totalRequirements).toBe(1);
    expect(cleanCatalog.totalScenarios).toBe(2);
    expect(cleanCatalog.coveredScenarios).toBe(2);
    expect(cleanCatalog.openDriftCount).toBe(0);
    expect(cleanCatalog.capabilities[0]?.coveredPaths).toEqual(['plugins/billing/', 'apps/billing-svc/']);

    // 2) Inject all 3 drift sources:
    //    - missing_test_trace (R-billing-001.S1 failing, R-billing-001.S2 missing)
    //    - untracked_spec_change (bypassing change dir in plugins/billing/src/hotfix.ts)
    //    - periodic_agent_audit (read-only agent mismatch)
    auditMismatches = [
      {
        capability: 'billing',
        requirementId: 'R-billing-001',
        scenarioId: 'R-billing-001.S1',
        severity: 'medium',
        title: '周度核对发现月度账单时区与规格不一致',
        summary: '实现按 UTC 截断而规格要求按组织本地时区汇总',
        evidence: { file: 'plugins/billing/src/export.ts', line: 42 },
      },
    ];

    const injectedScan = await svc.scanDrifts({
      orgId,
      actorId: 'mbr_lead',
      requestId: 'req_injected',
      payload: {
        repo: 'xinghe/billing',
        specFiles: cleanSpecFiles,
        testTraces: [
          {
            file: 'plugins/billing/src/billing.test.ts',
            scenarioIds: ['R-billing-001.S1'],
            testCaseIds: ['TC-BILL-001'],
            passed: false,
          },
        ],
        mergedCommits: [
          {
            sha: 'bad9999999',
            message: 'hotfix: direct tweak in billing without change dir',
            files: ['plugins/billing/src/hotfix.ts'],
          },
          {
            sha: 'other88888',
            message: 'chore: unrelated repo script',
            files: ['scripts/unrelated.sh'],
          },
        ],
        runPeriodicAudit: true,
      },
    });

    expect(injectedScan.bySource).toEqual({
      missing_test_trace: 2,
      untracked_spec_change: 1,
      periodic_agent_audit: 1,
    });
    expect(injectedScan.findings).toHaveLength(4);

    // Catalog reflects failing/missing trace & openDriftCount = 4
    const dirtyCatalog = await svc.getSpecCatalog({
      orgId,
      repo: 'xinghe/billing',
      specFiles: cleanSpecFiles,
      testTraces: [
        {
          file: 'plugins/billing/src/billing.test.ts',
          scenarioIds: ['R-billing-001.S1'],
          testCaseIds: ['TC-BILL-001'],
          passed: false,
        },
      ],
    });
    expect(dirtyCatalog.coveredScenarios).toBe(0);
    expect(dirtyCatalog.openDriftCount).toBe(4);
    expect(dirtyCatalog.capabilities[0]?.requirements[0]?.scenarios[0]?.traceStatus).toBe('failing');
    expect(dirtyCatalog.capabilities[0]?.requirements[0]?.scenarios[1]?.traceStatus).toBe('missing');

    // 3) Human confirmation gate on createFixWorkFromDrift
    const targetDrift = injectedScan.findings[0]!;
    await expect(
      svc.createFixWorkFromDrift({
        orgId,
        driftId: targetDrift.id,
        actorId: 'mbr_lead',
        requestId: 'req_unconf',
        payload: { confirmed: false, teamId: 'tem_1', projectId: 'prj_1', callMode: 'team_api' },
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.VALIDATION_FAILED,
      details: { problemCode: 'spec.drift_confirmation_required' },
    });

    await expect(
      svc.createFixWorkFromDrift({
        orgId,
        driftId: 'drf_missing',
        actorId: 'mbr_lead',
        requestId: 'req_nf',
        payload: { confirmed: true, teamId: 'tem_1', projectId: 'prj_1', callMode: 'team_api' },
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });

    const created = await svc.createFixWorkFromDrift({
      orgId,
      driftId: targetDrift.id,
      actorId: 'mbr_lead',
      requestId: 'req_confirm',
      payload: {
        confirmed: true,
        teamId: 'tem_1',
        projectId: 'prj_1',
        callMode: 'team_api',
        processTemplateId: 'prc_1',
        notes: '请补齐回归用例',
      },
    });
    expect(created.workId).toBe('wrk_fix_001');
    expect(created.finding.status).toBe('work_created');
    expect(created.finding.linkedWorkId).toBe('wrk_fix_001');
    expect(await svc.getDrift(orgId, targetDrift.id)).toEqual(created.finding);

    // Duplicate createFixWork on same drift -> 409
    await expect(
      svc.createFixWorkFromDrift({
        orgId,
        driftId: targetDrift.id,
        actorId: 'mbr_lead',
        requestId: 'req_dup',
        payload: { confirmed: true, teamId: 'tem_1', projectId: 'prj_1', callMode: 'team_api' },
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONFLICT });

    // Unconfigured hook -> 501
    const unhookedSvc = createSpecDriftDetectionService({ repository: repo, audit });
    await expect(
      unhookedSvc.createFixWorkFromDrift({
        orgId,
        driftId: injectedScan.findings[1]!.id,
        actorId: 'mbr_lead',
        requestId: 'req_nohook',
        payload: { confirmed: true, teamId: 'tem_1', projectId: 'prj_1', callMode: 'team_api' },
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.SERVICE_NOT_IMPLEMENTED });

    expect(actions).toEqual(expect.arrayContaining(['spec.drift_scan_completed', 'spec.drift_fix_work_created']));

    // 4) Read-only `spec.drift_check@1.0.0` step catalog entry
    const unconfiguredStep = createSpecDriftCheckStepEntry(() => undefined);
    const stepCtx: StepExecutionContext = {
      orgId,
      workId: 'wrk_step_1',
      stepId: 'stp_1',
      actorId: 'svc_weekly_bot',
      requestId: 'req_step_1',
      inputs: {
        repo: 'xinghe/billing',
        specFiles: cleanSpecFiles,
        testFileSources: cleanTestSources,
        runPeriodicAudit: false,
      },
      inputLabels: {},
    };
    await expect(unconfiguredStep.execute(stepCtx)).rejects.toMatchObject({ code: ErrorCodes.SERVICE_NOT_IMPLEMENTED });

    const configuredStep = createSpecDriftCheckStepEntry(() => svc);
    const stepOut = await configuredStep.execute(stepCtx);
    expect(stepOut.outputs['findingCount']).toBe(0);
    expect(stepOut.outputs['modifiedFiles']).toEqual([]);
  });

  it('mounts /api/spec/v1/* HTTP routes with auth guards and problem+json error mapping', async () => {
    const { repo } = createMemoryDriftRepo();
    const { audit } = createMemoryAudit();
    const svc = createSpecDriftDetectionService({
      repository: repo,
      audit,
      onCreateFixWork: () => Promise.resolve({ workId: 'wrk_http_fix' }),
    });

    const server = Fastify();
    let team = 'tem_1';
    let authed = false;
    server.addHook('preHandler', (req, _reply, done) => {
      if (authed) {
        req.fasrunPrincipal = { principalId: 'mbr_lead', memberId: 'mbr_lead', orgId, kind: 'member' };
      }
      done();
    });
    registerSpecRoutes(server, {
      prefix: '/api/spec/v1',
      driftService: svc,
      resolveTeams: () => Promise.resolve([team]),
      binding: () => Promise.resolve({ teamId: 'tem_1' }),
      resolveRepoSpecSnapshot: () => Promise.resolve({ specFiles: { 'specs/billing/spec.md': SAMPLE_SPEC } }),
    });

    for (const [method, url] of [
      ['GET', '/api/spec/v1/catalog'],
      ['GET', '/api/spec/v1/drifts'],
      ['POST', '/api/spec/v1/drifts/scan'],
      ['POST', '/api/spec/v1/drifts/drf_1/dismiss'],
      ['POST', '/api/spec/v1/drifts/drf_1/reopen'],
      ['POST', '/api/spec/v1/drifts/drf_1/create-work'],
    ] as const) {
      expect((await server.inject({ method, url })).statusCode).toBe(401);
    }

    authed = true;
    expect((await server.inject({ method: 'GET', url: '/api/spec/v1/catalog?repo=xinghe/billing' })).statusCode).toBe(
      200,
    );
    expect((await server.inject({ method: 'POST', url: '/api/spec/v1/drifts/scan', payload: {} })).statusCode).toBe(
      422,
    );

    const scanRes = await server.inject({
      method: 'POST',
      url: '/api/spec/v1/drifts/scan',
      payload: { repo: 'xinghe/billing', specFiles: { 'specs/billing/spec.md': SAMPLE_SPEC } },
    });
    expect(scanRes.statusCode).toBe(200);
    const driftId = scanRes.json<{ findings: SpecDriftFinding[] }>().findings[0]!.id;

    expect(
      (await server.inject({ method: 'GET', url: '/api/spec/v1/drifts?sourceKind=missing_test_trace&status=open' }))
        .statusCode,
    ).toBe(200);

    const status = (action: string, payload = {}) =>
      server.inject({ method: 'POST', url: '/api/spec/v1/drifts/' + driftId + '/' + action, payload });
    const dismissal = { category: '重复', reason: '已由订单回归场景覆盖并确认通过' };
    team = 'other';
    expect((await status('dismiss', dismissal)).statusCode).toBe(404);
    team = 'tem_1';
    expect((await status('dismiss', { ...dismissal, reason: '短' })).statusCode).toBe(422);
    expect((await status('dismiss', dismissal)).json()).toMatchObject({ status: 'dismissed' });
    team = 'other';
    expect((await status('reopen')).statusCode).toBe(404);
    team = 'tem_1';
    expect((await status('reopen')).json()).toMatchObject({ status: 'open' });
    expect((await status('reopen')).statusCode).toBe(409);
    const createRes = await server.inject({
      method: 'POST',
      url: `/api/spec/v1/drifts/${driftId}/create-work`,
      payload: { confirmed: true, teamId: 'tem_1', projectId: 'prj_1' },
    });
    expect(createRes.statusCode).toBe(201);

    vi.spyOn(svc, 'createFixWorkFromDrift')
      .mockRejectedValueOnce(new FasrunError(ErrorCodes.UNAUTHORIZED, 'u'))
      .mockRejectedValueOnce(new FasrunError(ErrorCodes.FORBIDDEN, 'f'))
      .mockRejectedValueOnce(new FasrunError(ErrorCodes.NOT_FOUND, 'n'))
      .mockRejectedValueOnce(new FasrunError(ErrorCodes.CONFLICT, 'c'))
      .mockRejectedValueOnce(new FasrunError(ErrorCodes.CONFIG_INVALID, 'i'))
      .mockRejectedValueOnce(new Error('boom'));

    for (const expected of [401, 403, 404, 409, 500, 500]) {
      const r = await server.inject({
        method: 'POST',
        url: `/api/spec/v1/drifts/${driftId}/create-work`,
        payload: { confirmed: true, teamId: 'tem_1', projectId: 'prj_1' },
      });
      expect(r.statusCode).toBe(expected);
    }

    await server.close();
  });
});
