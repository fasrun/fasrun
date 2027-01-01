import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { primaryKey, check, integer, jsonb, text, timestamp, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { governanceSchema } from './schema.js';
export const domainEventOutbox = governanceSchema.table(
  'domain_event_outbox',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    eventId: text('event_id').notNull(),
    topic: text('topic').notNull(),
    payloadJson: jsonb('payload_json').notNull(),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
    lastError: text('last_error'),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_domain_event_outbox', columns: [t.id] }),
    idCheck(t.id, 'deo'),
    idCheck(t.orgId, 'org'),
    check('ck_domain_event_outbox_status', sql`status in ('pending','delivered','dead')`),
    check('ck_domain_event_outbox_attempts', sql`attempts >= 0`),
    check(
      'ck_domain_event_outbox_payload',
      sql`jsonb_typeof(payload_json) in ('object','array','string','number','boolean','null')`,
    ),
    check('ck_domain_event_outbox_version_positive', sql`version >= 1`),
    uniqueIndex('uq_domain_event_org_id').on(t.orgId, t.eventId),
    index('ix_domain_event_pending')
      .on(t.status, t.nextAttemptAt)
      .where(sql`status = 'pending'`),
    index('ix_domain_event_org').on(t.orgId, t.status, t.createdAt.desc()),
  ],
);
