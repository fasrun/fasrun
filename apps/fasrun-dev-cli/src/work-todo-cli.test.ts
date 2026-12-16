// TC-MCP-003 — R-entry-007.S2 & D-8: CLI `fasrun work start`, `fasrun work status`, and `fasrun todo answer` with MCP-aligned `--json` envelopes and deterministic exit codes (0, 2, 3, 4, 5).
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExitCode } from './errors.js';
import { runTodoAnswerCommand, runWorkStartCommand, runWorkStatusCommand } from './lib/work.js';

vi.setConfig({ testTimeout: 60_000 });

const BIN = fileURLToPath(new URL('../bin/run.js', import.meta.url));
const tempDirs: string[] = [];

function makeTemp(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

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
      cwd: makeTemp('fasrun-work-cli-cwd-'),
      env: { ...clean, FASRUN_CONFIG: makeTemp('fasrun-work-cli-cfg-'), ...env },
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

describe('TC-MCP-003 CLI fasrun work start/status & fasrun todo answer (R-entry-007.S2)', () => {
  it('exposes work start, work status, and todo answer in --help and executes non-interactively against a live HTTP server', async () => {
    const receivedAuthHeaders: string[] = [];
    const server = createServer((req, res) => {
      if (req.headers.authorization) receivedAuthHeaders.push(req.headers.authorization);
      let raw = '';
      req.on('data', (chunk: Buffer) => {
        raw += chunk.toString();
      });
      req.on('end', () => {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        if (req.method === 'POST' && url.pathname === '/api/orchestration/v1/works') {
          if (req.headers.authorization !== 'Bearer pat_valid') {
            res.writeHead(403, { 'content-type': 'application/problem+json' });
            res.end(JSON.stringify({ code: 'identity.forbidden', detail: 'Forbidden' }));
            return;
          }
          const body = JSON.parse(raw) as {
            projectId: string;
            title: string;
            teamId: string;
            repo: string;
            workType: string;
          };
          res.writeHead(201, { 'content-type': 'application/json' });
          res.end(
            JSON.stringify({
              work: {
                id: 'wrk_01J0CLI000000000000000001',
                projectId: body.projectId,
                teamId: body.teamId,
                repo: body.repo,
                title: body.title,
                workType: body.workType,
                status: 'front_running',
                phase: 'front',
                createdBy: '林舟',
                createdAt: '2026-12-16T00:00:00.000Z',
                updatedAt: '2026-12-16T00:00:00.000Z',
              },
            }),
          );
          return;
        }
        if (req.method === 'GET' && url.pathname === '/api/orchestration/v1/works/wrk_01J0CLI000000000000000001') {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(
            JSON.stringify({
              id: 'wrk_01J0CLI000000000000000001',
              projectId: 'prj_xinghe',
              teamId: 'tem_pay',
              repo: 'xinghe/payments',
              title: '实现退款幂等重试',
              workType: 'feature',
              status: 'waiting_human_gate',
              phase: 'front',
              task: {
                taskId: 'wrk_01J0CLI000000000000000001',
                status: 'input_required',
                workStatus: 'waiting_human_gate',
                pollIntervalMs: 5000,
                workbenchUrl: 'https://workbench.fasrun.local/workbench/works/wrk_01J0CLI000000000000000001',
                createdAt: '2026-12-16T00:00:00.000Z',
                updatedAt: '2026-12-16T00:05:00.000Z',
              },
            }),
          );
          return;
        }
        if (req.method === 'GET' && url.pathname === '/api/orchestration/v1/works/wrk_missing') {
          res.writeHead(404, { 'content-type': 'application/problem+json' });
          res.end(JSON.stringify({ code: 'orchestration.work_not_found', detail: 'Work not found' }));
          return;
        }
        if (req.method === 'GET' && url.pathname === '/api/orchestration/v1/works/wrk_503') {
          res.writeHead(503, { 'content-type': 'application/problem+json' });
          res.end(JSON.stringify({ code: 'platform.unavailable', detail: 'Service unavailable' }));
          return;
        }
        if (req.method === 'POST' && url.pathname === '/api/entry/v1/todos/tod_conflict/resolve') {
          res.writeHead(409, { 'content-type': 'application/problem+json' });
          res.end(JSON.stringify({ code: 'entry.todo_already_resolved', detail: '已由他人处理' }));
          return;
        }
        if (req.method === 'POST' && url.pathname === '/api/entry/v1/todos/tod_01J0CLI000000000000000001/resolve') {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(
            JSON.stringify({
              todoId: 'tod_01J0CLI000000000000000001',
              workId: 'wrk_01J0CLI000000000000000001',
              gateId: 'gat_01',
              title: '澄清退款重试次数',
              status: 'completed',
              resolvedBy: '林舟',
              resolvedChannel: 'cli',
              actorDisplay: '林舟',
              syncResults: [{ channel: 'feishu', synced: true }],
            }),
          );
          return;
        }
        res.writeHead(404);
        res.end();
      });
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const endpoint = `http://127.0.0.1:${String(port)}`;

    try {
      // 1) --help lists work start, work status, todo answer
      const help = await runCli(['--help']);
      expect(help.code).toBe(ExitCode.OK);
      expect(help.stdout).toContain('work start');
      expect(help.stdout).toContain('work status');
      expect(help.stdout).toContain('todo answer');

      // 2) Stored credentials (`access_token` written by `fasrun login`) work automatically
      const cfgDir = makeTemp('fasrun-saved-creds-');
      writeFileSync(join(cfgDir, 'credentials.json'), JSON.stringify({ endpoint, access_token: 'pat_valid' }), 'utf8');

      const startRun = await runCli(
        [
          'work',
          'start',
          '--project',
          'prj_xinghe',
          '--team',
          'tem_pay',
          '--repo',
          'xinghe/payments',
          '--title',
          '实现退款幂等重试',
          '--json',
        ],
        { FASRUN_CONFIG: cfgDir },
      );
      expect(startRun.code, startRun.stderr).toBe(0);
      const startJson = JSON.parse(startRun.stdout) as {
        ok: boolean;
        command: string;
        result: { task: { taskId: string; status: string; workStatus: string }; work: { id: string; repo: string } };
      };
      expect(startJson.ok).toBe(true);
      expect(startJson.command).toBe('work:start');
      expect(startJson.result.task).toMatchObject({
        taskId: 'wrk_01J0CLI000000000000000001',
        status: 'working',
        workStatus: 'front_running',
      });
      expect(startJson.result.work.repo).toBe('xinghe/payments');

      // 3) fasrun work status --json
      const statusRun = await runCli(['work', 'status', 'wrk_01J0CLI000000000000000001', '--json'], {
        FASRUN_ENDPOINT: endpoint,
        FASRUN_API_KEY: 'pat_valid',
      });
      expect(statusRun.code, statusRun.stderr).toBe(0);
      const statusJson = JSON.parse(statusRun.stdout) as {
        ok: boolean;
        command: string;
        result: { id: string; status: string; task: { status: string; workbenchUrl: string } };
      };
      expect(statusJson.ok).toBe(true);
      expect(statusJson.result.task.status).toBe('input_required');
      expect(statusJson.result.task.workbenchUrl).toContain('wrk_01J0CLI000000000000000001');

      // 4) fasrun todo answer --json
      const answerRun = await runCli(
        ['todo', 'answer', 'tod_01J0CLI000000000000000001', '--answer', '最多重试 3 次，指数退避', '--json'],
        { FASRUN_ENDPOINT: endpoint, FASRUN_API_KEY: 'pat_valid' },
      );
      expect(answerRun.code, answerRun.stderr).toBe(0);
      const answerJson = JSON.parse(answerRun.stdout) as {
        ok: boolean;
        command: string;
        result: { todoId: string; status: string; resolvedChannel: string };
      };
      expect(answerJson.ok).toBe(true);
      expect(answerJson.command).toBe('todo:answer');
      expect(answerJson.result).toMatchObject({
        todoId: 'tod_01J0CLI000000000000000001',
        status: 'completed',
        resolvedChannel: 'cli',
      });

      // 5) Deterministic exit codes: 2 (usage), 3 (auth/config), 4 (not found / conflict), 5 (upstream 503)
      const usageMissing = await runCli(['todo', 'answer', 'tod_1', '--json'], { FASRUN_ENDPOINT: endpoint });
      expect(usageMissing.code).toBe(2);
      expect(JSON.parse(usageMissing.stdout)).toMatchObject({ ok: false, error: { code: 'FASRUN_USAGE' } });

      const authDenied = await runCli(['work', 'start', '--project', 'prj_xinghe', '--title', 'Denied', '--json'], {
        FASRUN_ENDPOINT: endpoint,
        FASRUN_API_KEY: 'bad_token',
      });
      expect(authDenied.code).toBe(3);
      expect(JSON.parse(authDenied.stdout)).toMatchObject({ ok: false, error: { code: 'FASRUN_AUTH_DENIED' } });

      const notFound = await runCli(['work', 'status', 'wrk_missing', '--json'], { FASRUN_ENDPOINT: endpoint });
      expect(notFound.code).toBe(4);
      expect(JSON.parse(notFound.stdout)).toMatchObject({ ok: false, error: { code: 'FASRUN_NOT_FOUND' } });

      const conflict = await runCli(['todo', 'answer', 'tod_conflict', '--adopt-recommended', '--json'], {
        FASRUN_ENDPOINT: endpoint,
      });
      expect(conflict.code).toBe(4);
      expect(JSON.parse(conflict.stdout)).toMatchObject({ ok: false, error: { code: 'FASRUN_CONFLICT' } });

      const upstream503 = await runCli(['work', 'status', 'wrk_503', '--json'], { FASRUN_ENDPOINT: endpoint });
      expect(upstream503.code).toBe(5);
      expect(JSON.parse(upstream503.stdout)).toMatchObject({
        ok: false,
        error: { code: 'FASRUN_UPSTREAM_UNAVAILABLE' },
      });

      expect(receivedAuthHeaders).toContain('Bearer pat_valid');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('validates direct helper error codes (2 usage, 3 config/auth, 5 network error)', async () => {
    await expect(
      runWorkStartCommand({ projectId: '  ', title: 'X', endpoint: 'http://127.0.0.1:1' }),
    ).rejects.toMatchObject({
      exitCode: 2,
    });
    await expect(runWorkStatusCommand({ workId: ' ', endpoint: 'http://127.0.0.1:1' })).rejects.toMatchObject({
      exitCode: 2,
    });
    await expect(runTodoAnswerCommand({ todoId: 'tod_1', endpoint: 'http://127.0.0.1:1' })).rejects.toMatchObject({
      exitCode: 2,
    });
    await expect(
      runWorkStatusCommand({ workId: 'wrk_1' }, { FASRUN_CONFIG: makeTemp('empty-cfg-') }),
    ).rejects.toMatchObject({
      exitCode: 3,
    });

    const failingFetch: typeof fetch = () => Promise.reject(new Error('ECONNREFUSED'));
    await expect(
      runWorkStatusCommand({ workId: 'wrk_1', endpoint: 'http://127.0.0.1:1' }, {}, failingFetch),
    ).rejects.toMatchObject({
      exitCode: 5,
    });
  });
});
