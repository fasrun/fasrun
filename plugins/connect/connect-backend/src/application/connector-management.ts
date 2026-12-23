import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import { mappingSchema, rotationSchema, type RotationInput } from '@fasrun/plugin-connect-common';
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
  for (const action of ['rotate', 'disable', 'mappings'] as const) {
    server.route({
      url: prefix + '/integrations/:id/' + action,
      method: action === 'mappings' ? 'PUT' : 'POST',
      config: {
        fasrunAuth: {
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
        if (!item || item.disabledAt) return reply.code(404).send({ code: 'connect.not_found' });
        if (action === 'disable') {
          await service.disableIntegration({ ...ctx, integrationId: id });
        } else if (action === 'mappings') {
          const parsed = mappingSchema.safeParse(req.body);
          if (!parsed.success || item.provider === 'feishu')
            return reply.code(422).send({ code: 'connect.invalid_mapping' });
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
