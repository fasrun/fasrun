import { snapshotTraces } from './snapshot-traces.js';
import { registrationOptions } from '@fasrun/plugin-connect-common';
import { repositoryScope } from './repository-scope.js';
// Shared read-only Git smart HTTPS transport. No checkout, hooks, credential helpers or user Git config.
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { ConnectProviderAdapter } from '@fasrun/plugin-connect-node';
import { z } from 'zod';
import type { GithubSnapshot } from './github-onboarding.js';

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
    validateConfig({ scope, providedSecretKinds }) {
      return gitScope.safeParse(scope).success &&
        providedSecretKinds.length === 1 &&
        providedSecretKinds[0] === 'access_token'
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

export type GitReader = (remote: string, basic: string, snapshot: boolean) => Promise<GithubSnapshot>;
const execute = promisify(execFile);
export const readGitRemote: GitReader = async (remote, basic, snapshot) => {
  const cwd = await mkdtemp(join(tmpdir(), 'fasrun-git-'));
  const deadline = Date.now() + 90000;
  async function git(args: string[], authenticated = false) {
    const timeout = Math.min(30000, deadline - Date.now());
    if (timeout <= 0) throw new Error('Git timeout');
    const { stdout } = await execute(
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
      files.push({ path, sha: match[1]!, size });
      if (path !== 'Fasfile' && !/^fasrun\/specs\/(?:[\w.-]+\/)+spec\.md$/.test(path)) continue;
      if (size > 1000000 || (total += size) > 9000000) throw new Error('Repository content too large');
      const content = await git(['cat-file', 'blob', match[1]!]);
      if (path === 'Fasfile') result.fasfile = content;
      else result.specFiles[path] = content;
    }
    result.testTraces = await snapshotTraces(files, (hash) => git(['cat-file', 'blob', hash]));
    if (!result.fasfile) throw new Error('Missing Fasfile');
    return result;
  } catch {
    throw new Error('Git read failed');
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
};
