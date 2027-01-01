import { GithubUnavailable, unavailableProblem } from './github-transport.js';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import { repositoryScope } from './repository-scope.js';
import { gitRepo } from './git-remote.js';
import { githubRepo, githubClient } from './github-onboarding.js';
import { collaborationClient } from './collaboration-onboarding.js';
import {
  connectorPolicies,
  connectorSettings,
  jiraProjectKey,
  mappingSchema,
  rotationSchema,
  type RotationInput,
} from '@fasrun/plugin-connect-common';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { ConnectStoreRepository } from '../infrastructure/connect-store-repository.js';
import { createConnectIntegrationService } from './connect-store-service.js';
import type { ConnectStoreClient } from './connect-gateway-service.js';
import { decryptSecretEnvelope, encryptSecretEnvelope, type MasterKeyring } from './envelope-crypto.js';
import { CONNECT_INTERNAL_TOKEN_HEADER, verifyInternalToken } from './internal-auth.js';

const path = '/internal/connect/v1/rotate';
const rotationRequest = z.strictObject({ orgId: z.string().min(1), id: z.string().min(1), input: rotationSchema });
const encoded = z.string().min(1);
const sealed = z.object({
  masterKeyId: encoded,
  encryptedDek: encoded,
  dekIv: encoded,
  dekAuthTag: encoded,
  ciphertext: encoded,
  iv: encoded,
  authTag: encoded,
  keyFingerprint: encoded,
  version: z.number().int().positive(),
});
export function registerRotationGateway(
  server: FastifyInstance,
  store: ConnectStoreClient,
  keyring: MasterKeyring,
  internalToken: string,
) {
  server.post(
    path,
    {
      config: {
        fasrunAuth: {
          permission: 'public',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Seal replacement connector credential',
        },
      },
    },
    async (req, reply) => {
      verifyInternalToken(internalToken, req.headers[CONNECT_INTERNAL_TOKEN_HEADER] as string);
      const parsed = rotationRequest.safeParse(req.body);
      if (!parsed.success) return reply.code(422).send({ code: 'connect.invalid_rotation' });
      const { orgId, id, input } = parsed.data;
      const item = await store.getIntegration(orgId, id);
      if (!item || item.disabledAt || item.orgId !== orgId) return reply.code(404).send({ code: 'connect.not_found' });
      const previous = (await store.listEnvelopes(orgId, id)).find((e) => e.secretKind === input.secretKind);
      if (!previous) return reply.code(422).send({ code: 'connect.missing_secret' });
      if (
        (input.secretKind === 'webhook_secret' && input.secret.length < 16) ||
        (item.provider === 'custom' && item.config.provider === 'alert' && input.secretKind !== 'webhook_secret')
      )
        return reply.code(422).send({ code: 'connect.invalid_rotation' });
      let value = input.secret;
      if (['gitlab', 'gitee', 'custom'].includes(item.provider) && input.secretKind === 'access_token') {
        const old = Buffer.from(decryptSecretEnvelope(keyring, previous), 'base64').toString();
        if (!old.includes(':') || /\s/.test(value)) return reply.code(422).send({ code: 'connect.invalid_git_token' });
        value = Buffer.from(old.slice(0, old.indexOf(':') + 1) + value).toString('base64');
      }
      const envelope = encryptSecretEnvelope(keyring, input.secretKind, value);
      return sealed.parse({ ...envelope, version: previous.version });
    },
  );
}
export interface ManagementOptions {
  canMapPlugin?: (orgId: string, id: string) => Promise<boolean>;
  repository: ConnectStoreRepository;
  audit: AuditService;
  teamIds: (orgId: string) => Promise<string[]>;
  url: string | undefined;
  internalToken: string | undefined;
}
async function seal(options: ManagementOptions, orgId: string, id: string, input: RotationInput) {
  if (!options.url || !options.internalToken) throw new FasrunError(ErrorCodes.CONFIG_INVALID, '未配置接入网关');
  const response = await fetch(new URL(path, options.url), {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    headers: { [CONNECT_INTERNAL_TOKEN_HEADER]: options.internalToken, 'content-type': 'application/json' },
    body: JSON.stringify({ orgId, id, input }),
  }).catch(() => undefined);
  if (!response?.ok) throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '无法轮换该凭据');
  return sealed.parse(await response.json());
}
export function registerConnectorManagement(server: FastifyInstance, prefix: string, options: ManagementOptions) {
  const { repository, audit } = options;
  const service = createConnectIntegrationService({ repository, audit });
  for (const action of ['rotate', 'disable', 'mappings', 'enable', 'settings', 'test'] as const) {
    server.route({
      url: prefix + '/integrations/:id/' + action,
      method: action === 'mappings' || action === 'settings' ? 'PUT' : 'POST',
      config: {
        fasrunAuth: {
          redactPolicies: ['secret_material'],
          permission: 'integration.manage',
          risk: { readOnly: false, destructive: action === 'disable', idempotent: action === 'mappings' },
          summary: 'Manage connector ' + action,
        },
      },
      async handler(req, reply) {
        const principal = req.fasrunPrincipal;
        if (!principal) return reply.code(401).send();
        const { orgId } = principal;
        const ctx = { orgId, actorId: principal.memberId ?? principal.principalId, requestId: req.id };
        const { id } = req.params as { id: string };
        const item = await repository.findIntegrationById(orgId, id);
        if (
          !item ||
          (item.config.kind === 'plugin_secret' &&
            (action !== 'mappings' || principal.serviceScope || !(await options.canMapPlugin?.(orgId, id)))) ||
          (item.disabledAt && action !== 'enable')
        )
          return reply.code(404).send({ code: 'connect.not_found' });
        if (action === 'settings' || action === 'enable' || action === 'test') {
          const enable = action === 'enable';
          if (enable && !item.disabledAt) return reply.code(409).send({ code: 'connect.already_enabled' });
          const parsed = connectorSettings.safeParse(
            enable
              ? {
                  name: item.name,
                  scope: item.scope,
                  policies: connectorPolicies.safeParse(item.config.policies).data ?? {
                    readOnly: false,
                    reconciliation: true,
                  },
                }
              : req.body,
          );
          if (!parsed.success)
            return reply.code(422).send({ code: 'connect.invalid_settings', detail: '请检查名称、授权范围和策略。' });
          const { replacement, ...settings } = parsed.data;
          if (replacement && settings.version === undefined)
            return reply.code(422).send({ code: 'connect.version_required' });
          if (settings.version !== undefined && settings.version !== item.version)
            return reply.code(409).send({ code: 'connect.conflict', detail: '连接器已更新，请重新打开后再编辑。' });
          const alert = item.provider === 'custom' && item.config.provider === 'alert';
          const scopeSchema = alert
            ? z
                .array(z.string())
                .length(1)
                .refine(([repo]) => repo === item.config.repo)
            : item.provider === 'jira'
              ? z.array(jiraProjectKey).length(1)
              : item.provider === 'feishu'
                ? z
                    .array(
                      z
                        .string()
                        .max(128)
                        .regex(/^[\w.:-]+$/),
                    )
                    .length(1)
                : repositoryScope(item.provider === 'github' ? githubRepo : gitRepo);
          const scope = scopeSchema.safeParse(settings.scope);
          if (!scope.success)
            return reply.code(422).send({ code: 'connect.invalid_scope', detail: '授权范围格式不正确。' });
          settings.scope = scope.data;
          if (settings.mappings) {
            const teams = new Set(['default', ...(await options.teamIds(orgId))]);
            if (settings.mappings.teamStatusMapping.some((row) => !teams.has(row.teamId)))
              return reply.code(422).send({ code: 'connect.invalid_mapping' });
          }
          if (['gitlab', 'custom', 'gitee'].includes(item.provider)) {
            const hosts = new Set(item.scope.map((key) => key.split('/')[0]));
            if (settings.scope.some((key) => !hosts.has(key.split('/')[0])))
              return reply.code(422).send({ code: 'connect.host_changed', detail: '新增主机请单独登记连接器。' });
          }
          const started = Date.now();
          if (
            replacement ||
            enable ||
            action === 'test' ||
            JSON.stringify(settings.scope) !== JSON.stringify(item.scope)
          ) {
            const operation = {
              action: 'verify' as const,
              id,
              candidate: settings.scope,
              ...(replacement ? { replacement } : {}),
            };
            try {
              if (alert || item.provider === 'jira' || item.provider === 'feishu')
                await collaborationClient(options.url, options.internalToken)(orgId, ctx.actorId, operation);
              else await githubClient(options.url, options.internalToken)(orgId, ctx.actorId, operation);
            } catch (error) {
              if (error instanceof GithubUnavailable) return reply.code(503).send(unavailableProblem);
              return reply
                .code(422)
                .send({ code: 'connect.verification_failed', detail: '验证未通过，请检查凭据和授权范围。' });
            }
          }
          if (action === 'test') {
            if (!item.disabledAt && item.healthStatus !== 'healthy')
              await repository.recordIntegrationHealth(orgId, id, 'healthy', {
                version: item.version,
                durationMs: Date.now() - started,
              });
            return { verified: true };
          }
          try {
            const envelope = replacement ? await seal(options, orgId, id, replacement) : undefined;
            if (
              !(await repository.configure(
                item,
                settings,
                enable,
                envelope && replacement ? { ...envelope, secretKind: replacement.secretKind } : undefined,
              ))
            )
              return reply.code(409).send({ code: 'connect.conflict' });
          } catch (error) {
            const dbError = error instanceof Error ? (error.cause ?? error) : error;
            if ((dbError as { code?: string })?.code === '23505')
              return reply.code(409).send({ code: 'connect.name_taken', detail: '该连接器名称已使用。' });
            throw error;
          }
          if (replacement)
            await audit.record(ctx, 'connect.integration_rotated', {
              integrationId: id,
              provider: item.provider,
              secretKind: replacement.secretKind,
            });
          await audit.record(ctx, enable ? 'connect.integration_enabled' : 'connect.integration_settings_updated', {
            integrationId: id,
            provider: item.provider,
            scope: settings.scope,
            policies: settings.policies,
          });
          return { id, action };
        }
        if (action === 'disable') {
          await service.disableIntegration({ ...ctx, integrationId: id });
        } else if (action === 'mappings') {
          const parsed = mappingSchema.safeParse(req.body);
          if (!parsed.success) return reply.code(422).send({ code: 'connect.invalid_mapping' });
          const teams = new Set(['default', ...(await options.teamIds(orgId))]);
          if (parsed.data.teamStatusMapping.some((r) => !teams.has(r.teamId)))
            return reply.code(422).send({ code: 'connect.invalid_team' });
          if (!(await repository.saveMappings(orgId, id, parsed.data)))
            return reply.code(409).send({ code: 'connect.conflict' });
          await audit.record(ctx, 'connect.integration_mappings_updated', {
            integrationId: id,
            provider: item.provider,
          });
        } else {
          const parsed = rotationSchema.safeParse(req.body);
          if (!parsed.success) return reply.code(422).send({ code: 'connect.invalid_rotation' });
          const { secretKind } = parsed.data;
          const { version, ...env } = await seal(options, orgId, id, parsed.data);
          if (!(await repository.rotateSecret(orgId, id, { ...env, secretKind }, version)))
            return reply.code(409).send({ code: 'connect.conflict' });
          await audit.record(ctx, 'connect.integration_rotated', {
            integrationId: id,
            provider: item.provider,
            secretKind,
          });
        }
        return { id, action };
      },
    });
  }
}
