// Migration runner and versioned base-data sync integration tests (SF-1 D-8, R-platform-008).
// TC-PLATFORM-024 — R-platform-008.S1: running twice applies all migrations once, then reports no pending migrations.
// TC-PLATFORM-025 — R-platform-008.S2: two concurrent runs serialize via advisory lock; only one applies migrations.
// TC-PLATFORM-026 — R-platform-008.S3: failing migration in plugin B stops immediately; A applied, B rolled back, C skipped.
// TC-PLATFORM-027 — R-platform-008.S4: base-data sync updates Fasrun columns without overwriting customized org columns.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  createTestDatabase,
  EXAMPLE_BASE_DATA_MIGRATION_SQL,
  EXAMPLE_BASE_DATA_SCHEMA,
  EXAMPLE_BASE_DATA_V1,
  EXAMPLE_BASE_DATA_V2,
  type TestDatabase,
} from '@fasrun/test-utils';
import pg from 'pg';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { discoverPluginMigrations, NO_PENDING_MIGRATIONS_MESSAGE, runMigrations } from './migrate.js';

const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url));

const createdDbs: TestDatabase[] = [];
afterEach(async () => {
  for (const db of createdDbs.splice(0)) await db.drop();
});

async function freshDb(): Promise<TestDatabase> {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  createdDbs.push(db);
  return db;
}

describe('migration runner and base-data sync (R-platform-008)', () => {
  it('backfills only migration-owned DBOS objects and grants future functions without PUBLIC EXECUTE', async () => {
    const db = await freshDb();
    const owner = new pg.Client({ connectionString: db.ownerUrl });
    const app = new pg.Client({ connectionString: db.appUrl });
    await owner.connect();
    await app.connect();
    try {
      await owner.query(`
        ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
        CREATE SCHEMA dbos;
        CREATE TABLE dbos."Old Table" (id serial primary key);
        CREATE FUNCTION dbos."Old Func"(int) RETURNS int LANGUAGE sql AS 'SELECT $1';
        CREATE FUNCTION dbos."Old Func"() RETURNS int LANGUAGE sql AS 'SELECT 2';
      `);
      const roles: (string | undefined)[] = [];
      const migrate = () =>
        runMigrations({
          connectionString: db.ownerUrl,
          plugins: [],
          migrateDbos: (url, role) => {
            expect(url).toBe(db.ownerUrl);
            roles.push(role);
            return Promise.resolve();
          },
        });
      await migrate();
      expect(roles).toEqual(['fasrun_app']);
      await owner.query("CREATE FUNCTION dbos.future() RETURNS int LANGUAGE sql AS 'SELECT 3'");
      await app.query('CREATE TABLE dbos.app_state (id serial)');
      await app.query("CREATE FUNCTION dbos.app_func() RETURNS int LANGUAGE sql AS 'SELECT 4'");
      await owner.query(`
        REVOKE ALL ON TABLE dbos."Old Table" FROM fasrun_app;
        REVOKE ALL ON SEQUENCE dbos."Old Table_id_seq" FROM fasrun_app;
        REVOKE EXECUTE ON FUNCTION dbos."Old Func"(int) FROM fasrun_app;
      `);
      await migrate();
      expect(roles).toEqual(['fasrun_app', undefined]);
      const query = await app.query('INSERT INTO dbos."Old Table" DEFAULT VALUES RETURNING id');
      expect(query.rows).toEqual([{ id: 1 }]);
      await app.query('UPDATE dbos."Old Table" SET id=5');
      await app.query('DELETE FROM dbos."Old Table"');
      expect((await app.query('SELECT dbos."Old Func"(1) + dbos."Old Func"() + dbos.future() AS result')).rows).toEqual(
        [{ result: 6 }],
      );
      expect((await owner.query("SELECT relacl FROM pg_class WHERE oid='dbos.app_state'::regclass")).rows).toEqual([
        { relacl: null },
      ]);
    } finally {
      await app.end();
      await owner.end();
    }
  });

  it('TC-PLATFORM-024 runs all migrations on first call and reports no pending migrations on second call', async () => {
    const db = await freshDb();
    const plugins = discoverPluginMigrations(REPO_ROOT);
    expect(plugins.map((p) => p.schema)).toContain('identity');

    const first = await runMigrations({ connectionString: db.ownerUrl, plugins });
    expect(first.totalApplied).toBeGreaterThanOrEqual(2);

    const client = new pg.Client({ connectionString: db.ownerUrl });
    await client.connect();
    try {
      const before = await client.query<{ filename: string; checksum: string }>(
        'select filename, checksum from identity.schema_migration order by filename',
      );
      const second = await runMigrations({ connectionString: db.ownerUrl, plugins });
      expect(second.totalApplied).toBe(0);
      expect(second.message).toBe(NO_PENDING_MIGRATIONS_MESSAGE);

      const after = await client.query<{ filename: string; checksum: string }>(
        'select filename, checksum from identity.schema_migration order by filename',
      );
      expect(after.rows).toEqual(before.rows);
    } finally {
      await client.end();
    }
  });

  it('TC-PLATFORM-025 serializes two concurrent migration runs with advisory lock so only one applies', async () => {
    const db = await freshDb();
    const plugins = discoverPluginMigrations(REPO_ROOT);

    const [r1, r2] = await Promise.all([
      runMigrations({ connectionString: db.ownerUrl, plugins }),
      runMigrations({ connectionString: db.ownerUrl, plugins }),
    ]);

    const appliedCounts = [r1.totalApplied, r2.totalApplied].sort((a, b) => a - b);
    expect(appliedCounts[0]).toBe(0);
    expect(appliedCounts[1]).toBeGreaterThanOrEqual(2);
    expect([r1.message, r2.message]).toContain(NO_PENDING_MIGRATIONS_MESSAGE);

    const client = new pg.Client({ connectionString: db.ownerUrl });
    await client.connect();
    try {
      const { rows } = await client.query<{ filename: string }>(
        'select filename from identity.schema_migration order by filename',
      );
      const journal = JSON.parse(
        readFileSync(
          new URL('../../../plugins/identity/identity-backend/migrations/meta/_journal.json', import.meta.url),
          'utf8',
        ),
      ) as { entries: Array<{ tag: string }> };
      const expectedFiles = journal.entries.map((e) => `${e.tag}.sql`).sort();
      expect(expectedFiles).toContain('0000_create_organization.sql');
      expect(rows.map((r) => r.filename)).toEqual(expectedFiles);
    } finally {
      await client.end();
    }
  });

  it('TC-PLATFORM-026 stops on plugin B SQL error: A stays migrated, B error is unrecorded, C never runs', async () => {
    const db = await freshDb();
    const plugins = [
      {
        schema: 'plugin_a',
        migrations: [{ filename: '0000_init.sql', sql: 'create table plugin_a.item (id text primary key);' }],
      },
      {
        schema: 'plugin_b',
        migrations: [
          { filename: '0000_ok.sql', sql: 'create table plugin_b.good (id text primary key);' },
          { filename: '0001_broken.sql', sql: 'this is invalid sql syntax;' },
        ],
      },
      {
        schema: 'plugin_c',
        migrations: [{ filename: '0000_init.sql', sql: 'create table plugin_c.item (id text primary key);' }],
      },
    ];

    await expect(runMigrations({ connectionString: db.ownerUrl, plugins })).rejects.toThrow();

    const client = new pg.Client({ connectionString: db.ownerUrl });
    await client.connect();
    try {
      const a = await client.query<{ filename: string }>('select filename from plugin_a.schema_migration');
      expect(a.rows.map((r) => r.filename)).toEqual(['0000_init.sql']);

      const b = await client.query<{ filename: string }>('select filename from plugin_b.schema_migration');
      expect(b.rows.map((r) => r.filename)).toEqual(['0000_ok.sql']);

      const cSchema = await client.query("select 1 from information_schema.schemata where schema_name = 'plugin_c'");
      expect(cSchema.rowCount).toBe(0);
    } finally {
      await client.end();
    }
  });

  it('TC-PLATFORM-027 syncs versioned base data idempotently and never overwrites customized org columns', async () => {
    const db = await freshDb();
    const baseMigration = [{ filename: '0000_sample_rule.sql', sql: EXAMPLE_BASE_DATA_MIGRATION_SQL }];

    const first = await runMigrations({
      connectionString: db.ownerUrl,
      plugins: [{ schema: EXAMPLE_BASE_DATA_SCHEMA, migrations: baseMigration, baseData: [EXAMPLE_BASE_DATA_V1] }],
    });
    expect(first.baseDataSynced).toEqual([
      { schema: EXAMPLE_BASE_DATA_SCHEMA, key: EXAMPLE_BASE_DATA_V1.key, version: '1', status: 'synced' },
    ]);

    const client = new pg.Client({ connectionString: db.ownerUrl });
    await client.connect();
    try {
      // Simulate an organization customizing rule_alpha's label.
      await client.query(
        `update demo_sync.sample_rule set label = 'Org Custom Alpha', is_customized = true where code = 'rule_alpha'`,
      );

      // Same version is skipped and leaves customized row intact.
      const sameVersion = await runMigrations({
        connectionString: db.ownerUrl,
        plugins: [{ schema: EXAMPLE_BASE_DATA_SCHEMA, migrations: baseMigration, baseData: [EXAMPLE_BASE_DATA_V1] }],
      });
      expect(sameVersion.baseDataSynced).toEqual([
        { schema: EXAMPLE_BASE_DATA_SCHEMA, key: EXAMPLE_BASE_DATA_V1.key, version: '1', status: 'skipped' },
      ]);

      // Bumped version (v2): Fasrun-managed system_note updates on all rows; label updates only where is_customized = false.
      const bumped = await runMigrations({
        connectionString: db.ownerUrl,
        plugins: [{ schema: EXAMPLE_BASE_DATA_SCHEMA, migrations: baseMigration, baseData: [EXAMPLE_BASE_DATA_V2] }],
      });
      expect(bumped.baseDataSynced).toEqual([
        { schema: EXAMPLE_BASE_DATA_SCHEMA, key: EXAMPLE_BASE_DATA_V2.key, version: '2', status: 'synced' },
      ]);

      const { rows } = await client.query<{
        code: string;
        system_note: string;
        label: string;
        is_customized: boolean;
      }>('select code, system_note, label, is_customized from demo_sync.sample_rule order by code');

      expect(rows).toEqual([
        { code: 'rule_alpha', system_note: 'fasrun-v2-alpha', label: 'Org Custom Alpha', is_customized: true },
        { code: 'rule_beta', system_note: 'fasrun-v2-beta', label: 'Updated Beta', is_customized: false },
      ]);
    } finally {
      await client.end();
    }
  });

  it('rejects tampering with an already-applied migration checksum (forward-only)', async () => {
    const db = await freshDb();
    await runMigrations({
      connectionString: db.ownerUrl,
      plugins: [
        {
          schema: 'plugin_fwd',
          migrations: [{ filename: '0000_init.sql', sql: 'create table plugin_fwd.t (id text primary key);' }],
        },
      ],
    });
    await expect(
      runMigrations({
        connectionString: db.ownerUrl,
        plugins: [
          {
            schema: 'plugin_fwd',
            migrations: [
              { filename: '0000_init.sql', sql: 'create table plugin_fwd.t (id text primary key, x text);' },
            ],
          },
        ],
      }),
    ).rejects.toThrow(/checksum mismatch/);
  });
});
