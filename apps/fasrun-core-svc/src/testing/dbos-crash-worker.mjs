// Standalone child-process DBOS worker for real SIGKILL crash-recovery verification (SF-5 T012, TC-CF-001, TC-CF-002).
import { appendFileSync, writeFileSync } from 'node:fs';
import { createDatabaseService } from '@fasrun/backend-defaults';
import { createDbosDurableRuntime, createOrchestrationRepository } from '@fasrun/plugin-orchestration-backend';
import pg from 'pg';

const mode = process.env['CRASH_TEST_MODE'] ?? '';
const role = process.env['CRASH_TEST_ROLE'] ?? 'crash'; // 'crash' | 'recover'
const ownerUrl = process.env['CRASH_TEST_OWNER_URL'] ?? '';
const appUrl = process.env['CRASH_TEST_APP_URL'] ?? '';
const orgId = process.env['CRASH_TEST_ORG_ID'] ?? '';
const workId = process.env['CRASH_TEST_WORK_ID'] ?? '';
const cfvId = process.env['CRASH_TEST_CFV_ID'] ?? '';
const executorId = process.env['CRASH_TEST_EXECUTOR_ID'] ?? '';
const appName = process.env['CRASH_TEST_APP_NAME'] ?? 'fasrun-crash-test';
const markerFile = process.env['CRASH_TEST_MARKER_FILE'] ?? '';
const logFile = process.env['CRASH_TEST_LOG_FILE'] ?? '';
const githubBaseUrl = process.env['CRASH_TEST_GITHUB_URL'] ?? '';
const issueNumber = process.env['CRASH_TEST_ISSUE_NUMBER'] ?? '1';

function appendLog(entry) {
  appendFileSync(logFile, `${JSON.stringify({ ...entry, pid: process.pid, role })}\n`, 'utf8');
}

const appPool = new pg.Pool({ connectionString: appUrl, max: 4 });
const repository = createOrchestrationRepository(createDatabaseService(appPool, 'orchestration'));

const runtime = createDbosDurableRuntime({
  systemDatabaseUrl: ownerUrl,
  applicationName: appName,
  executorId,
  workQueueConcurrency: 2,
  queueMinPollingIntervalMs: 50,
  repository,
  stepExecutor: {
    async executeStep(ctx) {
      appendLog({ event: 'step_entered', stepId: ctx.step.id, idempotencyKey: ctx.idempotencyKey });

      if (mode === 'mid_agent_step') {
        if (ctx.step.id === 'step_2' && role === 'crash') {
          // Signal parent test deterministically via ready-marker file, then block until SIGKILL.
          writeFileSync(markerFile, String(process.pid), 'utf8');
          await new Promise(() => {
            // Intentionally never resolves; parent sends SIGKILL right after seeing markerFile.
          });
        }
        appendLog({ event: 'step_completed', stepId: ctx.step.id, idempotencyKey: ctx.idempotencyKey });
        return {
          outputs: { value: `${ctx.step.id}_done` },
        };
      }

      if (mode === 'after_writeback_before_checkpoint') {
        if (ctx.step.id === 'step_comment') {
          const marker = `<!-- fasrun-idempotency:${ctx.idempotencyKey} -->`;
          // Query-before-write crash-recovery fallback against real GitHubSimulator HTTP server.
          const listRes = await fetch(`${githubBaseUrl}/repos/fasrun/demo/issues/${issueNumber}/comments`);
          const existing = await listRes.json();
          const alreadyCommitted = Array.isArray(existing)
            ? existing.find((c) => typeof c.body === 'string' && c.body.includes(marker))
            : undefined;

          let commentId;
          if (alreadyCommitted) {
            commentId = alreadyCommitted.id;
            appendLog({
              event: 'writeback_recovered_from_existing',
              stepId: ctx.step.id,
              idempotencyKey: ctx.idempotencyKey,
              commentId,
            });
          } else {
            const postRes = await fetch(`${githubBaseUrl}/repos/fasrun/demo/issues/${issueNumber}/comments`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ body: `Status update from step_comment\n\n${marker}` }),
            });
            if (!postRes.ok) {
              throw new Error(`GitHub comment POST failed with ${String(postRes.status)}`);
            }
            const created = await postRes.json();
            commentId = created.id;
            appendLog({
              event: 'writeback_committed_externally',
              stepId: ctx.step.id,
              idempotencyKey: ctx.idempotencyKey,
              commentId,
            });
          }

          if (role === 'crash') {
            // Crash AFTER external writeback committed on GitHub, BEFORE DBOS checkpoints this step!
            writeFileSync(markerFile, String(process.pid), 'utf8');
            await new Promise(() => {
              // Intentionally never resolves; parent sends SIGKILL right after seeing markerFile.
            });
          }

          appendLog({ event: 'step_completed', stepId: ctx.step.id, idempotencyKey: ctx.idempotencyKey, commentId });
          return { outputs: { commentId: String(commentId) } };
        }

        appendLog({ event: 'step_completed', stepId: ctx.step.id, idempotencyKey: ctx.idempotencyKey });
        return { outputs: { payload: 'prepared' } };
      }

      throw new Error(`Unsupported CRASH_TEST_MODE: ${mode}`);
    },
  },
});

try {
  await runtime.start();
  if (role === 'crash') {
    const handle = await runtime.startWorkExecution({
      orgId,
      workId,
      cfvId,
      actorId: 'mem_trigger',
    });
    await handle.getResult();
  } else {
    // Recovery process: DBOS.launch() automatically recovers PENDING workflows of this executorId.
    const result = await runtime.retrieveWorkExecution(workId).getResult();
    appendLog({
      event: 'workflow_recovered_completed',
      status: result.status,
      completedStepIds: result.completedStepIds,
    });
  }
} finally {
  await runtime.shutdown({ deregister: true }).catch(() => undefined);
  await appPool.end().catch(() => undefined);
}
