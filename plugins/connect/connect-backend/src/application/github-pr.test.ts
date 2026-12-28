import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import Fastify from 'fastify';
import { it, expect, vi } from 'vitest';
import { githubApi, registerGithubOnboarding } from './github-onboarding.js';
import { githubPr } from './github-pr.js';
import { readGitRemote, changeTree, readBaseBundle, pushDelivery } from './git-remote.js';

it('publishes only a verified attempt, updates an open PR and never posts an approval', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'publish-test-'));
  try {
    const git = (...args: string[]) =>
      execFileSync(
        'git',
        [
          '-c',
          'core.hooksPath=/dev/null',
          '-c',
          'commit.gpgsign=false',
          '-c',
          'user.email=test@example.test',
          '-c',
          'user.name=Test',
          ...args,
        ],
        {
          cwd,
          encoding: 'utf8',
          env: { PATH: process.env.PATH, HOME: cwd, GIT_CONFIG_NOSYSTEM: '1', GIT_ALLOW_PROTOCOL: 'file' },
        },
      ).trim();
    git('init', '-qb', 'main');
    git('commit', '-qm', 'base', '--allow-empty');
    const baseCommitSha = git('rev-parse', 'HEAD');
    git('clone', '-q', '--bare', '.', 'local.git');
    const local = pathToFileURL(join(cwd, 'local.git')).href;
    writeFileSync(join(cwd, 'a.txt'), 'content');
    git('add', 'a.txt');
    git('commit', '-qm', 'update');
    const commitSha = git('rev-parse', 'HEAD');
    git('bundle', 'create', '--version=2', 'delivery.bundle', baseCommitSha + '..HEAD');
    const baseline = await readBaseBundle(local, '', 'main');
    expect(baseline).toMatchObject({ ref: 'refs/heads/main', headSha: baseCommitSha });
    await expect(readBaseBundle(local, '', 'main', commitSha, true)).rejects.toThrow();
    const op = {
      action: 'publishPr' as const,
      id: 'local',
      repo: 'example/local',
      headBranch: 'fasrun/WRK-123',
      baseBranch: 'main',
      baseCommitSha,
      commitSha,
      changedFiles: ['a.txt'],
      bundleBase64: readFileSync(join(cwd, 'delivery.bundle')).toString('base64'),
      title: 'WRK-123',
      body: 'EXE-123-1',
      aiReviewComment: 'AI review',
      idempotencyKey: 'WRK-123:1',
    };
    for (const invalid of [
      { headBranch: 'fasrun/WRK-123-spec-other' },
      { headBranch: 'fasrun/WRK-123-spec', baseBranch: 'fasrun/WRK-123-spec' },
      { headBranch: 'main' },
      { headBranch: 'fasrun/WRK-123/x' },
      { commitSha: 'a'.repeat(40) },
      { baseCommitSha: '1'.repeat(40) },
      { changedFiles: ['b.txt'] },
    ]) {
      await expect(pushDelivery(local, '', { ...op, ...invalid })).rejects.toThrow();
    }
    await pushDelivery(local, '', { ...op, headBranch: op.headBranch + '-spec' });
    expect(git('--git-dir=local.git', 'rev-parse', op.headBranch + '-spec')).toBe(commitSha);
    const pr = {
      number: 215,
      id: 105,
      user: { login: 'author' },
      head: { ref: op.headBranch, repo: { full_name: op.repo }, sha: commitSha },
      base: { ref: 'main' },
      title: op.title,
      state: 'open',
      merged: false,
      updated_at: new Date().toISOString(),
    };
    const calls: string[] = [],
      comments: { body: string }[] = [];
    const api: Parameters<typeof githubPr>[0] = async <T>(
      path: string,
      _token: string,
      method = 'GET',
      data?: { body?: string },
    ) => {
      await Promise.resolve();
      if (method !== 'GET') calls.push(method + ' ' + path);
      if (path.includes('/pulls?')) return (calls.length ? [pr] : []) as T;
      if (path.includes('/comments')) {
        if (data?.body) comments.push({ body: data.body });
        return comments as T;
      }
      if (path.includes('/reviews?'))
        return ['author', 'independent', 'bot', 'outdated'].map((login) => ({
          user: { login, id: login === 'independent' ? 918 : 919, type: login === 'bot' ? 'Bot' : 'User' },
          commit_id: login === 'outdated' ? baseCommitSha : commitSha,
          state: 'APPROVED',
        })) as T;
      if (path.includes('/check-runs?'))
        return { total_count: 1, check_runs: [{ name: 'unit', status: 'completed', conclusion: 'success' }] } as T;
      if (path.includes('/statuses?')) return [{ context: 'lint', state: 'success' }] as T;
      if (data) expect(data.body).toContain('EXE-123-1');
      return pr as T;
    };
    for (let i = 0; i < 2; i++)
      expect(await githubPr(api, '', op, 'main', local)).toMatchObject({
        prNumber: 215,
        reviewDecision: null,
        mergeStateStatus: null,
        reviewers: [
          { login: 'independent', state: 'APPROVED' },
          { login: 'outdated', state: 'STALE' },
        ],
        checks: [
          { name: 'unit', status: 'passed' },
          { name: 'lint', status: 'passed' },
        ],
      });
    expect(calls).toEqual([
      'POST /repos/example/local/pulls',
      'POST /repos/example/local/issues/215/comments',
      'PATCH /repos/example/local/pulls/215',
    ]);
    expect(comments).toHaveLength(1);
    await expect(githubPr(api, '', { ...op, repairPrNumber: 100 }, 'main', local)).rejects.toThrow();
    await expect(
      githubPr(api, '', { ...op, repairPrNumber: 215, commitSha: 'a'.repeat(40) }, 'main', local),
    ).rejects.toThrow();
    expect(calls).toHaveLength(3);

    expect(git('--git-dir=local.git', 'rev-parse', 'main')).toBe(baseCommitSha);
    expect(git('--git-dir=local.git', 'rev-parse', op.headBranch)).toBe(commitSha);
    const merge = {
      action: 'mergePr' as const,
      repo: op.repo,
      prNumber: 215,
      expectedHeadSha: commitSha,
      mergeMethod: 'squash' as const,
      id: op.id,
      idempotencyKey: 'merge.215',
    };
    await expect(githubPr(api, '', { ...merge, expectedHeadSha: 'b'.repeat(40) }, 'main', local)).rejects.toThrow(
      '提交已变化',
    );
    await expect(
      githubPr(api, '', { ...merge, externalApproval: { githubId: '919', requiredChecks: ['unit'] } }, 'main', local),
    ).rejects.toThrow('合并冲突');
    await expect(
      githubPr(
        api,
        '',
        { ...merge, externalApproval: { githubId: '918', requiredChecks: ['missing'] } },
        'main',
        local,
      ),
    ).rejects.toThrow('合并冲突');
    expect(
      await githubPr(
        api,
        '',
        { ...merge, externalApproval: { githubId: '918', requiredChecks: ['unit'] } },
        'main',
        local,
      ),
    ).toMatchObject({ merged: true });
    expect(git('--git-dir=local.git', 'rev-parse', 'main')).toBe(commitSha);
    git('--git-dir=local.git', 'symbolic-ref', 'HEAD', 'refs/heads/' + op.headBranch);
    await expect(pushDelivery(local, '', op)).rejects.toThrow();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}, 30_000);

it.each([200, 405, 409, 'queue', 'already', 'denied', 'stale'])(
  'guards GitHub PUT merge against stale heads and handles merge response %s',
  async (status) => {
    const repo = 'example/local',
      sha = 'a'.repeat(40);
    let merged = false;
    let graphql = 0;
    const puts: unknown[] = [];
    const api = githubApi(async (url, init) => {
      const req = new Request(url, init);
      const path = req.url;
      if (init?.method === 'PUT') {
        puts.push([path, await req.json()]);
        merged = status === 200;
        return typeof status === 'string'
          ? Response.json({ message: 'Requires a Merge Queue' }, { status: 405 })
          : Response.json({ merged }, { status });
      }
      if (path.endsWith('/graphql')) {
        expect(req.method).toBe('POST');
        const body = (await req.json()) as { query: string };
        if (body.query.startsWith('query')) {
          expect(body.query).toContain('reviewDecision mergeStateStatus');
          if (body.query.includes('mergeQueueEntry')) graphql++;
          return Response.json({
            data: { node: { reviewDecision: 'APPROVED', mergeStateStatus: 'CLEAN', mergeQueueEntry: null } },
          });
        }
        graphql++;
        expect(body).toEqual({
          query: expect.stringContaining('enqueuePullRequest(') as unknown,
          variables: { pullRequestId: 'PR_215', expectedHeadOid: sha },
        });
        if (status === 'already' || status === 'denied')
          return Response.json({
            errors: [
              { message: status === 'already' ? 'Pull request is already in the merge queue' : 'Permission denied' },
            ],
          });
        return Response.json({
          data: { enqueuePullRequest: { mergeQueueEntry: { id: 'entry', state: 'QUEUED', position: 3 } } },
        });
      }
      if (path.endsWith('/pulls/215'))
        return Response.json({
          number: 215,
          node_id: 'PR_215',
          id: 100,
          user: { login: 'writer' },
          head: {
            ref: 'fasrun/WRK-1',
            repo: { full_name: repo },
            sha: graphql && status === 'stale' ? 'c'.repeat(40) : sha,
          },
          base: { ref: 'main' },
          title: 'feature',
          state: merged ? 'closed' : 'open',
          merged,
          updated_at: new Date().toISOString(),
        });
      return Response.json(path.includes('check-runs') ? { total_count: 0, check_runs: [] } : []);
    });
    const op = {
      action: 'mergePr' as const,
      id: 'test',
      repo,
      prNumber: 215,
      expectedHeadSha: sha,
      mergeMethod: 'squash' as const,
      commitTitle: 'change',
      idempotencyKey: 'merge.215',
    };
    await expect(githubPr(api, '', { ...op, expectedHeadSha: 'b'.repeat(40) }, 'main')).rejects.toThrow('提交已变化');
    expect(puts).toHaveLength(0);
    const result = githubPr(api, '', op, 'main');
    if (status === 200) await expect(result).resolves.toMatchObject({ merged: true, commitSha: sha });
    else if (status === 'queue' || status === 'already') {
      await expect(result).resolves.toMatchObject({
        merged: false,
        mergeQueued: true,
        mergeQueuePosition: status === 'queue' ? 3 : null,
      });
      await expect(
        githubPr(api, '', { action: 'syncPr', id: op.id, repo, prNumber: 215, checkQueue: true }, 'main'),
      ).resolves.toMatchObject({ mergeQueued: false, reviewDecision: 'APPROVED', mergeStateStatus: 'CLEAN' });
    } else
      await expect(result).rejects.toThrow(
        status === 405 ? '合并冲突' : status === 'denied' ? 'Permission denied' : '提交已变化',
      );
    expect(graphql).toBe(typeof status === 'number' ? 0 : status === 'stale' || status === 'denied' ? 1 : 2);
    expect(puts).toEqual([
      [
        'https://api.github.com/repos/example/local/pulls/215/merge',
        { sha, merge_method: 'squash', commit_title: 'change' },
      ],
    ]);
  },
);

it.each([
  { action: 'mergePr', expectedHeadSha: 'a'.repeat(40), prNumber: 1 },
  {
    action: 'publishPr',
    headBranch: 'fasrun/WRK-123',
    baseBranch: 'main',
    commitSha: 'a'.repeat(40),
    baseCommitSha: 'b'.repeat(40),
    bundleBase64: 'YQ==',
    title: 'change',
    body: '',
  },
  { action: 'completed', issue: 1, workId: 'wrk_test' },
])('rejects $action for read-only GitHub before accessing credentials', async (op) => {
  const server = Fastify();
  const resolveDecryptedSecret = vi.fn(),
    fetchFn = vi.fn();
  const repo = 'example/local';
  registerGithubOnboarding(server, {
    gateway: {
      getIntegration: vi.fn().mockResolvedValue({
        provider: 'github',
        scope: [repo],
        healthStatus: 'healthy',
        config: { policies: { readOnly: true } },
      }),
      resolveDecryptedSecret,
    },
    internalToken: 'test',
    fetchFn,
  } as unknown as Parameters<typeof registerGithubOnboarding>[1]);
  try {
    const response = await server.inject({
      method: 'POST',
      url: '/internal/connect/v1/github',
      headers: { 'x-fasrun-internal-token': 'test' },
      payload: { orgId: 'org', actorId: 'member', id: 'github', repo, idempotencyKey: 'readonly.test', ...op },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({
      code: 'connect.read_only',
      detail: '当前仓库连接器为只读模式，禁止写回或合并 PR',
    });
    expect(resolveDecryptedSecret).not.toHaveBeenCalled();
    expect(fetchFn).not.toHaveBeenCalled();
  } finally {
    await server.close();
  }
});

it('archives exactly the verified main tree and rejects stale or unfinished tasks', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'archive-test-'));
  const dir = 'SF-41-delivery',
    root = 'fasrun/changes/' + dir + '/';
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      ['-c', 'user.email=test@example.test', '-c', 'user.name=Test', '-c', 'core.hooksPath=/dev/null', ...args],
      { cwd, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: cwd, GIT_CONFIG_NOSYSTEM: '1' } },
    ).trim();
  try {
    git('init', '-qb', 'main');
    mkdirSync(join(cwd, root, 'specs/search'), { recursive: true });
    writeFileSync(
      join(cwd, root, 'specs/search/spec.md'),
      '## ADDED Requirements\n### Requirement: R-search-001 搜索\n系统必须支持搜索。\n#### Scenario: R-search-001.S1 查询\n- GIVEN 文档\n- WHEN 搜索\n- THEN 返回结果\n',
    );
    writeFileSync(join(cwd, root, 'design.md'), '# 设计\n');
    const local = pathToFileURL(cwd).href;
    const options = { date: '2026-12-28', baseCommitSha: '' };
    mkdirSync(join(cwd, 'fasrun/changes/archive/old'), { recursive: true });
    writeFileSync(join(cwd, 'fasrun/changes/archive/old/tasks.md'), 'old');
    writeFileSync(join(cwd, root, 'meta.yaml'), 'title: 搜索');
    for (const flag of [' ', 'x']) {
      writeFileSync(join(cwd, root, 'tasks.md'), '- [' + flag + '] T001 搜索 — 对应 R-search-001\n');
      git('add', 'fasrun');
      git('commit', '-qm', 'task');
      if (flag === 'x') await expect(changeTree(local, '', 'main', dir, options)).rejects.toThrow('base changed');
      options.baseCommitSha = git('rev-parse', 'HEAD');
      if (flag === ' ') await expect(changeTree(local, '', 'main', dir, options)).rejects.toThrow('not ready');
    }
    const snapshot = await readGitRemote(local, '', true);
    expect(Object.keys(snapshot.specFiles).sort()).toEqual([root + 'meta.yaml', root + 'tasks.md']);
    const result = await changeTree(local, '', 'main', dir, options);
    // Even with a shallow fetch, the bundle must require exactly the verified mainline tip.
    const header = Buffer.from(result.delivery!.bundleBase64, 'base64')
      .toString('latin1')
      .split('\n\n')[0]!
      .split('\n');
    expect(header).toEqual([
      '# v2 git bundle',
      expect.stringMatching('^-' + options.baseCommitSha + ' '),
      result.delivery!.commitSha + ' HEAD',
    ]);
    expect(result.snapshot.specFiles[root + 'design.md']).toBe('# 设计\n');
    await pushDelivery(local, '', {
      ...result.delivery!,
      baseBranch: 'main',
      baseCommitSha: options.baseCommitSha,
      headBranch: 'fasrun/WRK-41-archive',
    });
    expect(git('show', 'fasrun/WRK-41-archive:fasrun/changes/archive/2026-12-28-' + dir + '/tasks.md')).toContain(
      '[x]',
    );
    expect(git('show', 'fasrun/WRK-41-archive:fasrun/specs/search/spec.md')).toContain('R-search-001');
    expect(git('rev-parse', 'main')).toBe(options.baseCommitSha);
    git('commit', '--allow-empty', '-qm', 'new main');
    options.baseCommitSha = git('rev-parse', 'HEAD');
    const retry = await changeTree(local, '', 'main', dir, options);
    await pushDelivery(local, '', {
      ...retry.delivery!,
      baseBranch: 'main',
      baseCommitSha: options.baseCommitSha,
      headBranch: 'fasrun/WRK-41-archive',
    });
    expect(git('rev-parse', 'fasrun/WRK-41-archive^')).toBe(options.baseCommitSha);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}, 30_000);
