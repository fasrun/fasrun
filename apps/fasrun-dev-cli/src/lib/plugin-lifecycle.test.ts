// End-to-end CLI tests for `fasrun plugin add / dev / test / build / publish`
// (SF-9 T002, D-2, R-platform-024.S1, TC-PLATFORM-057).
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStandalonePluginProject } from '@fasrun/create-plugin';
import { validateWasmBinaryHeader } from '@fasrun/plugin-sdk-wasm';
import { afterEach, describe, expect, it } from 'vitest';
import { CliError, ExitCode } from '../errors.js';
import { runPluginAdd, runPluginBuild, runPluginDev, runPluginPublish, runPluginTest } from './plugin-lifecycle.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('TC-PLATFORM-057 fasrun plugin add / dev / test / build / publish workflow (R-platform-024.S1)', () => {
  it('runs create-plugin -> add -> test -> build --offline -> publish -> dev --attach (staging OK + audit, production REJECTED exit 3 + audit)', async () => {
    const work = mkdtempSync(join(tmpdir(), 'fasrun-plugin-cli-'));
    tempDirs.push(work);
    const pluginDir = join(work, 'xinghe-alert');

    // 1. Scaffold with create-plugin
    createStandalonePluginProject({
      name: 'xinghe-alert',
      publisher: 'xinghe-dev',
      runtimeMode: 'wasm_sandbox',
      role: 'backend-module',
      targetDir: pluginDir,
      json: false,
    });

    // 2. `fasrun plugin add` appends extension point capability + config + skeleton + contract test
    const added = runPluginAdd(work, { dir: pluginDir, extensionPoint: 'connect.external_check' });
    expect(added.capabilityId).toBe('xinghe-alert.external-check');
    expect(added.createdFiles).toEqual(['src/external-check.ts', 'src/external-check.contract.test.ts']);

    // 3. `fasrun plugin test` emits structured JSON contract test report for C5 security review
    const report = runPluginTest(work, { dir: pluginDir });
    expect(report.passed).toBe(true);
    expect(report.summary.failed).toBe(0);
    expect(JSON.parse(readFileSync(report.reportPath, 'utf8'))).toMatchObject({
      pluginName: 'xinghe-alert',
      passed: true,
    });

    // 4. `fasrun plugin build --offline` builds valid WASM binary + SHA-256 + offline bundle
    const built = runPluginBuild(work, { dir: pluginDir, offline: true });
    expect(built.contentSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(validateWasmBinaryHeader(readFileSync(built.artifactPath))).toBe(true);
    expect(built.offlineBundlePath).toBeDefined();
    const offlinePkg = JSON.parse(readFileSync(built.offlineBundlePath!, 'utf8')) as {
      format: string;
      contentSha256: string;
      dependencies: Record<string, string>;
      signatureSlot: { status: string };
    };
    expect(offlinePkg.format).toBe('fasrun-offline-plugin-bundle/v1');
    expect(offlinePkg.contentSha256).toBe(built.contentSha256);
    expect(offlinePkg.dependencies['@fasrun/plugin-sdk-wasm']).toBeDefined();
    expect(offlinePkg.signatureSlot.status).toBe('pending_developer_signature');

    // 5. `fasrun plugin publish` refuses without local signing key (exit code 3), succeeds with local key file
    expect(() => runPluginPublish(work, { dir: pluginDir, signingKeyEnv: 'UNSET_TEST_KEY_VAR' })).toThrow(CliError);
    const keyFile = join(work, 'dev-signing.key');
    writeFileSync(keyFile, 'local-developer-signing-secret-for-test\n', 'utf8');
    const published = runPluginPublish(work, { dir: pluginDir, signingKeyFile: keyFile });
    expect(published.signedLocally).toBe(true);
    expect(published.contentSha256).toBe(built.contentSha256);
    expect(readFileSync(published.receiptPath, 'utf8')).not.toContain('local-developer-signing-secret-for-test');

    // 6. `fasrun plugin dev` local loopback startup
    const localDev = await runPluginDev(work, { dir: pluginDir, once: true });
    expect(localDev.mode).toBe('local');
    expect(localDev.devUrl?.startsWith('http://127.0.0.1:')).toBe(true);

    // 7. `fasrun plugin dev --attach` against local staging & production mock endpoints
    const makeEnvServer = async (tier: 'staging' | 'production') => {
      const srv = createServer((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, environment: tier }));
      });
      await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
      const port = (srv.address() as { port: number }).port;
      return {
        url: `http://127.0.0.1:${String(port)}`,
        close: () => new Promise<void>((r) => srv.close(() => r())),
      };
    };

    const stagingSrv = await makeEnvServer('staging');
    const prodSrv = await makeEnvServer('production');
    try {
      const attached = await runPluginDev(work, { dir: pluginDir, attach: stagingSrv.url });
      expect(attached.mode).toBe('attach');
      expect(attached.environmentKind).toBe('staging');
      expect(attached.auditEventsWritten).toEqual(['plugin.dev.attach_started', 'plugin.dev.attach_ended']);

      let prodError: unknown;
      try {
        await runPluginDev(work, { dir: pluginDir, attach: prodSrv.url });
      } catch (err) {
        prodError = err;
      }
      expect(prodError).toBeInstanceOf(CliError);
      expect((prodError as CliError).exitCode).toBe(ExitCode.CONFIG_OR_AUTH);

      const auditLog = readFileSync(join(pluginDir, '.fasrun-plugin-audit.jsonl'), 'utf8');
      expect(auditLog).toContain('plugin.dev.attach_started');
      expect(auditLog).toContain('plugin.dev.attach_ended');
      expect(auditLog).toContain('plugin.dev.attach_rejected');
    } finally {
      await stagingSrv.close();
      await prodSrv.close();
    }
  });
});
