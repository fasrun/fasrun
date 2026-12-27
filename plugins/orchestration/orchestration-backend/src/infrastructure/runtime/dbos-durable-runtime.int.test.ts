import { migrateDbos } from './dbos-durable-runtime.js';
// Real DBOS Transact + PostgreSQL integration tests for durable execution, replan idempotency reuse, human gates, persistent deadlines, and priority message queue (SF-5 T012, D-13, R-orchestration-006).
// TC-CF-003 — R-orchestration-006.S1: replan modifying 1 step reuses unchanged step outputs & original idempotency keys while generating new keys and rerunning changed/downstream steps.
// TC-CF-004 — R-orchestration-006.S2: human gate waits durably via DBOS.recv across restart WITHOUT occupying work_queue concurrency slots.
// TC-CF-005 — R-orchestration-006.S2: persisted gate deadline_at survives restart -> first timeout sends reminder, second timeout escalates; independent gate topics never cross-talk.
// TC-CF-017 — R-orchestration-006.S2: while work_queue is 100% saturated, human messages on message_queue are accepted immediately without waiting.
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import { computeStructureSignature, type PlanDocument } from '@fasrun/plugin-orchestration-common';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createOrchestrationRepository } from '../orchestration-repository.js';
import { createDbosDurableRuntime, type DurableRuntime, type GateLifecycleEvent } from './index.js';

const REPO = fileURLToPath(new URL('../../../../../..', import.meta.url));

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
  await runMigrations({ migrateDbos, connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

  const appPool = new pg.Pool({ connectionString: db.appUrl, max: 6 });
  pools.push(appPool);

  const repository = createOrchestrationRepository(createDatabaseService(appPool, 'orchestration'));
  const audit = createPostgresAuditService(appPool);
  return { db, repository, audit };
}

async function seedWorkAndCfv(
  repository: ReturnType<typeof createOrchestrationRepository>,
  orgId: string,
  plan: PlanDocument,
  sourceEventKey = `evt:${newId('msg')}`,
) {
  const work = await repository.insertWork({
    orgId,
    projectId: 'proj-dbos',
    sourceEventKey,
    title: 'DBOS Durable Execution Test',
    status: 'executing',
    phase: plan.phase,
    triggerMemberId: 'mem_trigger',
    authorizationRecordId: newId('auth'),
    createdBy: 'mem_trigger',
  });
  const cfv = await repository.appendControlFlowVersion({
    orgId,
    workId: work.id,
    phase: plan.phase,
    source: 'planner',
    planDocument: plan,
    validationOk: true,
    validationIssues: [],
    structureSignature: computeStructureSignature(plan),
    changeReason: 'Initial plan',
    createdBy: 'mem_trigger',
  });
  await repository.updateWork({ orgId, workId: work.id, currentCfvId: cfv.id });
  return { work, cfv };
}

describe('DBOS Transact + PostgreSQL DurableRuntime integration (SF-5 T012)', () => {
  it('TC-CF-003 reuses unchanged step outputs and original idempotency keys on replan while recalculating keys for changed and downstream steps', async () => {
    const { db, repository, audit } = await setupDb();
    const orgId = newId('org');

    const executions: Array<{ readonly stepId: string; readonly idempotencyKey: string; readonly version: string }> =
      [];

    const runtime = createDbosDurableRuntime({
      systemDatabaseUrl: db.appUrl,
      applicationName: `fasrun-tc-cf-003-${newId('req').slice(-6)}`,
      executorId: `exec-cf-003-${newId('req').slice(-6)}`,
      workQueueConcurrency: 4,
      repository,
      audit,
      stepExecutor: {
        executeStep(ctx) {
          executions.push({
            stepId: ctx.step.id,
            idempotencyKey: ctx.idempotencyKey,
            version: ctx.step.catalogVersion,
          });
          const rawUpstream = ctx.resolvedInputs['upstream'];
          const upstreamVal = typeof rawUpstream === 'string' ? rawUpstream : 'root';
          return Promise.resolve({
            outputs: { result: `${ctx.step.id}@${ctx.step.catalogVersion}(${upstreamVal})` },
          });
        },
      },
    });
    runtimes.push(runtime);
    await runtime.start();

    // v1: step_a -> step_b -> step_c, plus independent branch step_d
    const planV1: PlanDocument = {
      schemaVersion: 1,
      phase: 'execution',
      workflowVersion: '1.0.0',
      initialInputs: {},
      steps: [
        {
          id: 'step_a',
          kind: 'system',
          catalogKey: 'sys.step_a',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: {},
          outputs: { result: 'string' },
          requiredPermissions: [],
        },
        {
          id: 'step_b',
          kind: 'system',
          catalogKey: 'sys.step_b',
          catalogVersion: '1.0.0',
          dependsOn: ['step_a'],
          inputs: { upstream: { from: 'step', stepId: 'step_a', outputKey: 'result', type: 'string' } },
          outputs: { result: 'string' },
          requiredPermissions: [],
        },
        {
          id: 'step_c',
          kind: 'system',
          catalogKey: 'sys.step_c',
          catalogVersion: '1.0.0',
          dependsOn: ['step_b'],
          inputs: { upstream: { from: 'step', stepId: 'step_b', outputKey: 'result', type: 'string' } },
          outputs: { result: 'string' },
          requiredPermissions: [],
        },
        {
          id: 'step_d',
          kind: 'system',
          catalogKey: 'sys.step_d',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: {},
          outputs: { result: 'string' },
          requiredPermissions: [],
        },
      ],
    };

    const { work, cfv: cfv1 } = await seedWorkAndCfv(repository, orgId, planV1);
    const handle1 = await runtime.startWorkExecution({
      orgId,
      workId: work.id,
      cfvId: cfv1.id,
      actorId: 'mem_trigger',
    });
    const result1 = await handle1.getResult();
    expect(result1.status).toBe('completed');
    expect(executions.map((e) => e.stepId).sort()).toEqual(['step_a', 'step_b', 'step_c', 'step_d']);

    const v1Runs = new Map((await repository.listStepRunsByCfv(orgId, cfv1.id)).map((r) => [r.stepId, r]));

    // v2: replan modifies ONLY step_b (catalogVersion 1.0.0 -> 1.1.0); step_a & step_d unchanged, step_c downstream of step_b.
    const planV2: PlanDocument = {
      ...planV1,
      steps: planV1.steps.map((s) => (s.id === 'step_b' ? { ...s, catalogVersion: '1.1.0' } : s)),
    };
    const cfv2 = await repository.appendControlFlowVersion({
      orgId,
      workId: work.id,
      phase: 'execution',
      source: 'planner',
      planDocument: planV2,
      validationOk: true,
      validationIssues: [],
      structureSignature: computeStructureSignature(planV2),
      changeReason: 'Replan upgraded step_b to 1.1.0',
      createdBy: 'mem_trigger',
    });

    const handle2 = await runtime.startWorkExecution({
      orgId,
      workId: work.id,
      cfvId: cfv2.id,
      actorId: 'mem_trigger',
      workflowIdOverride: `${work.id}:v2`,
      reuseFromCfvId: cfv1.id,
    });
    const result2 = await handle2.getResult();
    expect(result2.status).toBe('completed');
    expect([...result2.reusedStepIds].sort()).toEqual(['step_a', 'step_d']);

    // Verify execution counts: step_a & step_d executed ONLY once; step_b & step_c re-executed once for v2.
    const countByStep = (id: string) => executions.filter((e) => e.stepId === id).length;
    expect(countByStep('step_a')).toBe(1);
    expect(countByStep('step_d')).toBe(1);
    expect(countByStep('step_b')).toBe(2);
    expect(countByStep('step_c')).toBe(2);

    // Verify idempotency keys: unchanged steps keep exact v1 keys; changed & downstream steps got fresh keys.
    const v2Runs = new Map((await repository.listStepRunsByCfv(orgId, cfv2.id)).map((r) => [r.stepId, r]));
    expect(v2Runs.get('step_a')?.idempotencyKey).toBe(v1Runs.get('step_a')?.idempotencyKey);
    expect(v2Runs.get('step_d')?.idempotencyKey).toBe(v1Runs.get('step_d')?.idempotencyKey);
    expect(v2Runs.get('step_b')?.idempotencyKey).not.toBe(v1Runs.get('step_b')?.idempotencyKey);
    expect(v2Runs.get('step_c')?.idempotencyKey).not.toBe(v1Runs.get('step_c')?.idempotencyKey);
    expect(result2.outputsByStep['step_c']).toEqual({
      result: 'step_c@1.0.0(step_b@1.1.0(step_a@1.0.0(root)))',
    });
  });

  it('TC-CF-004 waits at a human gate across restart without occupying work_queue concurrency slots', async () => {
    const { db, repository, audit } = await setupDb();
    const orgId = newId('org');
    const appName = `fasrun-tc-cf-004-${newId('req').slice(-6)}`;
    const executorId = `exec-cf-004-${newId('req').slice(-6)}`;

    const stepExecutor = {
      executeStep(ctx: { readonly step: { readonly id: string } }) {
        return Promise.resolve({ outputs: { done: ctx.step.id } });
      },
    };

    const runtime1 = createDbosDurableRuntime({
      systemDatabaseUrl: db.appUrl,
      applicationName: appName,
      executorId,
      workQueueConcurrency: 1,
      repository,
      audit,
      stepExecutor,
    });
    runtimes.push(runtime1);
    await runtime1.start();

    // Work A has a human gate followed by a post-gate system step.
    const planA: PlanDocument = {
      schemaVersion: 1,
      phase: 'front',
      workflowVersion: '1.0.0',
      initialInputs: {},
      steps: [
        {
          id: 'spec_gate',
          kind: 'human_gate',
          catalogKey: 'gate.spec_approval',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: {},
          outputs: { decision: 'review_decision' },
          requiredPermissions: [],
          gate: { requiredRoles: ['requirement_reviewer'], timeoutSeconds: 30 },
        },
        {
          id: 'post_gate_step',
          kind: 'system',
          catalogKey: 'sys.post_gate',
          catalogVersion: '1.0.0',
          dependsOn: ['spec_gate'],
          inputs: {},
          outputs: { done: 'string' },
          requiredPermissions: [],
        },
      ],
    };

    const { work: workA, cfv: cfvA } = await seedWorkAndCfv(repository, orgId, planA, 'evt:work-a');
    await runtime1.startWorkExecution({
      orgId,
      workId: workA.id,
      cfvId: cfvA.id,
      actorId: 'mem_trigger',
    });

    // Wait until Work A is durably parked at the human gate.
    await waitForCondition(async () => {
      const sr = await repository.findStepRun(orgId, cfvA.id, 'spec_gate');
      return sr?.status === 'waiting_gate' && sr.deadlineAt !== null;
    });

    // While Work A is waiting at the human gate, run Work B on the single-slot (concurrency=1) work_queue!
    const planB: PlanDocument = {
      schemaVersion: 1,
      phase: 'execution',
      workflowVersion: '1.0.0',
      initialInputs: {},
      steps: [
        {
          id: 'fast_step',
          kind: 'system',
          catalogKey: 'sys.fast',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: {},
          outputs: { done: 'string' },
          requiredPermissions: [],
        },
      ],
    };
    const { work: workB, cfv: cfvB } = await seedWorkAndCfv(repository, orgId, planB, 'evt:work-b');
    const handleB = await runtime1.startWorkExecution({
      orgId,
      workId: workB.id,
      cfvId: cfvB.id,
      actorId: 'mem_trigger',
    });
    const resultB = await handleB.getResult();
    expect(resultB.status).toBe('completed');

    // Simulate process restart: shut down DBOS runtime1 and launch runtime2 with the SAME executorId + DB.
    await runtime1.shutdown({ deregister: true });
    runtimes.pop();

    const runtime2 = createDbosDurableRuntime({
      systemDatabaseUrl: db.appUrl,
      applicationName: appName,
      executorId,
      workQueueConcurrency: 1,
      repository,
      audit,
      stepExecutor,
    });
    runtimes.push(runtime2);
    await runtime2.start();

    // Deliver approval decision after restart -> recovered Work A must resume and finish post_gate_step!
    await runtime2.sendGateDecision(workA.id, 'spec_gate', {
      decision: 'approved',
      actorId: 'mem_reviewer',
      note: 'approved after restart',
    });

    const recoveredResultA = await runtime2.retrieveWorkExecution(workA.id).getResult();
    expect(recoveredResultA.status).toBe('completed');
    expect(recoveredResultA.completedStepIds).toEqual(['spec_gate', 'post_gate_step']);
    expect(recoveredResultA.outputsByStep['spec_gate']).toMatchObject({
      decision: 'approved',
      actorId: 'mem_reviewer',
    });
  });

  it('TC-CF-005 preserves gate deadline_at across restart, triggers reminder then escalation, and isolates independent gate topics', async () => {
    const { db, repository, audit } = await setupDb();
    const orgId = newId('org');
    const appName = `fasrun-tc-cf-005-${newId('req').slice(-6)}`;
    const executorId = `exec-cf-005-${newId('req').slice(-6)}`;
    const events: GateLifecycleEvent[] = [];

    const stepExecutor = {
      executeStep(ctx: { readonly step: { readonly id: string } }) {
        return Promise.resolve({ outputs: { ok: ctx.step.id } });
      },
    };

    const runtime1 = createDbosDurableRuntime({
      systemDatabaseUrl: db.appUrl,
      applicationName: appName,
      executorId,
      workQueueConcurrency: 2,
      gateWindowOverrideMs: 1400,
      repository,
      audit,
      stepExecutor,
      onGateEvent: (evt) => {
        events.push(evt);
      },
    });
    runtimes.push(runtime1);
    await runtime1.start();

    // Part A: gate_alpha -> gate_beta; send decision to review:gate_beta while waiting on review:gate_alpha (must NOT cross-talk!),
    // restart before deadline_at expires, verify original deadline_at is kept -> reminder -> escalation.
    const planEscalation: PlanDocument = {
      schemaVersion: 1,
      phase: 'front',
      workflowVersion: '1.0.0',
      initialInputs: {},
      steps: [
        {
          id: 'gate_alpha',
          kind: 'human_gate',
          catalogKey: 'gate.alpha',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: {},
          outputs: { decision: 'review_decision' },
          requiredPermissions: [],
          gate: { requiredRoles: ['requirement_reviewer'], timeoutSeconds: 2, escalationRoles: ['org_admin'] },
        },
        {
          id: 'gate_beta',
          kind: 'human_gate',
          catalogKey: 'gate.beta',
          catalogVersion: '1.0.0',
          dependsOn: ['gate_alpha'],
          inputs: {},
          outputs: { decision: 'review_decision' },
          requiredPermissions: [],
          gate: { requiredRoles: ['design_reviewer'], timeoutSeconds: 5 },
        },
      ],
    };

    const { work: workA, cfv: cfvA } = await seedWorkAndCfv(repository, orgId, planEscalation, 'evt:cf005-a');
    await runtime1.startWorkExecution({
      orgId,
      workId: workA.id,
      cfvId: cfvA.id,
      actorId: 'mem_trigger',
    });

    await waitForCondition(async () => {
      const sr = await repository.findStepRun(orgId, cfvA.id, 'gate_alpha');
      return sr?.status === 'waiting_gate' && sr.deadlineAt !== null;
    });

    const beforeRestart = await repository.findStepRun(orgId, cfvA.id, 'gate_alpha');
    const originalDeadlineAt = beforeRestart?.deadlineAt;
    expect(originalDeadlineAt).toBeTruthy();

    // Send a decision to gate_beta's topic: MUST NOT unblock gate_alpha!
    await runtime1.sendGateDecision(workA.id, 'gate_beta', {
      decision: 'approved',
      actorId: 'mem_other',
      note: 'for_beta_only',
    });

    // Restart DBOS BEFORE gate_alpha's Window 1 expires.
    await runtime1.shutdown({ deregister: true });
    runtimes.pop();

    const runtime2 = createDbosDurableRuntime({
      systemDatabaseUrl: db.appUrl,
      applicationName: appName,
      executorId,
      workQueueConcurrency: 2,
      gateWindowOverrideMs: 1400,
      repository,
      audit,
      stepExecutor,
      onGateEvent: (evt) => {
        events.push(evt);
      },
    });
    runtimes.push(runtime2);
    await runtime2.start();

    // Wait for recovered Work A to finish reminder -> escalation without ever resetting original deadline.
    const escalatedResult = await runtime2.retrieveWorkExecution(workA.id).getResult();
    expect(escalatedResult.status).toBe('needs_human');
    expect(escalatedResult.escalatedStepIds).toEqual(['gate_alpha']);

    const finalAlpha = await repository.findStepRun(orgId, cfvA.id, 'gate_alpha');
    expect(finalAlpha?.reminderSentAt).not.toBeNull();
    expect(finalAlpha?.escalatedAt).not.toBeNull();
    expect(Date.parse(finalAlpha!.reminderSentAt!)).toBeGreaterThanOrEqual(Date.parse(originalDeadlineAt!) - 100);
    expect(Date.parse(finalAlpha!.escalatedAt!)).toBeGreaterThan(Date.parse(finalAlpha!.reminderSentAt!));

    const alphaEventKinds = events.filter((e) => e.workId === workA.id && e.stepId === 'gate_alpha').map((e) => e.kind);
    expect(alphaEventKinds).toEqual(['waiting', 'reminder', 'escalated']);

    const finalWorkA = await repository.findWorkById(orgId, workA.id);
    expect(finalWorkA?.status).toBe('needs_human');
    expect(finalWorkA?.pendingHumanItems.some((item) => item.kind === 'gate_escalation')).toBe(true);

    // Part B: Positive independent topic isolation on a fresh work (gate_one -> gate_two).
    await runtime2.shutdown({ deregister: true });
    runtimes.pop();

    const runtime3 = createDbosDurableRuntime({
      systemDatabaseUrl: db.appUrl,
      applicationName: appName,
      executorId: `${executorId}-b`,
      workQueueConcurrency: 2,
      gateWindowOverrideMs: 15_000,
      repository,
      audit,
      stepExecutor,
    });
    runtimes.push(runtime3);
    await runtime3.start();

    const planTwoGates: PlanDocument = {
      schemaVersion: 1,
      phase: 'front',
      workflowVersion: '1.0.0',
      initialInputs: {},
      steps: [
        {
          id: 'gate_one',
          kind: 'human_gate',
          catalogKey: 'gate.one',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: {},
          outputs: { decision: 'review_decision' },
          requiredPermissions: [],
          gate: { requiredRoles: ['requirement_reviewer'], timeoutSeconds: 15 },
        },
        {
          id: 'gate_two',
          kind: 'human_gate',
          catalogKey: 'gate.two',
          catalogVersion: '1.0.0',
          dependsOn: ['gate_one'],
          inputs: {},
          outputs: { decision: 'review_decision' },
          requiredPermissions: [],
          gate: { requiredRoles: ['design_reviewer'], timeoutSeconds: 15 },
        },
      ],
    };

    const { work: workB, cfv: cfvB } = await seedWorkAndCfv(repository, orgId, planTwoGates, 'evt:cf005-b');
    const handleB = await runtime3.startWorkExecution({
      orgId,
      workId: workB.id,
      cfvId: cfvB.id,
      actorId: 'mem_trigger',
    });

    await waitForCondition(async () => {
      const sr = await repository.findStepRun(orgId, cfvB.id, 'gate_one');
      return sr?.status === 'waiting_gate';
    });

    // Send gate_two FIRST -> gate_one must remain waiting!
    await runtime3.sendGateDecision(workB.id, 'gate_two', {
      decision: 'approved',
      actorId: 'mem_design',
      note: 'for_two',
    });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect((await repository.findStepRun(orgId, cfvB.id, 'gate_one'))?.status).toBe('waiting_gate');

    // Now send gate_one -> gate_one resolves with 'for_one' and gate_two immediately picks up 'for_two'!
    await runtime3.sendGateDecision(workB.id, 'gate_one', {
      decision: 'approved',
      actorId: 'mem_req',
      note: 'for_one',
    });

    const resultB = await handleB.getResult();
    expect(resultB.status).toBe('completed');
    expect(resultB.outputsByStep['gate_one']).toMatchObject({ decision: 'approved', note: 'for_one' });
    expect(resultB.outputsByStep['gate_two']).toMatchObject({ decision: 'approved', note: 'for_two' });
  });

  it('TC-CF-017 accepts human messages immediately on independent message_queue while work_queue is completely saturated', async () => {
    const { db, repository, audit } = await setupDb();
    const orgId = newId('org');

    let work1Entered = false;
    let work2Entered = false;
    let releaseWork1!: () => void;
    const work1Blocker = new Promise<void>((resolve) => {
      releaseWork1 = resolve;
    });
    const handledMessages: string[] = [];

    const runtime = createDbosDurableRuntime({
      systemDatabaseUrl: db.appUrl,
      applicationName: `fasrun-tc-cf-017-${newId('req').slice(-6)}`,
      executorId: `exec-cf-017-${newId('req').slice(-6)}`,
      workQueueConcurrency: 1,
      queueMinPollingIntervalMs: 50,
      repository,
      audit,
      stepExecutor: {
        async executeStep(ctx) {
          if (ctx.step.id === 'blocking_step') {
            work1Entered = true;
            await work1Blocker;
            return { outputs: { status: 'unblocked' } };
          }
          if (ctx.step.id === 'queued_step') {
            work2Entered = true;
            return { outputs: { status: 'ran_after_work1' } };
          }
          return { outputs: {} };
        },
      },
      onHumanMessage(msg) {
        handledMessages.push(msg.body);
        return Promise.resolve();
      },
    });
    runtimes.push(runtime);
    await runtime.start();

    const makeSingleStepPlan = (stepId: string): PlanDocument => ({
      schemaVersion: 1,
      phase: 'execution',
      workflowVersion: '1.0.0',
      initialInputs: {},
      steps: [
        {
          id: stepId,
          kind: 'system',
          catalogKey: `sys.${stepId}`,
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: {},
          outputs: { status: 'string' },
          requiredPermissions: [],
        },
      ],
    });

    const { work: work1, cfv: cfv1 } = await seedWorkAndCfv(
      repository,
      orgId,
      makeSingleStepPlan('blocking_step'),
      'evt:cf017-w1',
    );
    const { work: work2, cfv: cfv2 } = await seedWorkAndCfv(
      repository,
      orgId,
      makeSingleStepPlan('queued_step'),
      'evt:cf017-w2',
    );

    // Fill the ONLY concurrency slot on work_queue with Work 1, then queue Work 2 behind it.
    const handle1 = await runtime.startWorkExecution({
      orgId,
      workId: work1.id,
      cfvId: cfv1.id,
      actorId: 'mem_trigger',
    });
    await waitForCondition(() => work1Entered);

    const handle2 = await runtime.startWorkExecution({
      orgId,
      workId: work2.id,
      cfvId: cfv2.id,
      actorId: 'mem_trigger',
    });
    // Briefly confirm Work 2 is queued behind saturated Work 1.
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(work2Entered).toBe(false);

    // Dispatch a human message on message_queue WHILE work_queue is 100% saturated -> must succeed immediately!
    const msgHandle = await runtime.submitHumanMessage({
      orgId,
      workId: work1.id,
      senderMemberId: 'mem_trigger',
      messageId: newId('msg'),
      body: 'Urgent human clarification while work_queue is full',
      receivedAt: new Date().toISOString(),
    });
    const msgResult = await msgHandle.getResult();
    expect(msgResult.status).toBe('accepted');
    expect(handledMessages).toEqual(['Urgent human clarification while work_queue is full']);

    // Work 2 is STILL waiting on work_queue because Work 1 still holds the single slot!
    expect(work2Entered).toBe(false);

    // Release Work 1 and verify both Work 1 and Work 2 finish cleanly.
    releaseWork1();
    const [res1, res2] = await Promise.all([handle1.getResult(), handle2.getResult()]);
    expect(res1.status).toBe('completed');
    expect(res2.status).toBe('completed');
    expect(work2Entered).toBe(true);
  });
});
