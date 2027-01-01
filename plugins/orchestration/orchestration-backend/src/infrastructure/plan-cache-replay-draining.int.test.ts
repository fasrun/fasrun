// Real PostgreSQL + DBOS integration tests for plan cache, system-step determinism conformance, deterministic replay, and draining step-version isolation (SF-5 T013, D-13, R-orchestration-007).
// TC-CF-008 — R-orchestration-007.S1: 2nd identical work hits plan_cache (0 planner calls, identical structure signature); 3rd work with changed spec task structure misses cache & invokes planner.
// TC-CF-019 — Conformance harness verifying every registered deterministic system step produces byte-identical canonical outputs on repeated runs (timestamps/external IDs go in metadata only) and rejects leaky steps.
// TC-CF-018 — R-orchestration-007.S2: full replay re-executes system steps in replayMode=true (0 external side effects, byte-identical outputs) and reuses recorded agent outputs without re-invoking agent.
// TC-CF-020 — R-orchestration-007.S2: registering v2.0.0 of a step while Work 1 is in-flight on v1.0.0 lets Work 1 drain on v1.0.0 while Work 2 runs on v2.0.0.
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import {
  computeStructureSignature,
  type PlanDocument,
  type TrustedPlannerContext,
} from '@fasrun/plugin-orchestration-common';
import { createPlannerStub, createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createStepCatalogRegistry } from '../application/catalog-registry.js';
import { createPlanCacheService, type SpecTaskStructureNode } from '../application/plan-cache.js';
import {
  createReplayEngine,
  verifyCatalogSystemStepDeterminism,
  verifySystemStepDeterminism,
} from '../application/replay-engine.js';
import type { PlanValidationContext } from '../application/validator/validate-plan.js';
import { createVersionedStepExecutor, resolveLatestCatalogVersion } from '../application/versioned-step-executor.js';
import { createOrchestrationRepository } from './orchestration-repository.js';
import { createDbosDurableRuntime, type DurableRuntime } from './runtime/index.js';

const REPO = fileURLToPath(new URL('../../../../..', import.meta.url));

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const runtimes: DurableRuntime[] = [];

afterEach(async () => {
  for (const rt of runtimes.splice(0).reverse()) {
    await rt.shutdown({ deregister: true }).catch(() => undefined);
  }
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

async function waitForCondition(predicate: () => Promise<boolean> | boolean, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  throw new Error(`Timed out after ${String(timeoutMs)}ms waiting for condition`);
}

async function setupDb() {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  dbs.push(db);
  await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

  const appPool = new pg.Pool({ connectionString: db.appUrl, max: 6 });
  pools.push(appPool);

  const repository = createOrchestrationRepository(createDatabaseService(appPool, 'orchestration'));
  const audit = createPostgresAuditService(appPool);
  return { db, repository, audit };
}

function makeTrustedContext(orgId: string, workId: string, policyVersion: string): TrustedPlannerContext {
  return {
    workId,
    orgId,
    workflowVersion: 'wf-1.0.0',
    confirmedSpecs: [
      {
        layer: 'tasks',
        dataRef: `ref://spec/tasks/${workId}@confirmed123`,
        trust: 'confirmed',
        content: '- T1 implement\n- T2 verify',
      },
    ],
    authorization: {
      recordId: newId('auth'),
      policyVersion,
      grantedPermissions: ['work.create', 'code.write', 'pr.open'],
      receiveScope: ['repo:fasrun/demo'],
    },
    envTemplateVersion: 'env-1.0.0',
    trustedInstructions: [],
  };
}

describe('Plan cache, deterministic replay, and draining step-version isolation (SF-5 T013)', () => {
  it('TC-CF-008 hits plan_cache on identical work with 0 planner calls and misses on modified spec task structure', async () => {
    const { repository, audit } = await setupDb();
    const orgId = newId('org');

    const stepCatalog = createStepCatalogRegistry();
    for (const key of ['sys.prepare', 'agent.implement', 'sys.open_pr']) {
      stepCatalog.registerStep({
        key,
        version: '1.0.0',
        kind: key.startsWith('agent.') ? 'agent' : 'system',
        deterministic: !key.startsWith('agent.'),
        execute: () => Promise.resolve({ outputs: {} }),
      });
    }

    const validationContext: PlanValidationContext = {
      stepCatalog,
      grantedPermissions: ['work.create', 'code.write', 'pr.open'],
      excludedPaths: [],
      budget: { remainingCents: 10_000, hardCapCents: 10_000 },
      specTasks: ['T1'],
      requiredGateRoles: [],
    };

    const twoStepTasks: SpecTaskStructureNode[] = [{ id: 'T1', kind: 'implement', capability: 'auth', dependsOn: [] }];
    const threeStepTasks: SpecTaskStructureNode[] = [
      { id: 'T1', kind: 'implement', capability: 'auth', dependsOn: [] },
      { id: 'T2', kind: 'verify', capability: 'audit', dependsOn: ['T1'] },
    ];

    const planForOneTask: PlanDocument = {
      schemaVersion: 1,
      phase: 'execution',
      workflowVersion: 'wf-1.0.0',
      initialInputs: {},
      steps: [
        {
          id: 'impl_1',
          kind: 'agent',
          catalogKey: 'agent.implement',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: {},
          outputs: { patch: 'string' },
          requiredPermissions: ['code.write'],
          taskRef: 'T1',
        },
      ],
    };

    const planForTwoTasks: PlanDocument = {
      schemaVersion: 1,
      phase: 'execution',
      workflowVersion: 'wf-1.0.0',
      initialInputs: {},
      steps: [
        {
          id: 'impl_1',
          kind: 'agent',
          catalogKey: 'agent.implement',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: {},
          outputs: { patch: 'string' },
          requiredPermissions: ['code.write'],
          taskRef: 'T1',
        },
        {
          id: 'open_pr_2',
          kind: 'system',
          catalogKey: 'sys.open_pr',
          catalogVersion: '1.0.0',
          dependsOn: ['impl_1'],
          inputs: { patch: { from: 'step', stepId: 'impl_1', outputKey: 'patch', type: 'string' } },
          outputs: { prUrl: 'string' },
          requiredPermissions: ['pr.open'],
          taskRef: 'T2',
        },
      ],
    };

    let plannerInvocation = 0;
    const plannerStub = createPlannerStub<TrustedPlannerContext, PlanDocument>({
      defaultHandler: () => {
        plannerInvocation += 1;
        return plannerInvocation === 1 ? planForOneTask : planForTwoTasks;
      },
    });

    const planCacheService = createPlanCacheService({
      repository,
      planner: {
        plan: (ctx) => plannerStub.plan(ctx),
      },
      audit,
    });

    async function createWork(eventKey: string) {
      return repository.insertWork({
        orgId,
        projectId: 'proj-cache',
        sourceEventKey: eventKey,
        title: `Cache test ${eventKey}`,
        status: 'executing',
        phase: 'execution',
        triggerMemberId: 'mem_trigger',
        authorizationRecordId: newId('auth'),
        createdBy: 'mem_trigger',
      });
    }

    // Work 1: cache MISS -> planner called (count = 1).
    const w1 = await createWork('evt:cache-1');
    const r1 = await planCacheService.planWithCache({
      orgId,
      workId: w1.id,
      workflowVersion: 'wf-1.0.0',
      specTasks: twoStepTasks,
      envTemplateVersion: 'env-1.0.0',
      policyVersion: 'pol-1.0.0',
      trustedContext: makeTrustedContext(orgId, w1.id, 'pol-1.0.0'),
      validationContext,
      parameterBinding: { issueNumber: 101 },
      actorId: 'mem_trigger',
      requestId: newId('req'),
    });
    expect(r1.cacheHit).toBe(false);
    expect(r1.cfv.source).toBe('planner');
    expect(plannerStub.calls).toHaveLength(1);

    // Work 2: identical cache key (even with different cosmetic task ID 'TASK_ALPHA') -> cache HIT, 0 additional planner calls!
    const w2 = await createWork('evt:cache-2');
    const r2 = await planCacheService.planWithCache({
      orgId,
      workId: w2.id,
      workflowVersion: 'wf-1.0.0',
      specTasks: [{ id: 'TASK_ALPHA', kind: 'implement', capability: 'auth', dependsOn: [] }],
      envTemplateVersion: 'env-1.0.0',
      policyVersion: 'pol-1.0.0',
      trustedContext: makeTrustedContext(orgId, w2.id, 'pol-1.0.0'),
      validationContext,
      parameterBinding: { issueNumber: 102 },
      actorId: 'mem_trigger',
      requestId: newId('req'),
    });
    expect(r2.cacheHit).toBe(true);
    expect(r2.cfv.source).toBe('cache');
    expect(r2.structureSignature).toBe(r1.structureSignature);
    expect(r2.cacheEntryId).toBe(r1.cacheEntryId);
    expect(plannerStub.calls).toHaveLength(1);
    expect(r2.cfv.planDocument.metadata?.['boundWorkId']).toBe(w2.id);

    // Work 3: modified spec task structure -> cache MISS -> planner invoked again (count = 2), new structure signature!
    const w3 = await createWork('evt:cache-3');
    const r3 = await planCacheService.planWithCache({
      orgId,
      workId: w3.id,
      workflowVersion: 'wf-1.0.0',
      specTasks: threeStepTasks,
      envTemplateVersion: 'env-1.0.0',
      policyVersion: 'pol-1.0.0',
      trustedContext: makeTrustedContext(orgId, w3.id, 'pol-1.0.0'),
      validationContext: { ...validationContext, specTasks: ['T1', 'T2'] },
      parameterBinding: { issueNumber: 103 },
      actorId: 'mem_trigger',
      requestId: newId('req'),
    });
    expect(r3.cacheHit).toBe(false);
    expect(r3.cfv.source).toBe('planner');
    expect(r3.structureSignature).not.toBe(r1.structureSignature);
    expect(plannerStub.calls).toHaveLength(2);
  });

  it('TC-CF-019 verifies byte-identical outputs across repeated runs for deterministic system steps and flags leaky non-deterministic steps', async () => {
    const stepCatalog = createStepCatalogRegistry();

    // Deterministic system step #1: puts timestamp & external serial ONLY in metadata.
    let seq = 0;
    stepCatalog.registerStep({
      key: 'sys.normalize_summary',
      version: '1.0.0',
      kind: 'system',
      deterministic: true,
      execute(ctx) {
        seq += 1;
        const text = typeof ctx.inputs['text'] === 'string' ? ctx.inputs['text'] : '';
        return Promise.resolve({
          outputs: { normalized: text.trim().toLowerCase(), wordCount: text.trim().split(/\s+/).length },
          metadata: { executedAt: new Date().toISOString(), externalCallSeq: seq },
        });
      },
    });

    // Deterministic system step #2: outbound writeback with deterministic output shape & external ID in metadata.
    stepCatalog.registerStep({
      key: 'sys.publish_comment',
      version: '1.0.0',
      kind: 'system',
      deterministic: true,
      execute(ctx) {
        seq += 1;
        const body = typeof ctx.inputs['body'] === 'string' ? ctx.inputs['body'] : '';
        return Promise.resolve({
          outputs: { status: 'published', digestLength: body.length },
          metadata: { externalCommentId: `gh_cmt_${String(seq)}`, replayMode: Boolean(ctx.replayMode) },
        });
      },
    });

    const conformance = await verifyCatalogSystemStepDeterminism(stepCatalog, {
      'sys.normalize_summary': { text: '  Hello   Fasrun  ' },
      'sys.publish_comment': { body: 'Build passed' },
    });
    expect(conformance.ok).toBe(true);
    expect(conformance.results).toHaveLength(2);
    for (const r of conformance.results) {
      expect(r.deterministic).toBe(true);
      expect(r.firstCanonicalOutput).toBe(r.secondCanonicalOutput);
    }

    // Negative check: a buggy system step that leaks a dynamic timestamp into `outputs` MUST fail conformance!
    let tick = 0;
    const leakyResult = await verifySystemStepDeterminism(
      {
        key: 'sys.leaky_clock',
        version: '1.0.0',
        kind: 'system',
        deterministic: true,
        execute() {
          tick += 1;
          return Promise.resolve({ outputs: { now: `2026-12-08T00:00:0${String(tick)}Z` } });
        },
      },
      {},
    );
    expect(leakyResult.deterministic).toBe(false);
    expect(leakyResult.reason).toContain('non-deterministic');
  });

  it('TC-CF-018 replays a completed DBOS work with replayMode=true (0 external side effects) and reuses recorded agent outputs without re-invoking agent', async () => {
    const { db, repository, audit } = await setupDb();
    const orgId = newId('org');

    const stepCatalog = createStepCatalogRegistry();
    let externalWriteCalls = 0;
    let agentInvocations = 0;
    let systemNormalizeCalls = 0;
    let replayModeSeenCount = 0;
    const dataRef = 'ref://orchestration/draft/patch@0123456789abcdef';
    await repository.insertDataObject({
      orgId,
      dataRef,
      storageKey: 'test/patch',
      sourceLabel: 'agent:draft',
      trust: 'untrusted',
      isExcluded: true,
      readScope: ['local'],
      sizeBytes: 0,
      createdBy: 'test',
    });
    const labelsSeen: unknown[] = [];

    stepCatalog.registerStep({
      key: 'sys.normalize',
      version: '1.0.0',
      kind: 'system',
      deterministic: true,
      execute(ctx) {
        systemNormalizeCalls += 1;
        if (ctx.replayMode) replayModeSeenCount += 1;
        const raw = typeof ctx.inputs['raw'] === 'string' ? ctx.inputs['raw'] : '';
        return Promise.resolve({
          outputs: { normalized: raw.trim().toUpperCase() },
          metadata: { ranAt: new Date().toISOString() },
        });
      },
    });

    stepCatalog.registerStep({
      key: 'agent.draft_patch',
      version: '1.0.0',
      kind: 'agent',
      deterministic: false,
      execute(ctx) {
        agentInvocations += 1;
        const normalized = typeof ctx.inputs['normalized'] === 'string' ? ctx.inputs['normalized'] : '';
        return Promise.resolve({
          outputs: { patchSummary: `PATCH:${normalized}`, patchRef: dataRef },
        });
      },
    });

    stepCatalog.registerStep({
      key: 'sys.writeback_pr',
      version: '1.0.0',
      kind: 'system',
      deterministic: true,
      execute(ctx) {
        if (ctx.replayMode) {
          replayModeSeenCount += 1;
        } else {
          externalWriteCalls += 1;
        }
        labelsSeen.push(ctx.inputLabels);
        const summary = typeof ctx.inputs['summary'] === 'string' ? ctx.inputs['summary'] : '';
        return Promise.resolve({
          outputs: { written: true, summaryDigest: `${summary}:ok` },
          metadata: { externalRequestId: newId('req'), replayMode: Boolean(ctx.replayMode) },
        });
      },
    });

    const runtime = createDbosDurableRuntime({
      systemDatabaseUrl: db.ownerUrl,
      applicationName: `fasrun-tc-cf-018-${newId('req').slice(-6)}`,
      executorId: `exec-cf-018-${newId('req').slice(-6)}`,
      workQueueConcurrency: 2,
      repository,
      audit,
      stepExecutor: createVersionedStepExecutor(stepCatalog),
    });
    runtimes.push(runtime);
    await runtime.start();

    const plan: PlanDocument = {
      schemaVersion: 1,
      phase: 'execution',
      workflowVersion: '1.0.0',
      initialInputs: { rawTitle: 'string' },
      steps: [
        {
          id: 's1_normalize',
          kind: 'system',
          catalogKey: 'sys.normalize',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: { raw: { from: 'initial', key: 'rawTitle', type: 'string' } },
          outputs: { normalized: 'string' },
          requiredPermissions: [],
        },
        {
          id: 's2_agent',
          kind: 'agent',
          catalogKey: 'agent.draft_patch',
          catalogVersion: '1.0.0',
          dependsOn: ['s1_normalize'],
          inputs: { normalized: { from: 'step', stepId: 's1_normalize', outputKey: 'normalized', type: 'string' } },
          outputs: { patchSummary: 'string', patchRef: 'data_ref' },
          requiredPermissions: [],
        },
        {
          id: 's3_writeback',
          kind: 'system',
          catalogKey: 'sys.writeback_pr',
          catalogVersion: '1.0.0',
          dependsOn: ['s2_agent'],
          inputs: {
            summary: { from: 'step', stepId: 's2_agent', outputKey: 'patchSummary', type: 'string' },
            patch: { from: 'step', stepId: 's2_agent', outputKey: 'patchRef', type: 'data_ref' },
          },
          outputs: { written: 'boolean', summaryDigest: 'string' },
          requiredPermissions: [],
        },
      ],
    };

    const work = await repository.insertWork({
      orgId,
      projectId: 'proj-replay',
      sourceEventKey: `evt:${newId('msg')}`,
      title: 'Replay test',
      status: 'executing',
      phase: 'execution',
      triggerMemberId: 'mem_trigger',
      authorizationRecordId: newId('auth'),
      createdBy: 'mem_trigger',
    });
    const cfv = await repository.appendControlFlowVersion({
      orgId,
      workId: work.id,
      phase: 'execution',
      source: 'planner',
      planDocument: plan,
      validationOk: true,
      validationIssues: [],
      structureSignature: computeStructureSignature(plan),
      changeReason: 'Initial replay plan',
      createdBy: 'mem_trigger',
    });

    const handle = await runtime.startWorkExecution({
      orgId,
      workId: work.id,
      cfvId: cfv.id,
      actorId: 'mem_trigger',
      initialInputs: { rawTitle: '  add replay  ' },
    });
    const liveResult = await handle.getResult();
    expect(liveResult.status).toBe('completed');
    expect(externalWriteCalls).toBe(1);
    expect(agentInvocations).toBe(1);
    expect(systemNormalizeCalls).toBe(1);

    // Now run full deterministic replay!
    const replayEngine = createReplayEngine({ repository, stepCatalog });
    const replayReport = await replayEngine.replayWork({
      orgId,
      workId: work.id,
      cfvId: cfv.id,
      initialInputs: { rawTitle: '  add replay  ' },
      actorId: 'mem_auditor',
      requestId: newId('req'),
    });

    const expectedLabels = {
      patch: { source: 'agent:draft', trust: 'untrusted', excluded: true, readScope: ['local'] },
    };
    expect(labelsSeen).toEqual([expectedLabels, expectedLabels]);
    expect(replayReport.matched).toBe(true);
    expect(replayReport.mismatches).toEqual([]);
    expect(replayReport.replayedSystemStepIds).toEqual(['s1_normalize', 's3_writeback']);
    expect(replayReport.reusedAgentStepIds).toEqual(['s2_agent']);
    // System steps re-executed with replayMode=true (2 calls), ZERO additional external writebacks, ZERO agent re-invocations!
    expect(replayModeSeenCount).toBe(2);
    expect(externalWriteCalls).toBe(1);
    expect(agentInvocations).toBe(1);
    expect(systemNormalizeCalls).toBe(2);
    expect(replayReport.outputsByStep['s3_writeback']).toEqual({
      written: true,
      summaryDigest: 'PATCH:ADD REPLAY:ok',
    });
  });

  it('TC-CF-020 drains in-flight work on step v1.0.0 while newly created work runs on newly registered v2.0.0', async () => {
    const { db, repository, audit } = await setupDb();
    const orgId = newId('org');

    const stepCatalog = createStepCatalogRegistry();
    // Register v1.0.0 initially.
    stepCatalog.registerStep({
      key: 'sys.transform',
      version: '1.0.0',
      kind: 'system',
      deterministic: true,
      execute(ctx) {
        const input = typeof ctx.inputs['value'] === 'string' ? ctx.inputs['value'] : '';
        return Promise.resolve({
          outputs: { transformed: `v1:${input}` },
          metadata: { implVersion: '1.0.0' },
        });
      },
    });

    const runtime = createDbosDurableRuntime({
      systemDatabaseUrl: db.ownerUrl,
      applicationName: `fasrun-tc-cf-020-${newId('req').slice(-6)}`,
      executorId: `exec-cf-020-${newId('req').slice(-6)}`,
      workQueueConcurrency: 4,
      repository,
      audit,
      stepExecutor: createVersionedStepExecutor(stepCatalog),
    });
    runtimes.push(runtime);
    await runtime.start();

    // Work 1 resolves latest version (1.0.0) and pauses at a human gate BEFORE running sys.transform@1.0.0.
    const v1Version = resolveLatestCatalogVersion(stepCatalog, 'sys.transform');
    expect(v1Version).toBe('1.0.0');

    const planWork1: PlanDocument = {
      schemaVersion: 1,
      phase: 'execution',
      workflowVersion: '1.0.0',
      initialInputs: { value: 'string' },
      steps: [
        {
          id: 'hold_gate',
          kind: 'human_gate',
          catalogKey: 'gate.confirm',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: {},
          outputs: { decision: 'review_decision' },
          requiredPermissions: [],
          gate: { requiredRoles: ['requirement_reviewer'], timeoutSeconds: 30 },
        },
        {
          id: 'run_transform',
          kind: 'system',
          catalogKey: 'sys.transform',
          catalogVersion: v1Version,
          dependsOn: ['hold_gate'],
          inputs: { value: { from: 'initial', key: 'value', type: 'string' } },
          outputs: { transformed: 'string' },
          requiredPermissions: [],
        },
      ],
    };

    const work1 = await repository.insertWork({
      orgId,
      projectId: 'proj-drain',
      sourceEventKey: 'evt:drain-w1',
      title: 'In-flight v1 work',
      status: 'executing',
      phase: 'execution',
      triggerMemberId: 'mem_trigger',
      authorizationRecordId: newId('auth'),
      createdBy: 'mem_trigger',
    });
    const cfv1 = await repository.appendControlFlowVersion({
      orgId,
      workId: work1.id,
      phase: 'execution',
      source: 'planner',
      planDocument: planWork1,
      validationOk: true,
      validationIssues: [],
      structureSignature: computeStructureSignature(planWork1),
      changeReason: 'Pinned v1.0.0',
      createdBy: 'mem_trigger',
    });

    const handle1 = await runtime.startWorkExecution({
      orgId,
      workId: work1.id,
      cfvId: cfv1.id,
      actorId: 'mem_trigger',
      initialInputs: { value: 'alpha' },
    });

    // Wait until Work 1 is actively in-flight at hold_gate.
    await waitForCondition(async () => {
      const sr = await repository.findStepRun(orgId, cfv1.id, 'hold_gate');
      return sr?.status === 'waiting_gate';
    });

    // While Work 1 is in-flight, register v2.0.0 of sys.transform!
    stepCatalog.registerStep({
      key: 'sys.transform',
      version: '2.0.0',
      kind: 'system',
      deterministic: true,
      execute(ctx) {
        const input = typeof ctx.inputs['value'] === 'string' ? ctx.inputs['value'] : '';
        return Promise.resolve({
          outputs: { transformed: `v2:${input}` },
          metadata: { implVersion: '2.0.0' },
        });
      },
    });

    // Work 2 is created AFTER v2.0.0 registration -> resolves latest version (2.0.0)!
    const v2Version = resolveLatestCatalogVersion(stepCatalog, 'sys.transform');
    expect(v2Version).toBe('2.0.0');

    const planWork2: PlanDocument = {
      schemaVersion: 1,
      phase: 'execution',
      workflowVersion: '1.0.0',
      initialInputs: { value: 'string' },
      steps: [
        {
          id: 'run_transform',
          kind: 'system',
          catalogKey: 'sys.transform',
          catalogVersion: v2Version,
          dependsOn: [],
          inputs: { value: { from: 'initial', key: 'value', type: 'string' } },
          outputs: { transformed: 'string' },
          requiredPermissions: [],
        },
      ],
    };

    const work2 = await repository.insertWork({
      orgId,
      projectId: 'proj-drain',
      sourceEventKey: 'evt:drain-w2',
      title: 'New v2 work',
      status: 'executing',
      phase: 'execution',
      triggerMemberId: 'mem_trigger',
      authorizationRecordId: newId('auth'),
      createdBy: 'mem_trigger',
    });
    const cfv2 = await repository.appendControlFlowVersion({
      orgId,
      workId: work2.id,
      phase: 'execution',
      source: 'planner',
      planDocument: planWork2,
      validationOk: true,
      validationIssues: [],
      structureSignature: computeStructureSignature(planWork2),
      changeReason: 'Pinned v2.0.0',
      createdBy: 'mem_trigger',
    });

    const handle2 = await runtime.startWorkExecution({
      orgId,
      workId: work2.id,
      cfvId: cfv2.id,
      actorId: 'mem_trigger',
      initialInputs: { value: 'beta' },
    });

    // Release Work 1's gate -> Work 1 MUST drain on v1.0.0 while Work 2 runs on v2.0.0!
    await runtime.sendGateDecision(work1.id, 'hold_gate', {
      decision: 'approved',
      actorId: 'mem_reviewer',
    });

    const [res1, res2] = await Promise.all([handle1.getResult(), handle2.getResult()]);
    expect(res1.status).toBe('completed');
    expect(res2.status).toBe('completed');
    expect(res1.outputsByStep['run_transform']).toEqual({ transformed: 'v1:alpha' });
    expect(res2.outputsByStep['run_transform']).toEqual({ transformed: 'v2:beta' });

    const sr1 = await repository.findStepRun(orgId, cfv1.id, 'run_transform');
    const sr2 = await repository.findStepRun(orgId, cfv2.id, 'run_transform');
    expect(sr1?.catalogVersion).toBe('1.0.0');
    expect(sr2?.catalogVersion).toBe('2.0.0');
  });
});
