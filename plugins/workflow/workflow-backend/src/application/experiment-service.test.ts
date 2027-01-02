import Fastify from 'fastify';
import { expect, it, vi } from 'vitest';

import { AutopilotPolicyCeilingSchema, VerificationPreviewRequestSchema } from '@fasrun/plugin-workflow-common';
import { createMemoryExperimentRepository } from '../infrastructure/experiments.js';
import { createWorkflowCatalogs } from '../starter/plugin.js';
import { createExperimentService } from './experiment-service.js';
import { registerWorkflowRoutes } from './routes.js';

const ctx = { actorId: 'mem_1', actorKind: 'human', orgId: 'org_1', requestId: 'req' };
const work = { workId: 'wrk_1', workKey: 'PY-1', teamId: 'team' };
const frozenSha256Map = { 'test.py': 'a'.repeat(64) };
const config = {
  enabled: true,
  verificationMode: 'ai_auto',
  acceptanceCriteria: '通过测试',
  metricName: 'p99',
  direction: 'minimize',
  immutableEvalPaths: ['test.py'],
  parallelBranches: 4,
};
const start = { workId: work.workId, config, baselineMetric: 60, frozenSha256Map };
const input = {
  branchSlot: 1,
  actualSha256Map: frozenSha256Map,
  executorModel: 'a',
  reviewerModel: 'b',
  reviewDecision: 'approved',
  testsPassed: true,
  metricValue: 50,
  hypothesis: 'optimize',
  diffPatch: '+x',
  verifyLog: 'OK',
  durationMs: 10,
  costUsd: 0.25,
};
const previewProvider = {
  previewVerification: () =>
    Promise.resolve({
      derivedCommand: 'python -m pytest',
      dryRunPassed: true,
      durationMs: 5,
      baselineMetric: 60,
      testsPassedCount: 1,
      testsTotalCount: 1,
      suggestedFrozenPaths: ['test.py'],
      suggestedWritablePaths: [],
      frozenSha256Map,
      warnings: [],
    }),
};
function fixture() {
  const record = vi.fn(() => Promise.resolve()),
    promoteBestAttemptToReview = vi.fn(() => Promise.resolve({ reviewId: 'review', status: 'pending' })),
    broadcast = vi.fn(() => Promise.resolve());
  const svc = createExperimentService({
    repository: createMemoryExperimentRepository(),
    previewProvider,
    audit: { record },
    promoter: { promoteBestAttemptToReview },
    broadcast,
    policyResolver: {
      resolveAutopilotCeiling: () => Promise.resolve(AutopilotPolicyCeilingSchema.parse({ maxParallelBranchesCap: 2 })),
    },
  });
  return { record, svc, broadcast, promoteBestAttemptToReview };
}
it('previews without shell execution or treating path placeholders as verified content', async () => {
  const svc = createExperimentService({
    repository: createMemoryExperimentRepository(),
    audit: { record: () => Promise.resolve() },
  });
  for (const [file, cmd] of [
    ['go.mod', 'go test ./...'],
    ['package.json', 'npm test'],
    ['test.py', 'python -m pytest'],
  ]) {
    const r = await svc.previewVerification(
      ctx.orgId,
      work.teamId,
      VerificationPreviewRequestSchema.parse({
        verificationMode: config.verificationMode,
        acceptanceCriteria: config.acceptanceCriteria,
        immutableEvalPaths: config.immutableEvalPaths,
        files: [file],
      }),
    );
    expect(r).toMatchObject({ derivedCommand: cmd, dryRunPassed: false, baselineMetric: null });
    await expect(svc.startExperiment(ctx, work, { ...start, frozenSha256Map: r.frozenSha256Map })).rejects.toThrow();
  }
  await expect(
    svc.previewVerification(
      ctx.orgId,
      work.teamId,
      VerificationPreviewRequestSchema.parse({
        acceptanceCriteria: config.acceptanceCriteria,
        verificationMode: 'custom',
        verifyCommand: 'npm test && echo bad',
      }),
    ),
  ).rejects.toThrow();
});
it('settles branches monotonically, keeps rejected evidence, injects guidance and submits only the best to human review', async () => {
  const { record, svc, broadcast, promoteBestAttemptToReview } = fixture();
  const { run, clampedFields } = await svc.startExperiment(ctx, work, start);
  expect(run.activeBranches).toHaveLength(2);
  expect(clampedFields).toContain('parallelBranches');
  expect((await svc.repository.attempts(ctx.orgId, run.id))[0]).toMatchObject({ attemptNo: 0, status: 'baseline' });
  await expect(svc.promoteToHumanReview(ctx, run.id)).rejects.toThrow();
  await svc.injectBranchGuidance(ctx, run.id, 1, 'try cache');
  expect(broadcast).toHaveBeenCalledWith(ctx.orgId, run.id, 1, 'try cache');
  const [a, b] = await Promise.all([
    svc.recordAttempt(ctx, run.id, input),
    svc.recordAttempt(ctx, run.id, { ...input, branchSlot: 2, metricValue: 55 }),
  ]);
  expect(a.attempt.status).toBe('kept');
  expect(a.run.activeBranches[0]?.guidance).toBeNull();
  expect(b.attempt).toMatchObject({
    attemptNo: 2,
    status: 'discarded',
    bestMetricAfter: 50,
    diffPatch: '+x',
    verifyLog: 'OK',
  });
  const bad = await svc.recordAttempt(ctx, run.id, {
    ...input,
    actualSha256Map: {},
    metricValue: 30,
    verifyLog: 'token=secret-value',
  });
  expect(bad.attempt).toMatchObject({ discardReason: 'frozen_file_violation', frozenChecksumOk: false });
  expect(bad.attempt.verifyLog).not.toContain('secret-value');
  expect(bad.run).toMatchObject({
    totalAttempts: 3,
    failedAttempts: 1,
    discardedAttempts: 1,
    keptAttempts: 1,
    bestMetric: 50,
    accumulatedCostUsd: 0.75,
  });
  expect(record).toHaveBeenCalledWith(
    ctx,
    'workflow.experiment.frozen_file_violation',
    expect.objectContaining({ priority: 'high' }),
  );
  expect((await svc.summarizeByWorkIds(ctx.orgId, [work.workId]))[work.workId]?.bestMetric).toBe(50);
  expect(await svc.summarizeByWorkIds('foreign', [work.workId])).toEqual({});
  for (const change of [{ actorKind: 'agent' }, { actorId: 'agt_1' }, { actorId: 'ai_review_1' }])
    await expect(svc.promoteToHumanReview({ ...ctx, ...change }, run.id)).rejects.toThrow();
  expect(promoteBestAttemptToReview).not.toHaveBeenCalled();
  await svc.promoteToHumanReview(ctx, run.id);
  expect(promoteBestAttemptToReview).toHaveBeenCalledWith(expect.objectContaining({ bestAttempt: a.attempt }));
  await expect(svc.promoteToHumanReview(ctx, run.id)).rejects.toThrow();
});
it('forwards linked workflow commands and does not settle paused or aborted runs', async () => {
  const { svc } = fixture();
  const { run } = await svc.startExperiment(ctx, work, { ...start, workflowRunId: 'wfr_1' });
  const forward = vi.fn(() => Promise.resolve());
  for (const command of ['pause', 'resume', 'abort'] as const) {
    await svc.sendExperimentCommand(ctx, run.id, command, forward);
    if (command !== 'resume') await expect(svc.recordAttempt(ctx, run.id, input)).rejects.toThrow();
  }
  expect(forward).toHaveBeenCalledTimes(3);
  await expect(svc.sendExperimentCommand(ctx, run.id, 'resume', forward)).rejects.toThrow();
});
it('checks actual work scope and actor, hides money on writes, lists and both replay paths', async () => {
  const app = Fastify(),
    { svc, record } = fixture();

  app.addHook('onRequest', (req, _res, done) => {
    if (req.headers.scope) Object.assign(req, { fasrunScope: { teamId: req.headers.scope } });
    req.fasrunPrincipal = {
      orgId: String(req.headers.org ?? ctx.orgId),
      memberId: String(req.headers.member ?? ctx.actorId),
      principalId: String(req.headers.member ?? ctx.actorId),
      kind: req.headers.service ? 'service' : req.headers.agent ? 'agent' : 'member',
    };
    done();
  });
  registerWorkflowRoutes(app, createWorkflowCatalogs(), {
    audit: { record },
    experiments: svc,
    workById: () => Promise.resolve({ ...work, triggerMemberId: ctx.actorId }),
    canAccess: (req, team, permission, resource) =>
      Promise.resolve(
        (!req.headers.automation || permission === 'automation.manage') &&
          (permission !== 'work.intervene' || resource?.triggerMemberId === req.fasrunPrincipal?.memberId) &&
          team === (req.headers.team ?? 'team') &&
          (permission !== 'cost.view' || !!req.headers.cost),
      ),
  });
  try {
    const preview = {
      url: '/experiments/preview-verification',
      method: 'POST' as const,
      payload: { verificationMode: 'ai_auto', acceptanceCriteria: 'verify' },
    };
    expect(
      (await app.inject({ ...preview, headers: { scope: 'team', 'x-fasrun-team-id': 'foreign', automation: '1' } }))
        .statusCode,
    ).toBe(200);
    expect(
      (await app.inject({ ...preview, headers: { scope: 'foreign', 'x-fasrun-team-id': 'team', automation: '1' } }))
        .statusCode,
    ).toBe(403);
    expect(
      (await app.inject({ method: 'POST', url: '/experiments', payload: start, headers: { service: '1' } })).statusCode,
    ).toBe(403);
    const created = await app.inject({ method: 'POST', url: '/experiments', payload: start });
    expect(created.statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/experiments', payload: start })).statusCode).toBe(409);
    expect((await app.inject('/experiments?limit=1&offset=1')).json()).toEqual({ items: [] });
    expect((await app.inject('/experiments?limit=101')).statusCode).toBe(422);
    const path = '/experiments/' + created.json<{ run: { id: string } }>().run.id;
    const posted = await app.inject({ method: 'POST', url: path + '/attempts', payload: input });
    expect(posted.statusCode).toBe(200);
    const full = path + '/attempts/1';
    expect((await app.inject(full)).json()).toMatchObject({ verifyLog: 'OK', diffPatch: '+x' });
    expect((await app.inject(full)).body).not.toMatch(/costUsd/);
    expect((await app.inject({ url: full, headers: { team: 'foreign' } })).statusCode).toBe(403);
    for (const route of [path, '/experiments/by-work/' + work.workId]) {
      expect((await app.inject(route)).body).not.toMatch(/verifyLog|diffPatch/);
      expect((await app.inject(route + '?includeBlobs=1')).body).toContain('verifyLog');
    }
    const operations: [string, object][] = [
      ['/branches/1/guidance', { guidance: 'cache' }],
      ['/command', { command: 'pause' }],
      ['/command', { command: 'resume' }],
      ['/promote-review', {}],
      ['/command', { command: 'abort' }],
    ];
    for (const [suffix, payload] of operations) {
      for (const team of ['team', 'other'])
        expect(
          (await app.inject({ url: path + suffix, method: 'POST', payload, headers: { member: 'mem_other', team } }))
            .statusCode,
        ).toBe(403);
    }
    for (const res of [
      created,
      posted,
      await app.inject('/experiments'),
      await app.inject('/experiments/by-work/' + work.workId),
      await app.inject(path),
    ]) {
      expect(res.statusCode).toBe(200);
      expect(res.body).not.toMatch(/costUsd/i);
    }
    expect((await app.inject({ url: path, headers: { cost: '1' } })).body).toContain('"accumulatedCostUsd":0.25');
    for (const url of [path, '/experiments/by-work/' + work.workId, '/experiments?teamId=team'])
      expect((await app.inject({ url, headers: { team: 'other' } })).statusCode).toBe(403);
    expect((await app.inject({ url: path, headers: { org: 'other' } })).statusCode).toBe(404);
    expect(
      (await app.inject({ method: 'POST', url: path + '/promote-review', headers: { agent: '1' } })).statusCode,
    ).toBe(403);
    for (const [suffix, payload] of operations) {
      const response = await app.inject({ url: path + suffix, method: 'POST', payload });
      expect(response.statusCode, response.body).toBe(200);
      if (suffix === '/promote-review') {
        const id = path.split('/').at(-1)!;
        const op = (await svc.repository.get(ctx.orgId, id)).pendingOperation;
        if (op?.kind !== 'review') throw new Error('expected review');
        await svc.resolveHumanReview({ ...ctx, actorId: 'mem_2' }, id, op.gateId, 'reject');
      }
    }
  } finally {
    await app.close();
  }
});
it('pins verified host evidence for inline Work, enforces frozen paths and stops at target', async () => {
  const svc = createExperimentService({
    repository: createMemoryExperimentRepository(),
    audit: { record: () => Promise.resolve() },
    previewProvider: {
      previewVerification: () =>
        Promise.resolve({
          derivedCommand: 'python -m pytest',
          dryRunPassed: true,
          durationMs: 23,
          baselineMetric: 63,
          testsPassedCount: 1,
          testsTotalCount: 1,
          suggestedFrozenPaths: ['test.py'],
          suggestedWritablePaths: [],
          frozenSha256Map,
          warnings: [],
        }),
    },
  });
  const { run } = await svc.startExperiment(ctx, work, { workId: work.workId, config: { ...config, targetValue: 40 } });
  expect(run).toMatchObject({ baselineMetric: 63, config: { verifyCommand: 'python -m pytest' }, frozenSha256Map });
  const tamper = await svc.recordAttempt(ctx, run.id, { ...input, diffPatch: '--- a/test.py\n+++ /dev/null' });
  expect(tamper.attempt.discardReason).toBe('frozen_file_violation');
  const final = await svc.recordAttempt(ctx, run.id, { ...input, metricValue: 39 });
  expect(final.run.status).toBe('waiting_human_merge');
  await expect(svc.recordAttempt(ctx, run.id, input)).rejects.toThrow();
});

it('validates all path sources and re-verifies checksums and baseline on the server', async () => {
  const { svc } = fixture();
  for (const path of [
    '.GiT/hooks/pre-commit',
    'x/.SsH/key',
    'sub/.cOnfig/GH/token',
    '.Aws/key',
    'a/.FASRUN/env',
    '/root',
    '../x',
    's//x',
    'x/./a',
    'p\0q',
    'a\\file',
  ]) {
    for (const key of ['immutableEvalPaths', 'writablePaths']) {
      await expect(
        svc.startExperiment(ctx, work, { ...start, config: { ...config, [key]: [path] } }),
      ).rejects.toThrow();
    }
    await expect(
      svc.startExperiment(ctx, work, { ...start, frozenSha256Map: { [path]: 'a'.repeat(64) } }),
    ).rejects.toThrow();
  }
  for (const map of [{}, { 'test.py': 'b'.repeat(64) }])
    await expect(svc.startExperiment(ctx, work, { ...start, frozenSha256Map: map })).rejects.toThrow();
  const { run } = await svc.startExperiment(ctx, work, {
    workId: work.workId,
    baselineMetric: 1,
    config: { ...config, freezeEvalFiles: false, immutableEvalPaths: [], acceptanceCriteria: 'token=do-not-save' },
  });
  expect(run).toMatchObject({
    config: { immutableEvalPaths: ['test.py'], freezeEvalFiles: true },
    baselineMetric: 60,
    frozenSha256Map,
  });
  expect(run.config.acceptanceCriteria).not.toContain('do-not-save');
});
it('rejects hidden file edits and parent replacement from both sides of Git headers', async () => {
  const { svc } = fixture();
  for (const [i, diffPatch] of [
    'diff --git a/test.py b/x',
    'diff --git a/a b/test.py',
    'rename from test.py',
    'rename to test.py',
    'copy from test.py',
    'copy to test.py',
    'Binary files a/test.py and b/b differ',
    'diff --git "a/\\164est.py" "b/y"',
    '+++ b/.GiT/hooks/x',
    '--- a/x/../y',
    'rename to /root',
    'copy to x/.AWS/key',
    'Binary files /dev/null and b/test.py differ',
  ].entries()) {
    const workId = 'w' + String(i);
    const { run } = await svc.startExperiment(ctx, { ...work, workId }, { ...start, workId });
    const result = await svc.recordAttempt(ctx, run.id, { ...input, diffPatch });
    expect(result.attempt.discardReason, diffPatch).toBe('frozen_file_violation');
  }
  const hashes = { 'suite/test.py': 'd'.repeat(64) };
  const nested = createExperimentService({
    repository: createMemoryExperimentRepository(),
    audit: { record: () => Promise.resolve() },
    previewProvider: {
      async previewVerification() {
        return {
          ...(await previewProvider.previewVerification()),
          suggestedFrozenPaths: Object.keys(hashes),
          frozenSha256Map: hashes,
        };
      },
    },
  });
  const { run } = await nested.startExperiment(ctx, work, {
    workId: work.workId,
    config: { ...config, immutableEvalPaths: [] },
  });
  expect(
    (await nested.recordAttempt(ctx, run.id, { ...input, actualSha256Map: hashes, changedFiles: ['suite'] })).attempt
      .discardReason,
  ).toBe('frozen_file_violation');
});
it('preserves the best in keep-all mode and compensates reviewer failure, rejection and resubmission', async () => {
  const { svc, promoteBestAttemptToReview, record } = fixture();
  const { run } = await svc.startExperiment(ctx, work, {
    ...start,
    config: { ...config, ratchetKeepBetterOnly: false },
  });
  const first = await svc.recordAttempt(ctx, run.id, input);
  const worse = await svc.recordAttempt(ctx, run.id, { ...input, metricValue: 59 });
  expect(worse.run).toMatchObject({ bestMetric: 50, bestAttemptNo: 1, keptAttempts: 2, consecutiveNoImprove: 1 });
  promoteBestAttemptToReview.mockRejectedValueOnce(new Error('unavailable'));
  await expect(svc.promoteToHumanReview(ctx, run.id)).rejects.toThrow('unavailable');
  expect(await svc.repository.get(ctx.orgId, run.id)).toMatchObject({ status: 'running', pendingOperation: null });
  const reviewer = { ...ctx, actorId: 'mem_2' };
  const gates = new Set<string>();
  for (const decision of ['reject', 'add_context_rerun', 'approve'] as const) {
    await svc.promoteToHumanReview(ctx, run.id, 'verify');
    expect(promoteBestAttemptToReview).toHaveBeenLastCalledWith(
      expect.objectContaining({ bestAttempt: first.attempt, note: 'verify' }),
    );
    const op = (await svc.repository.get(ctx.orgId, run.id)).pendingOperation;
    if (op?.kind !== 'review') throw new Error('missing review');
    expect(gates.has(op.gateId)).toBe(false);
    gates.add(op.gateId);
    await expect(svc.resolveHumanReview(ctx, run.id, op.gateId, decision)).rejects.toThrow();
    const result = await svc.resolveHumanReview(reviewer, run.id, op.gateId, decision, 'retry');
    expect(result.status).toBe(
      decision === 'add_context_rerun' ? 'running' : decision === 'reject' ? 'paused' : 'completed',
    );
    if (decision === 'add_context_rerun') expect(result.activeBranches[0]?.guidance).toBe('retry');
    await expect(svc.resolveHumanReview(reviewer, run.id, op.gateId, decision)).rejects.toThrow();
    if (decision === 'reject') {
      expect(result.stopReason).toContain('retry');
      await svc.sendExperimentCommand(ctx, run.id, 'resume');
    }
  }
  expect(record).toHaveBeenCalledWith(
    reviewer,
    'workflow.experiment.review_resolved',
    expect.objectContaining({ decision: 'approve' }),
  );
});
it('reserves command forwarding outside the lock, releasing on failure and blocking active workflow promotion', async () => {
  const { svc, promoteBestAttemptToReview } = fixture();
  const { run } = await svc.startExperiment(ctx, work, { ...start, workflowRunId: 'linked' });
  await svc.recordAttempt(ctx, run.id, input);
  await expect(
    svc.sendExperimentCommand(ctx, run.id, 'pause', async () => {
      await expect(svc.recordAttempt(ctx, run.id, input)).rejects.toThrow();
      throw new Error('failed forwarding');
    }),
  ).rejects.toThrow('failed forwarding');
  await expect(
    svc.promoteToHumanReview(ctx, run.id, undefined, () => Promise.reject(new Error('running'))),
  ).rejects.toThrow('running');
  expect(promoteBestAttemptToReview).not.toHaveBeenCalled();
  expect(await svc.repository.get(ctx.orgId, run.id)).toMatchObject({ status: 'running', pendingOperation: null });
});
it('waits on last-round target but never waits just for a baseline', async () => {
  const { svc } = fixture();
  const { run } = await svc.startExperiment(ctx, work, {
    ...start,
    config: { ...config, targetValue: 60, stopLimits: { maxIterations: 2 } },
  });
  expect((await svc.recordAttempt(ctx, run.id, { ...input, metricValue: 61 })).run.status).toBe('running');
  expect((await svc.recordAttempt(ctx, run.id, input)).run.status).toBe('waiting_human_merge');
});

it('does not start without a verified evaluation file even if the policy forces freezing', async () => {
  const { svc } = fixture();
  await expect(svc.prepareExperiment({ ...ctx, actorKind: 'service' }, work, { config })).rejects.toMatchObject({
    platformCode: 'FASRUN_FORBIDDEN',
  });
  const empty = createExperimentService({
    repository: createMemoryExperimentRepository(),
    audit: { record: () => Promise.resolve() },
    previewProvider: {
      async previewVerification() {
        return { ...(await previewProvider.previewVerification()), suggestedFrozenPaths: [], frozenSha256Map: {} };
      },
    },
  });
  await expect(
    empty.startExperiment(ctx, work, {
      workId: work.workId,
      config: { ...config, freezeEvalFiles: false, immutableEvalPaths: [] },
    }),
  ).rejects.toMatchObject({ details: { problemCode: 'workflow.preview_required' } });
  expect(await empty.repository.list(ctx.orgId, {})).toHaveLength(0);
});
it('allows a valid quoted Git rename with spaces without mistaking the header for a violation', async () => {
  const { svc } = fixture();
  const { run } = await svc.startExperiment(ctx, work, start);
  const result = await svc.recordAttempt(ctx, run.id, {
    ...input,
    diffPatch:
      'diff --git "a/lib/old name.ts" "b/lib/new name.ts"\nrename from lib/old name.ts\nrename to lib/new name.ts',
  });
  expect(result.attempt).toMatchObject({ status: 'kept', changedFiles: ['lib/old name.ts', 'lib/new name.ts'] });
});
