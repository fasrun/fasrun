// Real subprocess SIGKILL crash-recovery integration tests against DBOS Transact + PostgreSQL + GitHubSimulator (SF-5 T012, D-13, D-16, R-orchestration-006).
// TC-CF-001 — R-orchestration-006.S1: SIGKILL mid-agent step; restarted DBOS executor skips already-completed steps and resumes interrupted step to completion.
// TC-CF-002 — R-orchestration-006.S1: SIGKILL after external writeback commits on GitHubSimulator BEFORE DBOS checkpoint; restarted DBOS executor reruns with identical idempotency key and external system applies effect ONLY ONCE.
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabaseService, discoverPluginMigrations, runMigrations } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import { createOrchestrationRepository } from '@fasrun/plugin-orchestration-backend';
import { computeStructureSignature, type PlanDocument } from '@fasrun/plugin-orchestration-common';
import {
  createGitHubSimulator,
  createTestDatabase,
  type GitHubSimulatorHttpServer,
  type TestDatabase,
} from '@fasrun/test-utils';
import pg from 'pg';
import { afterEach, describe, expect, inject, it } from 'vitest';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const WORKER_SCRIPT = fileURLToPath(new URL('./testing/dbos-crash-worker.mjs', import.meta.url));

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const tempDirs: string[] = [];
const httpServers: GitHubSimulatorHttpServer[] = [];
const children: ChildProcess[] = [];

afterEach(async () => {
  for (const child of children.splice(0)) {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL');
    }
  }
  await Promise.all(httpServers.splice(0).map((s) => s.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function waitForFile(
  filePath: string,
  child: ChildProcess,
  stderrChunks: string[],
  timeoutMs = 20_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsSync(filePath)) return;
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(
        `Worker exited unexpectedly before creating marker file (code=${String(child.exitCode)}, signal=${String(child.signalCode)}): ${stderrChunks.join('')}`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  throw new Error(`Timed out waiting for marker file ${filePath}: ${stderrChunks.join('')}`);
}

function waitForExit(
  child: ChildProcess,
  timeoutMs = 25_000,
): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
  return new Promise((resolve, reject) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve({ code: child.exitCode, signal: child.signalCode });
      return;
    }
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for child process pid=${String(child.pid)} to exit`));
    }, timeoutMs);
    child.once('exit', (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal });
    });
  });
}

function readLogEntries(logFile: string): Array<Record<string, unknown>> {
  if (!existsSync(logFile)) return [];
  return readFileSync(logFile, 'utf8')
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

async function setupCrashTestEnv(plan: PlanDocument) {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  dbs.push(db);
  await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

  const appPool = new pg.Pool({ connectionString: db.appUrl, max: 4 });
  pools.push(appPool);

  const repository = createOrchestrationRepository(createDatabaseService(appPool, 'orchestration'));
  const orgId = newId('org');
  const work = await repository.insertWork({
    orgId,
    projectId: 'proj-crash',
    sourceEventKey: `evt:${newId('msg')}`,
    title: 'SIGKILL Recovery Work',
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
    changeReason: 'Crash recovery test plan',
    createdBy: 'mem_trigger',
  });
  await repository.updateWork({ orgId, workId: work.id, currentCfvId: cfv.id });

  const workDir = mkdtempSync(join(tmpdir(), 'fasrun-t012-crash-'));
  tempDirs.push(workDir);

  return {
    db,
    repository,
    orgId,
    work,
    cfv,
    markerFile: join(workDir, 'ready.marker'),
    logFile: join(workDir, 'events.ndjson'),
  };
}

describe('Real subprocess SIGKILL crash recovery on DBOS + PostgreSQL (SF-5 T012)', () => {
  it('TC-CF-001 recovers from SIGKILL mid-agent step without rerunning completed steps and completes remaining steps', async () => {
    const plan: PlanDocument = {
      schemaVersion: 1,
      phase: 'execution',
      workflowVersion: '1.0.0',
      initialInputs: {},
      steps: [
        {
          id: 'step_1',
          kind: 'system',
          catalogKey: 'sys.step_1',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: {},
          outputs: { value: 'string' },
          requiredPermissions: [],
        },
        {
          id: 'step_2',
          kind: 'agent',
          catalogKey: 'agent.step_2',
          catalogVersion: '1.0.0',
          dependsOn: ['step_1'],
          inputs: { prev: { from: 'step', stepId: 'step_1', outputKey: 'value', type: 'string' } },
          outputs: { value: 'string' },
          requiredPermissions: [],
        },
        {
          id: 'step_3',
          kind: 'system',
          catalogKey: 'sys.step_3',
          catalogVersion: '1.0.0',
          dependsOn: ['step_2'],
          inputs: { prev: { from: 'step', stepId: 'step_2', outputKey: 'value', type: 'string' } },
          outputs: { value: 'string' },
          requiredPermissions: [],
        },
      ],
    };

    const { db, repository, orgId, work, cfv, markerFile, logFile } = await setupCrashTestEnv(plan);
    const executorId = `exec-cf-001-${newId('req').slice(-6)}`;
    const appName = `fasrun-cf-001-${newId('req').slice(-6)}`;

    const baseEnv = {
      ...process.env,
      CRASH_TEST_MODE: 'mid_agent_step',
      CRASH_TEST_OWNER_URL: db.ownerUrl,
      CRASH_TEST_APP_URL: db.appUrl,
      CRASH_TEST_ORG_ID: orgId,
      CRASH_TEST_WORK_ID: work.id,
      CRASH_TEST_CFV_ID: cfv.id,
      CRASH_TEST_EXECUTOR_ID: executorId,
      CRASH_TEST_APP_NAME: appName,
      CRASH_TEST_MARKER_FILE: markerFile,
      CRASH_TEST_LOG_FILE: logFile,
    };

    // Process 1: runs step_1 to checkpoint, enters step_2, writes ready marker, then receives SIGKILL.
    const stderr1: string[] = [];
    const child1 = spawn(process.execPath, [WORKER_SCRIPT], {
      env: { ...baseEnv, CRASH_TEST_ROLE: 'crash' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    children.push(child1);
    child1.stderr.on('data', (chunk: Buffer) => stderr1.push(chunk.toString('utf8')));

    await waitForFile(markerFile, child1, stderr1);
    child1.kill('SIGKILL');
    const exit1 = await waitForExit(child1);
    expect(exit1.signal).toBe('SIGKILL');

    // Process 2: restarts with the SAME DBOS executorId + database -> recovers interrupted step_2 and completes step_3!
    const stderr2: string[] = [];
    const child2 = spawn(process.execPath, [WORKER_SCRIPT], {
      env: { ...baseEnv, CRASH_TEST_ROLE: 'recover' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    children.push(child2);
    child2.stderr.on('data', (chunk: Buffer) => stderr2.push(chunk.toString('utf8')));

    const exit2 = await waitForExit(child2, 30_000);
    expect(exit2.code, `Recovery process stderr:\n${stderr2.join('')}`).toBe(0);

    const logs = readLogEntries(logFile);
    const enteredStep1 = logs.filter((e) => e['event'] === 'step_entered' && e['stepId'] === 'step_1');
    const enteredStep2 = logs.filter((e) => e['event'] === 'step_entered' && e['stepId'] === 'step_2');
    const enteredStep3 = logs.filter((e) => e['event'] === 'step_entered' && e['stepId'] === 'step_3');

    // step_1 ran ONLY ONCE (in Process 1) and was NOT rerun on recovery!
    expect(enteredStep1).toHaveLength(1);
    expect(enteredStep1[0]?.['role']).toBe('crash');

    // step_2 entered in Process 1 (killed mid-step), then resumed and completed in Process 2!
    expect(enteredStep2).toHaveLength(2);
    expect(enteredStep2.map((e) => e['role'])).toEqual(['crash', 'recover']);

    // step_3 ran ONLY ONCE (in Process 2) after step_2 finished!
    expect(enteredStep3).toHaveLength(1);
    expect(enteredStep3[0]?.['role']).toBe('recover');

    const finalStepRuns = await repository.listStepRunsByCfv(orgId, cfv.id);
    expect(finalStepRuns.map((r) => `${r.stepId}:${r.status}`).sort()).toEqual([
      'step_1:completed',
      'step_2:completed',
      'step_3:completed',
    ]);
    const finalWork = await repository.findWorkById(orgId, work.id);
    expect(finalWork?.status).toBe('completed');
  });

  it('TC-CF-002 deduplicates external writeback via query-before-write idempotency key after SIGKILL before DBOS checkpoint', async () => {
    const github = createGitHubSimulator();
    const issue = github.createIssue({
      repo: 'fasrun/demo',
      title: 'Crash-recovery writeback test',
      body: 'Verify external comment is applied once',
      authorLogin: 'alice',
    });
    const ghServer = await github.startHttpServer();
    httpServers.push(ghServer);

    const plan: PlanDocument = {
      schemaVersion: 1,
      phase: 'execution',
      workflowVersion: '1.0.0',
      initialInputs: {},
      steps: [
        {
          id: 'step_prepare',
          kind: 'system',
          catalogKey: 'sys.prepare',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: {},
          outputs: { payload: 'string' },
          requiredPermissions: [],
        },
        {
          id: 'step_comment',
          kind: 'system',
          catalogKey: 'connect.comment_issue',
          catalogVersion: '1.0.0',
          dependsOn: ['step_prepare'],
          inputs: { payload: { from: 'step', stepId: 'step_prepare', outputKey: 'payload', type: 'string' } },
          outputs: { commentId: 'string' },
          requiredPermissions: [],
        },
      ],
    };

    const { db, repository, orgId, work, cfv, markerFile, logFile } = await setupCrashTestEnv(plan);
    const executorId = `exec-cf-002-${newId('req').slice(-6)}`;
    const appName = `fasrun-cf-002-${newId('req').slice(-6)}`;

    const baseEnv = {
      ...process.env,
      CRASH_TEST_MODE: 'after_writeback_before_checkpoint',
      CRASH_TEST_OWNER_URL: db.ownerUrl,
      CRASH_TEST_APP_URL: db.appUrl,
      CRASH_TEST_ORG_ID: orgId,
      CRASH_TEST_WORK_ID: work.id,
      CRASH_TEST_CFV_ID: cfv.id,
      CRASH_TEST_EXECUTOR_ID: executorId,
      CRASH_TEST_APP_NAME: appName,
      CRASH_TEST_MARKER_FILE: markerFile,
      CRASH_TEST_LOG_FILE: logFile,
      CRASH_TEST_GITHUB_URL: ghServer.baseUrl,
      CRASH_TEST_ISSUE_NUMBER: String(issue.number),
    };

    // Process 1: commits GitHub comment externally, writes ready marker BEFORE DBOS step checkpoint, then receives SIGKILL.
    const stderr1: string[] = [];
    const child1 = spawn(process.execPath, [WORKER_SCRIPT], {
      env: { ...baseEnv, CRASH_TEST_ROLE: 'crash' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    children.push(child1);
    child1.stderr.on('data', (chunk: Buffer) => stderr1.push(chunk.toString('utf8')));

    await waitForFile(markerFile, child1, stderr1);
    child1.kill('SIGKILL');
    const exit1 = await waitForExit(child1);
    expect(exit1.signal).toBe('SIGKILL');

    // Confirm the external comment was ALREADY committed before Process 1 died!
    expect(github.getIssueComments('fasrun/demo', issue.number)).toHaveLength(1);

    // Process 2: recovers workflow -> reruns step_comment with identical idempotency key -> detects existing comment -> NO duplicate!
    const stderr2: string[] = [];
    const child2 = spawn(process.execPath, [WORKER_SCRIPT], {
      env: { ...baseEnv, CRASH_TEST_ROLE: 'recover' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    children.push(child2);
    child2.stderr.on('data', (chunk: Buffer) => stderr2.push(chunk.toString('utf8')));

    const exit2 = await waitForExit(child2, 30_000);
    expect(exit2.code, `Recovery process stderr:\n${stderr2.join('')}`).toBe(0);

    const logs = readLogEntries(logFile);
    const prepareEntries = logs.filter((e) => e['event'] === 'step_entered' && e['stepId'] === 'step_prepare');
    const commentEntries = logs.filter((e) => e['event'] === 'step_entered' && e['stepId'] === 'step_comment');
    const recoveredEntries = logs.filter((e) => e['event'] === 'writeback_recovered_from_existing');

    expect(prepareEntries).toHaveLength(1);
    expect(commentEntries).toHaveLength(2);
    // Both attempts MUST carry the exact same deterministic <work>:<phase>:<step>:<stepDefHash> key!
    expect(commentEntries[0]?.['idempotencyKey']).toBe(commentEntries[1]?.['idempotencyKey']);
    expect(String(commentEntries[0]?.['idempotencyKey'])).toMatch(
      new RegExp(`^${work.id}:execution:step_comment:[0-9a-f]{16}$`),
    );
    expect(recoveredEntries).toHaveLength(1);

    // External GitHub simulator MUST contain ONLY ONE comment!
    const finalComments = github.getIssueComments('fasrun/demo', issue.number);
    expect(finalComments).toHaveLength(1);
    expect(finalComments[0]?.idempotencyKey).toBe(commentEntries[0]?.['idempotencyKey']);

    const finalWork = await repository.findWorkById(orgId, work.id);
    expect(finalWork?.status).toBe('completed');
  });
});
