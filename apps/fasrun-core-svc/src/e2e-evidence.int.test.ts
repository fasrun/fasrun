// Dual-host + PostgreSQL + GitHubSimulator integration test for SF-6 T007 (D-6, R-environment-006).
// TC-DSP-007 — R-environment-006.S1: fasrun-connect-svc issues short-lived test-account credentials from AES-256-GCM envelope over HTTP;
// E2E verification executes in a real git worktree with env-only injection, log redaction, worktree/git zero-plaintext scan, immediate revocation,
// immutable FileStorageService persistence of PNG screenshot + WEBM recording, PostgreSQL execution_run.evidence_refs persistence,
// and attachment of evidence refs to the code PR description on GitHubSimulator.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createLocalFileStorage,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  createEphemeralTestAccountService,
  createHttpTestAccountClient,
  parseMasterKeyring,
  registerTestAccountInternalRoutes,
} from '@fasrun/plugin-connect-backend';
import {
  appendE2eEvidenceToPrBody,
  createEnvironmentRepository,
  runE2eVerificationStep,
} from '@fasrun/plugin-environment-backend';
import {
  createGitHubSimulator,
  createTestDatabase,
  type GitHubSimulatorHttpServer,
  type TestDatabase,
} from '@fasrun/test-utils';
import Fastify, { type FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterEach, describe, expect, inject, it } from 'vitest';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const servers: FastifyInstance[] = [];
const githubServers: GitHubSimulatorHttpServer[] = [];
const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (githubServers.length > 0) {
    await githubServers.pop()!.stop();
  }
  while (servers.length > 0) {
    await servers.pop()!.close();
  }
  while (pools.length > 0) {
    await pools.pop()!.end();
  }
  while (dbs.length > 0) {
    await dbs.pop()!.drop();
  }
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('TC-DSP-007 E2E test-account issuance + evidence persistence + code PR attachment (R-environment-006.S1)', () => {
  it('TC-DSP-007: issues test account from connect gateway, verifies zero plaintext in worktree/git/logs, persists evidence_refs in PostgreSQL, and attaches refs to code PR', async () => {
    const testDb = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(testDb);
    await runMigrations({ connectionString: testDb.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const appPool = new pg.Pool({ connectionString: testDb.appUrl });
    pools.push(appPool);
    const envRepo = createEnvironmentRepository(createDatabaseService(appPool, 'environment'));
    const audit = createPostgresAuditService(appPool);

    const orgId = newId('org');
    const workId = newId('wrk');
    const stepRunId = newId('stp');

    // 1. Create env template declaring e2eConfig & execution_run row in PostgreSQL.
    const template = await envRepo.createEnvTemplate({
      orgId,
      createdBy: 'usr_admin',
      template: {
        name: 'web-e2e-template',
        templateVersion: '1.0.0',
        executorChain: [{ executor: 'claude-code', maxAttempts: 2 }],
        callModePreference: 'api_only',
        allowApiFallback: true,
        requiredLabels: { os: 'linux' },
        allowedDomains: ['localhost'],
        allowedTools: ['Read', 'Edit'],
        allowedModels: ['claude-sonnet-4'],
        preHooks: [],
        postHooks: [],
        e2eConfig: {
          command: 'placeholder',
          testAccountRef: 'e2e-staging-buyer',
          timeoutSeconds: 30,
          captureEvidence: true,
        },
        timeoutSeconds: 1800,
      },
    });
    expect(template.e2eConfig?.testAccountRef).toBe('e2e-staging-buyer');

    const runRecord = await envRepo.createRun({
      orgId,
      workId,
      stepRunId,
      attemptNumber: 1,
      executorKey: 'claude-code',
      callMode: 'team_api',
      branchName: `fasrun/${workId}/attempt-1`,
      status: 'running',
      createdBy: 'usr_trigger',
    });

    // 2. Start connect gateway internal test-account HTTP server (zero DB access, AES-256-GCM envelope).
    const masterKey = randomBytes(32).toString('base64');
    const internalToken = `internal_${randomBytes(16).toString('hex')}`;
    const testAccountService = createEphemeralTestAccountService({
      keyring: parseMasterKeyring(masterKey),
      audit,
    });
    const baseSecret = 'staging-buyer-base-secret-never-leaves-gateway';
    await testAccountService.registerTestAccount({
      orgId,
      testAccountRef: 'e2e-staging-buyer',
      username: 'buyer-e2e@example.test',
      baseSecret,
      actorId: 'usr_admin',
      requestId: 'req_register_acct',
    });

    const connectServer = Fastify();
    servers.push(connectServer);
    connectServer.setErrorHandler((err, _req, reply) => {
      if (err instanceof FasrunError) {
        const status = err.code === ErrorCodes.UNAUTHORIZED ? 401 : err.code === ErrorCodes.NOT_FOUND ? 404 : 400;
        return reply.status(status).send({ code: err.code, message: err.message });
      }
      return reply.status(500).send({ message: err instanceof Error ? err.message : String(err) });
    });
    registerTestAccountInternalRoutes(connectServer, { service: testAccountService, internalToken });
    await connectServer.listen({ host: '127.0.0.1', port: 0 });
    const connectPort = (connectServer.server.address() as AddressInfo).port;
    const testAccountClient = createHttpTestAccountClient({
      connectUrl: `http://127.0.0.1:${String(connectPort)}`,
      internalToken,
    });

    // 3. Prepare real git worktree with a coding commit on attempt branch.
    const worktreeDir = makeTempDir('fasrun-t007-wt-');
    const runTmpDir = makeTempDir('fasrun-t007-tmp-');
    const storageDir = makeTempDir('fasrun-t007-obj-');
    const fileStorage = createLocalFileStorage(storageDir);
    const gitEnv = {
      ...process.env,
      GIT_AUTHOR_NAME: 'Fasrun Agent',
      GIT_AUTHOR_EMAIL: 'agent@fasrun.local',
      GIT_COMMITTER_NAME: 'Fasrun Agent',
      GIT_COMMITTER_EMAIL: 'agent@fasrun.local',
    };
    execFileSync('git', ['init', '-b', 'main'], { cwd: worktreeDir, env: gitEnv });
    writeFileSync(join(worktreeDir, 'index.ts'), 'export const version = 1;\n', 'utf8');
    execFileSync('git', ['add', 'index.ts'], { cwd: worktreeDir, env: gitEnv });
    execFileSync('git', ['commit', '-m', 'chore: base'], { cwd: worktreeDir, env: gitEnv });
    const baseCommitSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: worktreeDir, encoding: 'utf8' }).trim();

    writeFileSync(join(worktreeDir, 'index.ts'), 'export const version = 2;\n', 'utf8');
    execFileSync('git', ['add', 'index.ts'], { cwd: worktreeDir, env: gitEnv });
    execFileSync('git', ['commit', '-m', 'feat: implement checkout'], { cwd: worktreeDir, env: gitEnv });

    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xde, 0xad, 0xbe, 0xef]);
    const webmHeader = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x02, 0x03, 0x04]);
    const e2eScriptPath = join(runTmpDir, 'verify-e2e.mjs');
    writeFileSync(
      e2eScriptPath,
      [
        "import { writeFileSync } from 'node:fs';",
        "import { join } from 'node:path';",
        'const { FASRUN_E2E_USERNAME, FASRUN_E2E_PASSWORD, FASRUN_E2E_TOKEN, FASRUN_E2E_EVIDENCE_DIR } = process.env;',
        "if (FASRUN_E2E_USERNAME !== 'buyer-e2e@example.test' || !FASRUN_E2E_PASSWORD || !FASRUN_E2E_TOKEN || !FASRUN_E2E_EVIDENCE_DIR) {",
        "  console.error('Missing expected E2E credentials'); process.exit(1);",
        '}',
        'console.log(`E2E signed in as ${FASRUN_E2E_USERNAME} with ${FASRUN_E2E_PASSWORD}`);',
        `writeFileSync(join(FASRUN_E2E_EVIDENCE_DIR, 'checkout-screen.png'), Buffer.from(${JSON.stringify([...pngHeader])}));`,
        `writeFileSync(join(FASRUN_E2E_EVIDENCE_DIR, 'checkout-walkthrough.webm'), Buffer.from(${JSON.stringify([...webmHeader])}));`,
      ].join('\n'),
      'utf8',
    );

    // 4. Execute E2E verification step and persist evidence_refs to PostgreSQL execution_run.
    const e2eResult = await runE2eVerificationStep({
      orgId,
      workId,
      runId: runRecord.id,
      stepId: stepRunId,
      attemptNumber: 1,
      worktreeDir,
      tmpDir: runTmpDir,
      baseCommitSha,
      e2eConfig: {
        command: `${JSON.stringify(process.execPath)} ${JSON.stringify(e2eScriptPath)}`,
        testAccountRef: 'e2e-staging-buyer',
        timeoutSeconds: 30,
        captureEvidence: true,
      },
      fileStorage,
      testAccountClient,
      audit,
      actorId: 'usr_trigger',
      requestId: 'req_e2e_run',
      onEvidencePersisted: async (refs) => {
        await envRepo.updateRunEvidenceRefs(orgId, runRecord.id, refs);
      },
    });

    expect(e2eResult.exitCode).toBe(0);
    expect(e2eResult.credentialRevoked).toBe(true);
    expect(e2eResult.sessionId).toBeDefined();
    expect(testAccountService.isSessionActive(e2eResult.sessionId!)).toBe(false);
    expect(e2eResult.leakScan.clean).toBe(true);
    expect(e2eResult.redactedStdout).toContain('[REDACTED]');
    expect(e2eResult.redactedStdout).not.toContain('e2e_pwd_');
    expect(e2eResult.redactedStdout).not.toContain(baseSecret);
    expect(e2eResult.evidenceRefs).toHaveLength(2);

    // Verify execution_run.evidence_refs persisted in PostgreSQL!
    const reloadedRun = await envRepo.findRunById(orgId, runRecord.id);
    expect(reloadedRun?.evidenceRefs).toEqual([...e2eResult.evidenceRefs]);

    // Verify immutable object bytes stored in FileStorageService!
    for (const artifact of e2eResult.artifacts) {
      const storedBytes = await fileStorage.get(artifact.storageKey);
      expect(storedBytes).toBeDefined();
      expect(storedBytes!.byteLength).toBe(artifact.sizeBytes);
    }

    // 5. Open code PR on GitHubSimulator with E2E evidence table embedded in description.
    const simulator = createGitHubSimulator();
    const ghServer = await simulator.startHttpServer();
    githubServers.push(ghServer);

    const prBody = appendE2eEvidenceToPrBody(
      '## Changes\n\nImplements checkout verification flow.',
      e2eResult.artifacts,
      { runId: runRecord.id, stepId: stepRunId, attemptNumber: 1 },
    );

    const prResp = await fetch(`${ghServer.baseUrl}/repos/fasrun/demo/pulls`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: 'feat: checkout flow with E2E verification',
        body: prBody,
        head: `fasrun/${workId}/attempt-1`,
        base: 'main',
      }),
    });
    expect(prResp.status).toBe(201);
    const createdPr = (await prResp.json()) as { number: number; body: string };
    expect(createdPr.body).toContain('## E2E Verification Evidence');
    expect(createdPr.body).toContain('checkout-screen.png');
    expect(createdPr.body).toContain('checkout-walkthrough.webm');
    for (const ref of e2eResult.evidenceRefs) {
      expect(createdPr.body).toContain(ref);
    }
    expect(createdPr.body).not.toContain('e2e_pwd_');
    expect(createdPr.body).not.toContain('e2e_tok_');
    expect(createdPr.body).not.toContain(baseSecret);
  });
});
