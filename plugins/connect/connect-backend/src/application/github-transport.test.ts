import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { changeTree } from './git-remote.js';
import Fastify from 'fastify';
import { expect, it, vi, afterEach } from 'vitest';
import { githubApi, githubClient, registerGithubOnboarding } from './github-onboarding.js';
import { gitProxyEnv, runGitNetwork } from './git-network.js';
import { GithubUnavailable } from './github-transport.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it('retries a GET after EOF and 503 at 300ms then 900ms with a new 15s deadline per attempt', async () => {
  vi.useFakeTimers();
  const timeout = vi.spyOn(AbortSignal, 'timeout');
  const send = vi
    .fn<typeof fetch>()
    .mockRejectedValueOnce(Error('unexpected EOF'))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  const pending = githubApi(send)('/repos/a/b', 'secret');
  await vi.advanceTimersByTimeAsync(299);
  expect(send).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(900);
  expect(send).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  await expect(pending).resolves.toEqual({ ok: true });
  expect(timeout.mock.calls).toEqual([[15000], [15000], [15000]]);
  expect(new Set(send.mock.calls.map(([, init]) => init?.signal)).size).toBe(3);
});

it('retries read-only GraphQL, including dropped response streams', async () => {
  vi.useFakeTimers();
  const broken = new Response('partial');
  vi.spyOn(broken, 'text').mockRejectedValue(new DOMException('cancelled', 'AbortError'));
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(broken)
    .mockResolvedValueOnce(new Response(null, { status: 502 }))
    .mockResolvedValueOnce(Response.json({ data: { id: 1 } }));
  const result = githubApi(send)('/graphql', 'secret', 'POST', {
    key: 'read',
    fields: { query: ' query Queue { id }' },
  });
  await vi.advanceTimersByTimeAsync(1200);
  await expect(result).resolves.toEqual({ data: { id: 1 } });
  expect(send).toHaveBeenCalledTimes(3);
});

it.each([400, 401, 403, 404, 405, 409, 422, 429, 500])('does not retry HTTP %i', async (status) => {
  const send = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status }));
  await expect(githubApi(send)('/repos/a/b', 'secret')).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
});

it.each(['POST', 'PUT', 'mutation'])('does not replay a %s even on 503 or disconnect', async (method) => {
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockRejectedValue(Error('ECONNRESET'));
  const api = githubApi(send);
  for (let n = 1; n <= 2; n++) {
    await expect(
      method === 'mutation'
        ? api('/graphql', 'secret', 'POST', {
            key: 'enqueue',
            fields: { query: 'mutation EnqueuePullRequest { enqueuePullRequest { id } }' },
          })
        : api('/repos/a/b', 'secret', method),
    ).rejects.toBeInstanceOf(GithubUnavailable);
    expect(send).toHaveBeenCalledTimes(n);
  }
});

it('reports exhausted transient failures as a sanitized 503, preserving non-transient 422 errors', async () => {
  const logs: string[] = [];
  const app = Fastify({
    logger: {
      level: 'warn',
      stream: {
        write: (line: string) => {
          logs.push(line);
        },
      },
    },
  });
  const repo = 'acme/app',
    token = 'ghp_never_log_this_value';
  const send = vi.fn<typeof fetch>().mockRejectedValue(Error('EOF Authorization: Bearer ' + token));
  registerGithubOnboarding(app, {
    gateway: {
      getIntegration: vi
        .fn()
        .mockResolvedValue({ provider: 'github', scope: [repo], healthStatus: 'healthy', config: {} }),
      resolveDecryptedSecret: vi.fn().mockResolvedValue(token),
    },
    internalToken: 'internal-credential',
    fetchFn: send,
  } as unknown as Parameters<typeof registerGithubOnboarding>[1]);
  const verify = () =>
    app.inject({
      url: '/internal/connect/v1/github',
      method: 'POST',
      headers: { 'x-fasrun-internal-token': 'internal-credential' },
      payload: { orgId: 'org', actorId: 'probe', action: 'verify', id: 'github' },
    });
  try {
    const failed = await verify();
    expect(send).toHaveBeenCalledTimes(3);
    expect(failed.statusCode).toBe(503);
    expect(failed.json()).toEqual({
      code: 'connect.github_unavailable',
      detail: '连接 GitHub 超时或网络波动，请稍后重试。',
    });
    expect(JSON.parse(logs[0]!)).toMatchObject({ action: 'verify', repo, message: 'GitHub connection interrupted' });
    const client = githubClient('https://internal.invalid', 'internal-credential');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(failed.body, { status: 503 })));
    await expect(client('org', 'probe', { action: 'verify', id: 'github' })).rejects.toMatchObject({
      code: 'connect.github_unavailable',
      statusCode: 503,
      message: '连接 GitHub 超时或网络波动，请稍后重试。',
    });
    send.mockResolvedValueOnce(new Response(token, { status: 403 }));
    expect((await verify()).statusCode).toBe(422);
    expect(send).toHaveBeenCalledTimes(4);
    send.mockResolvedValueOnce(new Response(token, { status: 500 }));
    expect((await verify()).statusCode).toBe(503);
    expect(logs.join('')).not.toMatch(/ghp_|internal-credential|Authorization/i);
  } finally {
    await app.close();
  }
});

it('keeps a public snapshot without retrying a denied Actions read anonymously', async () => {
  const app = Fastify();
  const repo = 'acme/app';
  let actionsReads = 0;
  const send = vi.fn<typeof fetch>((input) => {
    const path = new URL(input instanceof Request ? input.url : input).pathname;
    if (path.endsWith('/actions/runs')) {
      actionsReads++;
      return Promise.resolve(new Response(null, { status: 403 }));
    }
    if (path.endsWith('/commits/main')) return Promise.resolve(Response.json({ sha: 'a'.repeat(40) }));
    if (path.includes('/git/trees/')) return Promise.resolve(Response.json({ truncated: false, tree: [] }));
    return Promise.resolve(Response.json({ full_name: repo, default_branch: 'main', private: false }));
  });
  registerGithubOnboarding(app, {
    gateway: {
      getIntegration: vi
        .fn()
        .mockResolvedValue({ provider: 'github', scope: [repo], healthStatus: 'healthy', config: {} }),
      resolveDecryptedSecret: vi.fn().mockResolvedValue('secret'),
    },
    internalToken: 'internal',
    fetchFn: send,
  } as unknown as Parameters<typeof registerGithubOnboarding>[1]);
  try {
    const response = await app.inject({
      url: '/internal/connect/v1/github',
      method: 'POST',
      headers: { 'x-fasrun-internal-token': 'internal' },
      payload: { orgId: 'org', actorId: 'user', action: 'snapshot', id: 'github', repo },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).not.toHaveProperty('mainline');
    expect(actionsReads).toBe(1);
  } finally {
    await app.close();
  }
});

it('only passes valid HTTP and SOCKS proxy URLs and no-proxy host lists', () => {
  const valid = {
    HTTP_PROXY: 'http://localhost:8080',
    https_proxy: 'https://proxy.example',
    all_proxy: 'socks5h://[::1]:3456',
    NO_PROXY: 'localhost,.example.org,127.0.0.1,10.0.0.0/8,[::1]:80',
  };
  expect(
    gitProxyEnv({
      ...valid,
      GITHUB_TOKEN: 'secret',
      GIT_CONFIG_COUNT: '4',
      http_proxy: 'file:///secret',
      HTTPS_PROXY: 'https://proxy.example\nOTHER=bad',
      ALL_PROXY: 'http://host:70000',
      no_proxy: 'localhost,https://secret',
    }),
  ).toEqual(valid);
});

it.skipIf(process.platform === 'win32')(
  'shallow-fetches a change tree with proxy settings only on external Git commands',
  async () => {
    const bin = await mkdtemp(join(tmpdir(), 'fasrun-test-git-'));
    try {
      const calls = join(bin, 'git.calls');
      await writeFile(
        join(bin, 'git'),
        `#!/bin/sh
printf '%s|%s|%s\\n' "$*" "$https_proxy" "$UNRELATED_SECRET" >> "$0.calls"
`,
        { mode: 0o700 },
      );
      vi.stubEnv('PATH', bin + ':' + process.env.PATH);
      vi.stubEnv('https_proxy', 'http://proxy.example:8080');
      vi.stubEnv('UNRELATED_SECRET', 'private');
      await changeTree('https://github.com/acme/test.git', 'token', 'main', 'SF-1');
      await changeTree('file:///local.git', '', 'main', 'SF-1');
      const lines = (await readFile(calls, 'utf8')).trim().split('\n');
      expect(lines.filter((line) => line.includes(' fetch '))).toHaveLength(2);
      expect(lines.filter((line) => !line.endsWith('||'))).toEqual([
        expect.stringContaining(
          'fetch --depth=1 --no-tags --no-recurse-submodules -- https://github.com/acme/test.git refs/heads/main|http://proxy.example:8080|',
        ),
      ]);
    } finally {
      await rm(bin, { recursive: true, force: true });
    }
  },
);

it.each(['ls-remote', 'fetch'])('backs off only for transient git %s failures', async (command) => {
  vi.useFakeTimers();
  const run = vi
    .fn()
    .mockRejectedValueOnce(Error('curl 56 Recv failure'))
    .mockRejectedValueOnce(Error('Failed to connect to github.com port 443: early EOF'))
    .mockResolvedValue('ok');
  const pending = runGitNetwork(command, run);
  await vi.advanceTimersByTimeAsync(399);
  expect(run).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1200);
  expect(run).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  await expect(pending).resolves.toBe('ok');
  expect(run).toHaveBeenCalledTimes(3);
});

it.each([
  '401',
  '403',
  '404',
  'The requested URL returned error: 403',
  'cannot lock ref',
  'stale info',
  'authentication failed',
])('does not retry permanent git failures (%s)', async (reason) => {
  const run = vi.fn().mockRejectedValue(Error(reason + '\nearly EOF'));
  await expect(runGitNetwork('fetch', run)).rejects.toThrow(reason);
  expect(run).toHaveBeenCalledTimes(1);
});
it('never replays git push after a dropped connection', async () => {
  const run = vi.fn().mockRejectedValue(Error('fatal: the remote end hung up unexpectedly'));
  await expect(runGitNetwork('push', run)).rejects.toBeInstanceOf(GithubUnavailable);
  expect(run).toHaveBeenCalledTimes(1);
});
