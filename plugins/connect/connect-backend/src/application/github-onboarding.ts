import { GithubUnavailable, retryRead, unavailableProblem } from './github-transport.js';
import {
  userCommands,
  approvalCredential,
  authRequired,
  githubAuthRequired,
  githubUser,
  type GithubOAuthConfig,
} from './github-user.js';
import { approvalTarget, GithubMergeError, githubPr, prCommands } from './github-pr.js';
import { registrationOptions, registrationConfig, rotationSchema } from '@fasrun/plugin-connect-common';
import { matchesIntegrationScope } from '@fasrun/plugin-connect-common';
import { repositoryScope } from './repository-scope.js';
import { snapshotTraces, testBlobs } from './snapshot-traces.js';
import { changeDirectorySchema, changeFilePath, currentSpecPath } from '@fasrun/plugin-spec-common';
import type { MainlineCheck, TestTraceEntry } from '@fasrun/plugin-spec-common';
// The public contract cannot select a base URL, submit arbitrary config, or read decrypted secrets.
import {
  changeTree,
  readBaseBundle,
  gitEndpoint,
  gitRegistration,
  gitRepo,
  readGitRemote,
  type GitReader,
} from './git-remote.js';
import { createHash, sign } from 'node:crypto';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { ConnectProviderAdapter } from '@fasrun/plugin-connect-node';
import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { ConnectGatewayService, ConnectStoreClient } from './connect-gateway-service.js';
import { CONNECT_INTERNAL_TOKEN_HEADER, verifyInternalToken } from './internal-auth.js';

export const githubRepo = z
  .string()
  .trim()
  .max(140)
  .regex(/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?\/(?!\.{1,2}$)[\w.-]{1,100}$/i)
  .transform((s) => s.toLowerCase());
const credential = z.string().trim().min(1).max(16384);
const githubScope = repositoryScope(githubRepo);
const registration = z
  .object({
    ...registrationOptions,
    name: z.string().trim().min(1).max(120).optional(),
    repo: githubScope.optional(),
    scope: githubScope.optional(),
    webhookSecret: credential.optional(),
    token: credential.optional(),
    privateKey: credential.optional(),
    appId: z.coerce.string().regex(/^\d+$/).optional(),
    installationId: z.coerce.string().regex(/^\d+$/).optional(),
  })
  .strict()
  .refine((v) => !!v.scope !== !!v.repo)
  .transform(({ repo, scope, ...rest }) => ({ ...rest, scope: (scope ?? repo)! }))
  .refine((d) =>
    d.token ? !d.privateKey && !d.appId && !d.installationId : !!(d.privateKey && d.appId && d.installationId),
  );
const changeName = changeDirectorySchema;
const command = z.discriminatedUnion('action', [
  ...userCommands,
  approvalTarget.extend({ repo: githubRepo, ...approvalCredential.shape }),
  z.object({
    action: z.literal('baseBundle'),
    id: z.string().min(1),
    repo: githubRepo,
    branch: z.string().min(1).max(255),
    expected: z
      .string()
      .regex(/^[a-f0-9]{40}$/)
      .optional(),
    exact: z.boolean().optional(),
  }),
  ...prCommands(githubRepo),
  z.object({ action: z.literal('registerGit'), payload: gitRegistration }),
  z.object({ action: z.literal('register'), payload: registration }),
  z.object({
    action: z.literal('verify'),
    id: z.string(),
    replacement: rotationSchema.optional(),
    candidate: z.array(z.string()).optional(),
  }),
  z.object({
    action: z.literal('completed'),
    id: z.string(),
    repo: githubRepo,
    issue: z.number().int().positive(),
    workId: z.string().regex(/^[\w-]+$/),
  }),
  z.object({
    action: z.literal('verifyMember'),
    id: z.string(),
    repo: githubRepo,
    login: z.string().regex(/^[a-z0-9-]{1,39}$/i),
    code: z.string().regex(/^fasrun-[0-9a-f-]{36}$/),
  }),
  z.object({
    action: z.literal('archiveSpecPr'),
    id: z.string().min(1),
    repo: githubRepo,
    changeDir: changeName,
    date: z.string().date(),
    workKey: z
      .string()
      .regex(/^WRK-\d+$/)
      .optional(),
    baseBranch: z.string().min(1),
    baseCommitSha: z.string().regex(/^[0-9a-f]{40}$/),
  }),
  z.object({
    action: z.literal('snapshot'),
    changeDir: changeName.optional(),
    trunk: z
      .object({
        sha: z.string().regex(/^[a-f0-9]{40}$/i),
        excluded: z.array(z.string()),
        catalogManifestPath: z
          .string()
          .max(256)
          .regex(/^(?:[\w.-]+\/)*[\w.-]+\.ya?ml$/)
          .optional(),
      })
      .optional(),
    id: z.string(),
    repo: z.union([githubRepo, gitRepo]),
  }),
  z.object({
    action: z.literal('issues'),
    id: z.string(),
    repo: githubRepo,
    labels: z.array(z.string().min(1).max(50)).max(20).optional(),
  }),
]);
type Command = z.infer<typeof command>;
export interface GithubSnapshot {
  repo: string;
  branch: string;
  sha: string;
  fasfile: string;
  trunkFiles?: Record<string, string>;
  excludedCount?: number;
  specFiles: Record<string, string>;
  mainline?: MainlineCheck;
  testTraces?: TestTraceEntry[] | undefined;
}
const endpoint = '/internal/connect/v1/github';
const readOnlyMessage = '当前仓库连接器为只读模式，禁止写回或合并 PR';
function invalid(message: string): never {
  throw new FasrunError(ErrorCodes.VALIDATION_FAILED, message);
}
export function githubClient(url?: string, internalToken?: string) {
  return async function execute<T>(
    orgId: string,
    actorId: string,
    operation: Command,
    signal?: AbortSignal,
  ): Promise<T> {
    if (!url || !internalToken) throw new FasrunError(ErrorCodes.CONFIG_INVALID, '请先配置接入网关。');
    const response = await fetch(new URL(endpoint, url), {
      method: 'POST',
      redirect: 'error',
      headers: { [CONNECT_INTERNAL_TOKEN_HEADER]: internalToken, 'content-type': 'application/json' },
      body: JSON.stringify({ orgId, actorId, ...command.parse(operation) }),
      // A shallow fetch can use four 60s attempts. Probes keep their own shorter lease-bound deadline.
      signal:
        signal ??
        AbortSignal.timeout(
          operation.action === 'archiveSpecPr' ||
            operation.action === 'publishPr' ||
            operation.action === 'baseBundle' ||
            (operation.action === 'snapshot' && (operation.changeDir || operation.trunk))
            ? 600000
            : 120000,
        ),
    }).catch(() => {
      throw new GithubUnavailable('Connect transport failure');
    });
    if (!response.ok) {
      if (response.status === 412) throw githubAuthRequired();
      const problem = z
        .object({ code: z.string(), detail: z.string().max(200) })
        .safeParse(await response.json().catch(() => null));
      if (
        (operation.action === 'verify' && [502, 503, 504].includes(response.status)) ||
        (response.status === 503 && problem.success && problem.data.code === unavailableProblem.code)
      )
        throw new GithubUnavailable('GitHub gateway unavailable');
      if (response.status === 403 && problem.success && problem.data.code === 'connect.read_only')
        throw new FasrunError(ErrorCodes.FORBIDDEN, readOnlyMessage);
      if (operation.action === 'mergePr')
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          problem.success && problem.data.code === 'connect.merge_conflict'
            ? problem.data.detail
            : '无法确认 GitHub 合并结果，请同步后重试。',
        );
      invalid('GitHub 请求失败，请检查网络、仓库权限和连接器凭据。');
    }
    const result = (await response.json().catch((error: unknown) => {
      if (error instanceof SyntaxError) throw error;
      throw new GithubUnavailable('Connect transport failure');
    })) as T;
    if (
      operation.action === 'verify' &&
      !z.object({ id: z.literal(operation.id), healthStatus: z.literal('healthy') }).safeParse(result).success
    )
      invalid('验证结果无效');
    return result;
  };
}
function appJwt(id: string, key: string) {
  const encode = (obj: object) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const jwt = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({ iat: now - 60, exp: now + 540, iss: id });
  return jwt + '.' + sign('RSA-SHA256', Buffer.from(jwt), key).toString('base64url');
}

class GithubHttpError extends Error {
  constructor(readonly status: number) {
    super('GitHub 请求失败');
  }
}

function transportError(error: unknown) {
  const message = error instanceof Error ? error.name + ' ' + error.message : '';
  if (/AbortError|TimeoutError|ETIMEDOUT/i.test(message)) return new GithubUnavailable('GitHub request timeout');
  if (/ECONNRESET|EOF|terminated/i.test(message)) return new GithubUnavailable('GitHub connection interrupted');
  return new GithubUnavailable('GitHub fetch failed');
}

// Scheduled sync uses GitHub REST and never forwards a private key as a bearer token.
export function githubIssueReconciler(
  adapter: ConnectProviderAdapter,
): NonNullable<ConnectProviderAdapter['fetchReconciliationItems']> {
  return async ({ repo, config, credential: secret, sinceIso }) => {
    const api = githubApi();
    let token = credential.parse(secret);
    if (config.credentialType === 'app' || token.includes('PRIVATE KEY')) {
      const installationId = z.string().regex(/^\d+$/).parse(config.installationId);
      token = credential.parse(
        (
          await api<{ token: string }>(
            '/app/installations/' + installationId + '/access_tokens',
            appJwt(String(config.appId), secret!),
            'POST',
          )
        ).token,
      );
    }
    const items = [];
    for (let page = 1; ; page++) {
      const params = new URLSearchParams({
        state: 'open',
        since: sinceIso,
        per_page: '100',
        page: String(page),
        sort: 'updated',
        direction: 'asc',
      });
      const issues = await api<Record<string, unknown>[]>(
        '/repos/' + githubRepo.parse(repo) + '/issues?' + params.toString(),
        token,
      );
      for (const issue of issues) {
        if (issue.pull_request || issue.state !== 'open') continue;
        const number = z.number().int().positive().parse(issue.number);
        const updatedAt = z.string().parse(issue.updated_at);
        const normalized = adapter.normalizeWebhook!(
          'issues',
          { action: 'opened', repository: { full_name: repo }, issue },
          config,
        );
        items.push({ ...normalized, deliveryId: 'reconcile:' + repo + '#' + number + ':' + updatedAt, updatedAt });
      }
      if (issues.length < 100) return items;
    }
  };
}
export function githubApi(fetchFn: typeof fetch = fetch) {
  return async function api<T>(
    path: string,
    token: string,
    method = 'GET',
    comment?: { body?: string; key: string; fields?: Record<string, unknown> },
  ): Promise<T> {
    const body =
      path === '/graphql'
        ? { query: comment?.fields?.['query'], variables: comment?.fields?.['variables'] }
        : { ...comment?.fields, body: comment?.body };
    const query = comment?.fields?.['query'];
    const read =
      method === 'GET' ||
      (method === 'POST' &&
        path === '/graphql' &&
        typeof query === 'string' &&
        /^\s*query\b/.test(query) &&
        !/\bmutation\b/.test(query));
    const { res, text } = await retryRead(read ? [300, 900, 2000] : [], async () => {
      let res: Response;
      try {
        res = await fetchFn('https://api.github.com' + path, {
          method,
          ...(comment ? { body: JSON.stringify(body) } : {}),
          redirect: 'error',
          signal: AbortSignal.timeout(15000),
          headers: {
            accept: 'application/vnd.github+json',
            ...(comment ? { 'content-type': 'application/json', 'Idempotency-Key': comment.key } : {}),
            ...(token ? { authorization: 'Bearer ' + token } : {}),
            'user-agent': 'Fasrun-Connect',
          },
        });
      } catch (error) {
        throw transportError(error);
      }
      if (res.status >= 500) {
        await res.body?.cancel().catch(() => undefined);
        throw new GithubUnavailable(`GitHub HTTP ${res.status}`, [502, 503, 504].includes(res.status));
      }
      try {
        return { res, text: await res.text() };
      } catch (error) {
        // A broken error body cannot make a rejected 4xx eligible for replay.
        if (!res.ok) throw new GithubHttpError(res.status);
        throw transportError(error);
      }
    });
    if (method === 'PUT' && !res.ok) throw new GithubMergeError(res.status, text);
    if (!res.ok && path !== '/graphql') throw new GithubHttpError(res.status);
    if (text.length > 16000000) invalid('GitHub 请求失败');
    const result = JSON.parse(text) as T;
    if (path === '/graphql') {
      const errors = (result as { errors?: { message: string }[] }).errors;
      if (errors?.length) throw new GithubMergeError(res.status, errors.map((e) => e.message).join(', '), true);
      if (!res.ok) invalid('GitHub GraphQL 请求失败');
    }
    return result;
  };
}
type TreeEntry = { mode?: string; type: string; path: string; sha: string; size: number };

// Match changeTree's input set and limits without fetching the repository's Git objects.
async function changeFiles(
  tree: TreeEntry[],
  dir: string,
  read: (sha: string) => Promise<{ content: string; encoding: string }>,
) {
  const source = 'fasrun/changes/' + dir + '/';
  const selected = new Map<string, TreeEntry>();
  let bytes = 0;
  let listingBytes = 0;
  for (const file of tree) {
    const { path, mode, type, sha, size } = file;
    if (type === 'tree') continue;
    if (path !== 'fasrun/config.yaml' && !path.startsWith(source) && !path.startsWith('fasrun/specs/')) continue;
    if (
      type !== 'blob' ||
      (mode !== '100644' && mode !== '100755') ||
      /[\\\uFFFD]|\p{Cc}/u.test(path) ||
      path.split('/').some((part) => !part || part === '.' || part === '..')
    )
      invalid('规格目录无效');
    // Same 1 MiB listing limit as git ls-tree -rz. Check the entire selection before downloading.
    listingBytes += Buffer.byteLength(mode + ' blob ' + sha + '\t' + path + '\0');
    if (listingBytes > 1024 * 1024) invalid('规格目录过大');
    if (path.startsWith('fasrun/specs/') && !path.endsWith('/spec.md')) continue;
    if (
      !/^[a-f0-9]{40}$/i.test(sha) ||
      !Number.isSafeInteger(size) ||
      size < 0 ||
      size > 1024 * 1024 ||
      (bytes += size) > 8000000 ||
      selected.has(path)
    )
      invalid('规格文件无效');
    selected.set(path, file);
  }
  const files: Record<string, string> = {};
  for (const [path, { sha, size }] of selected) {
    const blob = await read(sha);
    if (blob.encoding !== 'base64' || typeof blob.content !== 'string') invalid('规格文件编码无效');
    const data = Buffer.from(blob.content, 'base64');
    const content = data.toString('utf8');
    if (data.length !== size || content.includes('\uFFFD') || content.includes('\0')) invalid('规格文件内容无效');
    files[path] = content;
  }
  return files;
}

export function registerGithubOnboarding(
  server: FastifyInstance,
  options: {
    oauth?: GithubOAuthConfig;
    logger?: Pick<FastifyBaseLogger, 'warn'>;
    gateway: ConnectGatewayService;
    store: ConnectStoreClient;
    internalToken: string;
    adapter: ConnectProviderAdapter;
    fetchFn?: typeof fetch;
    gitHosts?: string;
    gitReader?: GitReader;
    localPublishRepo?: string;
  },
) {
  const { gateway, store, internalToken, adapter } = options;
  const config = {
    fasrunAuth: {
      permission: 'public',
      risk: { readOnly: false, destructive: false, idempotent: false },
      summary: 'Authenticated GitHub gateway',
    },
  } as const;
  const api = githubApi(options.fetchFn);
  // Actions read access is optional. Only consider a push to this exact default branch and commit.
  async function mainlineCheck(
    base: string,
    branch: string,
    sha: string,
    token: string,
  ): Promise<MainlineCheck | undefined> {
    const query = new URLSearchParams({ branch, head_sha: sha, event: 'push', per_page: '100' });
    const path = base + '/actions/runs?' + query.toString();
    const data = await api<unknown>(path, token);
    const parsed = z
      .object({
        workflow_runs: z.array(
          z.object({
            name: z.string().nullable(),
            head_branch: z.string().nullable(),
            head_sha: z.string(),
            event: z.string(),
            id: z.number().int().positive(),
            updated_at: z.string().datetime(),
            status: z.string(),
            conclusion: z.string().nullable(),
          }),
        ),
      })
      .safeParse(data);
    if (!parsed.success) return;
    const run = parsed.data.workflow_runs
      .filter(
        (r) =>
          r.head_branch === branch &&
          r.head_sha === sha &&
          r.event === 'push' &&
          /^(ci|tests?|unit tests?)$/i.test(r.name ?? ''),
      )
      .sort((a, b) => b.id - a.id)[0];
    if (!run) return;
    const status = run.status !== 'completed' ? 'running' : run.conclusion;
    if (status !== 'success' && status !== 'failure' && status !== 'running') return;
    return { status, runAt: run.updated_at, revision: sha, runId: run.id };
  }
  server.post(endpoint, { config, bodyLimit: 12 * 1024 * 1024 }, async (request, reply) => {
    verifyInternalToken(internalToken, request.headers[CONNECT_INTERNAL_TOKEN_HEADER] as string);
    let action = 'invalid',
      logRepo: string | undefined;
    try {
      const { orgId, actorId } = z.object({ orgId: z.string(), actorId: z.string() }).parse(request.body);
      const op = command.parse(request.body);
      action = op.action;
      if (op.action === 'oauthStatus') return { enabled: !!options.oauth };
      if (op.action === 'oauthStart' || op.action === 'oauthRefresh' || op.action === 'oauthExchange') {
        if (!options.oauth) throw githubAuthRequired();
        return await githubUser(options.oauth, { orgId, memberId: actorId }, options.fetchFn).oauth(op);
      }
      if ('repo' in op) logRepo = op.repo;
      const integration = 'id' in op ? await gateway.getIntegration(orgId, op.id) : undefined;
      const replacement = op.action === 'verify' ? op.replacement : undefined;
      const candidate = op.action === 'verify' ? op.candidate : undefined;
      if (op.action === 'registerGit' || (integration && integration.provider !== 'github')) {
        if (
          op.action === 'archiveSpecPr' ||
          op.action === 'publishPr' ||
          op.action === 'syncPr' ||
          op.action === 'approvePr' ||
          op.action === 'mergePr' ||
          op.action === 'baseBundle' ||
          op.action === 'completed' ||
          op.action === 'verifyMember' ||
          op.action === 'register' ||
          op.action === 'issues' ||
          (integration?.disabledAt && !candidate)
        )
          invalid('无效接入');
        const provider = op.action === 'registerGit' ? op.payload.provider : integration?.provider;
        if (provider !== 'gitlab' && provider !== 'gitee' && provider !== 'custom') invalid('无效平台');
        const scope = op.action === 'registerGit' ? op.payload.scope : (candidate ?? integration!.scope);
        const sample =
          op.action === 'registerGit'
            ? op.payload.sampleRepo
            : candidate && JSON.stringify(candidate) !== JSON.stringify(integration!.scope)
              ? undefined
              : integration!.config.sampleRepo;
        const repo = op.action === 'snapshot' ? op.repo : scope[0]!;
        if (op.action === 'snapshot' && !matchesIntegrationScope(scope, repo)) invalid('仓库超出授权范围');
        const endpointFor = (key: string) => gitEndpoint(provider, key, options.gitHosts ?? '');
        let secret =
          op.action === 'registerGit'
            ? Buffer.from(op.payload.username + ':' + op.payload.token).toString('base64')
            : await gateway.resolveDecryptedSecret(orgId, op.id, 'access_token');
        if (!secret) invalid('无效凭据');
        if (replacement) {
          const old = Buffer.from(secret, 'base64').toString();
          if (replacement.secretKind !== 'access_token' || !old.includes(':') || /\s/.test(replacement.secret))
            invalid('无效凭据');
          secret = Buffer.from(old.slice(0, old.indexOf(':') + 1) + replacement.secret).toString('base64');
        }
        const read = options.gitReader ?? readGitRemote;
        if (op.action === 'snapshot') return { ...(await read(endpointFor(repo), secret, true, op.trunk)), repo };
        for (const key of scope) {
          if (key.endsWith('/*')) endpointFor(key.slice(0, -1) + 'sample');
          else await read(endpointFor(key), secret, false);
        }
        if (typeof sample === 'string') {
          if (!matchesIntegrationScope(scope, sample)) invalid('校验仓库超出授权范围');
          await read(endpointFor(sample), secret, false);
        }
        const verified = typeof sample === 'string' || scope.some((key) => !key.endsWith('/*'));
        if (!verified && (op.action !== 'registerGit' || op.payload.testOnly)) invalid('请提供校验仓库');
        if (op.action === 'registerGit') {
          if (op.payload.testOnly) return { verified: true };
          const label = { gitlab: 'GitLab', gitee: 'Gitee', custom: 'Git' }[provider];
          const item = await gateway.registerIntegration({
            orgId,
            actorId,
            verified,
            payload: {
              provider,
              scope,
              name: op.payload.name ?? label + ' · ' + repo.slice(0, 110),
              config: {
                ...registrationConfig(op.payload),
                credentialType: 'https',
                ...(sample ? { sampleRepo: sample } : {}),
              },
              secrets: {
                access_token: secret,
                ...(provider === 'gitlab' && op.payload.webhookSecret
                  ? { webhook_secret: op.payload.webhookSecret }
                  : {}),
              },
            },
          });
          return { id: item.id, repo, healthStatus: item.healthStatus, secretConfigured: item.secretConfigured };
        }
        return { id: op.id, repo, healthStatus: 'healthy' };
      }
      if (
        op.action !== 'register' &&
        (!integration || (integration.disabledAt && !candidate) || integration.provider !== 'github')
      )
        invalid('无效接入');
      const scope = op.action === 'register' ? op.payload.scope : (candidate ?? integration!.scope);
      const repo = op.action === 'register' || op.action === 'verify' ? scope[0]! : githubRepo.parse(op.repo);
      logRepo = repo;
      if (
        (op.action === 'archiveSpecPr' ||
          op.action === 'publishPr' ||
          op.action === 'syncPr' ||
          op.action === 'approvePr' ||
          op.action === 'mergePr' ||
          op.action === 'baseBundle' ||
          op.action === 'issues' ||
          op.action === 'snapshot' ||
          op.action === 'completed' ||
          op.action === 'verifyMember') &&
        !matchesIntegrationScope(scope, repo)
      )
        invalid('仓库超出授权范围');
      const available = integration?.healthStatus === 'healthy' || integration?.healthStatus === 'degraded';
      const readOnly = Boolean((integration?.config.policies as { readOnly?: boolean } | undefined)?.readOnly);
      if (
        readOnly &&
        (op.action === 'archiveSpecPr' ||
          op.action === 'publishPr' ||
          op.action === 'approvePr' ||
          op.action === 'mergePr' ||
          op.action === 'completed')
      )
        return reply.code(403).send({ code: 'connect.read_only', detail: readOnlyMessage });
      if (op.action === 'approvePr') {
        if (!available || !options.oauth) throw githubAuthRequired();
        return await githubUser(options.oauth, { orgId, memberId: actorId }, options.fetchFn).approve(op);
      }
      let token =
        op.action === 'register'
          ? op.payload.token
          : await gateway.resolveDecryptedSecret(orgId, op.id, 'access_token');
      const isApp = !token;
      if (replacement && replacement.secretKind !== (isApp ? 'private_key' : 'access_token')) invalid('无效凭据类型');
      if (replacement && token) token = replacement.secret;
      if (!token) {
        const credentials = op.action === 'register' ? op.payload : integration!.config;
        const key =
          op.action === 'register'
            ? op.payload.privateKey
            : await gateway.resolveDecryptedSecret(orgId, op.id, 'private_key');
        const installationId = z.string().regex(/^\d+$/).parse(credentials.installationId);
        const jwt = appJwt(String(credentials.appId), replacement?.secret ?? key!);
        token = credential.parse(
          (await api<{ token: string }>('/app/installations/' + installationId + '/access_tokens', jwt, 'POST')).token,
        );
      }
      async function metadataFor(key: string) {
        const data = await api<{ default_branch: string; full_name: string }>(
          '/repos/' + githubRepo.parse(key),
          token!,
        );
        if (data.full_name.toLowerCase() !== key || !data.default_branch) invalid('仓库已移动');
        return data;
      }
      if (op.action === 'register' || op.action === 'verify') {
        for (const key of scope) {
          if (!key.endsWith('/*')) {
            await metadataFor(key);
            continue;
          }
          const owner = githubRepo.parse(key.slice(0, -1) + 'sample').split('/')[0]!;
          if (isApp) {
            await api('/installation/repositories', token);
          } else {
            await api('/user', token);
            const account = await api<{ login: string }>('/orgs/' + owner, token).catch((error: unknown) => {
              if (!(error instanceof GithubHttpError) || error.status !== 404) throw error;
              return api<{ login: string }>('/users/' + owner, token);
            });
            if (account.login.toLowerCase() !== owner) invalid('命名空间不匹配');
          }
        }
      }
      if (op.action === 'register') {
        if (op.payload.testOnly) return { verified: true };
        const { appId, installationId, webhookSecret, privateKey } = op.payload;
        const item = await gateway.registerIntegration({
          orgId,
          actorId,
          verified: true,
          payload: {
            provider: 'github',
            scope,
            name: op.payload.name ?? 'GitHub · ' + repo.slice(0, 110),
            config: {
              ...registrationConfig(op.payload),
              credentialType: op.payload.token ? 'pat' : 'app',
              ...(appId ? { appId, installationId } : {}),
            },
            secrets: {
              ...(privateKey ? { private_key: privateKey } : { access_token: token }),
              ...(webhookSecret ? { webhook_secret: webhookSecret } : {}),
            },
          },
        });
        return { id: item.id, repo, healthStatus: item.healthStatus, secretConfigured: item.secretConfigured };
      }
      if (op.action === 'verify') return { id: op.id, repo, healthStatus: 'healthy' };
      const base = '/repos/' + repo;
      const metadata = await metadataFor(repo);
      if (op.action === 'baseBundle') {
        if (!available || (options.fetchFn && !options.localPublishRepo)) invalid('接入不可用');
        return await readBaseBundle(
          options.localPublishRepo ?? 'https://github.com/' + repo + '.git',
          options.localPublishRepo ? '' : token,
          op.branch,
          op.expected,
          op.exact,
        );
      }
      if (op.action === 'snapshot' && op.changeDir && !available) invalid('接入不可用');
      if (op.action === 'archiveSpecPr' || (op.action === 'snapshot' && op.changeDir && options.localPublishRepo)) {
        if (!available || (options.fetchFn && !options.localPublishRepo)) invalid('接入不可用');
        const branch = metadata.default_branch;
        if (op.action === 'archiveSpecPr' && op.baseBranch !== branch) invalid('归档目标必须为主干');
        const result = await changeTree(
          options.localPublishRepo ?? 'https://github.com/' + repo + '.git',
          options.localPublishRepo ? '' : token,
          branch,
          op.changeDir!,
          op.action === 'archiveSpecPr' ? op : undefined,
        );
        if (op.action === 'snapshot') return { ...result.snapshot, repo };
        if (!result.delivery) invalid('归档提交生成失败');
        const digest = createHash('sha256').update(op.changeDir).digest('hex');
        const suffix =
          op.changeDir.includes('..') || op.changeDir.endsWith('.') || op.changeDir.endsWith('.lock')
            ? 'id-' + digest
            : op.changeDir;
        const pr = await githubPr(
          api,
          token,
          {
            action: 'publishPr',
            repo,
            id: op.id,
            headBranch: op.workKey ? 'fasrun/' + op.workKey + '-archive' : 'fasrun/archive-' + suffix,
            baseBranch: branch,
            baseCommitSha: op.baseCommitSha,
            ...result.delivery,
            title: '归档规格 ' + op.changeDir,
            body: '系统归档 ' + (op.workKey ? op.workKey + ' · ' : '') + op.changeDir,
            idempotencyKey: 'archive.' + (op.workKey ?? digest) + '.' + op.baseCommitSha,
          },
          branch,
          options.localPublishRepo,
        );
        if (pr.commitSha !== result.delivery.commitSha) invalid('归档提交与 PR 不一致');
        return pr;
      }
      if (op.action === 'publishPr' || op.action === 'syncPr' || op.action === 'mergePr') {
        if (!available) invalid('接入不可用');
        if (op.action === 'publishPr' && options.fetchFn && !options.localPublishRepo)
          invalid('模拟接入只能推送本地测试仓库');
        return await githubPr(api, token, op, metadata.default_branch, options.localPublishRepo);
      }

      if (op.action === 'completed' || op.action === 'verifyMember') {
        if (!available || metadata.full_name.toLowerCase() !== repo.toLowerCase()) invalid('仓库验证失败');
        if (op.action === 'verifyMember') {
          const user = z
            .object({ id: z.number().int().positive(), login: z.string(), bio: z.string() })
            .parse(await api('/users/' + op.login, token));
          if (user.login.toLowerCase() !== op.login.toLowerCase() || !user.bio.includes(op.code)) invalid('未验证身份');
          return { id: user.id, login: user.login };
        }
        const path = base + '/issues/' + op.issue + '/comments';
        const key = 'fasrun-completed-' + op.workId;
        const marker = '<!-- ' + key + ' -->';
        for (let page = 1; ; page++) {
          const comments = await api<{ body: string }[]>(path + '?per_page=100&page=' + page, token);
          if (comments.some((c) => c.body.includes(marker))) return { posted: false };
          if (comments.length < 100) break;
        }
        await api(path, token, 'POST', { body: 'Fasrun 工作 ' + op.workId + ' 已完成。\n' + marker, key });
        return { posted: true };
      }
      if (op.action === 'snapshot') {
        if (op.trunk && !op.changeDir) {
          const full = await (options.gitReader ?? readGitRemote)(
            'https://github.com/' + repo + '.git',
            Buffer.from('x-access-token:' + token).toString('base64'),
            true,
            op.trunk,
          );
          return { ...full, repo };
        }
        const branch = metadata.default_branch;
        const commit = await api<{ sha: string }>(base + '/commits/' + encodeURIComponent(branch), token);
        const sha = z
          .string()
          .regex(/^[a-f0-9]{40}$/i)
          .parse(commit.sha);
        const mainline = op.changeDir ? undefined : mainlineCheck(base, branch, sha, token).catch(() => undefined);
        const tree = await api<{
          truncated: boolean;
          tree: TreeEntry[];
        }>(base + '/git/trees/' + sha + '?recursive=1', token);
        if (tree.truncated) invalid('目录树不完整');
        if (op.changeDir) {
          const specFiles = await changeFiles(tree.tree, op.changeDir, (hash) =>
            api(base + '/git/blobs/' + hash, token),
          );
          return { repo, branch, sha, fasfile: '', specFiles };
        }
        const blobs = tree.tree.filter((f) => f.type === 'blob' && f.mode !== '120000');
        // Avoid hundreds of per-file REST requests on a bounded repository. Never mix revisions.
        if (testBlobs(blobs).length > 48 && blobs.reduce((n, f) => n + f.size, 0) <= 64000000) {
          const basic = Buffer.from('x-access-token:' + token).toString('base64');
          const full = await (options.gitReader ?? readGitRemote)(
            'https://github.com/' + repo + '.git',
            basic,
            true,
          ).catch(() => undefined);
          if (full?.sha === sha && full.branch === branch && full.testTraces) {
            return { ...full, repo, mainline: await mainline };
          }
        }
        const snapshot: GithubSnapshot = { repo, branch, sha, fasfile: '', specFiles: {} };
        let bytes = 0;
        for (const file of blobs) {
          if (file.path !== 'Fasfile' && !currentSpecPath.test(file.path) && !changeFilePath.test(file.path)) continue;
          if (file.size > 1000000 || !/^[a-f0-9]{40}$/i.test(file.sha)) invalid('文件无效');
          const blob = await api<{ content: string; encoding: string }>(base + '/git/blobs/' + file.sha, token);
          if (blob.encoding !== 'base64' || (bytes += blob.content.length) > 12000000) invalid('文件过大');
          const content = Buffer.from(blob.content, 'base64').toString('utf8');
          if (file.path === 'Fasfile') snapshot.fasfile = content;
          else snapshot.specFiles[file.path] = content;
        }
        if (!snapshot.fasfile && tree.tree.some((f) => f.path === 'Fasfile')) invalid('Fasfile 无效');
        snapshot.testTraces = await snapshotTraces(blobs, async (hash) => {
          if (!/^[a-f0-9]{40}$/i.test(hash)) invalid('测试文件无效');
          const blob = await api<{ content: string; encoding: string }>(base + '/git/blobs/' + hash, token);
          if (blob.encoding !== 'base64' || blob.content.length > 1500000) invalid('测试文件无效');
          return Buffer.from(blob.content, 'base64').toString('utf8');
        });
        return { ...snapshot, mainline: await mainline };
      }
      const stats = { accepted: 0, duplicates: 0, pending: 0 };
      for (let page = 1; ; page++) {
        const params = new URLSearchParams({ state: 'open', per_page: '100', page: String(page) });
        if (op.labels?.length) params.set('labels', op.labels.join(','));
        const issues = await api<Record<string, unknown>[]>(base + '/issues?' + params.toString(), token);
        for (const issue of issues) {
          if (issue.pull_request || issue.state !== 'open') continue;
          const number = z.number().int().positive().parse(issue.number);
          const normalized = adapter.normalizeWebhook!(
            'issues',
            {
              action: 'opened',
              repository: { full_name: repo },
              issue,
            },
            integration?.config,
          );
          const result = await store.submitInbox({
            orgId,
            integrationId: op.id,
            provider: 'github',
            deliveryId: `github:issue:${repo}#${number}`,
            ...normalized,
            payloadSummary: { ...normalized.payloadSummary, manualPull: true },
          });
          if (result.intake === 'accepted') stats.accepted++;
          else if (result.intake === 'pending') stats.pending++;
          else stats.duplicates++;
        }
        if (issues.length < 100) break;
      }
      return stats.pending
        ? {
            ...stats,
            reason: '提交者尚未关联 GitHub 账号或缺少工作受理权限。请完成关联或联系团队负责人后重新同步。',
            profileUrl: '/settings',
          }
        : stats;
    } catch (error) {
      // Only emit allowlisted diagnostics. Never log upstream text, raw errors, request bodies or headers.
      const parsed = githubRepo.safeParse(logRepo);
      const repo = parsed.success && !/(?:github_pat_|gh[pousr]_|sk-)/i.test(parsed.data) ? parsed.data : '[redacted]';
      const message =
        error instanceof GithubUnavailable
          ? error.diagnostic
          : error instanceof GithubMergeError || error instanceof GithubHttpError
            ? 'GitHub HTTP ' + (error.status ?? 'merge conflict')
            : error instanceof z.ZodError
              ? 'Invalid GitHub request or response'
              : 'GitHub operation failed';
      const reqId = 'reqId' in request && typeof request.reqId === 'string' ? request.reqId : request.id;
      (options.logger ?? request.log).warn({ reqId, action, repo, message }, 'GitHub gateway request failed');
      if (error instanceof FasrunError && error.details.problemCode === authRequired.code)
        return reply.code(412).send(authRequired);
      if (error instanceof GithubUnavailable) return reply.code(503).send(unavailableProblem);
      if (error instanceof GithubMergeError)
        return reply.code(409).send({ code: 'connect.merge_conflict', detail: error.message });
      return reply.code(422).send({ code: 'connect.github_failed' });
    }
  });
  void server.register((app) => {
    app.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_r, body, done) => done(null, body));
    app.post('/webhooks/github', { config }, async (request) => {
      const { orgId, integrationId } = request.query as { orgId: string; integrationId: string };
      if (!orgId || !integrationId) invalid('缺少组织和接入标识');
      const header = (key: string) => (typeof request.headers[key] === 'string' ? request.headers[key] : undefined);
      return gateway.receiveGitHubWebhook({
        orgId,
        integrationId,
        rawBody: request.body as Buffer,
        signatureHeader: header('x-hub-signature-256'),
        deliveryId: header('x-github-delivery'),
        eventType: header('x-github-event'),
      });
    });
    return Promise.resolve();
  });
}
export const githubRegistration = registration;
