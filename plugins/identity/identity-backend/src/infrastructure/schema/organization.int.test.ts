// Database table conventions and RLS isolation for identity.organization (SF-1 D-7, R-platform-007).
// TC-PLATFORM-022 — R-platform-007.S2: inserting an organization with a wrk_ id fails ck_organization_id.
// TC-PLATFORM-023 — R-platform-007.S3: connecting as fasrun_app (NOBYPASSRLS) via withOrg isolates rows per org.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import { APP_ROLE, createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { organization } from './organization.js';

const MIGRATIONS_DIR = fileURLToPath(new URL('../../../migrations', import.meta.url));

interface Journal {
  entries: Array<{ tag: string }>;
}

/** Applies the plugin's migrations as fasrun_owner and grants fasrun_app access (mirroring SF-1 D-7 / D-8). */
async function applyIdentityMigrations(ownerUrl: string): Promise<void> {
  const journal = JSON.parse(readFileSync(join(MIGRATIONS_DIR, 'meta/_journal.json'), 'utf8')) as Journal;
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    await client.query('create schema if not exists "identity"');
    await client.query(`grant usage on schema "identity" to ${APP_ROLE}`);
    await client.query(
      `alter default privileges in schema "identity" grant select, insert, update, delete on tables to ${APP_ROLE}`,
    );
    for (const entry of journal.entries) {
      const sqlText = readFileSync(join(MIGRATIONS_DIR, `${entry.tag}.sql`), 'utf8');
      await client.query(sqlText);
    }
  } finally {
    await client.end();
  }
}

function pgError(error: unknown): { code?: string; constraint?: string } {
  if (error && typeof error === 'object') {
    const record = error as { code?: string; constraint?: string; cause?: unknown };
    if (record.code) return record;
    if (record.cause) return pgError(record.cause);
  }
  return {};
}

describe('identity.organization schema and row-level security (R-platform-007)', () => {
  let database: TestDatabase | undefined;
  let ownerPool: pg.Pool | undefined;
  let appPool: pg.Pool | undefined;

  beforeAll(async () => {
    database = await createTestDatabase(inject('fasrunPostgres'));
    await applyIdentityMigrations(database.ownerUrl);
    ownerPool = new pg.Pool({ connectionString: database.ownerUrl });
    appPool = new pg.Pool({ connectionString: database.appUrl });
  });

  afterAll(async () => {
    await appPool?.end();
    await ownerPool?.end();
    await database?.drop();
  });

  it('TC-PLATFORM-022 rejects an id with wrong prefix (wrk_) via ck_organization_id', async () => {
    if (!ownerPool) throw new Error('ownerPool not initialized');
    const ownerDb = createDatabaseService(ownerPool, 'identity');
    const badId = newId('wrk');
    let caught: unknown;
    try {
      await ownerDb.db.insert(organization).values({
        id: badId,
        orgId: badId,
        name: 'Bad Prefix Org',
        slug: 'bad-prefix-org',
        createdBy: 'usr_00000000000000000000000001',
      });
    } catch (error) {
      caught = error;
    }
    expect(pgError(caught)).toMatchObject({ code: '23514', constraint: 'ck_organization_id' });
  });

  it('TC-PLATFORM-023 isolates rows by organization when connected as non-owner fasrun_app via withOrg', async () => {
    if (!ownerPool || !appPool) throw new Error('pools not initialized');
    const ownerDb = createDatabaseService(ownerPool, 'identity');
    const appDb = createDatabaseService(appPool, 'identity');
    const orgA = newId('org');
    const orgB = newId('org');

    await ownerDb.db.insert(organization).values([
      { id: orgA, orgId: orgA, name: 'Org Alpha', slug: 'org-alpha', createdBy: 'usr_00000000000000000000000001' },
      { id: orgB, orgId: orgB, name: 'Org Beta', slug: 'org-beta', createdBy: 'usr_00000000000000000000000001' },
    ]);

    const rowsA = await appDb.withOrg(orgA, (tx) => tx.select().from(organization));
    expect(rowsA.map((row) => row.id)).toEqual([orgA]);

    const rowsB = await appDb.withOrg(orgB, (tx) => tx.select().from(organization));
    expect(rowsB.map((row) => row.id)).toEqual([orgB]);

    // Transaction-local set_config must clear after withOrg finishes: querying outside withOrg sees no rows.
    const rowsOutside = await appDb.db.select().from(organization);
    expect(rowsOutside).toEqual([]);

    // Cross-organization writes under fasrun_app are blocked by the WITH CHECK policy.
    const orgC = newId('org');
    let crossOrgError: unknown;
    try {
      await appDb.withOrg(orgA, (tx) =>
        tx.insert(organization).values({
          id: orgC,
          orgId: orgC,
          name: 'Cross Org',
          slug: 'cross-org',
          createdBy: 'usr_00000000000000000000000001',
        }),
      );
    } catch (error) {
      crossOrgError = error;
    }
    expect(pgError(crossOrgError)).toMatchObject({ code: '42501' });

    // Confirm ENABLE + FORCE ROW LEVEL SECURITY and table/column comments are present in pg_catalog.
    const { rows: rls } = await ownerPool.query<{ relrowsecurity: boolean; relforcerowsecurity: boolean }>(
      `select c.relrowsecurity, c.relforcerowsecurity
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'identity' and c.relname = 'organization'`,
    );
    expect(rls).toEqual([{ relrowsecurity: true, relforcerowsecurity: true }]);

    const { rows: missingComments } = await ownerPool.query<{ attname: string }>(
      `select a.attname
       from pg_attribute a
       join pg_class c on c.oid = a.attrelid
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'identity' and c.relname = 'organization'
         and a.attnum > 0 and not a.attisdropped
         and col_description(c.oid, a.attnum) is null`,
    );
    expect(missingComments).toEqual([]);
  });
});
