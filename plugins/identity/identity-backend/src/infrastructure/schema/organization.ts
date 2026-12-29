import type {
  OrganizationMailConfig,
  Watermark,
  MemberSecurity,
  AccountProviders,
} from '@fasrun/plugin-identity-common';
// Sample table implementing the database table template (tech plan 2.4, SF-1 D-7, R-platform-007).
// Column order: identifier -> tenant -> business -> standard columns.
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { boolean, jsonb, check, index, integer, primaryKey, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { identitySchema } from './schema.js';

export const organization = identitySchema.table(
  'organization',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    notificationMailEnabled: boolean('notification_mail_enabled').notNull().default(true),
    mailConfig: jsonb('mail_config').$type<OrganizationMailConfig & { testTimes?: number[] }>(),
    mailSecretEnvelope: jsonb('mail_secret_envelope').$type<{ smtp?: unknown; http?: unknown }>(),
    mailSubject: text('mail_subject'),
    mailSenderName: text('mail_sender_name'),
    smsBindingEnabled: boolean('sms_binding_enabled').notNull().default(false),
    smsNotificationsEnabled: boolean('sms_notifications_enabled').notNull().default(false),
    smsEndpoint: text('sms_endpoint'),
    smsTokenEnvelope: jsonb('sms_token_envelope'),
    watermark: jsonb('watermark').$type<Watermark>(),
    memberSecurity: jsonb('member_security').$type<MemberSecurity>(),
    accountProviders: jsonb('account_providers').$type<AccountProviders>(),
    smsSignature: text('sms_signature'),
    smsTemplateId: text('sms_template_id'),
    memberPatDays: integer('member_pat_days'),
    watermarkEnabled: boolean('watermark_enabled').notNull().default(false),
    logoPng: text('logo_png'),
    timezone: text('timezone').notNull().default('Asia/Shanghai'),
    deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    retentionCleanupAfter: timestamp('retention_cleanup_after', { withTimezone: true }),
    maxPatDays: integer('max_pat_days').notNull().default(90),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_organization', columns: [t.id] }),
    idCheck(t.id, 'org'),
    check('ck_organization_sms_signature', sql`char_length(${t.smsSignature}) between 1 and 40`),
    check('ck_organization_sms_template', sql`char_length(${t.smsTemplateId}) between 1 and 100`),
    check('ck_organization_member_pat_days', sql`${t.memberPatDays} between 1 and 90`),
    check('ck_organization_logo_png_size', sql`octet_length(${t.logoPng}) <= 174764`),
    check('ck_organization_timezone_length', sql`char_length(${t.timezone}) BETWEEN 1 AND 80`),
    check('ck_organization_org_id_self', sql`${t.orgId} = ${t.id}`),
    check('ck_organization_name_length', sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 200`),
    check('ck_organization_slug_length', sql`char_length(${t.slug}) >= 1 and char_length(${t.slug}) <= 100`),
    check('ck_organization_max_pat_days', sql`${t.maxPatDays} >= 1 and ${t.maxPatDays} <= 90`),
    check('ck_organization_version_positive', sql`${t.version} >= 1`),
    unique('uq_organization_slug').on(t.slug),
    index('ix_organization_org_created_id').on(t.orgId, t.createdAt, t.id),
  ],
);
