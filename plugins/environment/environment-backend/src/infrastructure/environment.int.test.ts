// PostgreSQL integration tests for environment migrations, RLS isolation, append-only revocation trigger, and node version policy (SF-6 T001, D-1, R-environment-001).
// TC-ENVIRONMENT-001 — R-environment-001.S1: env template & node declaration registration, org RLS isolation, online retrieval, and append-only cert revocation.
// TC-ENVIRONMENT-002 — R-environment-001.S2: outdated/unsupported node version marked incompatible with upgrade hint and excluded from eligible online nodes.
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import { ErrorCodes, isId, newId } from '@fasrun/contracts-core';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createNodeRegistryService } from '../application/node-registry-service.js';
import { createEnvironmentRepository } from './environment-repository.js';

const REPO = fileURLToPath(new URL('../../../../..', import.meta.url));

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];

afterEach(async () => {
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

async function setupMigratedDb() {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  dbs.push(db);
  await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });
  const appPool = new pg.Pool({ connectionString: db.appUrl, max: 4 });
  const ownerPool = new pg.Pool({ connectionString: db.ownerUrl, max: 2 });
  pools.push(appPool, ownerPool);
  return { db, appPool, ownerPool };
}

describe('Environment PostgreSQL repository, RLS isolation, and node version policy (R-environment-001)', () => {
  it('TC-ENVIRONMENT-001 registers env templates and nodes, enforces cross-org RLS, lists online nodes, and guards append-only revocations', async () => {
    const { appPool, ownerPool } = await setupMigratedDb();
    const envDb = createDatabaseService(appPool, 'environment');
    const repo = createEnvironmentRepository(envDb);
    const audit = createPostgresAuditService(appPool);
    const registry = createNodeRegistryService({
      repository: repo,
      audit,
      versionPolicy: { minSupportedVersion: '0.2.0', maxSupportedVersion: '2.0.0' },
    });

    const orgA = newId('org');
    const orgB = newId('org');
    const alice = newId('mem');
    const bob = newId('mem');

    const tpl = await registry.createEnvTemplate({
      orgId: orgA,
      actorId: alice,
      requestId: 'req-env-001',
      template: {
        name: 'default-fullstack',
        templateVersion: '1.0.0',
        executorChain: [
          { executor: 'claude-code', maxAttempts: 2, model: 'claude-sonnet-4-6' },
          { executor: 'codex', maxAttempts: 2, model: 'gpt-5-codex' },
          { executor: 'agy', maxAttempts: 2, model: 'gemini-2.5-pro' },
        ],
        callModePreference: 'personal_first',
        allowApiFallback: true,
        requiredLabels: { os: 'macos', runtime: 'node24' },
        allowedDomains: ['api.github.com', 'registry.npmjs.org'],
        allowedTools: ['read_file', 'edit_file', 'run_command'],
        allowedModels: ['claude-sonnet-4-6', 'gpt-5-codex', 'gemini-2.5-pro'],
        preHooks: [{ name: 'install-deps', command: 'pnpm install --frozen-lockfile', timeoutSeconds: 180 }],
        postHooks: [{ name: 'lint', command: 'pnpm lint', timeoutSeconds: 120 }],
        e2eConfig: { command: 'pnpm test:e2e', timeoutSeconds: 300, captureEvidence: true },
        timeoutSeconds: 3600,
      },
    });

    expect(isId('env', tpl.id)).toBe(true);
    expect(tpl.executorChain.map((e) => e.executor)).toEqual(['claude-code', 'codex', 'agy']);
    expect(await registry.getEnvTemplate(orgA, tpl.id)).toMatchObject({ id: tpl.id, name: 'default-fullstack' });
    expect(await registry.listEnvTemplates(orgA)).toHaveLength(1);

    // Register compatible node in Org A and Org B
    const regA = await registry.registerOrUpdateNode({
      orgId: orgA,
      actorId: alice,
      requestId: 'req-node-a',
      declaration: {
        name: 'alice-macbook-pro',
        ownerMemberId: alice,
        teamIds: [newId('tea')],
        nodeVersion: '0.5.0',
        executors: [
          { executor: 'claude-code', version: '2.1.327', personalSubscriptionLoggedIn: true },
          { executor: 'codex', version: '0.174.0', personalSubscriptionLoggedIn: true },
          { executor: 'agy', version: '1.5.26', personalSubscriptionLoggedIn: true },
        ],
        enabledCallModes: ['personal_subscription', 'team_api'],
        labels: { os: 'macos', runtime: 'node24' },
        cachedRepos: ['acme/web'],
        maxConcurrency: 2,
        certFingerprint: 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      },
    });

    expect(regA.accepted).toBe(true);
    expect(regA.versionCheck).toEqual({ compatible: true, nodeVersion: '0.5.0' });
    expect(isId('nod', regA.node.id)).toBe(true);
    expect(regA.node.status).toBe('online');

    const regB = await registry.registerOrUpdateNode({
      orgId: orgB,
      actorId: bob,
      requestId: 'req-node-b',
      declaration: {
        name: 'bob-linux-runner',
        ownerMemberId: bob,
        teamIds: [],
        nodeVersion: '0.5.0',
        executors: [{ executor: 'agy', version: '1.5.26', personalSubscriptionLoggedIn: false }],
        enabledCallModes: ['team_api'],
        labels: { os: 'linux' },
        cachedRepos: [],
        maxConcurrency: 4,
        certFingerprint: 'sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      },
    });
    expect(regB.accepted).toBe(true);

    // Create an execution_run in Org A to verify RLS on execution_run too
    const runA = await repo.createRun({
      orgId: orgA,
      workId: newId('wrk'),
      stepRunId: newId('stp'),
      attemptNumber: 1,
      executorKey: 'agy',
      callMode: 'personal_subscription',
      nodeId: regA.node.id,
      branchName: 'fasrun/wrk_demo/attempt-1',
      status: 'running',
      createdBy: alice,
    });
    expect(isId('run', runA.id)).toBe(true);
    await expect(
      repo.revokeNodeCertificate({
        orgId: orgA,
        nodeId: regA.node.id,
        certFingerprint: regA.node.certFingerprint,
        reason: 'owner',
        revokedBy: alice,
        ownerRevision: 0,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONFLICT });
    expect(await repo.isCertificateRevoked(orgA, regA.node.certFingerprint)).toBe(false);

    // Cross-org RLS isolation: Org B cannot read Org A's templates, nodes, or runs (and vice versa)
    expect(await registry.getEnvTemplate(orgB, tpl.id)).toBeUndefined();
    expect(await registry.listEnvTemplates(orgB)).toEqual([]);
    expect(await registry.getNode(orgB, regA.node.id)).toBeUndefined();
    expect((await registry.listEligibleOnlineNodes(orgA)).map((n) => n.id)).toEqual([regA.node.id]);
    expect((await registry.listEligibleOnlineNodes(orgB)).map((n) => n.id)).toEqual([regB.node.id]);
    expect(await repo.findRunById(orgB, runA.id)).toBeUndefined();

    // Revoke Org A node certificate: marks node revoked, removes from eligible list, blocks re-registration
    const revocation = await registry.revokeNodeCertificate({
      orgId: orgA,
      nodeId: regA.node.id,
      reason: 'Laptop lost; revoking node mTLS certificate immediately',
      actorId: alice,
      requestId: 'req-revoke-a',
    });
    expect(isId('ncr', revocation.id)).toBe(true);
    expect(await registry.listEligibleOnlineNodes(orgA)).toEqual([]);
    expect((await registry.getNode(orgA, regA.node.id))?.status).toBe('revoked');
    expect(await repo.listCertificateRevocations(orgB)).toEqual([]);

    await expect(
      registry.registerOrUpdateNode({
        orgId: orgA,
        actorId: alice,
        requestId: 'req-rereg-revoked',
        declaration: {
          name: 'alice-macbook-pro',
          ownerMemberId: alice,
          teamIds: [],
          nodeVersion: '0.5.0',
          executors: [{ executor: 'claude-code', version: '2.1.327', personalSubscriptionLoggedIn: true }],
          enabledCallModes: ['personal_subscription'],
          labels: {},
          cachedRepos: [],
          maxConcurrency: 2,
          certFingerprint: regA.node.certFingerprint,
        },
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

    // Append-only trigger on environment.node_certificate_revocation forbids UPDATE and DELETE even for owner role
    await expect(
      ownerPool.query(`UPDATE environment.node_certificate_revocation SET reason = 'tampered' WHERE id = $1`, [
        revocation.id,
      ]),
    ).rejects.toMatchObject({ code: '23001' });

    await expect(
      ownerPool.query(`DELETE FROM environment.node_certificate_revocation WHERE id = $1`, [revocation.id]),
    ).rejects.toMatchObject({ code: '23001' });
  });

  it('TC-ENVIRONMENT-002 marks outdated or unsupported node versions incompatible with upgrade hint and excludes them until upgraded', async () => {
    const { appPool } = await setupMigratedDb();
    const envDb = createDatabaseService(appPool, 'environment');
    const repo = createEnvironmentRepository(envDb);
    const audit = createPostgresAuditService(appPool);
    const registry = createNodeRegistryService({
      repository: repo,
      audit,
      versionPolicy: { minSupportedVersion: '0.2.0', maxSupportedVersion: '2.0.0' },
    });

    const orgId = newId('org');
    const owner = newId('mem');
    const certFp = 'sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc';

    // Outdated node version (< 0.2.0) -> incompatible + upgradeHint + excluded from eligible online nodes
    const outdated = await registry.registerOrUpdateNode({
      orgId,
      actorId: owner,
      requestId: 'req-old-node',
      declaration: {
        name: 'old-mac-node',
        ownerMemberId: owner,
        teamIds: [],
        nodeVersion: '0.0.9',
        executors: [{ executor: 'claude-code', version: '2.1.0', personalSubscriptionLoggedIn: true }],
        enabledCallModes: ['personal_subscription'],
        labels: { os: 'macos' },
        cachedRepos: [],
        maxConcurrency: 2,
        certFingerprint: certFp,
      },
    });

    expect(outdated.accepted).toBe(false);
    expect(outdated.node.status).toBe('incompatible');
    expect(outdated.versionCheck).toMatchObject({
      compatible: false,
      nodeVersion: '0.0.9',
      reason: 'below_minimum',
    });
    if (!outdated.versionCheck.compatible) {
      expect(outdated.versionCheck.upgradeHint).toContain('0.2.0');
    }
    expect(await registry.listEligibleOnlineNodes(orgId)).toEqual([]);

    // Unsupported too-new version (> 2.0.0) -> incompatible + upgradeHint
    const tooNew = await registry.registerOrUpdateNode({
      orgId,
      actorId: owner,
      requestId: 'req-future-node',
      declaration: {
        name: 'future-node',
        ownerMemberId: owner,
        teamIds: [],
        nodeVersion: '3.0.0',
        executors: [{ executor: 'agy', version: '2.0.0', personalSubscriptionLoggedIn: false }],
        enabledCallModes: ['team_api'],
        labels: {},
        cachedRepos: [],
        maxConcurrency: 2,
        certFingerprint: 'sha256:dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd',
      },
    });
    expect(tooNew.accepted).toBe(false);
    expect(tooNew.node.status).toBe('incompatible');
    expect(tooNew.versionCheck).toMatchObject({ compatible: false, reason: 'above_maximum' });
    expect(await registry.listEligibleOnlineNodes(orgId)).toEqual([]);

    // After upgrading the outdated node to a supported version, re-registration marks it online & eligible
    const upgraded = await registry.registerOrUpdateNode({
      orgId,
      actorId: owner,
      requestId: 'req-upgraded-node',
      declaration: {
        name: 'old-mac-node',
        ownerMemberId: owner,
        teamIds: [],
        nodeVersion: '0.3.0',
        executors: [{ executor: 'claude-code', version: '2.1.327', personalSubscriptionLoggedIn: true }],
        enabledCallModes: ['personal_subscription', 'team_api'],
        labels: { os: 'macos' },
        cachedRepos: [],
        maxConcurrency: 2,
        certFingerprint: certFp,
      },
    });

    expect(upgraded.accepted).toBe(true);
    expect(upgraded.node.id).toBe(outdated.node.id);
    expect(upgraded.node.status).toBe('online');
    expect(upgraded.node.version).toBe(2);
    expect((await registry.listEligibleOnlineNodes(orgId)).map((n) => n.id)).toEqual([outdated.node.id]);

    // If the control plane later raises minSupportedVersion, listEligibleOnlineNodes filters out older nodes immediately
    const stricterRegistry = createNodeRegistryService({
      repository: repo,
      versionPolicy: { minSupportedVersion: '0.4.0', maxSupportedVersion: '2.0.0' },
    });
    expect(await stricterRegistry.listEligibleOnlineNodes(orgId)).toEqual([]);
  });
});
