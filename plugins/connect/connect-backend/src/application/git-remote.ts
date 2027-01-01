import {
  changeFilePath,
  currentSpecPath,
  specTaskRows,
  archiveSpecs,
  matchesFasfilePathPattern,
} from '@fasrun/plugin-spec-common';
import { snapshotTraces } from './snapshot-traces.js';
import { registrationOptions } from '@fasrun/plugin-connect-common';
import { repositoryScope } from './repository-scope.js';
// Shared read-only Git smart HTTPS transport. No checkout, hooks, credential helpers or user Git config.
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile, readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { ConnectProviderAdapter } from '@fasrun/plugin-connect-node';
import { z } from 'zod';
import { runGitNetwork, gitProxyEnv } from './git-network.js';
import { GithubUnavailable } from './github-transport.js';
import type { GithubSnapshot } from './github-onboarding.js';

// Git stderr can echo proxy credentials. Only the classified error may cross the process boundary.
function safeGitError(error: unknown, message: string) {
  return error instanceof GithubUnavailable ? error : new Error(message);
}

export const gitPlatforms = ['gitlab', 'gitee', 'custom'] as const;
type Platform = (typeof gitPlatforms)[number];
const hostPattern = /^(?:[a-z0-9][a-z0-9-]*\.)+[a-z0-9][a-z0-9-]*(?::\d{1,5})?$/;
export const gitRepo = z
  .string()
  .trim()
  .max(256)
  .refine((key) => {
    const [host, ...parts] = key.split('/');
    return (
      !!host &&
      hostPattern.test(host) &&
      parts.length >= 2 &&
      parts.every((p) => /^[a-zA-Z0-9_][\w.-]*$/.test(p) && !p.endsWith('.git'))
    );
  });
const gitScope = repositoryScope(gitRepo);
export const gitRegistration = z
  .object({
    provider: z.enum(gitPlatforms),
    ...registrationOptions,
    name: z.string().trim().min(1).max(120).optional(),
    repo: gitScope.optional(),
    scope: gitScope.optional(),
    webhookSecret: z.string().min(16).max(256).optional(),
    sampleRepo: gitRepo.optional(),
    username: z
      .string()
      .trim()
      .min(1)
      .max(128)
      .regex(/^[^\s:]+$/),
    token: z.string().min(1).max(4096).regex(/^\S+$/),
  })
  .strict()
  .refine((v) => !!v.scope !== !!v.repo)
  .transform(({ repo, scope, ...rest }) => ({ ...rest, scope: (scope ?? repo)! }));

export function gitAdapter(provider: Platform): ConnectProviderAdapter {
  return {
    provider,
    validateConfig({ scope, providedSecretKinds, config }) {
      if (provider === 'custom' && config.provider === 'alert') {
        return typeof config.teamId === 'string' &&
          !!config.teamId &&
          typeof config.repo === 'string' &&
          /^[\w.-]+\/[\w.-]+$/.test(config.repo) &&
          scope.length === 1 &&
          scope[0] === config.repo &&
          providedSecretKinds.length === 1 &&
          providedSecretKinds[0] === 'webhook_secret'
          ? { valid: true }
          : { valid: false, errors: ['告警接入需要团队、唯一仓库及 Webhook 签名密钥'] };
      }
      return gitScope.safeParse(scope).success &&
        providedSecretKinds.includes('access_token') &&
        (providedSecretKinds.length === 1 ||
          (provider === 'gitlab' && providedSecretKinds.length === 2 && providedSecretKinds.includes('webhook_secret')))
        ? { valid: true }
        : { valid: false, errors: ['Invalid Git credentials or scope'] };
    },
    initialHealthStatus: () => 'healthy',
  };
}

// Additional hosts come from gateway configuration only, never from a client-supplied base URL.
export function gitEndpoint(provider: Platform, repo: string, allowedHosts: string) {
  const host = gitRepo.parse(repo).split('/')[0]!;
  const allow = allowedHosts.split(',').map((s) => s.trim().toLowerCase());
  const permitted =
    provider === 'gitee'
      ? host === 'gitee.com'
      : host === 'gitlab.com'
        ? provider === 'gitlab'
        : !['github.com', 'gitee.com'].includes(host) && allow.includes(host);
  if (!permitted) throw new Error('Unapproved Git host');
  return 'https://' + repo + '.git';
}

export type GitReader = (
  remote: string,
  basic: string,
  snapshot: boolean,
  trunk?: { sha: string; excluded: string[]; catalogManifestPath?: string | undefined },
) => Promise<GithubSnapshot>;
const execute = promisify(execFile);
export const readGitRemote: GitReader = async (remote, basic, snapshot, trunk) => {
  const cwd = await mkdtemp(join(tmpdir(), 'fasrun-git-'));
  const deadline = Date.now() + 90000;
  async function git(args: string[], authenticated = false) {
    const network = authenticated && remote.startsWith('https://');
    const run = () => {
      const timeout = Math.min(network ? 60000 : 30000, deadline - Date.now());
      if (timeout <= 0) throw new GithubUnavailable('Git timeout', false);
      return execute(
        'git',
        ['-c', 'http.followRedirects=false', '-c', 'core.hooksPath=/dev/null', '-c', 'credential.helper=', ...args],
        {
          cwd,
          timeout,
          killSignal: 'SIGKILL',
          maxBuffer: 8000000,
          encoding: 'utf8',
          env: {
            PATH: process.env.PATH,
            HOME: cwd,
            LANG: 'C',
            GIT_TERMINAL_PROMPT: '0',
            GIT_CONFIG_NOSYSTEM: '1',
            GIT_CONFIG_GLOBAL: '/dev/null',
            GIT_ALLOW_PROTOCOL: new URL(remote).protocol.slice(0, -1),
            ...(network ? gitProxyEnv(process.env) : {}),
            ...(authenticated
              ? {
                  GIT_CONFIG_COUNT: '1',
                  GIT_CONFIG_KEY_0: 'http.extraHeader',
                  GIT_CONFIG_VALUE_0: 'Authorization: Basic ' + basic,
                }
              : {}),
          },
        },
      );
    };
    const { stdout } = await (network ? runGitNetwork(args[0]!, run) : run());
    return stdout;
  }
  try {
    const head = await git(['ls-remote', '--symref', '--', remote, 'HEAD'], true);
    const branch = /^ref: refs\/heads\/([^\s]+)\s+HEAD$/m.exec(head)?.[1];
    const sha = /^([a-f0-9]{40})\s+HEAD$/m.exec(head)?.[1];
    if (!branch || !sha) throw new Error('Missing default branch');
    const result: GithubSnapshot = {
      repo: remote.slice(remote.indexOf('://') + 3, -4),
      branch,
      sha,
      fasfile: '',
      specFiles: {},
    };
    if (!snapshot) return result;
    if (trunk && sha !== trunk.sha) throw Error('Default branch changed');
    await git(['init', '--bare', '--quiet', '--template=', '.']);
    await git(['fetch', '--quiet', '--no-tags', '--depth=1', '--no-recurse-submodules', '--', remote, 'HEAD'], true);
    if ((await git(['rev-parse', 'FETCH_HEAD'])).trim() !== sha) throw new Error('Default branch changed during sync');
    const entries = await git(['ls-tree', '-rlz', sha]);
    const files: { path: string; sha: string; size: number }[] = [];
    let total = 0;
    for (const line of entries.split('\0')) {
      const match = /^100(?:644|755) blob ([a-f0-9]{40}) +(\d+)\t(.+)$/.exec(line);
      if (!match) continue;
      const path = match[3]!;
      const size = Number(match[2]);
      if (trunk) {
        if (
          trunk.excluded.some((pattern) => matchesFasfilePathPattern(path, pattern)) ||
          path.includes('\\') ||
          path.split('/').includes('..')
        ) {
          result.excludedCount = (result.excludedCount ?? 0) + 1;
          continue;
        }
        if (
          path !== trunk.catalogManifestPath &&
          !/\.(?:[cm]?[jt]sx?|java|rs|py|go)$|(?:^|\/)(?:package\.json|Makefile|Cargo\.toml|go\.mod|pyproject\.toml|pom\.xml)$|^\.github\/workflows\/.*\.ya?ml$/i.test(
            path,
          )
        )
          continue;
        if (size > 1000000 || (total += size) > 32000000 || files.length >= 10000)
          throw Error('Trunk snapshot too large');
      }
      files.push({ path, sha: match[1]!, size });
      if (trunk) continue;
      if (path !== 'Fasfile' && !currentSpecPath.test(path) && !changeFilePath.test(path)) continue;
      if (size > 1000000 || (total += size) > 9000000) throw new Error('Repository content too large');
      const content = await git(['cat-file', 'blob', match[1]!]);
      if (path === 'Fasfile') result.fasfile = content;
      else result.specFiles[path] = content;
    }
    if (trunk) {
      result.trunkFiles = {};
      for (let i = 0; i < files.length; i += 6) {
        const group = files.slice(i, i + 6);
        const contents = await Promise.all(group.map((f) => git(['cat-file', 'blob', f.sha])));
        group.forEach(({ path }, j) => {
          result.trunkFiles![path] = contents[j]!;
        });
      }
      return result;
    }
    result.testTraces = await snapshotTraces(files, (hash) => git(['cat-file', 'blob', hash]));
    if (!result.fasfile && files.some((f) => f.path === 'Fasfile')) throw new Error('Empty Fasfile');
    return result;
  } catch (error) {
    throw safeGitError(remote.startsWith('https://github.com/') ? error : undefined, 'Git read failed');
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
};

export function isArchiveBranch(branch: string) {
  return branch.endsWith('-archive') || branch.startsWith('fasrun/archive-');
}
export const deliveryBranch = z
  .string()
  .max(175)
  .regex(/^fasrun\/(?:WRK-\d+(?:-spec|-attempt-\d+|-t\d+|-archive)?|archive-\w[\w.-]{0,159})$/)
  .refine((v) => !v.includes('..') && !v.endsWith('.') && !v.endsWith('.lock'));
export const bundleLimit = 8 * 1024 * 1024;
function deliveryGit(cwd: string, local: boolean, token: string, stamp?: string) {
  return async function git(args: string[], network = false) {
    const external = network && !local;
    const run = () =>
      execute(
        'git',
        [
          '-c',
          'core.hooksPath=/dev/null',
          '-c',
          'credential.helper=',
          '-c',
          'http.followRedirects=false',
          '-c',
          'fetch.fsckObjects=true',
          ...args,
        ],
        {
          cwd,
          timeout: external ? 60000 : 30000,
          killSignal: 'SIGKILL',
          maxBuffer: 1024 * 1024,
          env: {
            PATH: process.env.PATH,
            HOME: cwd,
            LANG: 'C',
            GIT_CONFIG_NOSYSTEM: '1',
            GIT_CONFIG_GLOBAL: '/dev/null',
            GIT_TERMINAL_PROMPT: '0',
            GIT_ALLOW_PROTOCOL: local ? 'file' : 'https',
            GIT_NO_REPLACE_OBJECTS: '1',
            ...(stamp ? { GIT_AUTHOR_DATE: stamp, GIT_COMMITTER_DATE: stamp } : {}),
            ...(external
              ? {
                  ...gitProxyEnv(process.env),
                  GIT_CONFIG_COUNT: '1',
                  GIT_CONFIG_KEY_0: 'http.extraHeader',
                  GIT_CONFIG_VALUE_0:
                    'Authorization: Basic ' + Buffer.from('x-access-token:' + token).toString('base64'),
                }
              : {}),
          },
        },
      );
    const { stdout } = await (external ? runGitNetwork(args[0]!, run) : run());
    return args.includes('-z') || (args[0] === 'cat-file' && args[1] === 'blob') ? stdout : stdout.trim();
  };
}

// A single advertised ref, without remotes, config, hooks or credential helpers.
export async function readBaseBundle(remote: string, token: string, branch: string, expected?: string, exact = false) {
  const local = remote.startsWith('file:///') && !token;
  if (!local && !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\.git$/.test(remote)) throw Error('Invalid remote');
  if (!branch.split('/').every((part) => /^[\w][\w.-]*$/.test(part)) || (expected && !/^[a-f0-9]{40}$/.test(expected)))
    throw Error('Invalid base');
  const cwd = await mkdtemp(join(tmpdir(), 'fasrun-base-'));
  const git = deliveryGit(cwd, local, token);
  const ref = 'refs/heads/' + branch;
  try {
    await git(['init', '--bare', '--quiet', '--template=', '.']);
    await git(['check-ref-format', ref]);
    await git(['fetch', '--no-tags', '--no-recurse-submodules', '--', remote, ref], true);
    const tip = await git(['rev-parse', 'FETCH_HEAD']);
    if (expected && tip !== expected) {
      if (exact) throw Error('PR head changed');
      // An independent review can still target an older mainline snapshot.
      await git(['merge-base', '--is-ancestor', expected, tip]);
    }
    const headSha = expected ?? tip;
    await git(['update-ref', ref, headSha]);
    const path = join(cwd, 'base.bundle');
    await git(['bundle', 'create', '--version=2', path, ref]);
    if ((await stat(path)).size > 64 * 1024 * 1024) throw Error('Base bundle too large');
    return { ref, headSha, data: (await readFile(path)).toString('base64') };
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
export async function pushDelivery(
  remote: string,
  token: string,
  input: {
    baseBranch: string;
    headBranch: string;
    baseCommitSha: string;
    commitSha: string;
    bundleBase64: string;
    repairPrNumber?: number | undefined;
    changedFiles?: string[] | undefined;
  },
) {
  const { baseBranch, headBranch, baseCommitSha, commitSha, bundleBase64 } = input;
  const local = remote.startsWith('file:///') && !token;
  if (!local && !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\.git$/.test(remote)) throw Error('Invalid remote');
  deliveryBranch.parse(headBranch);
  if (
    headBranch === baseBranch ||
    ![commitSha, baseCommitSha].every((s) => /^[a-f0-9]{40}$/.test(s)) ||
    commitSha === baseCommitSha ||
    bundleBase64.length > 4 * Math.ceil(bundleLimit / 3)
  )
    throw Error('Invalid delivery');
  const bytes = Buffer.from(bundleBase64, 'base64');
  const sep = bytes.indexOf('\n\n');
  const lines = bytes.subarray(0, sep).toString().split('\n');
  if (
    bytes.length > bundleLimit ||
    bytes.toString('base64') !== bundleBase64 ||
    sep < 0 ||
    lines.length !== 3 ||
    lines[0] !== '# v2 git bundle' ||
    lines[1]?.split(' ')[0] !== '-' + baseCommitSha ||
    lines[2] !== commitSha + ' HEAD'
  )
    throw Error('Invalid bundle');
  const cwd = await mkdtemp(join(tmpdir(), 'fasrun-publish-'));
  const git = deliveryGit(cwd, local, token);
  try {
    await git(['init', '--bare', '--quiet', '--template=', '.']);
    await git(['check-ref-format', 'refs/heads/' + baseBranch]);
    const archiveRef = isArchiveBranch(headBranch) ? 'refs/heads/' + headBranch : undefined;
    const sym = await git(['ls-remote', '--symref', '--', remote, 'HEAD', ...(archiveRef ? [archiveRef] : [])], true);
    const oldArchive =
      archiveRef &&
      sym
        .split('\n')
        .find((line) => line.endsWith('\t' + archiveRef))
        ?.split('\t')[0];

    const defaultBranch = /^ref: refs\/heads\/(\S+)\s+HEAD/m.exec(sym)?.[1];
    if (!defaultBranch || headBranch === defaultBranch) throw Error();
    await git(
      [
        'fetch',
        // Archive bundles have exactly one parent, pinned to the current mainline tip.
        ...(archiveRef && !input.repairPrNumber ? ['--depth=1'] : []),
        '--no-tags',
        '--no-recurse-submodules',
        '--',
        remote,
        'refs/heads/' + (input.repairPrNumber ? headBranch : baseBranch),
      ],
      true,
    );
    if (
      (input.repairPrNumber || isArchiveBranch(headBranch)) &&
      (await git(['rev-parse', 'FETCH_HEAD'])) !== baseCommitSha
    )
      throw Error('PR head changed');
    await git(['merge-base', '--is-ancestor', baseCommitSha, 'FETCH_HEAD']);
    await writeFile(join(cwd, 'attempt.bundle'), bytes, { mode: 0o600, flag: 'wx' });
    await git(['bundle', 'verify', 'attempt.bundle']);
    await git(['bundle', 'unbundle', 'attempt.bundle']);
    if ((await git(['cat-file', '-t', commitSha])) !== 'commit') throw Error();
    await git(['merge-base', '--is-ancestor', baseCommitSha, commitSha]);
    if (await git(['rev-list', '--merges', baseCommitSha + '..' + commitSha])) throw Error();
    const names = await git(['diff', '--no-renames', '--name-only', '-z', baseCommitSha, commitSha]);
    if (
      !names ||
      (input.changedFiles && JSON.stringify(names.split('\0').filter(Boolean)) !== JSON.stringify(input.changedFiles))
    )
      throw Error('Unexpected changes');
    await git(['fsck', '--no-dangling', '--strict', commitSha]);

    await git(
      [
        'push',
        '--no-verify',
        ...(input.repairPrNumber ? ['--force-with-lease=refs/heads/' + headBranch + ':' + baseCommitSha] : []),
        ...(archiveRef && !input.repairPrNumber ? ['--force-with-lease=' + archiveRef + ':' + (oldArchive ?? '')] : []),
        '--no-follow-tags',
        '--recurse-submodules=no',
        '--',
        remote,
        commitSha + ':refs/heads/' + headBranch,
      ],
      true,
    );
  } catch (error) {
    throw safeGitError(error, 'Delivery push failed');
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

// The local test remote is a bare repository. Compare and swap the base so
// concurrent merges cannot overwrite one another, even on a divergent base.
export async function mergeLocalPull(remote: string, base: string, head: string, expected: string) {
  if (!remote.startsWith('file:///')) throw Error('Expected local test repository');
  const git = deliveryGit(fileURLToPath(remote), true, '');
  const target = 'refs/heads/' + base;
  const source = 'refs/heads/' + deliveryBranch.parse(head);
  await git(['check-ref-format', target]);
  const before = await git(['rev-parse', '--verify', target]);
  if ((await git(['rev-parse', '--verify', source])) !== expected) throw Error('PR head changed');
  const ancestor = await git(['merge-base', before, expected]);
  let next = expected;
  if (ancestor === expected) return;
  if (ancestor !== before) {
    const tree = await git(['merge-tree', '--write-tree', before, expected]);
    next = await git([
      '-c',
      'user.name=Fasrun',
      '-c',
      'user.email=fasrun@example.invalid',
      'commit-tree',
      tree,
      '-p',
      before,
      '-p',
      expected,
      '-m',
      'Merge ' + head,
    ]);
  }
  await git(['update-ref', target, next, before]);
}

// Only the server can compute the archive diff. The caller cannot supply arbitrary paths or file contents.
// A bare index also avoids checking out filters, links and executable files from the repository.
export async function changeTree(
  remote: string,
  token: string,
  branch: string,
  dir: string,
  archive?: { date: string; baseCommitSha: string },
) {
  const local = remote.startsWith('file:///') && !token;
  if (!local && !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\.git$/.test(remote)) throw Error('Invalid remote');
  if (!/^[\w][\w.-]*$/.test(dir) || dir === 'archive') throw Error('Invalid change');
  const cwd = await mkdtemp(join(tmpdir(), 'fasrun-change-'));
  const git = deliveryGit(cwd, local, token, archive && archive.date + 'T00:00:00Z');
  try {
    const ref = 'refs/heads/' + branch;
    await git(['init', '--bare', '--quiet', '--template=', '.']);
    await git(['check-ref-format', ref]);
    await git(['fetch', '--depth=1', '--no-tags', '--no-recurse-submodules', '--', remote, ref], true);
    const sha = await git(['rev-parse', 'FETCH_HEAD']);
    if (archive && archive.baseCommitSha !== sha) throw Error('Archive base changed');
    const source = 'fasrun/changes/' + dir + '/';
    const target = archive ? 'fasrun/changes/archive/' + archive.date + '-' + dir + '/' : undefined;
    const listing = await git([
      'ls-tree',
      '-rz',
      sha,
      '--',
      'fasrun/config.yaml',
      'fasrun/specs/',
      source,
      ...(target ? [target] : []),
    ]);
    const specFiles: Record<string, string> = {};
    const moves = [];
    let size = 0;
    for (const line of listing.split('\0').filter(Boolean)) {
      const match = /^(100644|100755) blob ([a-f0-9]{40})\t(fasrun\/.+)$/.exec(line);
      if (!match || match[3]!.includes('\uFFFD')) throw Error('Unsafe spec tree');
      const path = match[3]!;
      if (target && path.startsWith(target)) throw Error('Archive already exists');
      if (path !== 'fasrun/config.yaml' && !path.startsWith(source) && !path.endsWith('/spec.md')) continue;
      const body = await git(['cat-file', 'blob', match[2]!]);
      if ((size += Buffer.byteLength(body)) > 8000000 || body.includes('\uFFFD') || body.includes('\0'))
        throw Error('Invalid spec content');
      specFiles[path] = body;
      if (path.startsWith(source)) moves.push({ path, mode: match[1]!, hash: match[2]! });
    }
    const snapshot = { sha, branch, specFiles, fasfile: '' };
    if (!archive || !target) return { snapshot };
    const files = Object.fromEntries(Object.entries(specFiles).map(([k, v]) => [k.slice(7), v]));
    const result = archiveSpecs({ changeDir: dir, date: archive.date, files });
    const tasks = specTaskRows(files['changes/' + dir + '/tasks.md'] ?? '');
    if (
      !result.ok ||
      !tasks.length ||
      tasks.some((row) => !row.done) ||
      new Set(tasks.map((row) => row.taskId)).size !== tasks.length
    )
      throw Error('Change not ready');
    await git(['read-tree', sha]);
    for (const { path, mode, hash } of moves) {
      await git(['--work-tree=.', 'update-index', '--force-remove', '--', path]);
      await git([
        '--work-tree=.',
        'update-index',
        '--add',
        '--cacheinfo',
        mode,
        hash,
        target + path.slice(source.length),
      ]);
    }
    for (const [path, content] of Object.entries(result.updatedSpecs)) {
      if (!/^specs\/[\w.-]+\/spec\.md$/.test(path)) throw Error('Unexpected spec path');
      await writeFile(join(cwd, 'merged.md'), content);
      const blob = await git(['hash-object', '-w', '--no-filters', 'merged.md']);
      await git(['--work-tree=.', 'update-index', '--add', '--cacheinfo', '100644', blob, 'fasrun/' + path]);
    }
    const tree = await git(['write-tree']);
    const commitSha = await git([
      '-c',
      'user.name=Fasrun',
      '-c',
      'user.email=archive@fasrun.invalid',
      'commit-tree',
      tree,
      '-p',
      sha,
      '-m',
      'chore(spec): 归档 ' + dir + '\n\nSigned-off-by: Fasrun <archive@fasrun.invalid>',
    ]);
    await git(['update-ref', 'HEAD', commitSha]);
    await git(['bundle', 'create', '--version=2', 'archive.bundle', sha + '..HEAD']);
    const bundleBase64 = (await readFile(join(cwd, 'archive.bundle'))).toString('base64');
    return { snapshot, delivery: { commitSha, bundleBase64 } };
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
