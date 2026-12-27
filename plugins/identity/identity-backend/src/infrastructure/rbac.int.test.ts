import { PLATFORM_ORG_ID } from '@fasrun/contracts-core';
// PostgreSQL integration tests for RBAC assignment SoD, immediate effect, effective-permissions HTTP, and base-data sync (SF-5 T005, D-4).
// TC-IDENTITY-008 — R-identity-003.S2: platform_admin + platform_auditor assignment conflict blocked and audited.
// TC-IDENTITY-009 — R-identity-003.S3: role changes take effect immediately and match GET /api/identity/v1/effective-permissions.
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
import { ErrorCodes, newId } from '@fasrun/contracts-core';
import { PERMISSION_POINTS } from '@fasrun/plugin-identity-common';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createDirectoryService } from '../application/directory-service.js';
import { createAuthzService } from '../application/rbac-evaluator.js';
import { IDENTITY_PERMISSION_MATRIX_BASE_DATA } from './base-data.js';
import { createIdentityDirectoryRepository } from './directory-repository.js';
import { createRbacRepository } from './rbac-repository.js';
import { registerEffectivePermissionsRoute } from '../starter/plugin.js';

const REPO = fileURLToPath(new URL('../../../../..', import.meta.url));

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const backends: Backend[] = [];

afterEach(async () => {
  await Promise.all(backends.splice(0).map((b) => b.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

async function setupRbacDb() {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  dbs.push(db);

  const plugins = discoverPluginMigrations(REPO).map((p) =>
    p.schema === 'identity' ? { ...p, baseData: [IDENTITY_PERMISSION_MATRIX_BASE_DATA] } : p,
  );
  const migrateResult = await runMigrations({ connectionString: db.ownerUrl, plugins });
  expect(migrateResult.baseDataSynced).toContainEqual(
    expect.objectContaining({ schema: 'identity', key: 'identity.permission_matrix', status: 'synced' }),
  );

  // Second run skips base data idempotently
  const secondRun = await runMigrations({ connectionString: db.ownerUrl, plugins });
  expect(secondRun.baseDataSynced).toContainEqual(
    expect.objectContaining({ schema: 'identity', key: 'identity.permission_matrix', status: 'skipped' }),
  );

  const appPool = new pg.Pool({ connectionString: db.appUrl, max: 4 });
  pools.push(appPool);

  const database = createDatabaseService(appPool, 'identity');
  const audit = createPostgresAuditService(appPool);
  const directory = createDirectoryService({
    repository: createIdentityDirectoryRepository(database),
    audit,
  });
  const rbacRepo = createRbacRepository(database);
  const authz = createAuthzService({ repository: rbacRepo, audit });
  return { db, appPool, directory, rbacRepo, authz, audit };
}

describe('RBAC PostgreSQL integration (R-identity-003)', () => {
  it('TC-IDENTITY-008 blocks assigning platform_admin and platform_auditor to the same member and writes audit', async () => {
    const { directory, rbacRepo, authz, audit } = await setupRbacDb();
    const orgId = PLATFORM_ORG_ID;
    const alice = await directory.createMember({
      orgId,
      name: 'Alice',
      email: 'alice@example.com',
      actorId: 'sys',
    });

    await rbacRepo.insertRoleAssignment({
      orgId,
      memberId: alice.id,
      roleCode: 'platform_admin',
      scopeType: 'platform',
      scopeRefId: orgId,
      createdBy: 'sys',
    });
    await expect(
      authz.assignRole({
        orgId,
        memberId: alice.id,
        roleCode: 'platform_auditor',
        scopeType: 'platform',
        scopeRefId: 'plt_01J00000000000000000000001',
        actorId: alice.id,
        requestId: 'req-assign-2',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONFLICT });

    const events = (await audit.list?.(orgId)) ?? [];
    expect(events.some((e) => e.action === 'identity.role_assignment_denied_sod')).toBe(true);
  });

  it('TC-IDENTITY-009 applies role grant and revocation immediately and matches GET /api/identity/v1/effective-permissions', async () => {
    const { directory, authz, audit } = await setupRbacDb();
    const orgId = newId('org');
    const team = await directory.createTeam({ orgId, name: 'Payments', slug: 'payments', actorId: 'admin_1' });
    const bob = await directory.createMember({
      orgId,
      name: 'Bob',
      email: 'bob@example.com',
      actorId: 'admin_1',
    });

    // Give Bob baseline member role + mount effective-permissions HTTP endpoint
    await authz.assignRole({
      orgId,
      memberId: bob.id,
      roleCode: 'member',
      scopeType: 'team',
      scopeRefId: team.id,
      actorId: 'admin_1',
      requestId: 'req-mem',
    });

    const backend = createBackend({ component: 'core', env: {} });
    backends.push(backend);
    backend.add(
      createBackendPlugin({
        pluginId: 'identity',
        register(env) {
          env.registerInit({
            deps: { registry: authProviderRegistryRef, router: coreServices.httpRouter },
            init({ registry, router }) {
              registry.setProvider({
                authenticate: (token) =>
                  token === 'bob-token'
                    ? Promise.resolve({ principalId: bob.id, orgId, kind: 'member' })
                    : Promise.reject(new Error('invalid')),
                authorize: async ({ principal, permission }) => {
                  const decision = await authz.check({
                    orgId: principal.orgId,
                    principalId: principal.principalId,
                    permission,
                    scope: { orgId: principal.orgId, teamId: team.id },
                    requestId: 'http-authz',
                  });
                  return {
                    allowed: decision.allowed,
                    ...(decision.matchedRule ? { matchedRule: decision.matchedRule } : {}),
                    ...(decision.reason ? { reason: decision.reason } : {}),
                  };
                },
              });
              router.use((app) => {
                registerEffectivePermissionsRoute(app, authz);
                return Promise.resolve();
              });
            },
          });
        },
      }),
    );
    await backend.start();

    // Initially Bob (member) cannot work.transfer
    const beforeCheck = await authz.check({
      orgId,
      principalId: bob.id,
      permission: 'work.transfer',
      scope: { orgId, teamId: team.id },
      requestId: 'req-before',
    });
    expect(beforeCheck.allowed).toBe(false);

    // Grant team_lead -> immediately allowed in both check() and HTTP /effective-permissions
    const leadAssignment = await authz.assignRole({
      orgId,
      memberId: bob.id,
      roleCode: 'team_lead',
      scopeType: 'team',
      scopeRefId: team.id,
      actorId: 'admin_1',
      requestId: 'req-grant',
    });

    const afterGrant = await authz.check({
      orgId,
      principalId: bob.id,
      permission: 'work.transfer',
      scope: { orgId, teamId: team.id },
      requestId: 'req-after-grant',
    });
    expect(afterGrant.allowed).toBe(true);

    const httpAfterGrant = await backend.server.inject({
      method: 'GET',
      url: `/api/identity/v1/effective-permissions?scopeType=team&scopeRefId=${team.id}`,
      headers: { authorization: 'Bearer bob-token' },
    });
    expect(httpAfterGrant.statusCode).toBe(200);
    const bodyGrant = httpAfterGrant.json<{
      roles: string[];
      permissions: Array<{ permission: string; allowed: boolean; pendingObjectChecks: string[] }>;
    }>();
    expect(bodyGrant.roles).toEqual(['member', 'team_lead']);
    expect(bodyGrant.permissions).toHaveLength(PERMISSION_POINTS.length);
    expect(bodyGrant.permissions.find((p) => p.permission === 'work.transfer')?.allowed).toBe(true);
    expect(bodyGrant.permissions.find((p) => p.permission === 'pr.review')?.pendingObjectChecks).toContain(
      'not_trigger',
    );

    // Revoke team_lead -> immediately denied in BOTH check() and HTTP /effective-permissions + audited
    await authz.revokeRoleAssignment({
      orgId,
      assignmentId: leadAssignment.id,
      actorId: 'admin_1',
      requestId: 'req-revoke',
    });

    const afterRevoke = await authz.check({
      orgId,
      principalId: bob.id,
      permission: 'work.transfer',
      scope: { orgId, teamId: team.id },
      requestId: 'req-after-revoke',
    });
    expect(afterRevoke.allowed).toBe(false);
    expect(afterRevoke.matchedRule).toBe('rbac.default_deny');

    const httpAfterRevoke = await backend.server.inject({
      method: 'GET',
      url: `/api/identity/v1/effective-permissions?scopeType=team&scopeRefId=${team.id}`,
      headers: { authorization: 'Bearer bob-token' },
    });
    expect(httpAfterRevoke.statusCode).toBe(200);
    const bodyRevoke = httpAfterRevoke.json<{
      roles: string[];
      permissions: Array<{ permission: string; allowed: boolean }>;
    }>();
    expect(bodyRevoke.roles).toEqual(['member']);
    expect(bodyRevoke.permissions.find((p) => p.permission === 'work.transfer')?.allowed).toBe(false);

    const auditEvents = (await audit.list?.(orgId)) ?? [];
    expect(auditEvents.filter((e) => e.action === 'authz.denied').length).toBeGreaterThanOrEqual(2);
    expect(await audit.verifyChain?.(orgId)).toMatchObject({ ok: true });
  });
});
