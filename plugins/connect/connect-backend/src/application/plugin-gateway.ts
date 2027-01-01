import { registerGitlabWebhook } from './gitlab-webhook.js';
import { remoteFields, discoveryInput } from './source-discovery.js';
import { isTransientProbeFailure } from './probe-failure.js';
import { registerPluginSync, type SyncGatewayOptions } from './plugin-sync.js';
import { pluginTransport, send } from './plugin-transport.js';
export { pluginTransport };
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  type MasterKeyring,
  sealRuntimeEnvelope,
  unsealRuntimeEnvelope,
  encryptSecretEnvelope,
  decryptSecretEnvelope,
} from './envelope-crypto.js';
import { CONNECT_INTERNAL_TOKEN_HEADER, verifyInternalToken } from './internal-auth.js';
import type { ConnectStoreClient } from './connect-gateway-service.js';
import { availableFeishu } from './plugin-references.js';

// Keep the signed built-in manifest's host ceiling independent of the caller-supplied list.
const host = 'sonar.internal';
const grade = z.enum(['A', 'B', 'C', 'D', 'E']);
const gate = z.object({
  orgId: z.string().min(1),
  endpointUrl: z.string().url(),
  apiTokenRef: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_.:/-]{0,127}$/),
  allowedDomains: z.array(z.literal(host)).default([host]),
  minQualityGrade: grade.default('B'),
  timeoutSeconds: z.number().int().min(1).max(120).default(60),
  dryRun: z.boolean().default(false),
  workContext: z
    .object({ repo: z.string(), workId: z.string(), commitSha: z.string(), prNumber: z.number() })
    .optional(),
});
const result = z
  .object({
    status: z.enum(['pass', 'warn', 'fail']).optional(),
    summary: z.string().optional(),
    grade: grade.optional(),
    detailsUrl: z.string().optional(),
  })
  .refine((v) => !!v.status || !!v.grade);
type Options = {
  gitHosts?: string;
  gitlabSubmit?: ConnectStoreClient['submitInbox'];
  discoveryFetch?: typeof fetch;
  internalToken: string;
  keyring: MasterKeyring;
  store: Pick<ConnectStoreClient, 'listIntegrations' | 'listEnvelopes' | 'getIntegration'>;
  resolveFeishuAdapter: (org: string, id: string) => Promise<{ getTenantAccessToken(): Promise<string> }>;
  fetchFn?: typeof fetch;
};
export function createPluginSecretResolver({ store, keyring, resolveFeishuAdapter }: Options) {
  return async function resolvePluginSecret(orgId: string, secretRef: string) {
    if (secretRef.startsWith('feishu:')) {
      const id = secretRef.slice(7);
      const app = await store.getIntegration(orgId, id);
      if (!app || app.orgId !== orgId || !availableFeishu(app)) return;
      const adapter = await resolveFeishuAdapter(orgId, id);
      return { token: await adapter.getTenantAccessToken(), allowedDomains: ['open.feishu.cn'] };
    }
    const item = (await store.listIntegrations(orgId)).find(
      (i) =>
        i.orgId === orgId &&
        i.provider === 'custom' &&
        i.config.kind === 'plugin_secret' &&
        i.config.secretRef === secretRef &&
        !i.disabledAt &&
        i.healthStatus === 'healthy',
    );
    if (!item || !Array.isArray(item.config.allowedDomains)) return;
    const envelope = (await store.listEnvelopes(orgId, item.id)).find(
      (e) => e.orgId === orgId && e.integrationId === item.id && e.secretKind === 'access_token',
    );
    if (!envelope) return;
    return {
      integrationId: item.id,
      token: decryptSecretEnvelope(keyring, envelope),
      allowedDomains: item.config.allowedDomains as string[],
    };
  };
}
export function registerPluginGateway(server: FastifyInstance, options: Options & SyncGatewayOptions) {
  const config = {
    fasrunAuth: {
      permission: 'public',
      summary: 'Internal gateway plugin operation',
      risk: { readOnly: false, destructive: false, idempotent: false },
    },
  } as const;
  const verify = (req: FastifyRequest) =>
    verifyInternalToken(options.internalToken, req.headers[CONNECT_INTERNAL_TOKEN_HEADER] as string | undefined);
  const resolve = createPluginSecretResolver(options);
  if (options.gitlabSubmit)
    registerGitlabWebhook(server, { ...options.store, submitInbox: options.gitlabSubmit }, options.keyring);
  server.post('/internal/connect/v1/discover-schema', { config }, async (req, reply) => {
    verify(req);
    const input = discoveryInput.safeParse(req.body).data;
    if (!input) return reply.code(422).send();
    const { orgId, id } = input;
    try {
      const item = await options.store.getIntegration(orgId, id);
      if (!item || item.orgId !== orgId || item.disabledAt || item.healthStatus === 'disabled')
        return reply.code(404).send();
      let token;
      if (item.provider === 'feishu') {
        if (!availableFeishu(item)) return reply.code(422).send();
        token = await (await options.resolveFeishuAdapter(orgId, id)).getTenantAccessToken();
      } else {
        const envelope = (await options.store.listEnvelopes(orgId, id)).find(
          (e) => e.orgId === orgId && e.integrationId === id && e.secretKind === 'access_token',
        );
        if (!envelope) return reply.code(422).send();
        token = decryptSecretEnvelope(options.keyring, envelope);
      }
      return await remoteFields(
        item,
        token,
        input,
        pluginTransport,
        options.gitHosts ?? '',
        options.discoveryFetch ??
          (input.tableId
            ? options.feishuBitableFetch
            : item.config.kind === 'plugin_secret'
              ? options.linearFetch
              : undefined),
      );
    } catch (err) {
      return reply.code(isTransientProbeFailure(err) ? 503 : 422).send();
    }
  });
  registerPluginSync(server, options, verify, resolve, pluginTransport);
  server.post('/internal/connect/v1/runtime/unseal', { config }, async (req, reply) => {
    verify(req);
    try {
      const { envelope } = req.body as { envelope: Parameters<typeof decryptSecretEnvelope>[1] };
      if (envelope.secretKind !== 'app_secret') throw Error();
      return reply
        .header('Cache-Control', 'no-store')
        .send({ value: unsealRuntimeEnvelope(options.keyring, envelope) });
    } catch {
      return reply.code(422).send({ code: 'connect.invalid_runtime_envelope' });
    }
  });
  server.post('/internal/connect/v1/runtime/seal', { config }, async (req, reply) => {
    verify(req);
    const body = z.strictObject({ value: z.string().min(1).max(8192) }).safeParse(req.body);
    if (!body.success) return reply.code(422).send();
    return reply.send(sealRuntimeEnvelope(options.keyring, body.data.value));
  });
  server.post('/internal/connect/v1/plugins/seal', { config }, async (req, reply) => {
    verify(req);
    const value = z
      .object({
        secretValue: z
          .string()
          .min(1)
          .max(8192)
          .regex(/^[!-~]+$/),
      })
      .safeParse(req.body);
    if (!value.success) return reply.code(422).send({ code: 'connect.invalid_plugin_secret' });
    return reply.send(encryptSecretEnvelope(options.keyring, 'access_token', value.data.secretValue));
  });
  server.post('/internal/connect/v1/plugins/quality-gate/evaluate', { config }, async (req, reply) => {
    verify(req);
    const started = Date.now();
    const denied = () =>
      reply.code(422).send({ code: 'connect.plugin_endpoint_denied', detail: '质量门禁地址、凭据授权域名或配置无效' });
    const parsed = gate.safeParse(req.body);
    if (!parsed.success) return denied();
    const input = parsed.data,
      url = new URL(input.endpointUrl);
    if (
      url.protocol !== 'https:' ||
      url.hostname !== host ||
      !input.allowedDomains.includes(host) ||
      url.username ||
      url.password ||
      url.hash ||
      [...url.searchParams.keys()].some((key) => /token|pass(word)?|api[_-]?key|secret|authorization/i.test(key)) ||
      input.apiTokenRef.startsWith('feishu:')
    )
      return denied();
    const signal = AbortSignal.timeout(input.timeoutSeconds * 1000);
    try {
      const credential = await resolve(input.orgId, input.apiTokenRef);
      if (!credential)
        return reply.code(422).send({ code: 'connect.plugin_secret_not_found', detail: '未找到已启用的网关凭据' });
      if (credential.allowedDomains.length && !credential.allowedDomains.includes(host)) return denied();
      const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + credential.token };
      const body = JSON.stringify({ dryRun: input.dryRun, ...(input.dryRun ? {} : input.workContext) });
      const raw = options.fetchFn
        ? await options
            .fetchFn(url, { headers, body, method: 'POST', signal, redirect: 'error' })
            .then(async (res) => (res.ok ? await res.json() : null))
        : await send(url, headers, body, signal);
      const check = result.parse(raw);
      const low = check.grade && check.grade > input.minQualityGrade;
      const status = low ? 'fail' : (check.status ?? 'pass');
      const summary = low
        ? '质量评级 ' + check.grade + ' 低于最低要求 ' + input.minQualityGrade
        : (check.summary || { pass: '质量门禁通过', warn: '质量门禁警告', fail: '质量门禁未通过' }[status])
            .replaceAll(credential.token, '[已脱敏]')
            .slice(0, 500);
      const link = check.detailsUrl && URL.canParse(check.detailsUrl) ? new URL(check.detailsUrl) : null;
      const detailsUrl =
        link &&
        link.protocol === 'https:' &&
        link.hostname === host &&
        !link.username &&
        !link.password &&
        !link.href.includes(credential.token)
          ? link.origin + link.pathname
          : undefined;
      return {
        ok: status !== 'fail',
        status,
        summary,
        detailsUrl,
        grade: check.grade,
        latencyMs: Date.now() - started,
      };
    } catch {
      return {
        ok: false,
        status: 'fail',
        latencyMs: Date.now() - started,
        summary: signal.aborted ? '外部质量门禁超时' : '外部质量门禁连接失败或返回格式无效',
      };
    }
  });
}
