// Real mTLS gRPC + PostgreSQL integration tests for FASRUN-NODE-SVC bidirectional streaming (SF-6 T002, D-2, R-environment-002).
// TC-ENVIRONMENT-003 — R-environment-002.S1: reconnect resumes from last acked seq with zero duplicates and zero loss.
// TC-DSP-001 — 45s without message triggers heartbeat timeout, marks node offline, and re-queues active runs via infra retry.
// TC-DSP-002 — R-environment-002.S2: certificate revocation immediately terminates active stream and rejects new connections with audit.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import { isId, newId } from '@fasrun/contracts-core';
import type { ExecutionNodeDeclaration, NodeStreamFrame } from '@fasrun/plugin-environment-common';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import * as grpc from '@grpc/grpc-js';
import pg from 'pg';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createNodeRegistryService } from '../application/node-registry-service.js';
import { createEnvironmentRepository } from './environment-repository.js';
import { computePemCertFingerprint256 } from './grpc-protocol.js';
import { createNodeGrpcClient, type NodeGrpcClient } from './node-grpc-client.js';
import { createNodeGrpcServer, type InfraRetryEvent, type NodeGrpcServer } from './node-grpc-server.js';

const REPO = fileURLToPath(new URL('../../../../..', import.meta.url));

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const servers: NodeGrpcServer[] = [];
const clients: NodeGrpcClient[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.stop().catch(() => undefined)));
  await Promise.all(servers.splice(0).map((s) => s.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

interface EphemeralMtlsBundle {
  readonly caCertPem: Buffer;
  readonly serverCertPem: Buffer;
  readonly serverKeyPem: Buffer;
  readonly clientCertPem: Buffer;
  readonly clientKeyPem: Buffer;
  readonly clientFingerprint: string;
  readonly rogueClientCertPem: Buffer;
  readonly rogueClientKeyPem: Buffer;
}

function generateEphemeralMtlsCerts(): EphemeralMtlsBundle {
  const dir = mkdtempSync(join(tmpdir(), 'fasrun-mtls-test-'));
  tempDirs.push(dir);

  const openssl = (args: string[]) => execFileSync('openssl', args, { cwd: dir, stdio: 'pipe' });

  // Trusted CA
  openssl([
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    'ca.key',
    '-out',
    'ca.crt',
    '-days',
    '1',
    '-subj',
    '/CN=fasrun-test-ca',
  ]);

  // Server cert with SAN for localhost and 127.0.0.1
  const serverExt = join(dir, 'server.ext');
  writeFileSync(serverExt, 'subjectAltName=DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth\n', 'utf8');
  openssl([
    'req',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    'server.key',
    '-out',
    'server.csr',
    '-subj',
    '/CN=localhost',
  ]);
  openssl([
    'x509',
    '-req',
    '-in',
    'server.csr',
    '-CA',
    'ca.crt',
    '-CAkey',
    'ca.key',
    '-CAcreateserial',
    '-out',
    'server.crt',
    '-days',
    '1',
    '-extfile',
    serverExt,
  ]);

  // Trusted client cert
  const clientExt = join(dir, 'client.ext');
  writeFileSync(clientExt, 'extendedKeyUsage=clientAuth\n', 'utf8');
  openssl([
    'req',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    'client.key',
    '-out',
    'client.csr',
    '-subj',
    '/CN=node-alice',
  ]);
  openssl([
    'x509',
    '-req',
    '-in',
    'client.csr',
    '-CA',
    'ca.crt',
    '-CAkey',
    'ca.key',
    '-CAcreateserial',
    '-out',
    'client.crt',
    '-days',
    '1',
    '-extfile',
    clientExt,
  ]);

  // Untrusted rogue CA + client cert
  openssl([
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    'rogue-ca.key',
    '-out',
    'rogue-ca.crt',
    '-days',
    '1',
    '-subj',
    '/CN=rogue-ca',
  ]);
  openssl([
    'req',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    'rogue-client.key',
    '-out',
    'rogue-client.csr',
    '-subj',
    '/CN=rogue-node',
  ]);
  openssl([
    'x509',
    '-req',
    '-in',
    'rogue-client.csr',
    '-CA',
    'rogue-ca.crt',
    '-CAkey',
    'rogue-ca.key',
    '-CAcreateserial',
    '-out',
    'rogue-client.crt',
    '-days',
    '1',
    '-extfile',
    clientExt,
  ]);

  const clientCertPem = readFileSync(join(dir, 'client.crt'));
  return {
    caCertPem: readFileSync(join(dir, 'ca.crt')),
    serverCertPem: readFileSync(join(dir, 'server.crt')),
    serverKeyPem: readFileSync(join(dir, 'server.key')),
    clientCertPem,
    clientKeyPem: readFileSync(join(dir, 'client.key')),
    clientFingerprint: computePemCertFingerprint256(clientCertPem),
    rogueClientCertPem: readFileSync(join(dir, 'rogue-client.crt')),
    rogueClientKeyPem: readFileSync(join(dir, 'rogue-client.key')),
  };
}

async function waitFor(predicate: () => boolean | Promise<boolean>, timeoutMs = 8_000, intervalMs = 25): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`Condition not met within ${timeoutMs}ms`);
}

async function setupMigratedDb() {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  dbs.push(db);
  await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });
  const appPool = new pg.Pool({ connectionString: db.appUrl, max: 4 });
  pools.push(appPool);
  return { db, appPool };
}

function makeDeclaration(
  ownerMemberId: string,
  certFingerprint: string,
  nodeVersion = '0.5.0',
): ExecutionNodeDeclaration {
  return {
    name: 'alice-workstation',
    ownerMemberId,
    teamIds: [newId('tea')],
    nodeVersion,
    executors: [
      { executor: 'claude-code', version: '2.1.327', personalSubscriptionLoggedIn: true },
      { executor: 'codex', version: '0.174.0', personalSubscriptionLoggedIn: true },
      { executor: 'agy', version: '1.5.26', personalSubscriptionLoggedIn: true },
    ],
    enabledCallModes: ['personal_subscription', 'team_api'],
    labels: { os: 'macos' },
    cachedRepos: ['acme/web'],
    maxConcurrency: 2,
    certFingerprint,
  };
}

describe('FASRUN-NODE-SVC mTLS gRPC stream, sequence resume, heartbeat timeout, and cert revocation (R-environment-002)', () => {
  it('TC-ENVIRONMENT-003 resumes bidirectional streams from last acked seq across disconnects with zero duplicates and zero loss', async () => {
    const { appPool } = await setupMigratedDb();
    const certs = generateEphemeralMtlsCerts();
    const repo = createEnvironmentRepository(createDatabaseService(appPool, 'environment'));
    const audit = createPostgresAuditService(appPool);
    const registry = createNodeRegistryService({ repository: repo, audit });

    const orgId = newId('org');
    const owner = newId('mem');
    const serverReceived: NodeStreamFrame[] = [];
    const clientReceived: NodeStreamFrame[] = [];

    const server = createNodeGrpcServer({
      allowUnenrolledCerts: true,
      host: '127.0.0.1',
      port: 0,
      tls: {
        caCertPem: certs.caCertPem,
        serverCertPem: certs.serverCertPem,
        serverKeyPem: certs.serverKeyPem,
      },
      repository: repo,
      registry,
      audit,
      heartbeatScanIntervalMs: 0,
      onFrameReceived: ({ frame }) => {
        if (frame.kind !== 'heartbeat') {
          serverReceived.push(frame);
        }
      },
    });
    servers.push(server);
    const { port } = await server.start();

    let reconnects = 0;
    const client = createNodeGrpcClient({
      target: `127.0.0.1:${port}`,
      orgId,
      declaration: makeDeclaration(owner, certs.clientFingerprint),
      tls: {
        caCertPem: certs.caCertPem,
        clientCertPem: certs.clientCertPem,
        clientKeyPem: certs.clientKeyPem,
        serverNameOverride: 'localhost',
      },
      heartbeatIntervalMs: 0,
      reconnectInitialDelayMs: 50,
      onConnected: ({ reconnectCount }) => {
        reconnects = reconnectCount;
      },
      onFrameReceived: (frame) => {
        clientReceived.push(frame);
      },
    });
    clients.push(client);

    await client.start();
    const nodeId = await client.waitForConnected();
    expect(isId('nod', nodeId)).toBe(true);
    expect(server.isNodeConnected(nodeId)).toBe(true);

    // Create an execution_run to verify DB lastSeqAcked advances
    const run = await repo.createRun({
      orgId,
      workId: newId('wrk'),
      stepRunId: newId('stp'),
      attemptNumber: 1,
      executorKey: 'agy',
      callMode: 'personal_subscription',
      nodeId,
      branchName: 'fasrun/wrk_seq/attempt-1',
      status: 'running',
      createdBy: owner,
    });

    // Phase 1: Exchange initial frames before drop
    server.sendToNode(nodeId, { kind: 'dispatch', runId: run.id, payload: { step: 's1' } });
    client.sendFrame({ kind: 'log', runId: run.id, payload: { line: 'c1' } });
    await waitFor(() => clientReceived.length === 1 && serverReceived.length === 1);

    // Phase 2: Drop next client ack so server thinks seq=2 wasn't acked, then abruptly cut the stream
    client.setDropNextAcks(1);
    server.sendToNode(nodeId, { kind: 'dispatch', runId: run.id, payload: { step: 's2' } });
    await waitFor(() => clientReceived.length === 2);

    // Simulate network drop; enqueue frames in BOTH directions while disconnected!
    client.forceDropStream();
    server.sendToNode(nodeId, { kind: 'dispatch', runId: run.id, payload: { step: 's3' } });
    server.sendToNode(nodeId, { kind: 'dispatch', runId: run.id, payload: { step: 's4' } });
    client.sendFrame({ kind: 'log', runId: run.id, payload: { line: 'c2' } });
    client.sendFrame({ kind: 'telemetry', runId: run.id, payload: { tokens: 420 } });

    // Wait for automatic reconnect and full replay delivery
    await waitFor(() => reconnects >= 1 && clientReceived.length === 4 && serverReceived.length === 3);

    // Verify ZERO duplicates and ZERO losses in exact monotonic sequence order on BOTH sides
    expect(clientReceived.map((f) => f.seq)).toEqual([1, 2, 3, 4]);
    expect(clientReceived.map((f) => f.payload['step'])).toEqual(['s1', 's2', 's3', 's4']);
    expect(serverReceived.map((f) => f.seq)).toEqual([1, 2, 3]);
    expect(serverReceived.map((f) => f.kind)).toEqual(['log', 'log', 'telemetry']);

    // Verify DB persisted monotonic lastSeqAcked on execution_run
    await waitFor(async () => (await repo.findRunById(orgId, run.id))?.lastSeqAcked === 3);
    expect((await repo.findRunById(orgId, run.id))?.lastSeqAcked).toBe(3);
  });

  it('rejects an unregistered raw mTLS client certificate in another organization', async () => {
    const { appPool } = await setupMigratedDb();
    const certs = generateEphemeralMtlsCerts();
    const repository = createEnvironmentRepository(createDatabaseService(appPool, 'environment'));
    const audit = createPostgresAuditService(appPool);
    const server = createNodeGrpcServer({
      tls: certs,
      repository,
      registry: createNodeRegistryService({ repository, audit }),
      audit,
      heartbeatScanIntervalMs: 0,
    });
    servers.push(server);
    const { port } = await server.start();
    const declaration = makeDeclaration(newId('mem'), certs.clientFingerprint);
    await repository.upsertNodeByCertFingerprint({
      orgId: newId('org'),
      declaration,
      status: 'offline',
      createdBy: declaration.ownerMemberId,
    });
    const client = createNodeGrpcClient({
      target: '127.0.0.1:' + port,
      orgId: newId('org'),
      declaration,
      tls: { ...certs, serverNameOverride: 'localhost' },
      autoReconnect: false,
    });
    clients.push(client);
    await client.start();
    await expect(client.waitForConnected(5000)).rejects.toMatchObject({ code: grpc.status.PERMISSION_DENIED });
  });
  it('TC-ENVIRONMENT-003 resets both sequence directions when the same node restarts on a live server', async () => {
    const { appPool } = await setupMigratedDb();
    const certs = generateEphemeralMtlsCerts();
    const repository = createEnvironmentRepository(createDatabaseService(appPool, 'environment'));
    const audit = createPostgresAuditService(appPool);
    const received: NodeStreamFrame[] = [];
    const server = createNodeGrpcServer({
      allowUnenrolledCerts: true,
      tls: certs,
      repository,
      registry: createNodeRegistryService({ repository, audit }),
      audit,
      heartbeatScanIntervalMs: 0,
      onFrameReceived: ({ frame }) => {
        received.push(frame);
      },
    });
    servers.push(server);
    const { port } = await server.start();
    const options = {
      target: `127.0.0.1:${port}`,
      orgId: newId('org'),
      declaration: makeDeclaration(newId('mem'), certs.clientFingerprint),
      tls: { ...certs, serverNameOverride: 'localhost' },
      heartbeatIntervalMs: 0,
    };
    const first = createNodeGrpcClient(options);
    clients.push(first);
    await first.start();
    const nodeId = await first.waitForConnected();
    for (let i = 0; i < 5; i++) first.sendFrame({ kind: 'heartbeat', payload: { offlineSpoolPendingCount: i } });
    await waitFor(() => received.length === 5 && first.getBufferState().unackedCount === 0);
    expect(server.nodeTelemetry(options.orgId, nodeId)).toEqual({ lastAckSeq: 5, offlineSpoolPendingCount: 4 });
    expect(server.nodeTelemetry(newId('org'), nodeId)).toBeUndefined();
    // A dispatch with a lost ACK belongs only to the old process.
    first.setDropNextAcks(1);
    server.sendToNode(nodeId, { kind: 'dispatch', runId: newId('run') });
    await waitFor(() => first.getBufferState().inboundLastProcessedSeq === 1);
    await first.stop();

    const { id: runId } = await repository.createRun({
      orgId: options.orgId,
      workId: newId('wrk'),
      stepRunId: newId('stp'),
      attemptNumber: 1,
      executorKey: 'agy',
      callMode: 'personal_subscription',
      nodeId,
      branchName: 'fasrun/restart',
      status: 'running',
      createdBy: options.declaration.ownerMemberId,
    });
    const dispatched: NodeStreamFrame[] = [];
    const restarted = createNodeGrpcClient({
      ...options,
      onFrameReceived: (frame) => {
        dispatched.push(frame);
        if (frame.kind !== 'dispatch' || frame.runId !== runId) return;
        restarted.sendFrame({ kind: 'status', runId, payload: { status: 'running' } });
        restarted.sendFrame({ kind: 'log', runId, payload: { text: 'started' } });
        restarted.sendFrame({ kind: 'question', runId, payload: { question: 'Continue?' } });
        restarted.sendFrame({ kind: 'status', runId, payload: { status: 'completed' } });
      },
    });
    clients.push(restarted);
    await restarted.start();
    expect(await restarted.waitForConnected()).toBe(nodeId);
    expect(restarted.getBufferState().outboundSeq).toBe(0);
    const dispatch = server.sendToNode(nodeId, { kind: 'dispatch', runId });
    expect(dispatch.seq).toBe(1);
    await waitFor(() => received.length >= 9 && restarted.getBufferState().unackedCount === 0);
    expect(dispatched).toEqual([dispatch]);
    expect(received.slice(5)).toMatchObject([
      { seq: 1, kind: 'status', runId, payload: { status: 'running' } },
      { seq: 2, kind: 'log', runId, payload: { text: 'started' } },
      { seq: 3, kind: 'question', runId },
      { seq: 4, kind: 'status', runId, payload: { status: 'completed' } },
    ]);
  });

  it('TC-DSP-001 marks node offline after 45s without messages and re-queues active runs via infra retry without consuming attemptNumber', async () => {
    const { appPool } = await setupMigratedDb();
    const certs = generateEphemeralMtlsCerts();
    const repo = createEnvironmentRepository(createDatabaseService(appPool, 'environment'));
    const audit = createPostgresAuditService(appPool);
    const registry = createNodeRegistryService({ repository: repo, audit });

    let currentTime = new Date('2026-12-08T12:00:00.000Z');
    const infraRetries: InfraRetryEvent[] = [];

    const server = createNodeGrpcServer({
      allowUnenrolledCerts: true,
      host: '127.0.0.1',
      port: 0,
      tls: {
        caCertPem: certs.caCertPem,
        serverCertPem: certs.serverCertPem,
        serverKeyPem: certs.serverKeyPem,
      },
      repository: repo,
      registry,
      audit,
      heartbeatTimeoutMs: 45_000,
      heartbeatScanIntervalMs: 0,
      clock: () => currentTime,
      onInfraRetryScheduled: (evt) => {
        infraRetries.push(evt);
      },
    });
    servers.push(server);
    const { port } = await server.start();

    const orgId = newId('org');
    const owner = newId('mem');

    const client = createNodeGrpcClient({
      target: `127.0.0.1:${port}`,
      orgId,
      declaration: makeDeclaration(owner, certs.clientFingerprint),
      tls: {
        caCertPem: certs.caCertPem,
        clientCertPem: certs.clientCertPem,
        clientKeyPem: certs.clientKeyPem,
        serverNameOverride: 'localhost',
      },
      heartbeatIntervalMs: 0,
      autoReconnect: false,
    });
    clients.push(client);

    await client.start();
    const nodeId = await client.waitForConnected();

    // Active running execution on this node (attemptNumber = 1, infraRetryCount = 0)
    const run = await repo.createRun({
      orgId,
      workId: newId('wrk'),
      stepRunId: newId('stp'),
      attemptNumber: 1,
      executorKey: 'claude-code',
      callMode: 'personal_subscription',
      nodeId,
      branchName: 'fasrun/wrk_hb/attempt-1',
      status: 'running',
      createdBy: owner,
    });

    // At +44s: still within 45s threshold -> no timeout
    currentTime = new Date(currentTime.getTime() + 44_000);
    const beforeTimeout = await server.scanHeartbeats();
    expect(beforeTimeout.timedOutNodeIds).toEqual([]);
    expect((await repo.findNodeById(orgId, nodeId))?.status).toBe('online');

    // At +46s (> 45_000ms): heartbeat lost -> node offline + run queued for infra retry with attemptNumber unchanged
    currentTime = new Date(currentTime.getTime() + 2_000);
    const afterTimeout = await server.scanHeartbeats();
    expect(afterTimeout.timedOutNodeIds).toEqual([nodeId]);
    expect(afterTimeout.retriedRuns).toHaveLength(1);
    expect(infraRetries).toHaveLength(1);
    expect(infraRetries[0]).toMatchObject({
      orgId,
      nodeId,
      exhausted: false,
      reason: 'heartbeat_timeout',
    });

    const updatedNode = await repo.findNodeById(orgId, nodeId);
    expect(updatedNode?.status).toBe('offline');

    const updatedRun = await repo.findRunById(orgId, run.id);
    expect(updatedRun).toMatchObject({
      id: run.id,
      status: 'queued',
      nodeId: null,
      attemptNumber: 1, // Infra retry MUST NOT consume executor attempt count
      infraRetryCount: 1,
    });

    // Verify audit event recorded in PostgreSQL
    const auditEvents = ((await audit.list?.(orgId)) ?? []).filter(
      (e) => e.action === 'environment.node.heartbeat_timeout',
    );
    expect(auditEvents).toHaveLength(1);
    expect(auditEvents[0]?.details).toMatchObject({ nodeId });
  });

  it('TC-DSP-002 immediately closes active mTLS stream on certificate revocation, rejects subsequent reconnects with audit, and blocks untrusted CA certs', async () => {
    const { appPool } = await setupMigratedDb();
    const certs = generateEphemeralMtlsCerts();
    const repo = createEnvironmentRepository(createDatabaseService(appPool, 'environment'));
    const audit = createPostgresAuditService(appPool);
    const registry = createNodeRegistryService({ repository: repo, audit });

    const server = createNodeGrpcServer({
      allowUnenrolledCerts: true,
      host: '127.0.0.1',
      port: 0,
      tls: {
        caCertPem: certs.caCertPem,
        serverCertPem: certs.serverCertPem,
        serverKeyPem: certs.serverKeyPem,
      },
      repository: repo,
      registry,
      audit,
      heartbeatScanIntervalMs: 0,
    });
    servers.push(server);
    const { port } = await server.start();

    const orgId = newId('org');
    const owner = newId('mem');

    let terminalErr: grpc.ServiceError | undefined;
    const client = createNodeGrpcClient({
      target: `127.0.0.1:${port}`,
      orgId,
      declaration: makeDeclaration(owner, certs.clientFingerprint),
      tls: {
        caCertPem: certs.caCertPem,
        clientCertPem: certs.clientCertPem,
        clientKeyPem: certs.clientKeyPem,
        serverNameOverride: 'localhost',
      },
      heartbeatIntervalMs: 0,
      onTerminalError: (err) => {
        terminalErr = err;
      },
    });
    clients.push(client);

    await client.start();
    const nodeId = await client.waitForConnected();
    expect(server.isNodeConnected(nodeId)).toBe(true);

    // Revoke the node certificate while stream is live!
    const revocation = await server.revokeNode({
      orgId,
      nodeId,
      reason: 'Security incident: immediate certificate revocation',
      actorId: owner,
      requestId: 'req-revoke-live',
    });
    expect(isId('ncr', revocation.id)).toBe(true);

    // Existing live stream MUST terminate immediately with PERMISSION_DENIED
    await waitFor(() => terminalErr !== undefined);
    expect(terminalErr?.code).toBe(grpc.status.PERMISSION_DENIED);
    expect(server.isNodeConnected(nodeId)).toBe(false);
    expect((await repo.findNodeById(orgId, nodeId))?.status).toBe('revoked');

    // A brand-new connection using the revoked client cert MUST be rejected immediately with PERMISSION_DENIED
    const reconnectClient = createNodeGrpcClient({
      target: `127.0.0.1:${port}`,
      orgId,
      declaration: makeDeclaration(owner, certs.clientFingerprint),
      tls: {
        caCertPem: certs.caCertPem,
        clientCertPem: certs.clientCertPem,
        clientKeyPem: certs.clientKeyPem,
        serverNameOverride: 'localhost',
      },
      heartbeatIntervalMs: 0,
    });
    clients.push(reconnectClient);

    await reconnectClient.start();
    await expect(reconnectClient.waitForConnected(5_000)).rejects.toMatchObject({
      code: grpc.status.PERMISSION_DENIED,
    });

    // Audit records both the revocation and the rejected reconnect attempt
    const allAudits = (await audit.list?.(orgId)) ?? [];
    const revokedAudits = allAudits.filter((e) => e.action === 'environment.node.certificate_revoked');
    const rejectedAudits = allAudits.filter((e) => e.action === 'environment.node.rejected_revoked_certificate');
    expect(revokedAudits).toHaveLength(1);
    expect(rejectedAudits.length).toBeGreaterThanOrEqual(1);

    // Untrusted rogue CA certificate MUST fail TLS mTLS handshake and never connect
    const rogueClient = createNodeGrpcClient({
      target: `127.0.0.1:${port}`,
      orgId,
      declaration: makeDeclaration(owner, computePemCertFingerprint256(certs.rogueClientCertPem)),
      tls: {
        caCertPem: certs.caCertPem,
        clientCertPem: certs.rogueClientCertPem,
        clientKeyPem: certs.rogueClientKeyPem,
        serverNameOverride: 'localhost',
      },
      heartbeatIntervalMs: 0,
      autoReconnect: false,
    });
    clients.push(rogueClient);
    await rogueClient.start();
    await expect(rogueClient.waitForConnected(1_000)).rejects.toThrow();
    expect(server.getConnectedNodeIds()).toEqual([]);
  });
});
