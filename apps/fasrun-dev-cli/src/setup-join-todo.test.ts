// TC-PLATFORM-067 — R-platform-020.S1, R-platform-020.S2 & D-4/D-9:
// Verifies SETUP.md, JOIN.md, `fasrun setup`, `fasrun node join`, and `fasrun todo --json` (SF-7 T010).
import { parse as parseYaml } from 'yaml';
import { spawn } from 'node:child_process';
import { writeFileSync, realpathSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runNodeJoinWizard } from './lib/node-join-wizard.js';
import { runSetupWizard } from './lib/setup-wizard.js';
import { runTodoCommand } from './lib/todo.js';

vi.setConfig({ testTimeout: 60_000 });

const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const BIN = fileURLToPath(new URL('../bin/run.js', import.meta.url));

const tempDirs: string[] = [];
const makeTemp = (prefix: string) => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
};

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function runCli(args: readonly string[], env: NodeJS.ProcessEnv = {}) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const clean: NodeJS.ProcessEnv = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (!k.startsWith('FASRUN_')) clean[k] = v;
    }
    const child = spawn(process.execPath, [BIN, ...args], {
      cwd: makeTemp('fasrun-t010-cwd-'),
      env: { ...clean, FASRUN_CONFIG: makeTemp('fasrun-t010-cfg-'), ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.stdin.end();
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`CLI timed out for args: ${args.join(' ')}`));
    }, 25_000);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

function inputUrl(input: Parameters<typeof fetch>[0]): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

describe('TC-PLATFORM-067 SETUP.md, JOIN.md, fasrun setup, fasrun node join & fasrun todo (R-platform-020)', () => {
  it('verifies SETUP.md and JOIN.md document single-question flow, confirmation gate, default-off telemetry, and zero personal credentials on disk', () => {
    const setupDoc = readFileSync(join(REPO_ROOT, 'SETUP.md'), 'utf8');
    const joinDoc = readFileSync(join(REPO_ROOT, 'JOIN.md'), 'utf8');

    expect(setupDoc).toContain('单问');
    expect(setupDoc).toContain('--confirm');
    expect(setupDoc).toContain('--resume');
    expect(setupDoc).toContain('默认关闭');
    expect(setupDoc).toContain('/healthz');
    expect(setupDoc).toContain('/readyz');

    expect(joinDoc).toContain('单问');
    expect(joinDoc).toContain('--confirm');
    expect(joinDoc).toContain('--resume');
    expect(joinDoc).toContain('严禁读取、复制、落盘或上传本机个人订阅凭据');
    expect(joinDoc).toContain('personal_subscription');
  });

  it('R-platform-020.S1 fasrun setup performs zero writes before --confirm, defaults telemetry off, supports --resume and idempotent re-run, and runs health self-check', async () => {
    const outDir = join(makeTemp('fasrun-setup-'), 'setup-out');
    let healthReady = false;
    const mockFetch: typeof fetch = (input) => {
      const url = inputUrl(input);
      if (url.endsWith('/healthz') || url.endsWith('/readyz')) {
        return Promise.resolve(
          new Response(JSON.stringify({ ok: healthReady }), {
            status: healthReady ? 200 : 503,
            headers: { 'content-type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(new Response('not found', { status: 404 }));
    };

    // 1. Plan-only (no --confirm): ZERO disk writes, telemetry defaults to 0
    const plan = await runSetupWizard(
      {
        domain: 'fasrun.xinghe.internal',
        identityUrl: 'https://auth.xinghe.internal/realms/fasrun',
        storageLocation: 'pg-xinghe-prod',
        outputDir: outDir,
        coreUrl: 'http://127.0.0.1:17011',
        planOnly: true,
      },
      { fetch: mockFetch },
    );
    expect(plan.mode).toBe('plan');
    expect(plan.requiresConfirmation).toBe(true);
    expect(plan.telemetryLevel).toBe(0);
    expect(plan.observabilityEnabled).toBe(false);
    expect(plan.writesPerformed).toEqual([]);
    expect(plan.questions).toHaveLength(4);
    expect(existsSync(outDir)).toBe(false);

    // 2. Confirm while /healthz returns 503 -> fails at step 4 and persists steps 1-3 completed in state file
    await expect(
      runSetupWizard(
        {
          domain: 'fasrun.xinghe.internal',
          identityUrl: 'https://auth.xinghe.internal/realms/fasrun',
          storageLocation: 'pg-xinghe-prod',
          outputDir: outDir,
          coreUrl: 'http://127.0.0.1:17011',
          confirm: true,
        },
        { fetch: mockFetch },
      ),
    ).rejects.toThrow(/Health check failed/);

    const stateFile = join(outDir, 'setup-state.json');
    const valuesFile = join(outDir, 'values.override.yaml');
    expect(existsSync(stateFile)).toBe(true);
    expect(existsSync(valuesFile)).toBe(true);
    expect(statSync(stateFile).mode & 0o777).toBe(0o600);
    const values: unknown = parseYaml(readFileSync(valuesFile, 'utf8'));
    const chart: unknown = parseYaml(readFileSync(join(REPO_ROOT, 'deploy/helm/fasrun/values.yaml'), 'utf8'));
    const issuer = 'https://auth.xinghe.internal/realms/fasrun';
    const baseUrl = 'https://fasrun.xinghe.internal';
    expect(values).toEqual({
      portal: { proxyEnabled: true, baseUrl, oidc: { issuer } },
      core: {
        oidc: { issuer },
        portalBaseUrl: baseUrl,
        workbenchUrl: baseUrl,
        storageDir: '/var/lib/fasrun',
        telemetry: { level: 0 },
      },
      observability: { enabled: false },
    });
    for (const path of [
      'portal.proxyEnabled',
      'portal.baseUrl',
      'portal.oidc.issuer',
      'core.oidc.issuer',
      'core.portalBaseUrl',
      'core.storageDir',
      'core.telemetry.level',
      'observability.enabled',
    ])
      expect(chart).toHaveProperty(path);

    // 3. Resume after fixing health endpoint -> skips completed steps 1-3, executes step 4 only!
    healthReady = true;
    const resumed = await runSetupWizard({ resume: stateFile, confirm: true }, { fetch: mockFetch });
    expect(resumed.mode).toBe('applied');
    expect(resumed.resumedFromState).toBe(true);
    expect(resumed.skippedSteps).toEqual(['validate_inputs', 'generate_config', 'verify_migrations_plan']);
    expect(resumed.executedSteps).toEqual(['health_and_smoke_check']);
    expect(resumed.healthCheck.status).toBe('passed');

    // 4. Idempotent re-run -> all 4 steps skipped!
    const rerun = await runSetupWizard(
      {
        domain: 'fasrun.xinghe.internal',
        identityUrl: 'https://auth.xinghe.internal/realms/fasrun',
        storageLocation: 'pg-xinghe-prod',
        outputDir: outDir,
        coreUrl: 'http://127.0.0.1:17011',
        confirm: true,
      },
      { fetch: mockFetch },
    );
    expect(rerun.skippedSteps).toHaveLength(4);
    expect(rerun.executedSteps).toEqual([]);
  });

  it('R-platform-020.S2 fasrun node join validates version compatibility, blocks personal credential leaks, writes zero secrets, and passes connectivity self-check', async () => {
    const outDir = join(makeTemp('fasrun-join-'), 'node-out');
    const oneTimeToken = ['join', 'tok', 'xinghe', 'demo', '991'].join('_');
    const fakePersonalKey = ['sk', 'ant', 'api03', 'blocked'].join('-');

    const mockFetch: typeof fetch = (input) => {
      const url = inputUrl(input);
      if (url.endsWith('/api/identity/v1/about')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              nodeVersionPolicy: { minSupportedVersion: '0.1.0', maxSupportedVersion: '0.9.99' },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      }
      if (url.endsWith('/healthz') || url.endsWith('/readyz')) {
        return Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }));
      }
      return Promise.resolve(new Response('not found', { status: 404 }));
    };

    // 1. Plan-only performs ZERO writes
    const plan = await runNodeJoinWizard(
      {
        controlPlaneUrl: 'http://127.0.0.1:17011',
        joinToken: oneTimeToken,
        nodeName: 'lu-workstation.local',
        labels: { team: 'product-eng' },
        outputDir: outDir,
        planOnly: true,
      },
      { fetch: mockFetch },
    );
    expect(plan.mode).toBe('plan');
    expect(plan.personalCredentialsPersisted).toBe(false);
    expect(existsSync(outDir)).toBe(false);

    // 2. Rejects any personal subscription credential passed via labels
    await expect(
      runNodeJoinWizard(
        {
          controlPlaneUrl: 'http://127.0.0.1:17011',
          nodeName: 'lu-workstation.local',
          labels: { ANTHROPIC_API_KEY: fakePersonalKey },
          outputDir: outDir,
          confirm: true,
        },
        { fetch: mockFetch },
      ),
    ).rejects.toThrow(/Personal subscription credentials/);

    // 3. Rejects incompatible node version (0.0.8 < 0.1.0)
    await expect(
      runNodeJoinWizard(
        {
          controlPlaneUrl: 'http://127.0.0.1:17011',
          nodeName: 'legacy-box.local',
          nodeVersion: '0.0.8',
          outputDir: join(makeTemp('fasrun-join-badver-'), 'bad'),
          confirm: true,
        },
        { fetch: mockFetch },
      ),
    ).rejects.toThrow(/incompatible/i);

    // 4. Compatible join succeeds, writes 0600 config with ZERO joinToken & ZERO personal credentials
    const pnpmBin = makeTemp('pnpm-');
    writeFileSync(join(pnpmBin, 'pnpm'), '#!/bin/sh\n[ "$*" = "store path" ] && echo "' + pnpmBin + '"\n', {
      mode: 0o700,
    });
    vi.stubEnv('PATH', pnpmBin + ':' + process.env.PATH);
    const joined = await runNodeJoinWizard(
      {
        controlPlaneUrl: 'http://127.0.0.1:17011',
        joinToken: oneTimeToken,
        nodeName: 'lu-workstation.local',
        labels: { team: 'product-eng', os: 'darwin' },
        callMode: 'personal_subscription',
        nodeVersion: '0.1.0',
        outputDir: outDir,
        confirm: true,
      },
      {
        fetch: mockFetch,
        enroll: () =>
          Promise.resolve({
            orgId: 'org-test',
            nodeId: 'node-test',
            target: '127.0.0.1:7015',
            declaration: {
              name: 'node',
              nodeVersion: '0.1.0',
              ownerMemberId: 'member-test',
              teamIds: ['product-eng'],
              labels: {},
              enabledCallModes: ['personal_subscription'],
              certFingerprint: 'a'.repeat(64),
              maxConcurrency: 1,
              cachedRepos: [],
              executors: [{ executor: 'codex' as const, version: '1.0', personalSubscriptionLoggedIn: false }],
            },
          }),
      },
    );
    expect(joined.mode).toBe('applied');
    expect(joined.connectivityCheck.status).toBe('passed');
    vi.unstubAllEnvs();
    expect(JSON.parse(readFileSync(joined.configFile, 'utf8'))).toMatchObject({
      pnpmStoreDir: realpathSync(pnpmBin),
      prewarmDependencies: false,
    });
    expect(joined.personalCredentialsPersisted).toBe(false);
    expect(statSync(joined.configFile).mode & 0o777).toBe(0o600);

    await expect(
      runNodeJoinWizard({
        controlPlaneUrl: 'http://127.0.0.1:17012',
        nodeName: 'new-machine',
        outputDir: outDir,
        confirm: true,
        joinToken: oneTimeToken,
      }),
    ).rejects.toThrow('--resume');
    const reconnected = await runNodeJoinWizard({ resume: joined.stateFile, confirm: true });
    expect(reconnected.resumedFromState).toBe(true);
    expect(reconnected.writesPerformed).toEqual([]);
    const configRaw = readFileSync(joined.configFile, 'utf8');
    const stateRaw = readFileSync(joined.stateFile, 'utf8');
    expect(configRaw).not.toContain(oneTimeToken);
    expect(stateRaw).not.toContain(oneTimeToken);
    expect(configRaw).toContain('"personalCredentialsStored": false');
    expect(configRaw).toContain('"localHealthBind": "127.0.0.1"');
  });

  it('D-4 & D-9 fasrun todo lists and resolves todos via /api/entry/v1/todos with --json envelope', async () => {
    const resolvedCalls: Array<{ id: string; body: Record<string, unknown> }> = [];
    const mockFetch: typeof fetch = (input, init) => {
      const url = new URL(inputUrl(input));
      if (init?.method === 'GET' && url.pathname === '/api/entry/v1/todos') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: [
                {
                  id: 'tod_01J0XINGHE0000000000001051',
                  kind: 'waiting_input',
                  title: 'SF-1051 · 澄清确认：部分退款回调超时重试',
                  status: 'pending',
                },
              ],
              total: 1,
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      }
      if (init?.method === 'POST' && url.pathname.endsWith('/resolve')) {
        const rawBody = typeof init.body === 'string' ? init.body : '{}';
        const body = JSON.parse(rawBody) as Record<string, unknown>;
        const id = url.pathname.split('/')[5] ?? '';
        resolvedCalls.push({ id, body });
        return Promise.resolve(
          new Response(
            JSON.stringify({
              todo: {
                id,
                kind: 'waiting_input',
                title: 'SF-1051 · 澄清确认：部分退款回调超时重试',
                status: 'completed',
                resolvedChannel: 'cli',
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(new Response('not found', { status: 404 }));
    };

    const listRes = await runTodoCommand(
      { endpoint: 'http://127.0.0.1:17011', orgId: 'org_01J0XINGHE0000000000000001', status: 'pending' },
      {},
      mockFetch,
    );
    expect(listRes.mode).toBe('list');
    if (listRes.mode === 'list') {
      expect(listRes.total).toBe(1);
      expect(listRes.items[0]?.id).toBe('tod_01J0XINGHE0000000000001051');
    }

    const resolveRes = await runTodoCommand(
      {
        endpoint: 'http://127.0.0.1:17011',
        resolveId: 'tod_01J0XINGHE0000000000001051',
        optionId: 'opt_retry_idempotent',
        adoptRecommended: true,
      },
      {},
      mockFetch,
    );
    expect(resolveRes.mode).toBe('resolve');
    expect(resolvedCalls).toHaveLength(1);
    expect(resolvedCalls[0]?.body).toMatchObject({
      channel: 'cli',
      selectedOptionId: 'opt_retry_idempotent',
      adoptedRecommendation: true,
    });
  });

  it('rejects --storage / before writing any setup files', async () => {
    const output = join(makeTemp('fasrun-root-'), 'out');
    const result = await runCli([
      'setup',
      '--domain',
      'fasrun.example.com',
      '--identity-url',
      'https://auth.example.com/realms/fasrun',
      '--storage',
      '/',
      '--output-dir',
      output,
      '--confirm',
      '--json',
    ]);
    expect(result.code, result.stderr).toBe(2);
    expect(JSON.parse(result.stdout)).toMatchObject({
      error: { code: 'FASRUN_USAGE', message: '--storage cannot be the filesystem root' },
    });
    expect(existsSync(output)).toBe(false);
  });

  it('TC-PLATFORM-067 executes fasrun setup --plan-only --json and fasrun node join --plan-only --json via real CLI binary', async () => {
    const setupDir = join(makeTemp('fasrun-bin-setup-'), 'out');
    const setupRun = await runCli([
      'setup',
      '--domain',
      'fasrun.xinghe.internal',
      '--identity-url',
      'https://auth.xinghe.internal/realms/fasrun',
      '--storage',
      'pg-xinghe-prod',
      '--output-dir',
      setupDir,
      '--plan-only',
      '--json',
    ]);
    expect(setupRun.code, setupRun.stderr).toBe(0);
    const setupJson = JSON.parse(setupRun.stdout) as {
      ok: boolean;
      command: string;
      result: { mode: string; telemetryLevel: number; writesPerformed: string[] };
    };
    expect(setupJson.ok).toBe(true);
    expect(setupJson.command).toBe('setup');
    expect(setupJson.result.mode).toBe('plan');
    expect(setupJson.result.telemetryLevel).toBe(0);
    expect(setupJson.result.writesPerformed).toEqual([]);
    expect(existsSync(setupDir)).toBe(false);

    const joinDir = join(makeTemp('fasrun-bin-join-'), 'out');
    const joinRun = await runCli([
      'node',
      'join',
      '--control-plane',
      'https://fasrun.xinghe.internal',
      '--name',
      'lu-workstation.local',
      '--output-dir',
      joinDir,
      '--plan-only',
      '--json',
    ]);
    expect(joinRun.code, joinRun.stderr).toBe(0);
    const joinJson = JSON.parse(joinRun.stdout) as {
      ok: boolean;
      result: { mode: string; callMode: string; personalCredentialsPersisted: boolean };
    };
    expect(joinJson.ok).toBe(true);
    expect(joinJson.result.mode).toBe('plan');
    expect(joinJson.result.callMode).toBe('personal_subscription');
    expect(joinJson.result.personalCredentialsPersisted).toBe(false);
    expect(existsSync(joinDir)).toBe(false);
  });

  it('TC-PLATFORM-067 runs fasrun todo --json against a live local HTTP stub', async () => {
    const server = createServer((req, res) => {
      if (req.url?.startsWith('/api/entry/v1/todos')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            total: 1,
            items: [
              {
                id: 'tod_01J0XINGHE0000000000001051',
                kind: 'waiting_input',
                title: 'SF-1051 · 澄清确认',
                status: 'pending',
              },
            ],
          }),
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    try {
      const res = await runCli(['todo', '--endpoint', `http://127.0.0.1:${String(port)}`, '--json']);
      expect(res.code, res.stderr).toBe(0);
      const parsed = JSON.parse(res.stdout) as {
        ok: boolean;
        command: string;
        result: { mode: string; total: number; items: Array<{ id: string }> };
      };
      expect(parsed.ok).toBe(true);
      expect(parsed.command).toBe('todo');
      expect(parsed.result.total).toBe(1);
      expect(parsed.result.items[0]?.id).toBe('tod_01J0XINGHE0000000000001051');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
