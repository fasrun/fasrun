// E2E verification execution with per-run test-account injection, log redaction, worktree/git leak scanning, and immutable visual evidence collection (SF-6 T007, D-6, R-environment-006).
import { execFile as execFileCb, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { promisify } from 'node:util';
import type { AuditService, FileStorageService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { E2eEvidenceArtifact, E2eEvidenceKind, E2eVerificationConfig } from '@fasrun/plugin-environment-common';

const execFile = promisify(execFileCb);

export const E2E_EVIDENCE_DIR_ENV_KEY = 'FASRUN_E2E_EVIDENCE_DIR';
export const E2E_EVIDENCE_SECTION_HEADER = '## E2E Verification Evidence';

export const E2E_EVIDENCE_MIME_MAP: Readonly<
  Record<string, { readonly kind: E2eEvidenceKind; readonly mimeType: string }>
> = {
  '.png': { kind: 'screenshot', mimeType: 'image/png' },
  '.webp': { kind: 'screenshot', mimeType: 'image/webp' },
  '.webm': { kind: 'recording', mimeType: 'video/webm' },
  '.mp4': { kind: 'recording', mimeType: 'video/mp4' },
};

/** Structural subset of connect's TestAccountCredentialService so environment-backend stays decoupled from connect-backend. */
export interface E2eTestAccountClient {
  issuePerRunCredential(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly executionRunId: string;
    readonly testAccountRef: string;
    readonly ttlSeconds?: number;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<{
    readonly sessionId: string;
    readonly username: string;
    readonly ephemeralPassword: string;
    readonly ephemeralToken: string;
    readonly expiresAt: string;
    readonly envVars: Readonly<Record<string, string>>;
  }>;
  revokePerRunCredential(input: {
    readonly orgId: string;
    readonly sessionId: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<{
    readonly sessionId: string;
    readonly revokedAt: string;
    readonly alreadyRevoked: boolean;
  }>;
}

export interface SecretLeakFinding {
  readonly source: 'worktree_file' | 'git_history' | 'git_diff';
  readonly location: string;
  readonly secretLabel: string;
}

export interface SecretLeakScanResult {
  readonly clean: boolean;
  readonly findings: readonly SecretLeakFinding[];
}

export interface SecretDescriptor {
  readonly label: string;
  readonly value: string;
}

/** Replaces every non-empty secret value (and URL-encoded variant) in log output with `[REDACTED]`. */
export function redactSecrets(text: string, secrets: readonly string[]): string {
  if (!text || secrets.length === 0) return text;
  const candidates = new Set<string>();
  for (const raw of secrets) {
    if (!raw) continue;
    candidates.add(raw);
    const encoded = encodeURIComponent(raw);
    if (encoded !== raw) candidates.add(encoded);
  }
  const sorted = [...candidates].sort((a, b) => b.length - a.length);
  let output = text;
  for (const secret of sorted) {
    output = output.split(secret).join('[REDACTED]');
  }
  return output;
}

function walkFilesExcludingGit(rootDir: string): string[] {
  const results: string[] = [];
  if (!existsSync(rootDir)) return results;

  const visit = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        visit(fullPath);
      } else if (entry.isFile()) {
        results.push(fullPath);
      }
    }
  };

  visit(rootDir);
  results.sort();
  return results;
}

async function runGitSafe(cwd: string, args: readonly string[]): Promise<string> {
  try {
    const { stdout } = await execFile('git', [...args], {
      cwd,
      maxBuffer: 10 * 1024 * 1024,
      env: {
        PATH: process.env['PATH'] ?? '/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin',
        GIT_TERMINAL_PROMPT: '0',
      },
    });
    return stdout;
  } catch {
    return '';
  }
}

/**
 * Dual secret-leak scanner verifying that ephemeral test-account credentials NEVER leaked into:
 * 1) Any file inside `worktreeDir` (excluding `.git/`), OR
 * 2) Git commit patches/messages (`baseCommitSha..HEAD`) or staged/unstaged diffs.
 */
export async function scanWorktreeAndGitForSecretLeaks(input: {
  readonly worktreeDir: string;
  readonly baseCommitSha?: string;
  readonly secrets: readonly SecretDescriptor[];
  readonly audit?: AuditService;
  readonly auditContext?: { readonly orgId: string; readonly actorId: string; readonly requestId: string };
}): Promise<SecretLeakScanResult> {
  const activeSecrets = input.secrets.filter((s) => s.value.length > 0);
  if (activeSecrets.length === 0) {
    return { clean: true, findings: [] };
  }

  const findings: SecretLeakFinding[] = [];

  // 1. Scan all files in worktree.
  for (const filePath of walkFilesExcludingGit(input.worktreeDir)) {
    let content: string;
    try {
      const size = statSync(filePath).size;
      if (size === 0 || size > 5 * 1024 * 1024) continue;
      content = readFileSync(filePath, 'utf8');
    } catch {
      continue;
    }
    const relPath = relative(input.worktreeDir, filePath).replaceAll('\\', '/');
    for (const secret of activeSecrets) {
      if (content.includes(secret.value)) {
        findings.push({
          source: 'worktree_file',
          location: relPath,
          secretLabel: secret.label,
        });
      }
    }
  }

  // 2. Scan git commit history (baseCommitSha..HEAD) and uncommitted git diff.
  const logRange = input.baseCommitSha ? `${input.baseCommitSha}..HEAD` : 'HEAD';
  const logArgs = input.baseCommitSha
    ? ['log', '-p', '--format=fuller', logRange]
    : ['log', '-p', '-n', '5', '--format=fuller'];
  const gitHistory = await runGitSafe(input.worktreeDir, logArgs);
  for (const secret of activeSecrets) {
    if (gitHistory.includes(secret.value)) {
      findings.push({
        source: 'git_history',
        location: logRange,
        secretLabel: secret.label,
      });
    }
  }

  const gitDiff = await runGitSafe(input.worktreeDir, ['diff', 'HEAD']);
  for (const secret of activeSecrets) {
    if (gitDiff.includes(secret.value)) {
      findings.push({
        source: 'git_diff',
        location: 'working-tree-diff',
        secretLabel: secret.label,
      });
    }
  }

  if (findings.length > 0 && input.audit && input.auditContext) {
    // NEVER record secret plaintext in audit — only source, location, and secret label.
    await input.audit.record(input.auditContext, 'environment.e2e.secret_leak_detected', {
      findingCount: findings.length,
      findings: findings.map((f) => ({
        source: f.source,
        location: f.location,
        secretLabel: f.secretLabel,
      })),
    });
  }

  return {
    clean: findings.length === 0,
    findings,
  };
}

function sanitizeEvidenceFileName(fileName: string): string {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
}

/**
 * Scans `<runTmp>/evidence/` for screenshots (`.png`, `.webp`) and recordings (`.webm`, `.mp4`),
 * persists each artifact as an immutable content-addressed object via `FileStorageService`,
 * and returns canonical `ref://environment/evidence/<runId>-<name>@sha256:<digest>` descriptors.
 */
export async function collectE2eVisualEvidence(input: {
  readonly orgId: string;
  readonly runId: string;
  readonly workId: string;
  readonly stepId: string;
  readonly attemptNumber: number;
  readonly evidenceDir: string;
  readonly fileStorage: FileStorageService;
  readonly now?: Date;
}): Promise<readonly E2eEvidenceArtifact[]> {
  if (!existsSync(input.evidenceDir)) {
    return [];
  }

  const capturedAt = (input.now ?? new Date()).toISOString();
  const entries = readdirSync(input.evidenceDir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort();

  const artifacts: E2eEvidenceArtifact[] = [];
  for (const fileName of entries) {
    const ext = extname(fileName).toLowerCase();
    const spec = E2E_EVIDENCE_MIME_MAP[ext];
    if (!spec) continue;

    const fullPath = join(input.evidenceDir, fileName);
    const bytes = new Uint8Array(readFileSync(fullPath));
    let storageKey: string;
    let sha256: string;
    let sizeBytes: number;

    if (input.fileStorage.putImmutable) {
      const stored = await input.fileStorage.putImmutable(bytes);
      storageKey = stored.key;
      sha256 = stored.sha256;
      sizeBytes = stored.sizeBytes;
    } else {
      sha256 = createHash('sha256').update(bytes).digest('hex');
      storageKey = `objects/${sha256.slice(0, 2)}/${sha256.slice(2, 4)}/${sha256}`;
      sizeBytes = bytes.byteLength;
      await input.fileStorage.put(storageKey, bytes);
    }

    const safeName = sanitizeEvidenceFileName(fileName);
    const ref = `ref://environment/evidence/${input.runId}-${safeName}@sha256:${sha256}`;

    artifacts.push({
      ref,
      storageKey,
      fileName,
      kind: spec.kind,
      mimeType: spec.mimeType,
      sizeBytes,
      sha256,
      stepId: input.stepId,
      attemptNumber: input.attemptNumber,
      capturedAt,
    });
  }

  return artifacts;
}

/** Renders a GitHub-Flavored Markdown evidence table ready to embed in a code PR description (D-6, R-environment-006.S1). */
export function renderE2eEvidenceMarkdown(
  artifacts: readonly E2eEvidenceArtifact[],
  options?: { readonly runId?: string; readonly stepId?: string; readonly attemptNumber?: number },
): string {
  if (artifacts.length === 0) return '';

  const headerMeta: string[] = [];
  if (options?.runId) headerMeta.push(`Run: \`${options.runId}\``);
  if (options?.stepId) headerMeta.push(`Step: \`${options.stepId}\``);
  if (options?.attemptNumber !== undefined) headerMeta.push(`Attempt: \`#${String(options.attemptNumber)}\``);

  const lines: string[] = [E2E_EVIDENCE_SECTION_HEADER];
  if (headerMeta.length > 0) {
    lines.push('', headerMeta.join(' | '));
  }
  lines.push(
    '',
    '| Type | File | Step | Attempt | Captured At | Size (bytes) | Data Ref |',
    '| --- | --- | --- | --- | --- | ---: | --- |',
  );

  for (const item of artifacts) {
    lines.push(
      `| ${item.kind} | \`${item.fileName}\` | \`${item.stepId}\` | #${String(item.attemptNumber)} | ${item.capturedAt} | ${String(item.sizeBytes)} | \`${item.ref}\` |`,
    );
  }

  return lines.join('\n');
}

/** Appends rendered E2E verification evidence Markdown to a code PR description without duplicating an existing block. */
export function appendE2eEvidenceToPrBody(
  prBody: string,
  artifacts: readonly E2eEvidenceArtifact[],
  options?: { readonly runId?: string; readonly stepId?: string; readonly attemptNumber?: number },
): string {
  const section = renderE2eEvidenceMarkdown(artifacts, options);
  if (!section) return prBody;
  if (prBody.includes(E2E_EVIDENCE_SECTION_HEADER)) {
    return prBody;
  }
  const trimmed = prBody.trimEnd();
  return trimmed.length > 0 ? `${trimmed}\n\n${section}` : section;
}

export interface RunE2eVerificationInput {
  readonly orgId: string;
  readonly workId: string;
  readonly runId: string;
  readonly stepId: string;
  readonly attemptNumber: number;
  readonly worktreeDir: string;
  readonly tmpDir: string;
  readonly baseCommitSha?: string;
  readonly e2eConfig: E2eVerificationConfig;
  readonly fileStorage: FileStorageService;
  readonly testAccountClient?: E2eTestAccountClient;
  readonly audit?: AuditService;
  readonly actorId: string;
  readonly requestId: string;
  readonly extraEnv?: Readonly<Record<string, string>>;
  readonly signal?: AbortSignal;
  readonly now?: () => Date;
  readonly onEvidencePersisted?: (evidenceRefs: readonly string[]) => Promise<void>;
}

export interface RunE2eVerificationResult {
  readonly exitCode: number;
  readonly timedOut: boolean;
  readonly redactedStdout: string;
  readonly redactedStderr: string;
  readonly sessionId?: string;
  readonly credentialRevoked: boolean;
  readonly leakScan: SecretLeakScanResult;
  readonly artifacts: readonly E2eEvidenceArtifact[];
  readonly evidenceRefs: readonly string[];
  readonly evidenceMarkdown: string;
}

/**
 * Runs the E2E verification phase of an execution run (D-6, R-environment-006):
 * 1) Issues per-run ephemeral test-account credentials via connect gateway (when `e2eConfig.testAccountRef` is set);
 * 2) Injects credentials ONLY into the child process environment (never written to files or logs);
 * 3) Redacts all stdout/stderr output before returning;
 * 4) Guarantees revocation of the ephemeral session in `finally`;
 * 5) Scans worktree files and git history for any plaintext secret leak (fails & audits on detection);
 * 6) Collects `.png`/`.webp`/`.webm`/`.mp4` files from `<runTmp>/evidence/` into immutable `FileStorageService` objects,
 *    renders PR Markdown, and invokes `onEvidencePersisted` to store `evidence_refs` on `execution_run`.
 */
export async function runE2eVerificationStep(input: RunE2eVerificationInput): Promise<RunE2eVerificationResult> {
  const evidenceDir = join(input.tmpDir, 'evidence');
  mkdirSync(evidenceDir, { recursive: true });
  const nowFn = input.now ?? (() => new Date());

  let issuedSessionId: string | undefined;
  let credentialRevoked = false;
  let credentialEnv: Readonly<Record<string, string>> = {};
  const secretDescriptors: SecretDescriptor[] = [];

  if (input.e2eConfig.testAccountRef) {
    if (!input.testAccountClient) {
      throw new FasrunError(
        ErrorCodes.CONFIG_INVALID,
        `e2eConfig requires testAccountRef "${input.e2eConfig.testAccountRef}" but no testAccountClient was provided`,
        { problemCode: 'environment.e2e_test_account_client_missing' },
      );
    }
    const issued = await input.testAccountClient.issuePerRunCredential({
      orgId: input.orgId,
      workId: input.workId,
      executionRunId: input.runId,
      testAccountRef: input.e2eConfig.testAccountRef,
      ttlSeconds: Math.max(input.e2eConfig.timeoutSeconds + 60, 120),
      actorId: input.actorId,
      requestId: input.requestId,
    });
    issuedSessionId = issued.sessionId;
    credentialEnv = issued.envVars;
    secretDescriptors.push(
      { label: 'FASRUN_E2E_PASSWORD', value: issued.ephemeralPassword },
      { label: 'FASRUN_E2E_TOKEN', value: issued.ephemeralToken },
    );
  }

  let exitCode: number;
  let timedOut: boolean;
  let rawStdout: string;
  let rawStderr: string;

  try {
    const execResult = await new Promise<{ exitCode: number; timedOut: boolean; stdout: string; stderr: string }>(
      (resolve) => {
        const child = spawn('/bin/sh', ['-c', input.e2eConfig.command], {
          cwd: input.worktreeDir,
          env: {
            PATH: process.env['PATH'] ?? '/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin',
            TMPDIR: input.tmpDir,
            [E2E_EVIDENCE_DIR_ENV_KEY]: evidenceDir,
            ...(input.extraEnv ?? {}),
            ...credentialEnv,
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        });

        let stdoutBuf = '';
        let stderrBuf = '';
        let didTimeout = false;
        let settled = false;

        child.stdout.on('data', (chunk: Buffer) => {
          stdoutBuf += chunk.toString('utf8');
        });
        child.stderr.on('data', (chunk: Buffer) => {
          stderrBuf += chunk.toString('utf8');
        });

        const terminate = () => {
          if (child.exitCode === null && !child.killed) {
            try {
              child.kill('SIGTERM');
            } catch {
              // ignore
            }
          }
        };

        const onAbort = () => terminate();
        input.signal?.addEventListener('abort', onAbort, { once: true });

        const timer = setTimeout(() => {
          didTimeout = true;
          terminate();
        }, input.e2eConfig.timeoutSeconds * 1000);
        timer.unref();

        const finish = (code: number | null) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          input.signal?.removeEventListener('abort', onAbort);
          resolve({
            exitCode: didTimeout ? 124 : (code ?? 1),
            timedOut: didTimeout,
            stdout: stdoutBuf,
            stderr: stderrBuf,
          });
        };

        child.once('error', (err) => {
          stderrBuf += err.message;
          finish(1);
        });
        child.once('close', (code) => finish(code));
      },
    );

    exitCode = execResult.exitCode;
    timedOut = execResult.timedOut;
    rawStdout = execResult.stdout;
    rawStderr = execResult.stderr;
  } finally {
    if (issuedSessionId && input.testAccountClient) {
      await input.testAccountClient.revokePerRunCredential({
        orgId: input.orgId,
        sessionId: issuedSessionId,
        actorId: input.actorId,
        requestId: input.requestId,
      });
      credentialRevoked = true;
    }
  }

  // 1. Always redact logs before exposing or storing anywhere.
  const secretValues = secretDescriptors.map((s) => s.value);
  const redactedStdout = redactSecrets(rawStdout, secretValues);
  const redactedStderr = redactSecrets(rawStderr, secretValues);

  // 2. Always verify worktree files & git history contain zero plaintext secrets.
  const leakScan = await scanWorktreeAndGitForSecretLeaks({
    worktreeDir: input.worktreeDir,
    ...(input.baseCommitSha !== undefined ? { baseCommitSha: input.baseCommitSha } : {}),
    secrets: secretDescriptors,
    ...(input.audit ? { audit: input.audit } : {}),
    auditContext: { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
  });

  if (!leakScan.clean) {
    throw new FasrunError(
      ErrorCodes.FORBIDDEN,
      `E2E verification leaked ephemeral test-account credentials into ${leakScan.findings.map((f) => `${f.source}:${f.location}`).join(', ')}`,
      {
        problemCode: 'environment.e2e_secret_leak',
        findings: leakScan.findings,
      },
    );
  }

  // 3. Collect immutable visual evidence (screenshots & recordings) from <runTmp>/evidence/.
  const artifacts =
    input.e2eConfig.captureEvidence !== false
      ? await collectE2eVisualEvidence({
          orgId: input.orgId,
          runId: input.runId,
          workId: input.workId,
          stepId: input.stepId,
          attemptNumber: input.attemptNumber,
          evidenceDir,
          fileStorage: input.fileStorage,
          now: nowFn(),
        })
      : [];

  const evidenceRefs = artifacts.map((a) => a.ref);
  const evidenceMarkdown = renderE2eEvidenceMarkdown(artifacts, {
    runId: input.runId,
    stepId: input.stepId,
    attemptNumber: input.attemptNumber,
  });

  if (evidenceRefs.length) {
    // Only retain the non-secret capture metadata. Object authorization stays with execution_run.evidence_refs.
    const manifest = {
      status: exitCode === 0 && !timedOut ? 'passed' : 'failed',
      testAccountMask: issuedSessionId ? '••••' : null,
      captured: Object.fromEntries(artifacts.map((a) => [a.ref, a.capturedAt])),
    };
    await input.fileStorage.put(
      'evidence/' + input.orgId + '/' + input.runId + '/manifest.json',
      Buffer.from(JSON.stringify(manifest)),
    );
  }
  if (evidenceRefs.length > 0 && input.onEvidencePersisted) {
    await input.onEvidencePersisted(evidenceRefs);
  }

  return {
    exitCode,
    timedOut,
    redactedStdout,
    redactedStderr,
    ...(issuedSessionId !== undefined ? { sessionId: issuedSessionId } : {}),
    credentialRevoked,
    leakScan,
    artifacts,
    evidenceRefs,
    evidenceMarkdown,
  };
}
