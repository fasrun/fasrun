// Migration checker tests (SF-1 T013, D-9, R-platform-009).
// TC-PLATFORM-028 — R-platform-009.S1: CREATE INDEX without CONCURRENTLY on existing table is caught with file + squawk rule.
// TC-PLATFORM-029 — R-platform-009.S2: non-compliant new table (varchar, missing created_at/comments, no RLS) lists every rule + table.
// TC-PLATFORM-030 — R-platform-009.S3: Drizzle column absent from migration is caught with table + column.
// TC-PLATFORM-031 — R-platform-009.S4: compliant sample table identity.organization passes all three steps.
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { idCheck } from '@fasrun/backend-defaults';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import { sql } from 'drizzle-orm';
import { check, integer, pgSchema, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { discoverWorkspaceTargets } from './discover.js';
import { checkMigrations, formatReport } from './runner.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const SQUAWK_CONFIG = join(REPO_ROOT, '.squawk.toml');

const dbs: TestDatabase[] = [];
afterEach(async () => {
  for (const db of dbs.splice(0)) await db.drop();
});

describe('migration-check (R-platform-009)', () => {
  it('TC-PLATFORM-028 catches CREATE INDEX without CONCURRENTLY on an existing table with file and squawk rule name', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);

    const fixtureSchema = pgSchema('fx_idx');
    const item = fixtureSchema.table(
      'item',
      {
        id: text('id').notNull(),
        orgId: text('org_id').notNull(),
        name: text('name').notNull(),
        createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
        createdBy: text('created_by').notNull(),
        version: integer('version').notNull().default(1),
      },
      (t) => [primaryKey({ name: 'pk_item', columns: [t.id] }), idCheck(t.id, 'itm')],
    );

    const report = await checkMigrations({
      ownerUrl: db.ownerUrl,
      squawkConfigPath: SQUAWK_CONFIG,
      repoRoot: REPO_ROOT,
      targets: [
        {
          schema: 'fx_idx',
          drizzleSchema: { fixtureSchema, item },
          migrations: [
            {
              filename: '0000_create_item.sql',
              sql: `
                CREATE TABLE "fx_idx"."item" (
                  "id" text NOT NULL,
                  "org_id" text NOT NULL,
                  "name" text NOT NULL,
                  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
                  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
                  "created_by" text NOT NULL,
                  "version" integer DEFAULT 1 NOT NULL,
                  CONSTRAINT "pk_item" PRIMARY KEY("id"),
                  CONSTRAINT "ck_item_id" CHECK ("fx_idx"."item"."id" ~ '^itm_[0-9A-HJKMNP-TV-Z]{26}$')
                );
                --> statement-breakpoint
                ALTER TABLE "fx_idx"."item" ENABLE ROW LEVEL SECURITY;
                --> statement-breakpoint
                ALTER TABLE "fx_idx"."item" FORCE ROW LEVEL SECURITY;
                --> statement-breakpoint
                CREATE POLICY "item_org_isolation" ON "fx_idx"."item"
                  USING (org_id = current_setting('fasrun.org_id', true))
                  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
                --> statement-breakpoint
                COMMENT ON TABLE "fx_idx"."item" IS 'fixture item';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_idx"."item"."id" IS 'id';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_idx"."item"."org_id" IS 'org';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_idx"."item"."name" IS 'name';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_idx"."item"."created_at" IS 'created';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_idx"."item"."updated_at" IS 'updated';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_idx"."item"."created_by" IS 'creator';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_idx"."item"."version" IS 'ver';
              `,
            },
            {
              filename: '0001_bad_non_concurrent_index.sql',
              sql: `CREATE INDEX "ix_item_name" ON "fx_idx"."item" ("name");`,
            },
          ],
        },
      ],
    });

    expect(report.ok).toBe(false);
    const squawkHit = report.issues.find((i) => i.step === 'squawk' && i.rule === 'require-concurrent-index-creation');
    expect(squawkHit).toBeDefined();
    expect(squawkHit?.file).toContain('0001_bad_non_concurrent_index.sql');
    expect(formatReport(report)).toContain('0001_bad_non_concurrent_index.sql');
    expect(formatReport(report)).toContain('require-concurrent-index-creation');
  });

  it('TC-PLATFORM-029 catches non-compliant new table (varchar, missing created_at/comments, no RLS) listing each rule and table', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);

    const fixtureSchema = pgSchema('fx_bad');
    const report = await checkMigrations({
      ownerUrl: db.ownerUrl,
      squawkConfigPath: SQUAWK_CONFIG,
      repoRoot: REPO_ROOT,
      targets: [
        {
          schema: 'fx_bad',
          drizzleSchema: { fixtureSchema },
          migrations: [
            {
              filename: '0000_bad_table.sql',
              sql: `
                CREATE TABLE "fx_bad"."legacy_order" (
                  "id" text PRIMARY KEY,
                  "org_id" text NOT NULL,
                  "title" varchar(100) NOT NULL,
                  "amount" double precision NOT NULL,
                  "happened_at" timestamp NOT NULL,
                  "updated_at" timestamp with time zone NOT NULL,
                  "created_by" text NOT NULL,
                  "version" integer NOT NULL DEFAULT 1
                );
              `,
            },
          ],
        },
      ],
    });

    expect(report.ok).toBe(false);
    const convIssues = report.issues.filter((i) => i.step === 'conventions');
    const rules = new Set(convIssues.map((i) => i.rule));
    expect(rules.has('convention/no-varchar')).toBe(true);
    expect(rules.has('convention/no-float')).toBe(true);
    expect(rules.has('convention/timestamptz')).toBe(true);
    expect(rules.has('convention/standard-columns')).toBe(true);
    expect(rules.has('convention/table-comment')).toBe(true);
    expect(rules.has('convention/column-comment')).toBe(true);
    expect(rules.has('convention/rls-enabled')).toBe(true);
    expect(rules.has('convention/rls-forced')).toBe(true);
    expect(rules.has('convention/rls-policy')).toBe(true);
    expect(rules.has('convention/id-prefix-check')).toBe(true);
    expect(rules.has('convention/naming-prefix')).toBe(true);

    for (const issue of convIssues) {
      expect(issue.table).toBe('fx_bad.legacy_order');
      expect(issue.file).toContain('0000_bad_table.sql');
    }
    const output = formatReport(report);
    expect(output).toContain('fx_bad.legacy_order');
    expect(output).toContain('created_at');
  });

  it('TC-PLATFORM-030 catches Drizzle column absent from migration and names the table and column', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);

    const fixtureSchema = pgSchema('fx_drift');
    const widget = fixtureSchema.table(
      'widget',
      {
        id: text('id').notNull(),
        orgId: text('org_id').notNull(),
        extraNote: text('extra_note'),
        createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
        createdBy: text('created_by').notNull(),
        version: integer('version').notNull().default(1),
      },
      (t) => [
        primaryKey({ name: 'pk_widget', columns: [t.id] }),
        idCheck(t.id, 'wdg'),
        check('ck_widget_version_positive', sql`${t.version} >= 1`),
      ],
    );

    const report = await checkMigrations({
      ownerUrl: db.ownerUrl,
      squawkConfigPath: SQUAWK_CONFIG,
      repoRoot: REPO_ROOT,
      targets: [
        {
          schema: 'fx_drift',
          drizzleSchema: { fixtureSchema, widget },
          migrations: [
            {
              filename: '0000_create_widget.sql',
              sql: `
                CREATE TABLE "fx_drift"."widget" (
                  "id" text NOT NULL,
                  "org_id" text NOT NULL,
                  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
                  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
                  "created_by" text NOT NULL,
                  "version" integer DEFAULT 1 NOT NULL,
                  CONSTRAINT "pk_widget" PRIMARY KEY("id"),
                  CONSTRAINT "ck_widget_id" CHECK ("fx_drift"."widget"."id" ~ '^wdg_[0-9A-HJKMNP-TV-Z]{26}$'),
                  CONSTRAINT "ck_widget_version_positive" CHECK ("fx_drift"."widget"."version" >= 1)
                );
                --> statement-breakpoint
                ALTER TABLE "fx_drift"."widget" ENABLE ROW LEVEL SECURITY;
                --> statement-breakpoint
                ALTER TABLE "fx_drift"."widget" FORCE ROW LEVEL SECURITY;
                --> statement-breakpoint
                CREATE POLICY "widget_org_isolation" ON "fx_drift"."widget"
                  USING (org_id = current_setting('fasrun.org_id', true))
                  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
                --> statement-breakpoint
                COMMENT ON TABLE "fx_drift"."widget" IS 'widget fixture';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_drift"."widget"."id" IS 'id';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_drift"."widget"."org_id" IS 'org';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_drift"."widget"."created_at" IS 'created';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_drift"."widget"."updated_at" IS 'updated';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_drift"."widget"."created_by" IS 'creator';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_drift"."widget"."version" IS 'version';
              `,
            },
          ],
        },
      ],
    });

    expect(report.ok).toBe(false);
    const driftIssues = report.issues.filter((i) => i.step === 'drizzle-diff');
    expect(driftIssues.length).toBeGreaterThan(0);
    expect(driftIssues.some((i) => i.table === 'fx_drift.widget' && i.column === 'extra_note')).toBe(true);
    expect(formatReport(report)).toContain('fx_drift.widget');
    expect(formatReport(report)).toContain('extra_note');
  });

  it('TC-PLATFORM-031 passes all three checks on the workspace identity.organization migration', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);

    const targets = await discoverWorkspaceTargets(REPO_ROOT);
    expect(targets.map((t) => t.schema)).toContain('identity');

    const report = await checkMigrations({
      ownerUrl: db.ownerUrl,
      squawkConfigPath: SQUAWK_CONFIG,
      repoRoot: REPO_ROOT,
      targets,
    });

    expect(report.issues, formatReport(report)).toEqual([]);
    expect(report.ok).toBe(true);
  });

  it('respects appendOnly and platformLevel table exception metadata (D-9)', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);

    const fixtureSchema = pgSchema('fx_exc');
    const platformEvent = fixtureSchema.table(
      'platform_event',
      {
        id: text('id').notNull(),
        createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
        createdBy: text('created_by').notNull(),
      },
      (t) => [primaryKey({ name: 'pk_platform_event', columns: [t.id] }), idCheck(t.id, 'evt')],
    );

    const report = await checkMigrations({
      ownerUrl: db.ownerUrl,
      squawkConfigPath: SQUAWK_CONFIG,
      repoRoot: REPO_ROOT,
      targets: [
        {
          schema: 'fx_exc',
          drizzleSchema: { fixtureSchema, platformEvent },
          tableExceptions: {
            platform_event: { appendOnly: true, platformLevel: true },
          },
          migrations: [
            {
              filename: '0000_create_platform_event.sql',
              sql: `
                CREATE TABLE "fx_exc"."platform_event" (
                  "id" text NOT NULL,
                  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
                  "created_by" text NOT NULL,
                  CONSTRAINT "pk_platform_event" PRIMARY KEY("id"),
                  CONSTRAINT "ck_platform_event_id" CHECK ("fx_exc"."platform_event"."id" ~ '^evt_[0-9A-HJKMNP-TV-Z]{26}$')
                );
                --> statement-breakpoint
                COMMENT ON TABLE "fx_exc"."platform_event" IS 'append-only platform event';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_exc"."platform_event"."id" IS 'event id';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_exc"."platform_event"."created_at" IS 'created at';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_exc"."platform_event"."created_by" IS 'actor id';
              `,
            },
          ],
        },
      ],
    });

    expect(report.issues, formatReport(report)).toEqual([]);
    expect(report.ok).toBe(true);
  });

  it('TC-PLT-001 rejects platformLevel=true when a table still carries org_id to prevent accidental RLS bypass', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);

    const fixtureSchema = pgSchema('fx_plt');
    const badTenant = fixtureSchema.table(
      'bad_tenant',
      {
        id: text('id').notNull(),
        orgId: text('org_id').notNull(),
        createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
        createdBy: text('created_by').notNull(),
        version: integer('version').notNull().default(1),
      },
      (t) => [primaryKey({ name: 'pk_bad_tenant', columns: [t.id] }), idCheck(t.id, 'bdt')],
    );

    const report = await checkMigrations({
      ownerUrl: db.ownerUrl,
      squawkConfigPath: SQUAWK_CONFIG,
      repoRoot: REPO_ROOT,
      targets: [
        {
          schema: 'fx_plt',
          drizzleSchema: { fixtureSchema, badTenant },
          tableExceptions: { bad_tenant: { platformLevel: true } },
          migrations: [
            {
              filename: '0000_create_bad_tenant.sql',
              sql: `
                CREATE TABLE "fx_plt"."bad_tenant" (
                  "id" text NOT NULL,
                  "org_id" text NOT NULL,
                  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
                  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
                  "created_by" text NOT NULL,
                  "version" integer DEFAULT 1 NOT NULL,
                  CONSTRAINT "pk_bad_tenant" PRIMARY KEY("id"),
                  CONSTRAINT "ck_bad_tenant_id" CHECK ("fx_plt"."bad_tenant"."id" ~ '^bdt_[0-9A-HJKMNP-TV-Z]{26}$')
                );
                --> statement-breakpoint
                COMMENT ON TABLE "fx_plt"."bad_tenant" IS 'bad tenant';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_plt"."bad_tenant"."id" IS 'id';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_plt"."bad_tenant"."org_id" IS 'org';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_plt"."bad_tenant"."created_at" IS 'created';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_plt"."bad_tenant"."updated_at" IS 'updated';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_plt"."bad_tenant"."created_by" IS 'actor';
                --> statement-breakpoint
                COMMENT ON COLUMN "fx_plt"."bad_tenant"."version" IS 'ver';
              `,
            },
          ],
        },
      ],
    });

    expect(report.ok).toBe(false);
    expect(report.issues.some((i) => i.rule === 'convention/platform-level-no-org-id')).toBe(true);
  });
});
