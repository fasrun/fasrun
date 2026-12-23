import { registrationConfig } from '@fasrun/plugin-connect-common';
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
const command = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('register'), payload: collaborationRegistration }),
  z.strictObject({
    action: z.literal('verify'),
    id: z.string().min(1),
    candidate: z.array(z.string()).length(1).optional(),
  }),
]);
const envelope = z.strictObject({ orgId: z.string().min(1), actorId: z.string().min(1), operation: command });
const result = z
  .strictObject({ id: z.string(), healthStatus: z.literal('healthy') })
  .or(z.strictObject({ verified: z.literal(true) }));

export function collaborationClient(url?: string, internalToken?: string) {
  return async (orgId: string, actorId: string, operation: z.infer<typeof command>) => {
    if (!url || !internalToken) throw new FasrunError(ErrorCodes.CONFIG_INVALID, '请先配置接入网关。');
    const response = await fetch(new URL(endpoint, url), {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(35000),
      headers: { [CONNECT_INTERNAL_TOKEN_HEADER]: internalToken, 'content-type': 'application/json' },
      body: JSON.stringify({ orgId, actorId, operation }),
    }).catch(() => undefined);
    if (!response?.ok)
      throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请检查连接器配置、访问权限及接入网关状态。');
    return result.parse(await response.json());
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
  | { provider: 'feishu'; appId: string; appSecret: string };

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
        if (operation.action === 'register') {
          await check(operation.payload);
          if (operation.payload.testOnly) return { verified: true };
          const item = await gateway.registerIntegration({ orgId, actorId, payload: toIntegration(operation.payload) });
          return reply.status(201).send({ id: item.id, healthStatus: item.healthStatus });
        }
        const item = await gateway.getIntegration(orgId, operation.id);
        if (!item || (item.disabledAt && !operation.candidate) || item.orgId !== orgId)
          return reply.status(404).send({ code: 'connect.not_found' });
        if (item.provider === 'jira') {
          const token = await gateway.resolveDecryptedSecret(orgId, item.id, 'access_token');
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
          const appSecret = await gateway.resolveDecryptedSecret(orgId, item.id, 'app_secret');
          if (!appSecret || (item.config.apiBaseUrl && item.config.apiBaseUrl !== 'https://open.feishu.cn'))
            throw Error('Invalid app');
          await check({ provider: 'feishu', appId: z.string().min(1).parse(item.config.appId), appSecret });
        } else return reply.status(422).send({ code: 'connect.invalid_provider' });
        return { id: item.id, healthStatus: 'healthy' };
      } catch {
        return reply.status(422).send({ code: 'connect.collaboration_failed' });
      }
    },
  );
}
