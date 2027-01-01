import { registrationConfig, rotationSchema } from '@fasrun/plugin-connect-common';
import { isTransientProbeFailure } from './probe-failure.js';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  collaborationRegistration,
  jiraCloudSite,
  jiraProjectKey,
  type CollaborationRegistration,
  type RegisterExternalIntegrationInput,
} from '@fasrun/plugin-connect-common';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { ConnectGatewayService } from './connect-gateway-service.js';
import { CONNECT_INTERNAL_TOKEN_HEADER, verifyInternalToken } from './internal-auth.js';

const endpoint = '/internal/connect/v1/collaboration';
export const alertRegistration = z.strictObject({
  name: z.string().trim().min(1).max(120),
  teamId: z.string().min(1).max(128),
  repo: z
    .string()
    .regex(/^[\w.-]+\/[\w.-]+$/)
    .max(256),
  project: z.string().trim().min(1).max(240).optional(),
  webhookSecret: z.string().trim().min(16).max(4096),
});
const command = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('alert'), payload: alertRegistration }),
  z.strictObject({ action: z.literal('register'), payload: collaborationRegistration }),
  z.strictObject({
    action: z.literal('verify'),
    replacement: rotationSchema.optional(),
    id: z.string().min(1),
    candidate: z.array(z.string()).length(1).optional(),
  }),
]);
const envelope = z.strictObject({ orgId: z.string().min(1), actorId: z.string().min(1), operation: command });
const result = z
  .strictObject({ id: z.string(), healthStatus: z.literal('healthy') })
  .or(z.strictObject({ verified: z.literal(true) }));

export function collaborationClient(url?: string, internalToken?: string) {
  return async (orgId: string, actorId: string, operation: z.infer<typeof command>, signal?: AbortSignal) => {
    if (!url || !internalToken) throw new FasrunError(ErrorCodes.CONFIG_INVALID, '请先配置接入网关。');
    const response = await fetch(new URL(endpoint, url), {
      method: 'POST',
      redirect: 'error',
      signal: signal ?? AbortSignal.timeout(35000),
      headers: { [CONNECT_INTERNAL_TOKEN_HEADER]: internalToken, 'content-type': 'application/json' },
      body: JSON.stringify({ orgId, actorId, operation }),
    }).catch(() => undefined);
    if (!response?.ok)
      throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请检查连接器配置、访问权限及接入网关状态。', {
        verificationFailure: response && [401, 403, 404, 422].includes(response.status) ? 'credentials' : 'gateway',
        status: response?.status ?? 503,
      });
    const parsed = result.parse(await response.json());
    if (operation.action === 'verify' && (!('id' in parsed) || parsed.id !== operation.id))
      throw Error('Invalid verification response');
    return parsed;
  };
}

function toIntegration(data: CollaborationRegistration): RegisterExternalIntegrationInput {
  if (data.provider === 'jira')
    return {
      provider: data.provider,
      name: data.name,
      scope: [data.projectKey],
      config: {
        ...registrationConfig(data),
        siteUrl: data.siteUrl,
        accountEmail: data.accountEmail,
        projectKey: data.projectKey,
        ...(data.botAccountId ? { botAccountId: data.botAccountId } : {}),
        ...(data.teamId ? { teamId: data.teamId } : {}),
      },
      secrets: { access_token: data.token, webhook_secret: data.webhookSecret },
    };
  return {
    provider: data.provider,
    name: data.name,
    scope: [data.scope],
    config: { ...registrationConfig(data), appId: data.appId },
    secrets: {
      app_secret: data.appSecret,
      verification_token: data.verificationToken,
      ...(data.encryptKey ? { encrypt_key: data.encryptKey } : {}),
    },
  };
}

export type CollaborationCheck =
  | { provider: 'jira'; siteUrl: string; accountEmail: string; projectKey: string; token: string }
  | { provider: 'slack'; token: string; workspaceId?: string }
  | { provider: 'feishu'; appId: string; appSecret: string; apiBaseUrl?: string };

export function registerCollaborationOnboarding(
  server: FastifyInstance,
  options: {
    gateway: ConnectGatewayService;
    internalToken: string;
    check: (input: CollaborationCheck) => Promise<void>;
  },
) {
  const { gateway, check } = options;
  server.post(
    endpoint,
    {
      config: {
        fasrunAuth: {
          permission: 'public',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Internal collaboration connector registration and verification',
        },
      },
    },
    async (request, reply) => {
      verifyInternalToken(options.internalToken, request.headers[CONNECT_INTERNAL_TOKEN_HEADER] as string);
      const parsed = envelope.safeParse(request.body);
      if (!parsed.success) return reply.status(422).send({ code: 'connect.invalid_registration' });
      const { orgId, actorId, operation } = parsed.data;
      try {
        if (operation.action === 'alert') {
          const { webhookSecret, name, ...config } = operation.payload;
          const item = await gateway.registerIntegration({
            orgId,
            actorId,
            verified: true,
            payload: {
              name,
              provider: 'custom',
              scope: [config.repo],
              config: { ...config, provider: 'alert' },
              secrets: { webhook_secret: webhookSecret },
            },
          });
          return reply.status(201).send({ id: item.id, healthStatus: item.healthStatus });
        }
        if (operation.action === 'register') {
          await check(operation.payload);
          if (operation.payload.testOnly) return { verified: true };
          const item = await gateway.registerIntegration({
            orgId,
            actorId,
            verified: true,
            payload: toIntegration(operation.payload),
          });
          return reply.status(201).send({ id: item.id, healthStatus: item.healthStatus });
        }
        const item = await gateway.getIntegration(orgId, operation.id);
        if (!item || (item.disabledAt && !operation.candidate) || item.orgId !== orgId)
          return reply.status(404).send({ code: 'connect.not_found' });
        if (item.provider === 'custom' && item.config.provider === 'alert') {
          if (
            (operation.candidate ?? item.scope)[0] !== item.config.repo ||
            !item.config.teamId ||
            (operation.replacement && operation.replacement.secretKind !== 'webhook_secret')
          )
            throw Error('Invalid alert scope');
          const secret =
            operation.replacement?.secret ?? (await gateway.resolveDecryptedSecret(orgId, item.id, 'webhook_secret'));
          if (!secret || secret.length < 16) throw Error('Invalid alert credential');
          return { id: item.id, healthStatus: 'healthy' };
        }
        if (
          operation.replacement &&
          operation.replacement.secretKind !== (item.provider === 'jira' ? 'access_token' : 'app_secret')
        )
          throw Error('Invalid credential kind');
        if (item.provider === 'jira') {
          const token =
            operation.replacement?.secret ?? (await gateway.resolveDecryptedSecret(orgId, item.id, 'access_token'));
          const projectKey = jiraProjectKey.parse(operation.candidate?.[0] ?? item.config.projectKey);
          if (!token || (!operation.candidate && !item.scope.includes(projectKey)))
            throw Error('Invalid project scope');
          await check({
            provider: 'jira',
            siteUrl: jiraCloudSite.parse(item.config.siteUrl),
            accountEmail: z.email().parse(item.config.accountEmail),
            projectKey,
            token,
          });
        } else if (item.provider === 'feishu') {
          const appSecret =
            operation.replacement?.secret ?? (await gateway.resolveDecryptedSecret(orgId, item.id, 'app_secret'));
          if (!appSecret) throw Error('Invalid app');
          const base = z
            .enum(['https://open.feishu.cn', 'https://open.larksuite.com'])
            .optional()
            .parse(item.config.apiBaseUrl);
          await check({
            provider: 'feishu',
            appId: z.string().min(1).parse(item.config.appId),
            appSecret,
            ...(base ? { apiBaseUrl: base } : {}),
          });
        } else if (item.provider === 'custom' && item.config.provider === 'slack') {
          const token = await gateway.resolveDecryptedSecret(orgId, item.id, 'access_token');
          if (!token) throw Error('Missing token');
          await check({
            provider: 'slack',
            token,
            ...(typeof item.config.workspaceId === 'string' ? { workspaceId: item.config.workspaceId } : {}),
          });
        } else return reply.status(422).send({ code: 'connect.invalid_provider' });
        return { id: item.id, healthStatus: 'healthy' };
      } catch (error) {
        if (operation.action === 'verify' && isTransientProbeFailure(error))
          return reply.status(503).send({ code: 'connect.collaboration_unavailable' });
        return reply.status(422).send({ code: 'connect.collaboration_failed' });
      }
    },
  );
}
