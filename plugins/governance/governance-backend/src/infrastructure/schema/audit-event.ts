// Append-only SHA-256 hash-chained audit log table (SF-5 D-1, TC-SEC-008).
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { bigint, check, index, jsonb, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { governanceSchema } from './schema.js';

export const auditEvent = governanceSchema.table(
  'audit_event',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    seq: bigint('seq', { mode: 'number' }).notNull(),
    action: text('action').notNull(),
    actorId: text('actor_id').notNull(),
    actorDisplay: text('actor_display'),
    requestId: text('request_id').notNull(),
    details: jsonb('details')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    prevHash: text('prev_hash').notNull(),
    eventHash: text('event_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
  },
  (t) => [
    primaryKey({ name: 'pk_audit_event', columns: [t.id] }),
    idCheck(t.id, 'aud'),
    idCheck(t.orgId, 'org'),
    check('ck_audit_event_seq_positive', sql`${t.seq} >= 1`),
    check('ck_audit_event_action_length', sql`char_length(${t.action}) >= 1 and char_length(${t.action}) <= 200`),
    check('ck_audit_event_actor_id_length', sql`char_length(${t.actorId}) >= 1 and char_length(${t.actorId}) <= 200`),
    check(
      'ck_audit_event_request_id_length',
      sql`char_length(${t.requestId}) >= 1 and char_length(${t.requestId}) <= 200`,
    ),
    check('ck_audit_event_prev_hash_hex', sql`${t.prevHash} ~ '^[a-f0-9]{64}$'`),
    check('ck_audit_event_event_hash_hex', sql`${t.eventHash} ~ '^[a-f0-9]{64}$'`),
    uniqueIndex('uq_audit_event_org_seq').on(t.orgId, t.seq),
    index('ix_audit_event_org_created_id').on(t.orgId, t.createdAt, t.id),
  ],
);
