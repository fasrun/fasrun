// Real PostgreSQL + mTLS gRPC integration tests for minimal observability set, sanitized logs, and offline telemetry disk spooling/eviction/replay (SF-7 T006, D-6, R-insight-001, TC-OBS-001, TC-OBS-002).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createSanitizedLogger,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import {
  computePemCertFingerprint256,
  createNodeGrpcClient,
  createNodeTelemetrySpooler,
  type NodeGrpcClient,
} from '@fasrun/plugin-environment-backend';
import { createIdentityDirectoryRepository } from '@fasrun/plugin-identity-backend';
import {
  FASRUN_GATE_WAIT_DURATION_METRIC,
  FASRUN_OTEL_ATTRS,
  GEN_AI_OTEL_ATTRS,
  type TelemetryEnvelope,
} from '@fasrun/plugin-insight-common';
import { createFasrunTelemetryRecorder, createInMemoryTelemetryCollector } from '@fasrun/plugin-insight-node';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { pino } from 'pino';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const silent = pino({ level: 'silent' });

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const hosts: CoreHost[] = [];
const clients: NodeGrpcClient[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.stop().catch(() => undefined)));
  await Promise.all(hosts.splice(0).map((h) => h.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function generateEphemeralMtlsCerts() {
  const dir = mkdtempSync(join(tmpdir(), 'fasrun-obs-mtls-'));
  tempDirs.push(dir);
  const openssl = (args: string[]) => execFileSync('openssl', args, { cwd: dir, stdio: 'pipe' });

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
    '/CN=fasrun-obs-test-ca',
  ]);
  writeFileSync(join(dir, 'server.ext'), 'subjectAltName=DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth\n');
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
    join(dir, 'server.ext'),
  ]);
  writeFileSync(join(dir, 'client.ext'), 'extendedKeyUsage=clientAuth\n');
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
    '/CN=obs-node-1',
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
    join(dir, 'client.ext'),
  ]);

  const caCertPem = readFileSync(join(dir, 'ca.crt'));
  const serverCertPem = readFileSync(join(dir, 'server.crt'));
  const serverKeyPem = readFileSync(join(dir, 'server.key'));
  const clientCertPem = readFileSync(join(dir, 'client.crt'));
  const clientKeyPem = readFileSync(join(dir, 'client.key'));
  return {
    caCertPem,
    serverCertPem,
    serverKeyPem,
    clientCertPem,
    clientKeyPem,
    clientFingerprint: computePemCertFingerprint256(clientCertPem),
  };
}

async function waitFor(predicate: () => boolean, timeoutMs = 8000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for condition`);
}

describe('Full-chain OpenTelemetry minimal observability set & node mTLS offline telemetry spooler (R-insight-001)', () => {
  it('TC-OBS-001 records all 4 minimal observability types, fasrun.gate.wait_duration, and sanitized structured logs with zero secret or raw-content leaks', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const collector = createInMemoryTelemetryCollector();
    const host = createCoreHost({
      env: { FASRUN_CORE_DATABASE_URL: db.appUrl, FASRUN_CORE_HOST: '127.0.0.1', FASRUN_CORE_PORT: '0' },
      logger: silent,
      telemetrySinks: [collector],
    });
    hosts.push(host);
    await host.backend.start();

    const orgId = newId('org');
    const workId = newId('wrk');
    const executionId = newId('run');
    const teamId = newId('tem');
    const traceId = host.telemetryRecorder.generateTraceId();

    // 1. Control-flow step run span (+ GenAI semantic attributes)
    const rootStep = await host.telemetryRecorder.recordStepRun({
      traceId,
      orgId,
      workId,
      executionId,
      controlFlowVersion: 'v1.0.0',
      stepId: 'step_implement',
      teamId,
      genAi: {
        system: 'openai',
        model: 'gpt-5-codex',
        inputTokens: 2048,
        outputTokens: 612,
        callMode: 'team_api',
      },
      attributes: { secretToken: ['ghp', '123456789012345678901234567890123456'].join('_') },
    });

    // 2. DataRef read & write span events (ref, version, labels only)
    await host.telemetryRecorder.recordDataRefAccess({
      traceId,
      spanId: host.telemetryRecorder.generateSpanId(),
      parentSpanId: rootStep.spanId,
      orgId,
      workId,
      executionId,
      controlFlowVersion: 'v1.0.0',
      stepId: 'step_implement',
      teamId,
      operation: 'read',
      dataRef: 'dref_ticket_01',
      version: 'v1',
      labels: ['untrusted_external'],
    });
    await host.telemetryRecorder.recordDataRefAccess({
      traceId,
      spanId: host.telemetryRecorder.generateSpanId(),
      parentSpanId: rootStep.spanId,
      orgId,
      workId,
      executionId,
      controlFlowVersion: 'v1.0.0',
      stepId: 'step_implement',
      teamId,
      operation: 'write',
      dataRef: 'dref_patch_01',
      version: 'v2',
      labels: ['code_diff'],
    });

    // 3. Execution node state change events (dispatched -> started -> finished)
    for (const state of ['dispatched', 'started', 'finished'] as const) {
      await host.telemetryRecorder.recordNodeStateEvent({
        traceId,
        spanId: host.telemetryRecorder.generateSpanId(),
        parentSpanId: rootStep.spanId,
        orgId,
        workId,
        executionId,
        controlFlowVersion: 'v1.0.0',
        stepId: 'step_implement',
        teamId,
        nodeId: 'nod_linxiao_mbp',
        state,
      });
    }

    // 4. Human gate wait span + fasrun.gate.wait_duration histogram metric
    await host.telemetryRecorder.recordGateWait({
      traceId,
      parentSpanId: rootStep.spanId,
      orgId,
      workId,
      executionId,
      controlFlowVersion: 'v1.0.0',
      stepId: 'step_human_review',
      teamId,
      gateId: newId('gat'),
      gateKind: 'spec_review',
      waitDurationMs: 185_000,
    });

    // Verify all 4 minimal observability categories are present in the trace.
    expect(
      collector.spans.some(
        (s) => s.kind === 'model_call' && s.attributes[GEN_AI_OTEL_ATTRS.REQUEST_MODEL] === 'gpt-5-codex',
      ),
    ).toBe(true);
    expect(collector.spans.some((s) => s.events.some((e) => e.name === 'fasrun.data_ref.read'))).toBe(true);
    expect(collector.spans.some((s) => s.events.some((e) => e.name === 'fasrun.data_ref.write'))).toBe(true);
    expect(collector.spans.some((s) => s.events.some((e) => e.name === 'fasrun.node.dispatched'))).toBe(true);
    expect(collector.spans.some((s) => s.events.some((e) => e.name === 'fasrun.node.started'))).toBe(true);
    expect(collector.spans.some((s) => s.events.some((e) => e.name === 'fasrun.node.finished'))).toBe(true);
    expect(collector.spans.some((s) => s.kind === 'gate_wait' && s.durationMs === 185_000)).toBe(true);
    expect(collector.metrics.some((m) => m.name === FASRUN_GATE_WAIT_DURATION_METRIC && m.value === 185_000)).toBe(
      true,
    );

    // Every span carries all 5 required fasrun.* attributes and redacts secrets.
    for (const span of collector.spans) {
      expect(span.attributes[FASRUN_OTEL_ATTRS.WORK_ID]).toBe(workId);
      expect(span.attributes[FASRUN_OTEL_ATTRS.EXECUTION_ID]).toBe(executionId);
      expect(span.attributes[FASRUN_OTEL_ATTRS.CONTROL_FLOW_VERSION]).toBe('v1.0.0');
      expect(span.attributes[FASRUN_OTEL_ATTRS.STEP_ID]).toBeTruthy();
      expect(span.attributes[FASRUN_OTEL_ATTRS.TEAM]).toBe(teamId);
    }
    expect(rootStep.attributes['secretToken']).toBe('[REDACTED]');

    // Verify structured pino logger output format, redaction, and raw-content rejection.
    const logLines: string[] = [];
    const logger = createSanitizedLogger({
      component: 'fasrun-core-svc',
      plugin: 'orchestration',
      traceId,
      spanId: rootStep.spanId,
      workId,
      executionId,
      stepId: 'step_implement',
      teamId,
      destination: new Writable({
        write(chunk, _enc, cb) {
          logLines.push(String(chunk));
          cb();
        },
      }),
    });
    logger.info({ apiKey: 'sk-live-secret-999' }, 'Dispatched with Bearer top-secret-token-value');
    const serialized = logLines.join('\n');
    expect(serialized).not.toContain('sk-live-secret-999');
    expect(serialized).not.toContain('top-secret-token-value');
    const logObj = JSON.parse(logLines[0]!) as Record<string, unknown>;
    expect(logObj['traceId']).toBe(traceId);
    expect(logObj['spanId']).toBe(rootStep.spanId);
    expect(logObj['fasrun.work.id']).toBe(workId);
    expect(logObj['fasrun.execution.id']).toBe(executionId);
    expect(logObj['fasrun.step.id']).toBe('step_implement');
    expect(logObj['fasrun.team']).toBe(teamId);
    expect(() => logger.info({ ticketBody: 'forbidden ticket body' }, 'leak')).toThrow(/forbids raw content field/i);
    expect(() => logger.info({ sourceCode: 'forbidden code' }, 'leak')).toThrow(/forbids raw content field/i);
    expect(() => logger.info({ modelPrompt: 'forbidden prompt' }, 'leak')).toThrow(/forbids raw content field/i);
  });

  it('TC-OBS-002 spools offline node telemetry to disk, evicts debug/info first while preserving error & spans, and replays in order over the existing mTLS stream after reconnect', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 4 });
    pools.push(appPool);
    const directoryRepo = createIdentityDirectoryRepository(createDatabaseService(appPool, 'identity'));
    const org = await directoryRepo.createOrganization({ name: '星河科技', slug: 'xinghe-obs-002', createdBy: 'sys' });
    const owner = await directoryRepo.createMember({
      orgId: org.id,
      name: '林晓',
      email: 'linxiao@obs.test',
      createdBy: 'sys',
    });

    const certs = generateEphemeralMtlsCerts();
    const receivedOnCore: Array<{ nodeId: string; spoolSeq: number; envelope: TelemetryEnvelope }> = [];
    const coreCollector = createInMemoryTelemetryCollector();

    const coreHost = createCoreHost({
      env: { FASRUN_CORE_DATABASE_URL: db.appUrl, FASRUN_CORE_HOST: '127.0.0.1', FASRUN_CORE_PORT: '0' },
      logger: silent,
      telemetrySinks: [coreCollector],
      onNodeTelemetryReceived: (ev) => {
        receivedOnCore.push({ nodeId: ev.nodeId, spoolSeq: ev.spoolSeq, envelope: ev.envelope });
      },
      nodeGrpc: {
        host: '127.0.0.1',
        port: 0,
        tls: {
          caCertPem: certs.caCertPem,
          serverCertPem: certs.serverCertPem,
          serverKeyPem: certs.serverKeyPem,
        },
      },
    });
    hosts.push(coreHost);
    await coreHost.backend.start();

    const grpcPort = coreHost.nodeGrpcServer!.getBoundPort()!;
    const spoolDir = mkdtempSync(join(tmpdir(), 'fasrun-node-spool-int-'));
    tempDirs.push(spoolDir);

    // Tight byte cap (1900 bytes) so offline debug/info logs get evicted while error logs & spans survive!
    const spooler = createNodeTelemetrySpooler({ spoolDir, maxBytes: 1900 });
    const nodeRecorder = createFasrunTelemetryRecorder({
      tracerName: 'fasrun-node-svc',
      meterName: 'fasrun-node-svc',
      sinks: [spooler],
    });

    let reconnectCount = 0;
    const grpcClient = createNodeGrpcClient({
      target: `127.0.0.1:${grpcPort}`,
      orgId: org.id,
      declaration: {
        name: 'linxiao-mbp',
        ownerMemberId: owner.id,
        teamIds: [],
        nodeVersion: '0.1.0',
        executors: [{ executor: 'claude-code', version: '2.1.0', personalSubscriptionLoggedIn: false }],
        enabledCallModes: ['team_api'],
        labels: { os: 'macos' },
        cachedRepos: [],
        maxConcurrency: 2,
        certFingerprint: certs.clientFingerprint,
      },
      tls: {
        caCertPem: certs.caCertPem,
        clientCertPem: certs.clientCertPem,
        clientKeyPem: certs.clientKeyPem,
        serverNameOverride: 'localhost',
      },
      reconnectInitialDelayMs: 600,
      reconnectMaxDelayMs: 1200,
      onConnected: (ev) => {
        reconnectCount = ev.reconnectCount;
        spooler.flush();
      },
    });
    clients.push(grpcClient);
    spooler.setTransport({
      isConnected: () => grpcClient.isConnected(),
      sendTelemetry: (envelope, spoolSeq) => {
        grpcClient.sendFrame({ kind: 'telemetry', payload: { spoolSeq, envelope } });
      },
    });

    await grpcClient.start();
    const nodeId = await grpcClient.waitForConnected(5000);
    expect(nodeId).toMatch(/^nod_/);

    // Abruptly drop the mTLS stream to simulate transient network disconnect.
    grpcClient.forceDropStream();
    expect(grpcClient.isConnected()).toBe(false);

    const traceId = nodeRecorder.generateTraceId();
    const spanId = nodeRecorder.generateSpanId();
    const workId = newId('wrk');
    const executionId = newId('run');
    const teamId = newId('tem');

    // Emit debug, info, error logs and a critical step span while offline until quota eviction triggers!
    await nodeRecorder.recordLog({
      level: 'debug',
      component: 'fasrun-node-svc',
      plugin: 'environment',
      traceId,
      spanId,
      orgId: org.id,
      workId,
      executionId,
      teamId,
      message: `debug-noise-1 ${'x'.repeat(180)}`,
    });
    await nodeRecorder.recordLog({
      level: 'info',
      component: 'fasrun-node-svc',
      plugin: 'environment',
      traceId,
      spanId,
      orgId: org.id,
      workId,
      executionId,
      teamId,
      message: `info-noise-1 ${'y'.repeat(180)}`,
    });
    await nodeRecorder.recordLog({
      level: 'error',
      component: 'fasrun-node-svc',
      plugin: 'environment',
      traceId,
      spanId,
      orgId: org.id,
      workId,
      executionId,
      teamId,
      message: 'offline-critical-error-must-survive',
    });
    await nodeRecorder.recordStepRun({
      traceId,
      spanId,
      orgId: org.id,
      workId,
      executionId,
      controlFlowVersion: 'v1.0.0',
      stepId: 'step_offline_preserved',
      teamId,
    });
    await nodeRecorder.recordLog({
      level: 'debug',
      component: 'fasrun-node-svc',
      plugin: 'environment',
      traceId,
      spanId,
      orgId: org.id,
      workId,
      executionId,
      teamId,
      message: `debug-noise-2 ${'z'.repeat(180)}`,
    });
    await nodeRecorder.recordLog({
      level: 'info',
      component: 'fasrun-node-svc',
      plugin: 'environment',
      traceId,
      spanId,
      orgId: org.id,
      workId,
      executionId,
      teamId,
      message: `info-noise-2 ${'w'.repeat(180)}`,
    });

    // Verify disk spool file exists, stayed within byte budget, evicted debug/info first, and preserved error + span.
    const offlineStats = spooler.getStats();
    expect(existsSync(offlineStats.spoolFilePath)).toBe(true);
    expect(offlineStats.bufferedBytes).toBeLessThanOrEqual(1900);
    expect(offlineStats.evictedDebugCount + offlineStats.evictedInfoCount).toBeGreaterThan(0);
    expect(offlineStats.evictedHighPriorityCount).toBe(0);
    const expectedReplayCount = offlineStats.bufferedCount;
    expect(expectedReplayCount).toBeGreaterThanOrEqual(2);

    // Wait for automatic reconnect on the SAME mTLS stream and ordered replay to FASRUN-CORE-SVC.
    await waitFor(() => reconnectCount >= 1 && receivedOnCore.length >= expectedReplayCount, 8000);

    // Spool is now drained and CoreHost received the preserved error log + step span in ascending spoolSeq order!
    expect(spooler.getStats().bufferedCount).toBe(0);
    expect(spooler.getStats().replayedCount).toBe(expectedReplayCount);
    expect(receivedOnCore.every((r) => r.nodeId === nodeId)).toBe(true);
    for (let i = 1; i < receivedOnCore.length; i += 1) {
      expect(receivedOnCore[i]!.spoolSeq).toBeGreaterThan(receivedOnCore[i - 1]!.spoolSeq);
    }
    expect(
      coreCollector.logs.some((l) => l.level === 'error' && l.message === 'offline-critical-error-must-survive'),
    ).toBe(true);
    expect(coreCollector.spans.some((s) => s.stepId === 'step_offline_preserved')).toBe(true);
  }, 30_000);
});
