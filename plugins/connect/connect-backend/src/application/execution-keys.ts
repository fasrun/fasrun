import { newId } from '@fasrun/contracts-core';
import type { FastifyInstance } from 'fastify';
import { CONNECT_INTERNAL_TOKEN_HEADER, verifyInternalToken } from './internal-auth.js';
import type { TokenHubModelGatewayService } from './tokenhub-adapter.js';

type Run = { orgId: string; workId: string; executionRunId: string; actorId: string };
type Issue = Run & { provider: string; model: string; ttlSeconds: number };
type Revoke = Run & { completed: boolean };
export interface ExecutionKey {
  modelScopedApiKey: string;
  modelGatewayUrl: string;
  model: string;
}
const route = '/internal/connect/v1/execution-keys';
const config = {
  fasrunAuth: {
    permission: 'public',
    risk: { readOnly: false, destructive: false, idempotent: false },
    summary: 'TokenHub execution keys protected by the internal service token',
  },
} as const;

// The administrator credential stays in connect-svc. Never accept gateway URLs,
// administrative credentials or arbitrary key IDs from a dispatch request.
export function registerExecutionKeyRoutes(
  server: FastifyInstance,
  internalToken: string,
  binding?: { orgId: string; gateway: TokenHubModelGatewayService },
) {
  server.post(route + '/:action', { config }, async (request, reply) => {
    const header = request.headers[CONNECT_INTERNAL_TOKEN_HEADER];
    verifyInternalToken(internalToken, typeof header === 'string' ? header : undefined);
    reply.header('Cache-Control', 'no-store');
    const { action } = request.params as { action: string };
    const body = request.body as Issue & Revoke;
    if (!binding || binding.orgId !== body.orgId) return reply.code(404).send({ configured: false });
    const { gateway } = binding;
    const { orgId, workId, executionRunId, actorId } = body;
    const requestId = newId('req');
    try {
      if (action === 'ready') return { ready: gateway.hasCredential() };
      if (action === 'issue') {
        const { provider, model, ttlSeconds } = body;
        if (!provider || !model || !Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 3600)
          return reply.code(400).send({});
        const issued = await gateway.issueScopedKey({
          orgId,
          workId,
          executionRunId,
          provider,
          model,
          ttlSeconds,
          actorId,
          requestId,
          policy: { allowedProviders: [provider], allowedModels: [model] },
        });
        return { modelScopedApiKey: issued.apiKey, modelGatewayUrl: issued.gatewayBaseUrl, model };
      }
      if (action === 'revoke') {
        const records = await gateway.listModelCallRecords(orgId, workId);
        for (const record of records) {
          if (record.executionRunId !== executionRunId || record.status !== 'active' || !record.scopedKeyId) continue;
          await gateway.revokeScopedKey({
            orgId,
            recordId: record.id,
            scopedKeyId: record.scopedKeyId,
            actorId,
            requestId,
            finalStatus: body.completed ? 'completed' : 'revoked',
          });
        }
        return { ok: true };
      }
      return reply.code(400).send({});
    } catch {
      // Upstream error bodies may contain credentials.
      return reply.code(502).send({ unavailable: true });
    }
  });
}
export function createExecutionKeyClient(connectUrl: string | undefined, internalToken: string | undefined) {
  async function post(action: string, input: Issue | Revoke | { orgId: string }) {
    if (!connectUrl || !internalToken) return;
    const response = await fetch(connectUrl.replace(/\/$/, '') + route + '/' + action, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [CONNECT_INTERNAL_TOKEN_HEADER]: internalToken },
      body: JSON.stringify(input),
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 404) return;
    if (!response.ok) throw new Error('Model gateway unavailable');
    return response.json();
  }
  return {
    async ready(orgId: string) {
      try {
        const status = (await post('ready', { orgId })) as { ready?: boolean } | undefined;
        return status?.ready === true;
      } catch {
        return false;
      }
    },
    async issue(input: Issue): Promise<ExecutionKey | undefined> {
      const result = (await post('issue', input)) as ExecutionKey | undefined;
      if (!result) return;
      if (!result.modelScopedApiKey || !result.modelGatewayUrl || result.model !== input.model)
        throw new Error('Invalid execution key');
      return {
        modelScopedApiKey: result.modelScopedApiKey,
        modelGatewayUrl: result.modelGatewayUrl,
        model: input.model,
      };
    },
    async revoke(input: Revoke) {
      if (!(await post('revoke', input))) throw new Error('Model gateway unavailable');
    },
  };
}
