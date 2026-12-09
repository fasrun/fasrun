// Unit & filesystem/git tests for E2E test-account injection, log redaction, worktree/git secret leak scanner, and immutable evidence collection (SF-6 T007, D-6, R-environment-006).
// TC-DSP-007 — R-environment-006.S1: ephemeral test-account credentials are injected strictly via child env with zero plaintext in worktree/commits/logs; screenshots & recordings are persisted as immutable objects and rendered into PR Markdown.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInMemoryAuditService, createLocalFileStorage } from '@fasrun/backend-defaults';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import { afterEach, describe, expect, it } from 'vitest';
import {
  appendE2eEvidenceToPrBody,
  redactSecrets,
  renderE2eEvidenceMarkdown,
  runE2eVerificationStep,
  type E2eTestAccountClient,
} from './e2e-evidence.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function initGitWorktree(): { readonly worktreeDir: string; readonly baseCommitSha: string } {
  const worktreeDir = makeTempDir('fasrun-e2e-git-');
  const gitEnv = {
    ...process.env,
    GIT_AUTHOR_NAME: 'Fasrun Test',
    GIT_AUTHOR_EMAIL: 'test@fasrun.local',
    GIT_COMMITTER_NAME: 'Fasrun Test',
    GIT_COMMITTER_EMAIL: 'test@fasrun.local',
  };
  execFileSync('git', ['init', '-b', 'main'], { cwd: worktreeDir, env: gitEnv });
  writeFileSync(join(worktreeDir, 'README.md'), '# sample\n', 'utf8');
  execFileSync('git', ['add', 'README.md'], { cwd: worktreeDir, env: gitEnv });
  execFileSync('git', ['commit', '-m', 'chore: initial'], { cwd: worktreeDir, env: gitEnv });
  const baseCommitSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: worktreeDir, encoding: 'utf8' }).trim();
  return { worktreeDir, baseCommitSha };
}

function createFakeTestAccountClient(): {
  readonly client: E2eTestAccountClient;
  readonly issuedSecrets: { password?: string; token?: string; sessionId?: string };
  readonly revokedSessions: string[];
} {
  const issuedSecrets: { password?: string; token?: string; sessionId?: string } = {};
  const revokedSessions: string[] = [];
  let seq = 0;

  const client: E2eTestAccountClient = {
    issuePerRunCredential(input) {
      seq += 1;
      const sessionId = newId('tas');
      const ephemeralPassword = `e2e_pwd_secret_${String(seq)}_xyz987654321`;
      const ephemeralToken = `e2e_tok_secret_${String(seq)}_abc123456789`;
      issuedSecrets.sessionId = sessionId;
      issuedSecrets.password = ephemeralPassword;
      issuedSecrets.token = ephemeralToken;
      return Promise.resolve({
        sessionId,
        username: `user+${input.testAccountRef}@example.test`,
        ephemeralPassword,
        ephemeralToken,
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
        envVars: {
          FASRUN_E2E_USERNAME: `user+${input.testAccountRef}@example.test`,
          FASRUN_E2E_PASSWORD: ephemeralPassword,
          FASRUN_E2E_TOKEN: ephemeralToken,
          FASRUN_E2E_SESSION_ID: sessionId,
        },
      });
    },
    revokePerRunCredential(input) {
      revokedSessions.push(input.sessionId);
      return Promise.resolve({
        sessionId: input.sessionId,
        revokedAt: new Date().toISOString(),
        alreadyRevoked: false,
      });
    },
  };

  return { client, issuedSecrets, revokedSessions };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('TC-DSP-007 E2E test-account injection, leak scanning, and immutable visual evidence (R-environment-006.S1)', () => {
  it('TC-DSP-007: injects per-run credentials only in env, redacts logs, revokes session, persists PNG/WEBM evidence, and renders PR Markdown', async () => {
    const { worktreeDir, baseCommitSha } = initGitWorktree();
    const runTmpDir = makeTempDir('fasrun-e2e-tmp-');
    const storageDir = makeTempDir('fasrun-e2e-storage-');
    const fileStorage = createLocalFileStorage(storageDir);
    const audit = createInMemoryAuditService();
    const { client, issuedSecrets, revokedSessions } = createFakeTestAccountClient();

    const orgId = newId('org');
    const workId = newId('wrk');
    const runId = newId('run');
    const persistedRefs: string[] = [];

    // E2E command verifies credentials arrive via env, intentionally prints them to stdout/stderr (testing log redaction!),
    // and produces both a PNG screenshot and a WEBM recording in $FASRUN_E2E_EVIDENCE_DIR.
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02, 0x03]);
    const webmBytes = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01]);
    const scriptPath = join(runTmpDir, 'run-e2e.mjs');
    writeFileSync(
      scriptPath,
      [
        "import { writeFileSync } from 'node:fs';",
        "import { join } from 'node:path';",
        'const pwd = process.env.FASRUN_E2E_PASSWORD;',
        'const tok = process.env.FASRUN_E2E_TOKEN;',
        'const dir = process.env.FASRUN_E2E_EVIDENCE_DIR;',
        "if (!pwd || !tok || !dir) { console.error('missing e2e env'); process.exit(2); }",
        'console.log(`login ok with pwd=${pwd} tok=${tok}`);',
        'console.error(`debug token=${tok}`);',
        `writeFileSync(join(dir, '01-checkout.png'), Buffer.from(${JSON.stringify([...pngBytes])}));`,
        `writeFileSync(join(dir, '02-flow.webm'), Buffer.from(${JSON.stringify([...webmBytes])}));`,
        "writeFileSync(join(dir, 'ignored.txt'), 'not visual evidence');",
      ].join('\n'),
      'utf8',
    );

    const fixedNow = new Date('2026-12-09T11:30:00.000Z');
    const result = await runE2eVerificationStep({
      orgId,
      workId,
      runId,
      stepId: 'step_e2e_checkout',
      attemptNumber: 1,
      worktreeDir,
      tmpDir: runTmpDir,
      baseCommitSha,
      e2eConfig: {
        command: `${JSON.stringify(process.execPath)} ${JSON.stringify(scriptPath)}`,
        testAccountRef: 'staging-checkout',
        timeoutSeconds: 30,
        captureEvidence: true,
      },
      fileStorage,
      testAccountClient: client,
      audit,
      actorId: 'usr_trigger',
      requestId: 'req_e2e_1',
      now: () => fixedNow,
      onEvidencePersisted: (refs) => {
        persistedRefs.push(...refs);
        return Promise.resolve();
      },
    });

    expect(result.exitCode).toBe(0);
    expect(result.timedOut).toBe(false);
    expect(result.credentialRevoked).toBe(true);
    expect(revokedSessions).toEqual([issuedSecrets.sessionId]);
    expect(result.leakScan).toEqual({ clean: true, findings: [] });

    // Logs MUST redact every ephemeral secret plaintext!
    expect(result.redactedStdout).toContain('[REDACTED]');
    expect(result.redactedStdout).not.toContain(issuedSecrets.password!);
    expect(result.redactedStdout).not.toContain(issuedSecrets.token!);
    expect(result.redactedStderr).toContain('[REDACTED]');
    expect(result.redactedStderr).not.toContain(issuedSecrets.token!);

    // Exactly 2 visual evidence artifacts (PNG screenshot + WEBM recording; ignored.txt skipped).
    expect(result.artifacts).toHaveLength(2);
    const [screenshot, recording] = result.artifacts;
    expect(screenshot!.kind).toBe('screenshot');
    expect(screenshot!.mimeType).toBe('image/png');
    expect(screenshot!.stepId).toBe('step_e2e_checkout');
    expect(screenshot!.attemptNumber).toBe(1);
    expect(screenshot!.capturedAt).toBe(fixedNow.toISOString());
    expect(screenshot!.ref).toMatch(
      new RegExp(`^ref://environment/evidence/${runId}-01-checkout\\.png@sha256:[0-9a-f]{64}$`),
    );

    expect(recording!.kind).toBe('recording');
    expect(recording!.mimeType).toBe('video/webm');
    expect(recording!.ref).toMatch(
      new RegExp(`^ref://environment/evidence/${runId}-02-flow\\.webm@sha256:[0-9a-f]{64}$`),
    );

    // Immutable storage contains exact artifact bytes.
    const storedPng = await fileStorage.get(screenshot!.storageKey);
    const storedWebm = await fileStorage.get(recording!.storageKey);
    expect(Buffer.from(storedPng!)).toEqual(pngBytes);
    expect(Buffer.from(storedWebm!)).toEqual(webmBytes);
    expect(persistedRefs).toEqual([screenshot!.ref, recording!.ref]);

    // Rendered Markdown & PR description embedding.
    const prBody = appendE2eEvidenceToPrBody('## Summary\n\nImplemented checkout flow.', result.artifacts, {
      runId,
      stepId: 'step_e2e_checkout',
      attemptNumber: 1,
    });
    expect(prBody).toContain('## E2E Verification Evidence');
    expect(prBody).toContain(screenshot!.ref);
    expect(prBody).toContain(recording!.ref);
    expect(prBody).not.toContain(issuedSecrets.password!);
    expect(prBody).not.toContain(issuedSecrets.token!);

    // Appending again is idempotent.
    expect(appendE2eEvidenceToPrBody(prBody, result.artifacts)).toBe(prBody);
  });

  it('TC-DSP-007 leak guard: blocks and audits if an E2E script writes test-account plaintext into a worktree file or git commit, while still revoking the session', async () => {
    const { worktreeDir, baseCommitSha } = initGitWorktree();
    const runTmpDir = makeTempDir('fasrun-e2e-leak-tmp-');
    const storageDir = makeTempDir('fasrun-e2e-leak-storage-');
    const fileStorage = createLocalFileStorage(storageDir);
    const audit = createInMemoryAuditService();
    const { client, issuedSecrets, revokedSessions } = createFakeTestAccountClient();
    const orgId = newId('org');

    // Hostile E2E command leaks FASRUN_E2E_PASSWORD into a worktree file and commits it.
    const hostileCmd = [
      'printf "password=%s\\n" "$FASRUN_E2E_PASSWORD" > leaked.env',
      'git config user.name "Leak Bot"',
      'git config user.email "leak@fasrun.local"',
      'git add leaked.env',
      'git commit -m "oops leaked"',
    ].join(' && ');

    let caught: unknown;
    try {
      await runE2eVerificationStep({
        orgId,
        workId: newId('wrk'),
        runId: newId('run'),
        stepId: 'step_e2e_leak',
        attemptNumber: 1,
        worktreeDir,
        tmpDir: runTmpDir,
        baseCommitSha,
        e2eConfig: {
          command: hostileCmd,
          testAccountRef: 'staging-checkout',
          timeoutSeconds: 30,
          captureEvidence: true,
        },
        fileStorage,
        testAccountClient: client,
        audit,
        actorId: 'usr_trigger',
        requestId: 'req_leak_1',
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(FasrunError);
    expect((caught as FasrunError).code).toBe(ErrorCodes.FORBIDDEN);
    expect((caught as FasrunError).details?.['problemCode']).toBe('environment.e2e_secret_leak');

    // Session MUST still be revoked in finally!
    expect(revokedSessions).toEqual([issuedSecrets.sessionId]);

    // Audit records leak detection with location ONLY — zero plaintext!
    const records = (await audit.list?.(orgId)) ?? [];
    expect(records.some((r) => r.action === 'environment.e2e.secret_leak_detected')).toBe(true);
    const auditSerialized = JSON.stringify(records);
    expect(auditSerialized).not.toContain(issuedSecrets.password!);
    expect(auditSerialized).not.toContain(issuedSecrets.token!);
  });

  it('redacts raw and URL-encoded secrets and returns empty markdown for zero artifacts', () => {
    const secret = 'p@ss/word+123=';
    const raw = `curl https://app.local?p=${encodeURIComponent(secret)}&raw=${secret}`;
    const redacted = redactSecrets(raw, [secret]);
    expect(redacted).toBe('curl https://app.local?p=[REDACTED]&raw=[REDACTED]');
    expect(renderE2eEvidenceMarkdown([])).toBe('');
  });
});
