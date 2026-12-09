// Unit & HTTP tests for ephemeral per-run E2E test account credential issuance and revocation on connect gateway (SF-6 T007, D-6, R-environment-006).
import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { createInMemoryAuditService } from '@fasrun/backend-defaults';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { parseMasterKeyring } from './envelope-crypto.js';
import {
  createEphemeralTestAccountService,
  createHttpTestAccountClient,
  registerTestAccountInternalRoutes,
} from './test-account-service.js';

const servers: FastifyInstance[] = [];

afterEach(async () => {
  while (servers.length > 0) {
    await servers.pop()!.close();
  }
});

describe('EphemeralTestAccountService (D-6, R-environment-006)', () => {
  it('stores base secret strictly as AES-256-GCM test_account envelope and issues unique revocable per-run credentials with redacted audit', async () => {
    let nowMs = Date.parse('2026-12-09T10:00:00.000Z');
    const keyring = parseMasterKeyring(`k1:${randomBytes(32).toString('base64')}`);
    const audit = createInMemoryAuditService();
    const service = createEphemeralTestAccountService({
      keyring,
      audit,
      clock: () => new Date(nowMs),
    });

    const orgId = newId('org');
    const baseSecret = 'e2e-master-seed-super-secret-value-98765';
    const reg = await service.registerTestAccount({
      orgId,
      testAccountRef: 'staging-checkout-bot',
      username: 'e2e-checkout@example.test',
      baseSecret,
      actorId: 'usr_admin',
      requestId: 'req_reg_1',
    });

    expect(reg.testAccountRef).toBe('staging-checkout-bot');
    expect(reg.keyFingerprint).toMatch(/^sha256:/);

    // Stored envelope MUST be encrypted with secretKind === 'test_account' and zero plaintext.
    const stored = service.getStoredEnvelope(orgId, 'staging-checkout-bot');
    expect(stored).toBeDefined();
    expect(stored!.envelope.secretKind).toBe('test_account');
    expect(JSON.stringify(stored)).not.toContain(baseSecret);

    // Issue two separate per-run credentials; both must be distinct and never expose baseSecret.
    const issuedA = await service.issuePerRunCredential({
      orgId,
      workId: newId('wrk'),
      executionRunId: newId('run'),
      testAccountRef: 'staging-checkout-bot',
      ttlSeconds: 300,
      actorId: 'svc_core',
      requestId: 'req_issue_a',
    });
    const issuedB = await service.issuePerRunCredential({
      orgId,
      workId: newId('wrk'),
      executionRunId: newId('run'),
      testAccountRef: 'staging-checkout-bot',
      ttlSeconds: 300,
      actorId: 'svc_core',
      requestId: 'req_issue_b',
    });

    expect(issuedA.sessionId).not.toBe(issuedB.sessionId);
    expect(issuedA.ephemeralPassword).not.toBe(issuedB.ephemeralPassword);
    expect(issuedA.ephemeralToken).not.toBe(issuedB.ephemeralToken);
    expect(issuedA.ephemeralPassword).not.toContain(baseSecret);
    expect(issuedA.ephemeralToken).not.toContain(baseSecret);
    expect(issuedA.envVars).toEqual({
      FASRUN_E2E_USERNAME: 'e2e-checkout@example.test',
      FASRUN_E2E_PASSWORD: issuedA.ephemeralPassword,
      FASRUN_E2E_TOKEN: issuedA.ephemeralToken,
      FASRUN_E2E_SESSION_ID: issuedA.sessionId,
    });
    expect(service.isSessionActive(issuedA.sessionId)).toBe(true);
    expect(service.isSessionActive(issuedB.sessionId)).toBe(true);

    // Revoke session A immediately; idempotent on second call.
    const revoked1 = await service.revokePerRunCredential({
      orgId,
      sessionId: issuedA.sessionId,
      actorId: 'svc_core',
      requestId: 'req_revoke_1',
    });
    expect(revoked1.alreadyRevoked).toBe(false);
    expect(service.isSessionActive(issuedA.sessionId)).toBe(false);

    const revoked2 = await service.revokePerRunCredential({
      orgId,
      sessionId: issuedA.sessionId,
      actorId: 'svc_core',
      requestId: 'req_revoke_2',
    });
    expect(revoked2.alreadyRevoked).toBe(true);

    // Session B expires automatically after TTL.
    nowMs += 301 * 1000;
    expect(service.isSessionActive(issuedB.sessionId)).toBe(false);

    // Audit trail contains ZERO plaintext secrets (neither baseSecret nor ephemeral password/token).
    const auditRecords = (await audit.list?.(orgId)) ?? [];
    expect(auditRecords.map((r) => r.action)).toEqual([
      'connect.test_account.registered',
      'connect.test_account.issued',
      'connect.test_account.issued',
      'connect.test_account.revoked',
    ]);
    const serializedAudit = JSON.stringify(auditRecords);
    expect(serializedAudit).not.toContain(baseSecret);
    expect(serializedAudit).not.toContain(issuedA.ephemeralPassword);
    expect(serializedAudit).not.toContain(issuedA.ephemeralToken);
    expect(serializedAudit).not.toContain(issuedB.ephemeralPassword);
    expect(serializedAudit).not.toContain(issuedB.ephemeralToken);
  });

  it('exposes /internal/connect/v1/test-accounts/{issue,:sessionId/revoke} protected by X-Fasrun-Internal-Token', async () => {
    const keyring = parseMasterKeyring(randomBytes(32).toString('base64'));
    const service = createEphemeralTestAccountService({ keyring });
    const internalToken = `tok_${randomBytes(16).toString('hex')}`;
    const orgId = newId('org');

    await service.registerTestAccount({
      orgId,
      testAccountRef: 'qa-user',
      username: 'qa@example.test',
      baseSecret: 'qa-seed-secret',
      actorId: 'usr_admin',
      requestId: 'req_1',
    });

    const server = Fastify();
    servers.push(server);
    server.setErrorHandler((err, _req, reply) => {
      if (err instanceof FasrunError) {
        const status = err.code === ErrorCodes.UNAUTHORIZED ? 401 : err.code === ErrorCodes.NOT_FOUND ? 404 : 400;
        return reply.status(status).send({ code: err.code, message: err.message });
      }
      return reply.status(500).send({ message: err instanceof Error ? err.message : String(err) });
    });
    registerTestAccountInternalRoutes(server, { service, internalToken });
    await server.listen({ host: '127.0.0.1', port: 0 });
    const { port } = server.server.address() as AddressInfo;
    const connectUrl = `http://127.0.0.1:${String(port)}`;

    // Wrong internal token MUST be rejected with 401.
    const badClient = createHttpTestAccountClient({ connectUrl, internalToken: 'wrong-token' });
    await expect(
      badClient.issuePerRunCredential({
        orgId,
        workId: newId('wrk'),
        executionRunId: newId('run'),
        testAccountRef: 'qa-user',
        actorId: 'svc_core',
        requestId: 'req_bad',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.UNAUTHORIZED });

    // Valid internal token issues & revokes over HTTP.
    const client = createHttpTestAccountClient({ connectUrl, internalToken });
    const issued = await client.issuePerRunCredential({
      orgId,
      workId: newId('wrk'),
      executionRunId: newId('run'),
      testAccountRef: 'qa-user',
      actorId: 'svc_core',
      requestId: 'req_ok',
    });
    expect(service.isSessionActive(issued.sessionId)).toBe(true);

    const revoked = await client.revokePerRunCredential({
      orgId,
      sessionId: issued.sessionId,
      actorId: 'svc_core',
      requestId: 'req_rev',
    });
    expect(revoked.alreadyRevoked).toBe(false);
    expect(service.isSessionActive(issued.sessionId)).toBe(false);
  });
});
