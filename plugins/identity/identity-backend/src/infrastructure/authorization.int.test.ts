// PostgreSQL integration tests for immutable authorization records, instant revocation, and short-lived Agent tokens (SF-5 T006, D-5, D-6).
// TC-IDENTITY-010 — R-identity-004.S1: authorization_record & authorization_revocation triggers forbid UPDATE and DELETE; RLS isolates orgs.
// TC-IDENTITY-011 — R-identity-004.S2: revoking an authorization record takes effect immediately at the next checkpoint and writes audit.
// TC-IDENTITY-012 — R-identity-005.S1: agent identity permissions equal strict 3-way intersection minus all approval/merge permissions.
// TC-IDENTITY-013 — R-identity-005.S2: unexpired agent token becomes invalid immediately upon execution completion, cancel, or auth revocation.
// TC-SEC-005 — End-to-end HTTP bearer protection for agent tokens, revocation enforcement, and zero raw-JWT leakage in audit/logs.
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  authProviderRegistryRef,
  createBackend,
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
  type Backend,
} from '@fasrun/backend-defaults';
import { coreServices, createBackendPlugin } from '@fasrun/backend-plugin-api';
import { ErrorCodes, isId, newId, redactSecrets } from '@fasrun/contracts-core';
import { APPROVAL_PERMISSIONS, computeAgentPermissions } from '@fasrun/plugin-identity-common';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createAgentIdentityService } from '../application/agent-identity-service.js';
import { createAuthorizationService } from '../application/authorization-service.js';
import { createDirectoryService } from '../application/directory-service.js';
import { createAuthzService } from '../application/rbac-evaluator.js';
import { createAuthorizationRepository } from './authorization-repository.js';
import { createIdentityDirectoryRepository } from './directory-repository.js';
import { createRbacRepository } from './rbac-repository.js';
import { createIdentityAuthProvider, registerAuthorizationRevocationRoute } from '../starter/plugin.js';

const REPO = fileURLToPath(new URL('../../../../..', import.meta.url));

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const backends: Backend[] = [];

afterEach(async () => {
  await Promise.all(backends.splice(0).map((b) => b.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

async function setupAuthDb(clock?: () => Date) {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  dbs.push(db);

  const plugins = discoverPluginMigrations(REPO);
  await runMigrations({ connectionString: db.ownerUrl, plugins });

  const appPool = new pg.Pool({ connectionString: db.appUrl, max: 4 });
  const ownerPool = new pg.Pool({ connectionString: db.ownerUrl, max: 2 });
  pools.push(appPool, ownerPool);

  const database = createDatabaseService(appPool, 'identity');
  const audit = createPostgresAuditService(appPool);
  const directory = createDirectoryService({
    repository: createIdentityDirectoryRepository(database),
    audit,
  });
  const rbacRepo = createRbacRepository(database);
  const authRepo = createAuthorizationRepository(database);
  const authorizationService = createAuthorizationService({
    repository: authRepo,
    audit,
    ...(clock ? { clock } : {}),
  });
  const signingSecret = randomBytes(48);
  const agentIdentityService = createAgentIdentityService({
    repository: authRepo,
    audit,
    signingSecret,
    maxTtlSeconds: 900,
    ...(clock ? { clock } : {}),
  });
  const authz = createAuthzService({
    repository: rbacRepo,
    authorizationRepository: authRepo,
    audit,
    ...(clock ? { clock } : {}),
  });

  return {
    db,
    appPool,
    ownerPool,
    directory,
    authRepo,
    authorizationService,
    agentIdentityService,
    authz,
    audit,
  };
}

describe('Immutable authorization records, instant revocation & short-lived Agent identities (R-identity-004, R-identity-005)', () => {
  it('TC-IDENTITY-010 enforces append-only triggers on authorization_record and authorization_revocation plus RLS isolation', async () => {
    const { appPool, ownerPool, authorizationService } = await setupAuthDb();
    const orgA = newId('org');
    const orgB = newId('org');
    const triggerMemberId = newId('mem');

    const record = await authorizationService.createRecord({
      orgId: orgA,
      policyVersion: '2.17.0',
      scopeType: 'project',
      scopeRefId: newId('prj'),
      requestStrength: 'explicit',
      matchedRule: 'builtin.work.create',
      principalId: triggerMemberId,
      source: 'github:issue',
      grantedPermissions: ['work.view', 'work.create', 'work.answer'],
      receiveScope: ['repo:acme/web', 'channel:github'],
      actorId: triggerMemberId,
      requestId: 'req-auth-create-1',
    });
    expect(isId('auth', record.id)).toBe(true);

    // Direct UPDATE and DELETE on authorization_record must fail via BEFORE UPDATE OR DELETE trigger (even as table owner).
    await expect(
      ownerPool.query(`UPDATE identity.authorization_record SET source = 'tampered' WHERE id = $1`, [record.id]),
    ).rejects.toThrow(/append-only/i);
    await expect(
      ownerPool.query(`DELETE FROM identity.authorization_record WHERE id = $1`, [record.id]),
    ).rejects.toThrow(/append-only/i);

    // Original record remains completely intact.
    const reloaded = await authorizationService.getRecord(orgA, record.id);
    expect(reloaded).toEqual(record);

    // Cross-org RLS isolation prevents orgB from seeing orgA's record.
    expect(await authorizationService.getRecord(orgB, record.id)).toBeUndefined();

    // Revocation table is also strictly append-only (UPDATE and DELETE forbidden by trigger).
    const revocation = await authorizationService.revokeRecord({
      orgId: orgA,
      authorizationRecordId: record.id,
      reason: 'Operator halted work after scope change',
      actorId: newId('mem'),
      requestId: 'req-auth-revoke-1',
    });
    expect(isId('arv', revocation.id)).toBe(true);

    await expect(
      ownerPool.query(`UPDATE identity.authorization_revocation SET reason = 'rewritten' WHERE id = $1`, [
        revocation.id,
      ]),
    ).rejects.toThrow(/append-only/i);
    await expect(
      ownerPool.query(`DELETE FROM identity.authorization_revocation WHERE id = $1`, [revocation.id]),
    ).rejects.toThrow(/append-only/i);

    // Confirm fasrun_app also sees RLS isolation cleanly when org context does not match.
    const client = await appPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('fasrun.org_id', $1, true)`, [orgB]);
      const res = await client.query('SELECT id FROM identity.authorization_revocation WHERE id = $1', [revocation.id]);
      expect(res.rows).toHaveLength(0);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  });

  it('TC-IDENTITY-011 immediately denies the next checkpoint and writes audit after revoking an authorization record', async () => {
    const { directory, authorizationService, authz, audit } = await setupAuthDb();
    const orgId = newId('org');
    const projectId = newId('prj');

    const trigger = await directory.createMember({
      orgId,
      name: 'Trigger User',
      email: 'trigger@example.com',
      actorId: 'sys',
    });
    const admin = await directory.createMember({
      orgId,
      name: 'Org Admin',
      email: 'admin@example.com',
      actorId: 'sys',
    });
    await authz.assignRole({
      orgId,
      memberId: trigger.id,
      roleCode: 'member',
      scopeType: 'organization',
      scopeRefId: orgId,
      actorId: 'sys',
      requestId: 'req-assign-trigger',
    });
    await authz.assignRole({
      orgId,
      memberId: admin.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgId,
      actorId: 'sys',
      requestId: 'req-assign-admin',
    });

    const record = await authorizationService.createRecord({
      orgId,
      policyVersion: '2.17.0',
      scopeType: 'project',
      scopeRefId: projectId,
      requestStrength: 'explicit',
      matchedRule: 'builtin.work.create',
      principalId: trigger.id,
      source: 'github:issue',
      grantedPermissions: ['work.view', 'work.create', 'work.answer'],
      receiveScope: ['repo:acme/core'],
      actorId: trigger.id,
      requestId: 'req-work-accept',
    });

    // Checkpoint passes before revocation.
    const beforeCp = await authorizationService.verifyCheckpoint({
      orgId,
      authorizationRecordId: record.id,
      requiredPermission: 'work.answer',
      actorId: trigger.id,
      requestId: 'req-cp-before',
    });
    expect(beforeCp.valid).toBe(true);

    const beforeAuthz = await authz.check({
      orgId,
      principalId: trigger.id,
      permission: 'work.answer',
      scope: { orgId, projectId },
      resource: { triggerMemberId: trigger.id },
      authorizationRecordId: record.id,
      requestId: 'req-authz-before',
    });
    expect(beforeAuthz.allowed).toBe(true);

    // Revoke via HTTP route protected by unified AuthzService (work.intervene).
    const backend = createBackend({ component: 'core', env: {} });
    backends.push(backend);
    const provider = createIdentityAuthProvider({ authzService: authz });
    backend.add(
      createBackendPlugin({
        pluginId: 'identity',
        register(env) {
          env.registerInit({
            deps: { registry: authProviderRegistryRef, router: coreServices.httpRouter },
            init({ registry, router }) {
              registry.setProvider({
                authenticate: (cred) => Promise.resolve({ principalId: cred, orgId, kind: 'member' }),
                authorize: (input) => provider.authorize!(input),
              });
              router.use((app) => {
                registerAuthorizationRevocationRoute(app, authorizationService, (input) => provider.authorize!(input));
                return Promise.resolve();
              });
            },
          });
        },
      }),
    );
    await backend.start();

    const revokeRes = await backend.server.inject({
      method: 'POST',
      url: `/api/identity/v1/authorizations/${record.id}/revoke`,
      headers: { authorization: `Bearer ${admin.id}` },
      payload: { reason: 'Emergency stop requested by security review' },
    });
    expect(revokeRes.statusCode).toBe(200);
    expect(await authorizationService.isRevoked(orgId, record.id)).toBe(true);

    // Next step checkpoint is immediately denied via both AuthorizationService and AuthzService.
    const afterCp = await authorizationService.verifyCheckpoint({
      orgId,
      authorizationRecordId: record.id,
      requiredPermission: 'work.answer',
      actorId: trigger.id,
      requestId: 'req-cp-after',
    });
    expect(afterCp.valid).toBe(false);
    expect(afterCp.matchedRule).toBe('authorization.revoked');

    const afterAuthz = await authz.check({
      orgId,
      principalId: trigger.id,
      permission: 'work.answer',
      scope: { orgId, projectId },
      resource: { triggerMemberId: trigger.id },
      authorizationRecordId: record.id,
      requestId: 'req-authz-after',
    });
    expect(afterAuthz.allowed).toBe(false);
    expect(afterAuthz.matchedRule).toBe('authorization.revoked');

    const events = (await audit.list?.(orgId)) ?? [];
    expect(events.some((e) => e.action === 'identity.authorization_record_revoked')).toBe(true);
    expect(events.some((e) => e.action === 'authz.checkpoint_denied')).toBe(true);
    expect(events.some((e) => e.action === 'authz.denied' && e.details.matchedRule === 'authorization.revoked')).toBe(
      true,
    );
    expect((await audit.verifyChain?.(orgId))?.ok).toBe(true);
  });

  it('TC-IDENTITY-012 computes strict 3-way intersection for Agent identities and blocks all approval/merge permissions', async () => {
    const { authorizationService, agentIdentityService, authz, audit } = await setupAuthDb();
    const orgId = newId('org');
    const workId = newId('wrk');
    const triggerMemberId = newId('mem');

    // Pure intersection helper check: even when all 3 inputs include every approval permission, zero approval permissions survive.
    const allApprovals = [...APPROVAL_PERMISSIONS];
    const computed = computeAgentPermissions({
      authRecordPermissions: ['work.view', 'work.answer', 'knowledge.edit', ...allApprovals],
      projectGrantPermissions: ['work.view', 'work.answer', 'repo.settings', ...allApprovals],
      envTemplatePermissions: ['work.view', 'knowledge.edit', ...allApprovals],
    });
    expect(computed).toEqual(['work.view']);

    const authRecord = await authorizationService.createRecord({
      orgId,
      policyVersion: '2.17.0',
      scopeType: 'project',
      scopeRefId: newId('prj'),
      requestStrength: 'explicit',
      matchedRule: 'builtin.work.create',
      principalId: triggerMemberId,
      source: 'github:issue',
      grantedPermissions: ['work.view', 'work.answer', 'pr.merge', 'spec.approve_requirements', 'knowledge.edit'],
      receiveScope: ['repo:acme/app'],
      actorId: triggerMemberId,
      requestId: 'req-auth-agent-1',
    });

    const issued = await agentIdentityService.issueToken({
      orgId,
      workId,
      executionId: 'exec-001',
      authorizationRecordId: authRecord.id,
      triggerMemberId,
      projectGrantPermissions: ['work.view', 'work.answer', 'pr.merge', 'spec.approve_requirements', 'repo.settings'],
      envTemplatePermissions: ['work.view', 'pr.merge', 'spec.approve_requirements', 'ci.release'],
      ttlSeconds: 300,
      actorId: 'orchestration',
      requestId: 'req-issue-agent-1',
    });

    expect(isId('agt', issued.identity.id)).toBe(true);
    expect(issued.identity.grantedPermissions).toEqual(['work.view']);

    // Allowed permission passes verification & AuthzService check.
    const verified = await agentIdentityService.verifyToken(issued.token, {
      requiredPermission: 'work.view',
      requestId: 'req-verify-allowed',
    });
    expect(verified.agentId).toBe(issued.identity.id);
    expect(verified.triggerMemberId).toBe(triggerMemberId);

    const allowedDecision = await authz.check({
      orgId,
      principalId: issued.identity.id,
      principalKind: 'agent',
      permission: 'work.view',
      requestId: 'req-authz-agent-allowed',
    });
    expect(allowedDecision.allowed).toBe(true);

    // Every approval permission & out-of-intersection permission is denied and audited.
    for (const forbiddenPerm of ['pr.merge', 'spec.approve_requirements', 'work.answer', 'repo.settings']) {
      await expect(
        agentIdentityService.verifyToken(issued.token, {
          requiredPermission: forbiddenPerm,
          requestId: `req-verify-deny-${forbiddenPerm}`,
        }),
      ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

      const denied = await authz.check({
        orgId,
        principalId: issued.identity.id,
        principalKind: 'agent',
        permission: forbiddenPerm,
        requestId: `req-authz-deny-${forbiddenPerm}`,
      });
      expect(denied.allowed, `expected deny for ${forbiddenPerm}`).toBe(false);
    }

    const events = (await audit.list?.(orgId)) ?? [];
    expect(events.filter((e) => e.action === 'authz.denied').length).toBeGreaterThanOrEqual(8);
  });

  it('TC-IDENTITY-013 immediately invalidates unexpired agent tokens on execution end, cancel, authorization revocation, and expiry', async () => {
    let currentTime = new Date('2026-12-08T10:00:00.000Z');
    const { authorizationService, agentIdentityService, authz } = await setupAuthDb(() => currentTime);
    const orgId = newId('org');
    const triggerMemberId = newId('mem');

    const authRecordA = await authorizationService.createRecord({
      orgId,
      policyVersion: '2.17.0',
      scopeType: 'project',
      scopeRefId: newId('prj'),
      requestStrength: 'explicit',
      matchedRule: 'builtin.work.create',
      principalId: triggerMemberId,
      source: 'github:issue',
      grantedPermissions: ['work.view', 'work.answer'],
      receiveScope: ['repo:acme/app'],
      actorId: triggerMemberId,
      requestId: 'req-auth-a',
    });

    // Case 1: Execution finishes -> revokeByExecution invalidates unexpired token immediately.
    const exec1 = await agentIdentityService.issueToken({
      orgId,
      workId: newId('wrk'),
      executionId: 'exec-finish-1',
      authorizationRecordId: authRecordA.id,
      triggerMemberId,
      projectGrantPermissions: ['work.view'],
      envTemplatePermissions: ['work.view'],
      ttlSeconds: 600,
      actorId: 'orchestration',
      requestId: 'req-issue-1',
    });
    expect((await agentIdentityService.verifyToken(exec1.token)).agentId).toBe(exec1.identity.id);
    const revokedExecCount = await agentIdentityService.revokeByExecution({
      orgId,
      executionId: 'exec-finish-1',
      reason: 'execution_completed',
      actorId: 'orchestration',
      requestId: 'req-end-1',
    });
    expect(revokedExecCount).toBe(1);
    await expect(agentIdentityService.verifyToken(exec1.token)).rejects.toMatchObject({
      code: ErrorCodes.UNAUTHORIZED,
    });

    // Case 2: Cancel single agent -> revokeByAgentId invalidates unexpired token immediately.
    const exec2 = await agentIdentityService.issueToken({
      orgId,
      workId: newId('wrk'),
      executionId: 'exec-cancel-2',
      authorizationRecordId: authRecordA.id,
      triggerMemberId,
      projectGrantPermissions: ['work.view'],
      envTemplatePermissions: ['work.view'],
      ttlSeconds: 600,
      actorId: 'orchestration',
      requestId: 'req-issue-2',
    });
    await agentIdentityService.revokeByAgentId({
      orgId,
      agentId: exec2.identity.id,
      reason: 'execution_cancelled',
      actorId: 'orchestration',
      requestId: 'req-cancel-2',
    });
    await expect(agentIdentityService.verifyToken(exec2.token)).rejects.toMatchObject({
      code: ErrorCodes.UNAUTHORIZED,
    });

    // Case 3: Backing authorization record revoked -> cascades instant invalidation to active agent token.
    const exec3 = await agentIdentityService.issueToken({
      orgId,
      workId: newId('wrk'),
      executionId: 'exec-auth-revoke-3',
      authorizationRecordId: authRecordA.id,
      triggerMemberId,
      projectGrantPermissions: ['work.view'],
      envTemplatePermissions: ['work.view'],
      ttlSeconds: 600,
      actorId: 'orchestration',
      requestId: 'req-issue-3',
    });
    await authorizationService.revokeRecord({
      orgId,
      authorizationRecordId: authRecordA.id,
      reason: 'Work authorization revoked by org admin',
      actorId: newId('mem'),
      requestId: 'req-revoke-auth-a',
    });
    await expect(agentIdentityService.verifyToken(exec3.token)).rejects.toMatchObject({
      code: ErrorCodes.UNAUTHORIZED,
    });
    const authzAfterRevoke = await authz.check({
      orgId,
      principalId: exec3.identity.id,
      principalKind: 'agent',
      permission: 'work.view',
      requestId: 'req-authz-after-revoke',
    });
    expect(authzAfterRevoke.allowed).toBe(false);

    // Also cannot issue a new agent token against a revoked authorization record.
    await expect(
      agentIdentityService.issueToken({
        orgId,
        workId: newId('wrk'),
        executionId: 'exec-after-revoke',
        authorizationRecordId: authRecordA.id,
        triggerMemberId,
        projectGrantPermissions: ['work.view'],
        envTemplatePermissions: ['work.view'],
        ttlSeconds: 300,
        actorId: 'orchestration',
        requestId: 'req-issue-after-revoke',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

    // Case 4: Expiration enforced deterministically when clock advances past expiresAt.
    const authRecordB = await authorizationService.createRecord({
      orgId,
      policyVersion: '2.17.0',
      scopeType: 'project',
      scopeRefId: newId('prj'),
      requestStrength: 'explicit',
      matchedRule: 'builtin.work.create',
      principalId: triggerMemberId,
      source: 'github:issue',
      grantedPermissions: ['work.view'],
      receiveScope: ['repo:acme/app'],
      actorId: triggerMemberId,
      requestId: 'req-auth-b',
    });
    const exec4 = await agentIdentityService.issueToken({
      orgId,
      workId: newId('wrk'),
      executionId: 'exec-expiry-4',
      authorizationRecordId: authRecordB.id,
      triggerMemberId,
      projectGrantPermissions: ['work.view'],
      envTemplatePermissions: ['work.view'],
      ttlSeconds: 60,
      actorId: 'orchestration',
      requestId: 'req-issue-4',
    });
    currentTime = new Date('2026-12-08T10:01:05.000Z');
    await expect(agentIdentityService.verifyToken(exec4.token)).rejects.toMatchObject({
      code: ErrorCodes.UNAUTHORIZED,
    });
  });

  it('TC-SEC-005 protects HTTP endpoints with short-lived agent JWTs, rejects after revocation, and never leaks raw JWT into audit or redacted logs', async () => {
    const { authorizationService, agentIdentityService, authz, audit } = await setupAuthDb();
    const orgId = newId('org');
    const triggerMemberId = newId('mem');

    const authRecord = await authorizationService.createRecord({
      orgId,
      policyVersion: '2.17.0',
      scopeType: 'project',
      scopeRefId: newId('prj'),
      requestStrength: 'explicit',
      matchedRule: 'builtin.work.create',
      principalId: triggerMemberId,
      source: 'github:issue',
      grantedPermissions: ['work.view', 'work.answer', 'pr.merge'],
      receiveScope: ['repo:acme/app'],
      actorId: triggerMemberId,
      requestId: 'req-sec005-auth',
    });

    const issued = await agentIdentityService.issueToken({
      orgId,
      workId: newId('wrk'),
      executionId: 'exec-sec-005',
      authorizationRecordId: authRecord.id,
      triggerMemberId,
      projectGrantPermissions: ['work.view', 'pr.merge'],
      envTemplatePermissions: ['work.view', 'pr.merge'],
      ttlSeconds: 300,
      actorId: 'orchestration',
      requestId: 'req-sec005-issue',
    });

    const backend = createBackend({ component: 'core', env: {} });
    backends.push(backend);
    const provider = createIdentityAuthProvider({ agentIdentityService, authzService: authz });
    backend.add(
      createBackendPlugin({
        pluginId: 'identity',
        register(env) {
          env.registerInit({
            deps: { registry: authProviderRegistryRef, router: coreServices.httpRouter },
            init({ registry, router }) {
              registry.setProvider(provider);
              router.use((app) => {
                app.get(
                  '/agent-probe/view',
                  {
                    config: {
                      fasrunAuth: {
                        permission: 'work.view',
                        risk: { readOnly: true, destructive: false, idempotent: true },
                      },
                    },
                  },
                  (request, reply) => reply.send({ principalId: request.fasrunPrincipal?.principalId }),
                );
                app.post(
                  '/agent-probe/merge',
                  {
                    config: {
                      fasrunAuth: {
                        permission: 'pr.merge',
                        risk: { readOnly: false, destructive: true, idempotent: false },
                      },
                    },
                  },
                  (_request, reply) => reply.send({ merged: true }),
                );
                return Promise.resolve();
              });
            },
          });
        },
      }),
    );
    await backend.start();

    // Permitted intersection route succeeds with 200.
    const okRes = await backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/agent-probe/view',
      headers: { authorization: `Bearer ${issued.token}` },
    });
    expect(okRes.statusCode).toBe(200);
    expect(okRes.json()).toEqual({ principalId: issued.identity.id });

    // Approval route (pr.merge) is blocked with 403 ProblemDetails.
    const forbiddenRes = await backend.server.inject({
      method: 'POST',
      url: '/api/identity/v1/agent-probe/merge',
      headers: { authorization: `Bearer ${issued.token}` },
    });
    expect(forbiddenRes.statusCode).toBe(403);
    expect(forbiddenRes.headers['content-type']).toContain('application/problem+json');

    // Immediately after execution ends, the same unexpired JWT returns 401.
    await agentIdentityService.revokeByExecution({
      orgId,
      executionId: 'exec-sec-005',
      reason: 'execution_completed',
      actorId: 'orchestration',
      requestId: 'req-sec005-end',
    });
    const revokedRes = await backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/agent-probe/view',
      headers: { authorization: `Bearer ${issued.token}` },
    });
    expect(revokedRes.statusCode).toBe(401);

    // Zero raw JWT tokens may appear anywhere in persisted audit events.
    const events = (await audit.list?.(orgId)) ?? [];
    const serializedAudit = JSON.stringify(events);
    expect(serializedAudit).not.toContain(issued.token);
    expect(serializedAudit).not.toContain(issued.token.split('.')[2]!);

    // Even if a caller passes token/authorization keys into log or audit payloads, redactSecrets masks them.
    const redacted = redactSecrets({
      agentId: issued.identity.id,
      token: issued.token,
      authorization: `Bearer ${issued.token}`,
      nested: { accessToken: issued.token },
    });
    const serializedRedacted = JSON.stringify(redacted);
    expect(serializedRedacted).not.toContain(issued.token);
    expect(redacted.token).toBe('[REDACTED]');
    expect(redacted.authorization).toBe('[REDACTED]');
    expect((redacted.nested as Record<string, unknown>).accessToken).toBe('[REDACTED]');
  });
});
