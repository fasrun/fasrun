// CLI tests for `fasrun spec validate` and `fasrun check` (SF-1 T014, D-10, D-11).
// TC-PLATFORM-061 — R-platform-015.S3: fasrun check runs spec validate then Fasfile and fasrun.yaml checks.
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.setConfig({ testTimeout: 30_000 });

const BIN = fileURLToPath(new URL('../bin/run.js', import.meta.url));
const REPO = fileURLToPath(new URL('../../..', import.meta.url));

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

function cli(args: string[], cwd: string) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
    const child = spawn(process.execPath, [BIN, ...args], { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.stdin.end();
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

describe('fasrun spec validate and fasrun check (R-spec-001, R-platform-015)', () => {
  it('TC-SPEC-001 runs fasrun spec validate fasrun/ on the monorepo and exits 0', async () => {
    const run = await cli(['spec', 'validate', 'fasrun/', '--json'], REPO);
    expect(run.code).toBe(0);
    expect(JSON.parse(run.stdout)).toMatchObject({
      ok: true,
      command: 'spec:validate',
      result: { ok: true, errors: [] },
    });
  });

  it('reports check failures with exit code 1 for invalid specs', async () => {
    const root = mkdtempSync(join(tmpdir(), 'fasrun-spec-bad-'));
    dirs.push(root);
    mkdirSync(join(root, 'fasrun/specs/demo'), { recursive: true });
    writeFileSync(
      join(root, 'fasrun/specs/demo/spec.md'),
      '# demo\n\n## Requirements\n\n### Requirement: R-demo-1 Bad\nMissing scenario.\n',
    );
    const run = await cli(['spec', 'validate', 'fasrun/', '--json'], root);
    expect(run.code).toBe(1);
    const payload = JSON.parse(run.stdout) as { ok: boolean; error: { code: string; message: string } };
    expect(payload.ok).toBe(false);
    expect(payload.error.code).toBe('FASRUN_CHECK_FAILED');
    expect(payload.error.message).toContain('SPEC_ID_FORMAT');
    expect(payload.error.message).toContain('SPEC_NO_SCENARIO');
  });

  it('TC-PLATFORM-061 runs spec validate then Fasfile and fasrun.yaml checks, failing when Fasfile version is 2', async () => {
    const okRun = await cli(['check'], REPO);
    expect(okRun.code).toBe(0);

    const copy = mkdtempSync(join(tmpdir(), 'fasrun-check-'));
    dirs.push(copy);
    cpSync(join(REPO, 'fasrun'), join(copy, 'fasrun'), { recursive: true });
    cpSync(join(REPO, 'fasrun.yaml'), join(copy, 'fasrun.yaml'));
    const badFasfile = readFileSync(join(REPO, 'Fasfile'), 'utf8').replace(/^version:\s*1/m, 'version: 2');
    writeFileSync(join(copy, 'Fasfile'), badFasfile);

    const badRun = await cli(['check'], copy);
    expect(badRun.code).toBe(1);
    expect(badRun.stderr).toContain('Fasfile');

    const badJson = await cli(['check', '--json'], copy);
    expect(badJson.code).toBe(1);
    expect(JSON.parse(badJson.stdout)).toMatchObject({
      ok: false,
      command: 'check',
      error: { code: 'FASRUN_CHECK_FAILED', message: expect.stringContaining('Fasfile') as string },
    });
  });
});
