// PostgreSQL transactional integration tests for 3-tier concurrency scheduler, personal subscription isolation, and quota fallback (SF-6 T003, D-3, R-environment-003).
// TC-SEC-006 — R-environment-003.S1: other member never uses owner personal subscription; shared node strictly uses team_api; local credential paths/fields blocked.
// TC-DSP-003 — personal quota exhaustion falls back to team_api or queues quota_exhausted per template policy, and resumes after cooldown.
// TC-ENVIRONMENT-004 — R-environment-003.S2: node/team/org concurrency limits, fair cross-team round-robin, concurrent dispatch serialization, and slot release.
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import { ErrorCodes, newId } from '@fasrun/contracts-core';
import type { ExecutionEnvTemplateInput } from '@fasrun/plugin-environment-common';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createNodeRegistryService } from '../application/node-registry-service.js';
import { createExecutionScheduler, type DispatchExecutionInput } from '../application/scheduler.js';
import { createEnvironmentRepository } from './environment-repository.js';
import { createSchedulerRepository } from './scheduler-repository.js';

const REPO = fileURLToPath(new URL('../../../../..', import.meta.url));

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];

afterEach(async () => {
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

async function setupMigratedDb() {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  dbs.push(db);
  await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });
  const appPool = new pg.Pool({ connectionString: db.appUrl, max: 6 });
  pools.push(appPool);
  return { db, appPool };
}

function makeTemplate(overrides: Partial<ExecutionEnvTemplateInput> = {}): ExecutionEnvTemplateInput {
  return {
    name: 'default-exec',
    templateVersion: '1.0.0',
    executorChain: [
      { executor: 'claude-code', maxAttempts: 2 },
      { executor: 'codex', maxAttempts: 2 },
      { executor: 'agy', maxAttempts: 2 },
    ],
    callModePreference: 'personal_first',
    allowApiFallback: true,
    requiredLabels: { os: 'macos' },
    allowedDomains: [],
    allowedTools: [],
    allowedModels: [],
    preHooks: [],
    postHooks: [],
    timeoutSeconds: 3600,
    ...overrides,
  };
}

describe('PostgreSQL 3-tier concurrency scheduler & personal subscription isolation (R-environment-003)', () => {
  it('TC-SEC-006 enforces strict owner-only personal_subscription, team_api on shared nodes, and blocks local credential fields/paths', async () => {
    const { appPool } = await setupMigratedDb();
    const envDb = createDatabaseService(appPool, 'environment');
    const envRepo = createEnvironmentRepository(envDb);
    const schedRepo = createSchedulerRepository(envDb);
    const audit = createPostgresAuditService(appPool);
    const registry = createNodeRegistryService({ repository: envRepo, audit });
    const scheduler = createExecutionScheduler({ repository: schedRepo, audit });

    const orgId = newId('org');
    const teamAlpha = newId('tea');
    const alice = newId('mem');
    const bob = newId('mem');

    // Alice registers a personal-only laptop (shared with teamAlpha metadata, but ONLY personal_subscription enabled)
    const alicePrivate = await registry.registerOrUpdateNode({
      orgId,
      actorId: alice,
      requestId: 'req-alice-private',
      declaration: {
        name: 'alice-private-mac',
        ownerMemberId: alice,
        teamIds: [teamAlpha],
        nodeVersion: '0.5.0',
        executors: [{ executor: 'claude-code', version: '2.1.327', personalSubscriptionLoggedIn: true }],
        enabledCallModes: ['personal_subscription'],
        labels: { os: 'macos', tier: 'private' },
        cachedRepos: ['acme/web'],
        maxConcurrency: 2,
        certFingerprint: 'sha256:1111111111111111111111111111111111111111111111111111111111111111',
      },
    });
    expect(alicePrivate.accepted).toBe(true);

    // Bob tries to run on tier=private -> MUST NOT use Alice's personal subscription!
    const bobBlocked = await scheduler.dispatchExecutionRun({
      orgId,
      workId: newId('wrk'),
      stepRunId: newId('stp'),
      teamId: teamAlpha,
      triggerMemberId: bob,
      executorKey: 'claude-code',
      template: makeTemplate({ requiredLabels: { os: 'macos', tier: 'private' } }),
      attemptNumber: 1,
      branchName: 'fasrun/bob-private/attempt-1',
      actorId: bob,
      requestId: 'req-bob-private',
    });
    expect(bobBlocked.dispatched).toBe(false);
    if (!bobBlocked.dispatched) {
      expect(bobBlocked.queueReason).toBe('no_online_node');
      expect(bobBlocked.run.nodeId).toBeNull();
    }

    // Alice registers a team-shared workstation with BOTH personal_subscription and team_api
    const aliceShared = await registry.registerOrUpdateNode({
      orgId,
      actorId: alice,
      requestId: 'req-alice-shared',
      declaration: {
        name: 'alice-shared-mac',
        ownerMemberId: alice,
        teamIds: [teamAlpha],
        nodeVersion: '0.5.0',
        executors: [{ executor: 'agy', version: '1.5.26', personalSubscriptionLoggedIn: true }],
        enabledCallModes: ['personal_subscription', 'team_api'],
        labels: { os: 'macos', tier: 'shared' },
        cachedRepos: ['acme/web'],
        maxConcurrency: 4,
        certFingerprint: 'sha256:2222222222222222222222222222222222222222222222222222222222222222',
      },
    });
    expect(aliceShared.accepted).toBe(true);

    // Alice's work -> personal_subscription
    const aliceRun = await scheduler.dispatchExecutionRun({
      orgId,
      workId: newId('wrk'),
      stepRunId: newId('stp'),
      teamId: teamAlpha,
      triggerMemberId: alice,
      executorKey: 'agy',
      template: makeTemplate({ requiredLabels: { os: 'macos', tier: 'shared' } }),
      attemptNumber: 1,
      branchName: 'fasrun/alice-shared/attempt-1',
      actorId: alice,
      requestId: 'req-alice-run',
    });
    expect(aliceRun).toMatchObject({
      dispatched: true,
      callMode: 'personal_subscription',
      node: { id: aliceShared.node.id },
    });

    // Bob's work on the exact same node with personal_first template -> STRICTLY team_api!
    const bobRun = await scheduler.dispatchExecutionRun({
      orgId,
      workId: newId('wrk'),
      stepRunId: newId('stp'),
      teamId: teamAlpha,
      triggerMemberId: bob,
      executorKey: 'agy',
      template: makeTemplate({ requiredLabels: { os: 'macos', tier: 'shared' }, callModePreference: 'personal_first' }),
      attemptNumber: 1,
      branchName: 'fasrun/bob-shared/attempt-1',
      actorId: bob,
      requestId: 'req-bob-run',
    });
    expect(bobRun).toMatchObject({
      dispatched: true,
      callMode: 'team_api',
      node: { id: aliceShared.node.id },
    });

    // Attempting to smuggle host credential path in node declaration or dispatch payload is rejected
    await expect(
      registry.registerOrUpdateNode({
        orgId,
        actorId: alice,
        requestId: 'req-bad-cred',
        declaration: {
          name: 'leaky-node',
          ownerMemberId: alice,
          teamIds: [],
          nodeVersion: '0.5.0',
          executors: [{ executor: 'claude-code', version: '2.1.327', personalSubscriptionLoggedIn: true }],
          enabledCallModes: ['personal_subscription'],
          labels: { credFile: '~/.claude/credentials.json' },
          cachedRepos: [],
          maxConcurrency: 1,
          certFingerprint: 'sha256:3333333333333333333333333333333333333333333333333333333333333333',
        },
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

    await expect(
      scheduler.dispatchExecutionRun({
        orgId,
        workId: newId('wrk'),
        stepRunId: newId('stp'),
        teamId: teamAlpha,
        triggerMemberId: alice,
        executorKey: 'agy',
        template: makeTemplate({ requiredLabels: { os: 'macos', tier: 'shared' } }),
        attemptNumber: 1,
        branchName: 'fasrun/bad-dispatch/attempt-1',
        actorId: alice,
        requestId: 'req-bad-dispatch',
        dispatchPayload: { personalOauthToken: 'should-never-pass' },
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });
  });

  it('TC-DSP-003 downgrades to team_api or queues quota_exhausted during personal quota cooldown and resumes after expiry', async () => {
    const { appPool } = await setupMigratedDb();
    const envDb = createDatabaseService(appPool, 'environment');
    const envRepo = createEnvironmentRepository(envDb);
    const schedRepo = createSchedulerRepository(envDb);
    const audit = createPostgresAuditService(appPool);

    let now = new Date('2026-12-08T12:00:00.000Z');
    const registry = createNodeRegistryService({ repository: envRepo, audit, clock: () => now });
    const scheduler = createExecutionScheduler({ repository: schedRepo, audit, clock: () => now });

    const orgId = newId('org');
    const alice = newId('mem');

    const { node } = await registry.registerOrUpdateNode({
      orgId,
      actorId: alice,
      requestId: 'req-node',
      declaration: {
        name: 'alice-quota-mac',
        ownerMemberId: alice,
        teamIds: [],
        nodeVersion: '0.5.0',
        executors: [{ executor: 'codex', version: '0.174.0', personalSubscriptionLoggedIn: true }],
        enabledCallModes: ['personal_subscription', 'team_api'],
        labels: { os: 'macos' },
        cachedRepos: [],
        maxConcurrency: 4,
        certFingerprint: 'sha256:4444444444444444444444444444444444444444444444444444444444444444',
      },
    });

    // Trigger 30-minute personal quota cooldown
    await scheduler.markPersonalQuotaExhausted({
      orgId,
      nodeId: node.id,
      cooldownUntil: new Date('2026-12-08T12:30:00.000Z'),
      actorId: 'system:node-telemetry',
      requestId: 'req-quota-hit',
    });

    // Template with allowApiFallback=true -> automatically falls back to team_api
    const fallbackRes = await scheduler.dispatchExecutionRun({
      orgId,
      workId: newId('wrk'),
      stepRunId: newId('stp'),
      teamId: null,
      triggerMemberId: alice,
      executorKey: 'codex',
      template: makeTemplate({ callModePreference: 'personal_first', allowApiFallback: true }),
      attemptNumber: 1,
      branchName: 'fasrun/fallback/attempt-1',
      actorId: alice,
      requestId: 'req-fallback',
    });
    expect(fallbackRes).toMatchObject({ dispatched: true, callMode: 'team_api', node: { id: node.id } });

    // Template with allowApiFallback=false -> queued with quota_exhausted
    const queuedWorkId = newId('wrk');
    const queuedStepId = newId('stp');
    const queuedRes = await scheduler.dispatchExecutionRun({
      orgId,
      workId: queuedWorkId,
      stepRunId: queuedStepId,
      teamId: null,
      triggerMemberId: alice,
      executorKey: 'codex',
      template: makeTemplate({ callModePreference: 'personal_first', allowApiFallback: false }),
      attemptNumber: 1,
      branchName: 'fasrun/no-fallback/attempt-1',
      actorId: alice,
      requestId: 'req-no-fallback',
    });
    expect(queuedRes).toMatchObject({
      dispatched: false,
      queueReason: 'quota_exhausted',
      run: { status: 'queued', queueReason: 'quota_exhausted', nodeId: null },
    });

    // Advance past cooldown (12:35) and re-dispatch the queued run -> resumes personal_subscription!
    now = new Date('2026-12-08T12:35:00.000Z');
    await envRepo.touchNodeHeartbeat(orgId, node.id, now);
    const resumed = await scheduler.dispatchExecutionRun({
      runId: queuedRes.run.id,
      orgId,
      workId: queuedWorkId,
      stepRunId: queuedStepId,
      teamId: null,
      triggerMemberId: alice,
      executorKey: 'codex',
      template: makeTemplate({ callModePreference: 'personal_first', allowApiFallback: false }),
      attemptNumber: 1,
      branchName: 'fasrun/no-fallback/attempt-1',
      actorId: alice,
      requestId: 'req-resumed',
    });
    expect(resumed).toMatchObject({
      dispatched: true,
      callMode: 'personal_subscription',
      run: { id: queuedRes.run.id, status: 'preparing', queueReason: null, nodeId: node.id },
    });
  });

  it('TC-ENVIRONMENT-004 enforces node/team/org concurrency caps, fair cross-team round-robin, concurrent serialization, and slot release', async () => {
    const { appPool } = await setupMigratedDb();
    const envDb = createDatabaseService(appPool, 'environment');
    const envRepo = createEnvironmentRepository(envDb);
    const schedRepo = createSchedulerRepository(envDb);
    const audit = createPostgresAuditService(appPool);
    const registry = createNodeRegistryService({ repository: envRepo, audit });

    const dispatchedEvents: Array<{ nodeId: string; runId: string }> = [];
    const scheduler = createExecutionScheduler({
      repository: schedRepo,
      audit,
      limits: { teamMaxConcurrency: 2, orgMaxConcurrency: 3 },
      onDispatch: ({ nodeId, run }) => {
        dispatchedEvents.push({ nodeId, runId: run.id });
      },
    });

    const orgId = newId('org');
    const teamA = newId('tea');
    const teamB = newId('tea');
    const lead = newId('mem');
    const devA = newId('mem');
    const devB = newId('mem');

    // Two shared nodes (each maxConcurrency=2 -> total node capacity 4, org cap 3, team cap 2)
    await registry.registerOrUpdateNode({
      orgId,
      actorId: lead,
      requestId: 'req-n1',
      declaration: {
        name: 'shared-runner-1',
        ownerMemberId: lead,
        teamIds: [teamA, teamB],
        nodeVersion: '0.5.0',
        executors: [{ executor: 'claude-code', version: '2.1.327', personalSubscriptionLoggedIn: false }],
        enabledCallModes: ['team_api'],
        labels: { os: 'macos' },
        cachedRepos: ['acme/web'],
        maxConcurrency: 2,
        certFingerprint: 'sha256:5555555555555555555555555555555555555555555555555555555555555555',
      },
    });
    await registry.registerOrUpdateNode({
      orgId,
      actorId: lead,
      requestId: 'req-n2',
      declaration: {
        name: 'shared-runner-2',
        ownerMemberId: lead,
        teamIds: [teamA, teamB],
        nodeVersion: '0.5.0',
        executors: [{ executor: 'claude-code', version: '2.1.327', personalSubscriptionLoggedIn: false }],
        enabledCallModes: ['team_api'],
        labels: { os: 'macos' },
        cachedRepos: [],
        maxConcurrency: 2,
        certFingerprint: 'sha256:6666666666666666666666666666666666666666666666666666666666666666',
      },
    });

    const mkReq = (
      teamId: string,
      triggerMemberId: string,
      priority: number,
      createdAt: string,
    ): DispatchExecutionInput => ({
      orgId,
      workId: newId('wrk'),
      stepRunId: newId('stp'),
      teamId,
      triggerMemberId,
      executorKey: 'claude-code',
      template: makeTemplate({ callModePreference: 'api_only' }),
      repoFullName: 'acme/web',
      priority,
      createdAt,
      attemptNumber: 1,
      branchName: `fasrun/${teamId}-${priority}/attempt-1`,
      actorId: triggerMemberId,
      requestId: `req-${teamId}-${priority}`,
    });

    // Submit 3 jobs from teamA + 2 jobs from teamB simultaneously in one round-robin batch
    const batchInputs: DispatchExecutionInput[] = [
      mkReq(teamA, devA, 1, '2026-12-08T10:00:00Z'),
      mkReq(teamA, devA, 10, '2026-12-08T10:02:00Z'),
      mkReq(teamA, devA, 5, '2026-12-08T10:01:00Z'),
      mkReq(teamB, devB, 8, '2026-12-08T10:03:00Z'),
      mkReq(teamB, devB, 2, '2026-12-08T10:04:00Z'),
    ];

    const outcomes = await scheduler.scheduleBatch(batchInputs);
    const dispatched = outcomes.filter((o) => o.dispatched);
    const queued = outcomes.filter((o) => !o.dispatched);

    // Org concurrency cap = 3 -> exactly 3 dispatched, 2 queued with concurrency_full!
    expect(dispatched).toHaveLength(3);
    expect(queued).toHaveLength(2);
    for (const q of queued) {
      expect(q.queueReason).toBe('concurrency_full');
    }

    // Fair cross-team round-robin: BOTH teamA AND teamB received slots (neither team starved, neither exceeded teamMaxConcurrency=2)
    const teamADispatched = dispatched.filter((d) => d.run.teamId === teamA);
    const teamBDispatched = dispatched.filter((d) => d.run.teamId === teamB);
    expect(teamADispatched.length).toBeGreaterThanOrEqual(1);
    expect(teamBDispatched.length).toBeGreaterThanOrEqual(1);
    expect(teamADispatched.length).toBeLessThanOrEqual(2);
    expect(teamBDispatched.length).toBeLessThanOrEqual(2);
    expect(dispatchedEvents).toHaveLength(3);

    // Complete 1 active run -> slot releases atomically -> queued run dispatches cleanly!
    const finished = await scheduler.completeRunAndRelease({
      orgId,
      runId: dispatched[0]!.run.id,
      finalStatus: 'completed',
      actorId: 'system:runner',
      requestId: 'req-done-1',
    });
    expect(finished?.status).toBe('completed');

    const retryQueued = queued[0]!;
    const retried = await scheduler.dispatchExecutionRun({
      ...mkReq(retryQueued.run.teamId!, devB, 10, '2026-12-08T10:05:00Z'),
      runId: retryQueued.run.id,
      workId: retryQueued.run.workId,
      stepRunId: retryQueued.run.stepRunId,
    });
    expect(retried.dispatched).toBe(true);

    // Concurrent race test: fire 5 parallel dispatches when org is already at 3/3 -> ALL 5 serialize cleanly and stay queued (zero cap overflow!)
    const parallelOutcomes = await Promise.all(
      [1, 2, 3, 4, 5].map((n) => scheduler.dispatchExecutionRun(mkReq(teamB, devB, n, `2026-12-08T11:0${n}:00Z`))),
    );
    expect(parallelOutcomes.every((o) => !o.dispatched && o.queueReason === 'concurrency_full')).toBe(true);
  });
});
