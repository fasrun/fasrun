// The public contract cannot select a base URL, submit arbitrary config, or read decrypted secrets.
import { sign } from 'node:crypto';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { ConnectProviderAdapter } from '@fasrun/plugin-connect-node';
import type { FastifyInstance } from 'fastify';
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
const registration = z
  .object({
    repo: githubRepo,
    webhookSecret: credential.optional(),
    token: credential.optional(),
    privateKey: credential.optional(),
    appId: z.coerce.string().regex(/^\d+$/).optional(),
    installationId: z.coerce.string().regex(/^\d+$/).optional(),
  })
  .strict()
  .refine((d) =>
    d.token ? !d.privateKey && !d.appId && !d.installationId : !!(d.privateKey && d.appId && d.installationId),
  );
const command = z.discriminatedUnion('action', [
  z.object({ action: z.literal('register'), payload: registration }),
  z.object({ action: z.literal('verify'), id: z.string() }),
  z.object({ action: z.literal('snapshot'), id: z.string(), repo: githubRepo }),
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
  specFiles: Record<string, string>;
}
const endpoint = '/internal/connect/v1/github';
function invalid(message: string): never {
  throw new FasrunError(ErrorCodes.VALIDATION_FAILED, message);
}
export function githubClient(url?: string, internalToken?: string) {
  return async function execute<T>(orgId: string, actorId: string, operation: Command): Promise<T> {
    if (!url || !internalToken) throw new FasrunError(ErrorCodes.CONFIG_INVALID, '请先配置接入网关。');
    const response = await fetch(new URL(endpoint, url), {
      method: 'POST',
      redirect: 'error',
      headers: { [CONNECT_INTERNAL_TOKEN_HEADER]: internalToken, 'content-type': 'application/json' },
      body: JSON.stringify({ orgId, actorId, ...command.parse(operation) }),
      signal: AbortSignal.timeout(120000),
    }).catch(() => invalid('接入网关不可用。'));
    const text = await response.text();
    if (!response.ok) invalid('GitHub 操作失败，请检查仓库名称、凭据、读取权限及网关状态。');
    return JSON.parse(text) as T;
  };
}
function appJwt(id: string, key: string) {
  const encode = (obj: object) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const jwt = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({ iat: now - 60, exp: now + 540, iss: id });
  return jwt + '.' + sign('RSA-SHA256', Buffer.from(jwt), key).toString('base64url');
}

export function registerGithubOnboarding(
  server: FastifyInstance,
  options: {
    gateway: ConnectGatewayService;
    store: ConnectStoreClient;
    internalToken: string;
    adapter: ConnectProviderAdapter;
    fetchFn?: typeof fetch;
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
  async function api<T>(path: string, token: string, method = 'GET'): Promise<T> {
    const res = await (options.fetchFn ?? fetch)('https://api.github.com' + path, {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: {
        accept: 'application/vnd.github+json',
        authorization: 'Bearer ' + token,
        'user-agent': 'Fasrun-Connect',
      },
    });
    const text = await res.text();
    if (!res.ok || text.length > 16000000) invalid('GitHub 请求失败');
    return JSON.parse(text) as T;
  }
  server.post(endpoint, { config }, async (request, reply) => {
    verifyInternalToken(internalToken, request.headers[CONNECT_INTERNAL_TOKEN_HEADER] as string);
    try {
      const { orgId, actorId } = z.object({ orgId: z.string(), actorId: z.string() }).parse(request.body);
      const op = command.parse(request.body);
      const integration = op.action === 'register' ? undefined : await gateway.getIntegration(orgId, op.id);
      if (op.action !== 'register' && (!integration || integration.disabledAt || integration.provider !== 'github'))
        invalid('无效接入');
      const repo = githubRepo.parse(
        op.action === 'register' ? op.payload.repo : op.action === 'verify' ? integration?.scope[0] : op.repo,
      );
      if (integration && !integration.scope.includes(repo)) invalid('仓库超出授权范围');
      let token =
        op.action === 'register'
          ? op.payload.token
          : await gateway.resolveDecryptedSecret(orgId, op.id, 'access_token');
      if (!token) {
        const credentials = op.action === 'register' ? op.payload : integration!.config;
        const key =
          op.action === 'register'
            ? op.payload.privateKey
            : await gateway.resolveDecryptedSecret(orgId, op.id, 'private_key');
        const installationId = z.string().regex(/^\d+$/).parse(credentials.installationId);
        const jwt = appJwt(String(credentials.appId), key!);
        token = credential.parse(
          (await api<{ token: string }>('/app/installations/' + installationId + '/access_tokens', jwt, 'POST')).token,
        );
      }
      const base = '/repos/' + repo;
      const metadata = await api<{ default_branch: string; full_name: string }>(base, token);
      if (metadata.full_name.toLowerCase() !== repo || !metadata.default_branch) invalid('仓库已移动');
      if (op.action === 'register') {
        const { appId, installationId, webhookSecret, privateKey } = op.payload;
        const item = await gateway.registerIntegration({
          orgId,
          actorId,
          payload: {
            provider: 'github',
            scope: [repo],
            name: 'GitHub · ' + repo,
            config: { credentialType: op.payload.token ? 'pat' : 'app', ...(appId ? { appId, installationId } : {}) },
            secrets: {
              ...(privateKey ? { private_key: privateKey } : { access_token: token }),
              ...(webhookSecret ? { webhook_secret: webhookSecret } : {}),
            },
          },
        });
        return { id: item.id, repo, healthStatus: item.healthStatus, secretConfigured: item.secretConfigured };
      }
      if (op.action === 'verify') return { id: op.id, repo, healthStatus: 'healthy' };
      if (op.action === 'snapshot') {
        const branch = metadata.default_branch;
        const commit = await api<{ sha: string }>(base + '/commits/' + encodeURIComponent(branch), token);
        const sha = z
          .string()
          .regex(/^[a-f0-9]{40}$/i)
          .parse(commit.sha);
        const tree = await api<{
          truncated: boolean;
          tree: { type: string; path: string; sha: string; size: number }[];
        }>(base + '/git/trees/' + sha + '?recursive=1', token);
        if (tree.truncated) invalid('目录树不完整');
        const snapshot: GithubSnapshot = { repo, branch, sha, fasfile: '', specFiles: {} };
        let bytes = 0;
        for (const file of tree.tree) {
          if (
            file.type !== 'blob' ||
            (file.path !== 'Fasfile' && !/^fasrun\/specs\/(?:[\w.-]+\/)+spec\.md$/.test(file.path))
          )
            continue;
          if (file.size > 1000000 || !/^[a-f0-9]{40}$/i.test(file.sha)) invalid('文件无效');
          const blob = await api<{ content: string; encoding: string }>(base + '/git/blobs/' + file.sha, token);
          if (blob.encoding !== 'base64' || (bytes += blob.content.length) > 12000000) invalid('文件过大');
          const content = Buffer.from(blob.content, 'base64').toString('utf8');
          if (file.path === 'Fasfile') snapshot.fasfile = content;
          else snapshot.specFiles[file.path] = content;
        }
        if (!snapshot.fasfile) invalid('缺少 Fasfile');
        return snapshot;
      }
      const stats = { accepted: 0, duplicates: 0, pending: 0 };
      for (let page = 1; ; page++) {
        const params = new URLSearchParams({ state: 'open', per_page: '100', page: String(page) });
        if (op.labels?.length) params.set('labels', op.labels.join(','));
        const issues = await api<Record<string, unknown>[]>(base + '/issues?' + params.toString(), token);
        for (const issue of issues) {
          if (issue.pull_request || issue.state !== 'open') continue;
          const number = z.number().int().positive().parse(issue.number);
          const normalized = adapter.normalizeWebhook!('issues', {
            action: 'opened',
            repository: { full_name: repo },
            issue,
          });
          const result = await store.submitInbox({
            orgId,
            integrationId: op.id,
            provider: 'github',
            deliveryId: `github:issue:${repo}#${number}`,
            ...normalized,
          });
          if (result.intake === 'accepted') stats.accepted++;
          else if (result.intake === 'pending') stats.pending++;
          else stats.duplicates++;
        }
        if (issues.length < 100) break;
      }
      return stats;
    } catch {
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
