import { createPostgresDomainEventOutboxStore } from './domain-event-outbox.js';
import { createDatabaseService, createEventsService } from '@fasrun/backend-defaults';
// PostgreSQL integration tests for append-only hash-chained governance.audit_event (SF-5 T001, D-1, TC-SEC-008).
import { fileURLToPath } from 'node:url';
import { createPostgresAuditService, discoverPluginMigrations, runMigrations } from '@fasrun/backend-defaults';
import { newId, PLATFORM_ORG_ID, REDACTED_PLACEHOLDER } from '@fasrun/contracts-core';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { afterEach, describe, expect, inject, it } from 'vitest';

const REPO = fileURLToPath(new URL('../../../../..', import.meta.url));

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];

afterEach(async () => {
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

describe('governance.audit_event append-only hash chain (TC-SEC-008)', () => {
  it('TC-SEC-008 enforces append-only triggers, per-org/platform RLS isolation, redaction, and detects tampering or deletion', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);

    const plugins = discoverPluginMigrations(REPO);
    await runMigrations({ connectionString: db.ownerUrl, plugins });

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 4 });
    const ownerPool = new pg.Pool({ connectionString: db.ownerUrl, max: 2 });
    pools.push(appPool, ownerPool);

    const audit = createPostgresAuditService(appPool);
    const orgA = newId('org');
    const orgB = newId('org');

    // Write events to Org A, Org B, and Platform chains (including sensitive keys that must be redacted).
    await audit.record(
      { orgId: orgA, actorId: 'mem_01J00000000000000000000001', requestId: 'req-a1' },
      'integration.created',
      { provider: 'github', webhookSecret: 'test-webhook-value', token: 'test-token-value' },
    );
    await audit.record(
      { orgId: orgA, actorId: 'mem_01J00000000000000000000001', requestId: 'req-a2', clientName: 'cursor' },
      'work.created',
      { workId: 'wrk_01J00000000000000000000001' },
    );
    await audit.record(
      { orgId: orgB, actorId: 'mem_01J00000000000000000000002', requestId: 'req-b1' },
      'work.created',
      { workId: 'wrk_01J00000000000000000000002' },
    );
    await audit.record(
      { orgId: PLATFORM_ORG_ID, actorId: 'admin_local', requestId: 'req-p1' },
      'auth.emergency_login',
      { mfa: 'totp', totpSecret: 'JBSWY3DPEHPK3PXP' },
    );

    // RLS isolation + secret redaction + chain verification
    const orgARecords = (await audit.list?.(orgA)) ?? [];
    const orgBRecords = (await audit.list?.(orgB)) ?? [];
    const platformRecords = (await audit.list?.(PLATFORM_ORG_ID)) ?? [];

    expect(orgARecords).toHaveLength(2);
    expect(orgBRecords).toHaveLength(1);
    expect(platformRecords).toHaveLength(1);
    expect(orgARecords[0]?.details).toEqual({
      provider: 'github',
      webhookSecret: REDACTED_PLACEHOLDER,
      token: REDACTED_PLACEHOLDER,
    });
    expect(orgARecords[1]?.actorDisplay).toBe('mem_01J00000000000000000000001 经 cursor');
    expect(platformRecords[0]?.details).toEqual({ mfa: 'totp', totpSecret: REDACTED_PLACEHOLDER });

    expect(await audit.verifyChain?.(orgA)).toEqual({ ok: true, checkedCount: 2 });
    expect(await audit.verifyChain?.(orgB)).toEqual({ ok: true, checkedCount: 1 });
    expect(await audit.verifyChain?.(PLATFORM_ORG_ID)).toEqual({ ok: true, checkedCount: 1 });

    // Append-only trigger blocks both UPDATE and DELETE (even for owner role!)
    const firstId = orgARecords[0]!.id;
    await expect(
      ownerPool.query("UPDATE governance.audit_event SET action = 'tampered' WHERE id = $1", [firstId]),
    ).rejects.toThrow(/append-only; UPDATE and DELETE are forbidden/);
    await expect(ownerPool.query('DELETE FROM governance.audit_event WHERE id = $1', [firstId])).rejects.toThrow(
      /append-only; UPDATE and DELETE are forbidden/,
    );

    // Tamper detection: simulate out-of-band DB tampering by disabling trigger, mutating row, re-enabling trigger.
    await ownerPool.query('ALTER TABLE governance.audit_event DISABLE TRIGGER trg_audit_event_immutable');
    try {
      await ownerPool.query("UPDATE governance.audit_event SET action = 'tampered' WHERE id = $1", [firstId]);
    } finally {
      await ownerPool.query('ALTER TABLE governance.audit_event ENABLE TRIGGER trg_audit_event_immutable');
    }

    const tamperedResult = await audit.verifyChain?.(orgA);
    expect(tamperedResult?.ok).toBe(false);
    expect(tamperedResult?.brokenAtSeq).toBe(1);

    // Deletion gap detection on Org B (add a 2nd row then delete seq 1 out-of-band)
    await audit.record(
      { orgId: orgB, actorId: 'mem_01J00000000000000000000002', requestId: 'req-b2' },
      'work.updated',
      { workId: 'wrk_01J00000000000000000000002' },
    );
    expect(await audit.verifyChain?.(orgB)).toEqual({ ok: true, checkedCount: 2 });
    const orgBFirstId = orgBRecords[0]!.id;
    await ownerPool.query('ALTER TABLE governance.audit_event DISABLE TRIGGER trg_audit_event_immutable');
    try {
      await ownerPool.query('DELETE FROM governance.audit_event WHERE id = $1', [orgBFirstId]);
    } finally {
      await ownerPool.query('ALTER TABLE governance.audit_event ENABLE TRIGGER trg_audit_event_immutable');
    }

    const deletedResult = await audit.verifyChain?.(orgB);
    expect(deletedResult?.ok).toBe(false);
    expect(deletedResult?.brokenAtSeq).toBe(2);
  });
});
it('leases pending deliveries once, rejects stale settlements and isolates dead letters', async () => {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  dbs.push(db);
  await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });
  const pool = new pg.Pool({ connectionString: db.appUrl, max: 4 });
  pools.push(pool);
  const store = createPostgresDomainEventOutboxStore(createDatabaseService(pool, 'governance'));
  const orgId = newId('org'),
    other = newId('org'),
    eventId = newId('evt');
  let now = Date.now(),
    calls = 0;
  const service = createEventsService({
    clock: () => new Date(now),
    outboxStore: store,
    maxAttempts: 2,
    relay: () => {
      calls++;
      return calls <= 2 ? Promise.reject(Error('offline')) : Promise.resolve();
    },
  });
  await service.publish('test', { token: 'sensitive', ok: true }, { orgId, eventId });
  await createEventsService({
    outboxStore: store,
    relay: () => {
      throw Error('duplicate');
    },
  }).publish('test', {}, { orgId, eventId });
  await service.retryPending(1, orgId);
  expect(calls).toBe(1);
  now += 2000;
  await Promise.all([service.retryPending(1, orgId), service.retryPending(1, orgId)]);
  expect(calls).toBe(2);
  const dead = await service.listDeadLetters(1, orgId);
  expect(dead[0]?.payload).toEqual({ ok: true });
  expect(await service.listDeadLetters(1, other)).toEqual([]);
  expect(await store.requeueDeadLetter(other, eventId)).toBe(false);
  expect(await store.requeueDeadLetter(orgId, eventId)).toBe(true);
  await store.markDelivered(eventId, dead[0]);
  await service.retryPending(1, orgId, eventId);
  expect(calls).toBe(3);
  await service.publish('test', {}, { orgId: other, eventId });
  expect(calls).toBe(4);
  expect(await store.requeueDeadLetter(orgId, eventId)).toBe(false);
});
