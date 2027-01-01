import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installProblemErrorHandler } from '@fasrun/backend-defaults';
import { ErrorCodes, isFasrunError } from '@fasrun/contracts-core';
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

it.each(['/api/orchestration/v1/works', '/api/spec/v1/changes/archive'])(
  'preserves the public 503 through the global handler on %s',
  async (url) => {
    const app = Fastify();
    installProblemErrorHandler(app);
    const error = new GithubUnavailable('GitHub gateway unavailable');
    expect(isFasrunError(error, ErrorCodes.UPSTREAM_UNAVAILABLE)).toBe(true);
    app.post(url, () => {
      throw error;
    });
    try {
      const response = await app.inject({ method: 'POST', url });
      expect(response.statusCode).toBe(503);
      expect(response.json()).toMatchObject({
        title: 'Service Unavailable',
        status: 503,
        code: 'connect.github_unavailable',
        detail: '连接 GitHub 超时或网络波动，请稍后重试。',
      });
      expect(response.body).not.toContain(error.diagnostic);
    } finally {
      await app.close();
    }
  },
);

it('retries a GET at 300, 900 and 2000ms with a new 15s deadline per attempt', async () => {
  vi.useFakeTimers();
  const timeout = vi.spyOn(AbortSignal, 'timeout');
  const send = vi
    .fn<typeof fetch>()
    .mockRejectedValueOnce(Error('unexpected EOF'))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 504 }))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  const pending = githubApi(send)('/repos/a/b', 'secret');
  await vi.advanceTimersByTimeAsync(299);
  expect(send).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(900);
  expect(send).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  await vi.advanceTimersByTimeAsync(1999);
  expect(send).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(1);
  await expect(pending).resolves.toEqual({ ok: true });
  expect(timeout.mock.calls).toEqual([[15000], [15000], [15000], [15000]]);
  expect(new Set(send.mock.calls.map(([, init]) => init?.signal)).size).toBe(4);
});

it('retries read-only GraphQL, including dropped response streams', async () => {
  vi.useFakeTimers();
  const broken = new Response('partial');
  vi.spyOn(broken, 'text').mockRejectedValue(new DOMException('cancelled', 'AbortError'));
  const send = vi
    .fn<typeof fetch>()
    .mockRejectedValueOnce(Error('ECONNRESET'))
    .mockResolvedValueOnce(broken)
    .mockResolvedValueOnce(new Response(null, { status: 502 }))
    .mockResolvedValueOnce(Response.json({ data: { id: 1 } }));
  const result = githubApi(send)('/graphql', 'secret', 'POST', {
    key: 'read',
    fields: { query: ' query Queue { id }' },
  });
  await vi.advanceTimersByTimeAsync(3200);
  await expect(result).resolves.toEqual({ data: { id: 1 } });
  expect(send).toHaveBeenCalledTimes(4);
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
  const warn = vi.fn();
  const app = Fastify({ logger: false, genReqId: () => 'fastify-request-17' });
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
    logger: { warn },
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
    expect(send).toHaveBeenCalledTimes(4);
    expect(failed.statusCode).toBe(503);
    expect(failed.json()).toEqual({
      code: 'connect.github_unavailable',
      detail: '连接 GitHub 超时或网络波动，请稍后重试。',
    });
    expect(warn).toHaveBeenCalledWith(
      { reqId: 'fastify-request-17', action: 'verify', repo, message: 'GitHub connection interrupted' },
      'GitHub gateway request failed',
    );
    const client = githubClient('https://internal.invalid', 'internal-credential');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(failed.body, { status: 503 })));
    await expect(client('org', 'probe', { action: 'verify', id: 'github' })).rejects.toMatchObject({
      code: 'connect.github_unavailable',
      statusCode: 503,
      message: '连接 GitHub 超时或网络波动，请稍后重试。',
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('proxy unavailable', { status: 503 })));
    await expect(client('org', 'probe', { action: 'verify', id: 'github' })).rejects.toBeInstanceOf(GithubUnavailable);
    send.mockResolvedValueOnce(new Response(token, { status: 403 }));
    expect((await verify()).statusCode).toBe(422);
    expect(send).toHaveBeenCalledTimes(5);
    send.mockResolvedValueOnce(new Response(token, { status: 500 }));
    expect((await verify()).statusCode).toBe(503);
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/ghp_|internal-credential|Authorization/i);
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

async function snapshotChange(
  entries: Array<{ path: string; body: string; mode?: string; size?: number }>,
  truncated = false,
) {
  const app = Fastify();
  const repo = 'acme/app';
  const sha = 'a'.repeat(40);
  const paths: string[] = [];
  const tree = entries.map(({ path, body, mode, size }, i) => ({
    path,
    mode: mode ?? '100644',
    type: 'blob',
    size: size ?? Buffer.byteLength(body),
    sha: (i + 1).toString(16).padStart(40, '0'),
  }));
  const gitReader = vi.fn();
  const send = vi.fn<typeof fetch>((input) => {
    const path = new URL(input instanceof Request ? input.url : input).href.replace(
      'https://api.github.com/repos/' + repo,
      '',
    );
    paths.push(path);
    if (!path) return Promise.resolve(Response.json({ full_name: repo, default_branch: 'release/current' }));
    if (path === '/commits/release%2Fcurrent') return Promise.resolve(Response.json({ sha }));
    if (path === '/git/trees/' + sha + '?recursive=1') return Promise.resolve(Response.json({ truncated, tree }));
    const index = tree.findIndex((file) => path === '/git/blobs/' + file.sha);
    if (index < 0) return Promise.resolve(new Response(null, { status: 404 }));
    return Promise.resolve(
      Response.json({ encoding: 'base64', content: Buffer.from(entries[index]!.body).toString('base64') }),
    );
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
    gitReader,
  } as unknown as Parameters<typeof registerGithubOnboarding>[1]);
  try {
    const response = await app.inject({
      url: '/internal/connect/v1/github',
      method: 'POST',
      headers: { 'x-fasrun-internal-token': 'internal' },
      payload: { orgId: 'org', actorId: 'user', action: 'snapshot', id: 'github', repo, changeDir: 'SF-1' },
    });
    expect(gitReader).not.toHaveBeenCalled();
    return { response, paths, tree };
  } finally {
    await app.close();
  }
}

it('pins change snapshots to the default branch commit and downloads only selected blobs', async () => {
  const specFiles = {
    'fasrun/config.yaml': 'version: 1',
    'fasrun/specs/a/b/spec.md': '# 主干',
    'fasrun/changes/SF-1/tasks.md': '- [ ] T001 测试',
    'fasrun/changes/SF-1/specs/a/spec.md': '# 增量',
  };
  const selected = Object.entries(specFiles).map(([path, body]) => ({ path, body }));
  const { response, paths, tree } = await snapshotChange([
    ...selected,
    ...[
      'Fasfile',
      'fasrun/specs/a/other.md',
      'fasrun/changes/SF-10/tasks.md',
      'fasrun/changes/archive/SF-1/tasks.md',
      'src/test.ts',
    ].map((path) => ({ path, body: 'ignored' })),
  ]);
  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({
    repo: 'acme/app',
    branch: 'release/current',
    sha: 'a'.repeat(40),
    fasfile: '',
    specFiles,
  });
  expect(paths.slice(3)).toEqual(tree.slice(0, selected.length).map(({ sha }) => '/git/blobs/' + sha));
});

it.each([
  { path: 'fasrun/changes/SF-1/../secret', body: '' },
  { path: 'fasrun/changes/SF-1/tasks.md', body: 'target', mode: '120000' },
  { path: 'fasrun/changes/SF-1/tasks.md', body: 'bad\0bytes' },
  { path: 'fasrun/config.yaml', body: '\uFFFD' },
  { path: 'fasrun/specs/a/spec.md', body: 'x', size: 1048577 },
])('rejects unsafe change snapshot inputs ($path)', async (entry) => {
  const { response, paths } = await snapshotChange([entry]);
  expect(response.statusCode).toBe(422);
  if (entry.mode || entry.size || !entry.body) expect(paths).toHaveLength(3);
});

it('checks the aggregate change size before fetching any blobs', async () => {
  const entries = Array.from({ length: 8 }, (_, i) => ({
    path: 'fasrun/changes/SF-1/' + i,
    body: '',
    size: 1024 * 1024,
  }));
  const { response, paths } = await snapshotChange(entries);
  expect(response.statusCode).toBe(422);
  expect(paths).toHaveLength(3);
});

it('rejects an incomplete change tree before reading blobs', async () => {
  const { response, paths } = await snapshotChange([{ path: 'fasrun/config.yaml', body: 'test' }], true);
  expect(response.statusCode).toBe(422);
  expect(paths).toHaveLength(3);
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
    .mockRejectedValueOnce(Error('LibreSSL SSL_connect: SSL_ERROR_SYSCALL in connection to github.com:443'))
    .mockRejectedValueOnce(Error('curl 56 Recv failure'))
    .mockRejectedValueOnce(Error('Failed to connect to github.com port 443: early EOF'))
    .mockResolvedValue('ok');
  const pending = runGitNetwork(command, run);
  await vi.advanceTimersByTimeAsync(399);
  expect(run).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1200);
  expect(run).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  await vi.advanceTimersByTimeAsync(2499);
  expect(run).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(1);
  await expect(pending).resolves.toBe('ok');
  expect(run).toHaveBeenCalledTimes(4);
});

it.each([
  'RPC failed; HTTP 403 curl 22',
  'RPC failed; HTTP code = 401',
  'RPC failed; invalid refspec',
  'RPC failed; Invalid username or token',
  'SSL_connect: certificate verify failed',
  'RPC failed: permission denied',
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

it.each([
  'RPC failed; HTTP 503 curl 22',
  'SSL_ERROR_SYSCALL',
  'OpenSSL SSL_read',
  'SSL_connect',
  'gnutls_handshake() failed',
  'early EOF',
  'unexpected EOF',
  'RPC failed',
  'TLS handshake failed',
])('recovers from transient git error %s', async (reason) => {
  vi.useFakeTimers();
  const run = vi.fn().mockRejectedValueOnce(Error(reason)).mockResolvedValue('ok');
  const result = runGitNetwork('fetch', run);
  await vi.advanceTimersByTimeAsync(400);
  await expect(result).resolves.toBe('ok');
  expect(run).toHaveBeenCalledTimes(2);
});
