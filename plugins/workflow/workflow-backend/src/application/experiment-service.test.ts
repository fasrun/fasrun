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
function fixture() {
  const record = vi.fn(() => Promise.resolve()),
    promoteBestAttemptToReview = vi.fn(() => Promise.resolve({ reviewId: 'review', status: 'pending' })),
    broadcast = vi.fn(() => Promise.resolve());
  const svc = createExperimentService({
    repository: createMemoryExperimentRepository(),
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
  const { svc } = fixture();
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
    req.fasrunPrincipal = {
      orgId: String(req.headers.org ?? ctx.orgId),
      memberId: ctx.actorId,
      principalId: ctx.actorId,
      kind: req.headers.agent ? 'agent' : 'member',
    };
    done();
  });
  registerWorkflowRoutes(app, createWorkflowCatalogs(), {
    audit: { record },
    experiments: svc,
    workById: () => Promise.resolve(work),
    canAccess: (req, team, permission) =>
      Promise.resolve(team === (req.headers.team ?? 'team') && (permission !== 'cost.view' || !!req.headers.cost)),
  });
  try {
    const created = await app.inject({ method: 'POST', url: '/experiments', payload: start });
    expect(created.statusCode).toBe(200);
    const path = '/experiments/' + created.json<{ run: { id: string } }>().run.id;
    const posted = await app.inject({ method: 'POST', url: path + '/attempts', payload: input });
    expect(posted.statusCode).toBe(200);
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
