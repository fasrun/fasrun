// Drizzle schema for context-aware assistant conversations and messages with personal isolation and 30-day retention (SF-8 T009, D-9, R-entry-008).
import { idCheck } from '@fasrun/backend-defaults';
import type { AssistantContextRef, AssistantPendingActionCard, AssistantSourceLink } from '@fasrun/plugin-entry-common';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import { entrySchema } from './schema.js';

export const assistantConversation = entrySchema.table(
  'assistant_conversation',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    ownerMemberId: text('owner_member_id').notNull(),
    surface: text('surface').notNull(),
    title: text('title').notNull(),
    contextRef: jsonb('context_ref').$type<AssistantContextRef>().notNull(),
    retentionExpiresAt: timestamp('retention_expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_assistant_conversation', columns: [t.id] }),
    idCheck(t.id, 'asc'),
    idCheck(t.orgId, 'org'),
    check('ck_assistant_conversation_surface', sql`${t.surface} in ('workbench', 'admin')`),
    check(
      'ck_assistant_conversation_title_length',
      sql`char_length(${t.title}) >= 1 and char_length(${t.title}) <= 300`,
    ),
    check('ck_assistant_conversation_version_positive', sql`${t.version} >= 1`),
    index('ix_assistant_conversation_org_owner_updated').on(t.orgId, t.ownerMemberId, t.updatedAt),
    index('ix_assistant_conversation_org_retention').on(t.orgId, t.retentionExpiresAt),
  ],
);

export const assistantMessage = entrySchema.table(
  'assistant_message',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    conversationId: text('conversation_id').notNull(),
    ownerMemberId: text('owner_member_id').notNull(),
    role: text('role').notNull(),
    content: text('content').notNull(),
    sources: jsonb('sources')
      .$type<AssistantSourceLink[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    pendingActionCard: jsonb('pending_action_card').$type<AssistantPendingActionCard | null>(),
    untrustedContextBlocked: boolean('untrusted_context_blocked').notNull().default(false),
    modelProvider: text('model_provider'),
    modelId: text('model_id'),
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    estimatedCostUsd: numeric('estimated_cost_usd', { precision: 18, scale: 6 }).notNull().default('0.000000'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_assistant_message', columns: [t.id] }),
    idCheck(t.id, 'asm'),
    idCheck(t.orgId, 'org'),
    idCheck(t.conversationId, 'asc'),
    foreignKey({
      name: 'fk_assistant_message_conversation',
      columns: [t.conversationId],
      foreignColumns: [assistantConversation.id],
    }).onDelete('cascade'),
    check('ck_assistant_message_role', sql`${t.role} in ('user', 'assistant')`),
    check('ck_assistant_message_tokens_non_negative', sql`${t.promptTokens} >= 0 and ${t.completionTokens} >= 0`),
    check('ck_assistant_message_cost_non_negative', sql`${t.estimatedCostUsd} >= 0`),
    check('ck_assistant_message_version_positive', sql`${t.version} >= 1`),
    index('ix_assistant_message_org_conversation_created').on(t.orgId, t.conversationId, t.createdAt),
    index('ix_assistant_message_org_owner').on(t.orgId, t.ownerMemberId),
  ],
);
