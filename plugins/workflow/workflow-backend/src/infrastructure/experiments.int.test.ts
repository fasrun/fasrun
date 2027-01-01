import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  discoverPluginMigrations,
  runMigrations,
  createInMemoryAuditService,
} from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import { createTestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { it, expect, inject } from 'vitest';
import { createExperimentService } from '../application/experiment-service.js';
import { createPostgresExperimentRepository } from './experiments.js';
it('serializes concurrent settlements and reloads replay evidence with forced RLS', async () => {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  const pool = new pg.Pool({ connectionString: db.appUrl });
  try {
    await runMigrations({
      connectionString: db.ownerUrl,
      plugins: discoverPluginMigrations(fileURLToPath(new URL('../../../../..', import.meta.url)), ['workflow']),
    });
    const open = () => createPostgresExperimentRepository(createDatabaseService(pool, 'workflow'));
    const orgId = newId('org'),
      ctx = { orgId, actorId: newId('mem'), actorKind: 'human', requestId: 'req' };
    const svc = createExperimentService({ repository: open(), audit: createInMemoryAuditService() });
    const work = { teamId: newId('tem'), workId: newId('wrk'), workKey: 'PY-1' };
    const { run } = await svc.startExperiment(ctx, work, {
      workId: work.workId,
      baselineMetric: 42.7,
      config: {
        enabled: true,
        verificationMode: 'ai_auto',
        metricName: 'p99',
        direction: 'minimize',
        acceptanceCriteria: '降低延迟',
      },
    });
    await Promise.all(
      [38.2, 39.4].map((metricValue, i) =>
        svc.recordAttempt(ctx, run.id, {
          metricValue,
          executorModel: 'a',
          reviewerModel: 'b',
          reviewDecision: 'approved',
          durationMs: 1,
          hypothesis: 'cache',
          costUsd: 0.25,
          verifyLog: 'passed',
          testsPassed: true,
          branchSlot: i + 1,
        }),
      ),
    );
    expect((await open().latest(orgId, [work.workId]))[0]).toMatchObject({
      totalAttempts: 2,
      bestMetric: 38.2,
      accumulatedCostUsd: 0.5,
    });
    expect((await open().attempts(orgId, run.id)).map((a) => a.attemptNo)).toEqual([0, 1, 2]);
    expect(await open().attempts(newId('org'), run.id)).toEqual([]);
    expect((await pool.query('select id from workflow.workflow_experiment_run')).rows).toEqual([]);
    expect((await pool.query('select id from workflow.workflow_experiment_attempt')).rows).toEqual([]);
  } finally {
    await pool.end();
    await db.drop();
  }
});
