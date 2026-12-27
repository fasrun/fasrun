// CLI process integration tests for `fasrun migrate` (SF-1 T012, D-8, R-platform-008).
// TC-PLATFORM-024 — R-platform-008.S1: two sequential `fasrun migrate` runs; second reports no pending migrations.
// TC-PLATFORM-025 — R-platform-008.S2: two concurrent `fasrun migrate` processes serialize via advisory lock.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NO_PENDING_MIGRATIONS_MESSAGE } from '@fasrun/backend-defaults';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { afterEach, describe, expect, inject, it } from 'vitest';

const BIN = fileURLToPath(new URL('../bin/run.js', import.meta.url));
const REPO = fileURLToPath(new URL('../../..', import.meta.url));

const dbs: TestDatabase[] = [];
afterEach(async () => {
  for (const db of dbs.splice(0)) await db.drop();
});

function runCli(args: string[], env: NodeJS.ProcessEnv = {}) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(process.execPath, [BIN, ...args], {
      cwd: REPO,
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.stdin.end();
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`fasrun ${args.join(' ')} timed out`));
    }, 30_000);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

describe('fasrun migrate CLI (R-platform-008)', () => {
  it('TC-PLATFORM-024 executes migrations once and reports no pending migrations on a second run', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);

    const first = await runCli(['migrate', '--json'], { FASRUN_MIGRATE_DATABASE_URL: db.ownerUrl });
    expect(first.code).toBe(0);
    const firstPayload = JSON.parse(first.stdout) as { ok: boolean; result: { totalApplied: number } };
    expect(firstPayload.ok).toBe(true);
    expect(firstPayload.result.totalApplied).toBeGreaterThanOrEqual(2);

    const owner = new pg.Client({ connectionString: db.ownerUrl });
    const app = new pg.Client({ connectionString: db.appUrl });
    await owner.connect();
    await app.connect();
    try {
      expect((await owner.query('SELECT 1 FROM identity.permission_rule LIMIT 1')).rowCount).toBe(1);
      expect(
        (await owner.query("SELECT 1 FROM identity.base_data_sync WHERE key='identity.permission_matrix'")).rowCount,
      ).toBe(1);
      expect((await app.query('SELECT version FROM dbos.dbos_migrations')).rowCount).toBe(1);
      await owner.query('CREATE TABLE dbos.owner_probe (id serial primary key)');
      await app.query('CREATE TABLE dbos.app_probe (id integer)');
      expect((await app.query('INSERT INTO dbos.owner_probe DEFAULT VALUES RETURNING id')).rows).toEqual([{ id: 1 }]);
    } finally {
      await app.end();
      await owner.end();
    }

    const second = await runCli(['migrate'], { FASRUN_MIGRATE_DATABASE_URL: db.ownerUrl });
    expect(second.code).toBe(0);
    expect(second.stderr).toContain(NO_PENDING_MIGRATIONS_MESSAGE);
  });

  it('TC-PLATFORM-025 two concurrent fasrun migrate processes serialize so only one applies migrations', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);

    const [p1, p2] = await Promise.all([
      runCli(['migrate', '--json'], { FASRUN_MIGRATE_DATABASE_URL: db.ownerUrl }),
      runCli(['migrate', '--json'], { FASRUN_MIGRATE_DATABASE_URL: db.ownerUrl }),
    ]);

    expect(p1.code).toBe(0);
    expect(p2.code).toBe(0);
    const r1 = JSON.parse(p1.stdout) as { result: { totalApplied: number; message: string } };
    const r2 = JSON.parse(p2.stdout) as { result: { totalApplied: number; message: string } };

    const counts = [r1.result.totalApplied, r2.result.totalApplied].sort((a, b) => a - b);
    expect(counts[0]).toBe(0);
    expect(counts[1]).toBeGreaterThanOrEqual(2);
    expect([r1.result.message, r2.result.message]).toContain(NO_PENDING_MIGRATIONS_MESSAGE);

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

  it('exits with code 3 when FASRUN_MIGRATE_DATABASE_URL is missing', async () => {
    const env: NodeJS.ProcessEnv = { ...process.env };
    delete env.FASRUN_MIGRATE_DATABASE_URL;
    const run = await runCli(['migrate', '--json'], env);
    expect(run.code).toBe(3);
    expect(JSON.parse(run.stdout)).toMatchObject({
      ok: false,
      error: { code: 'FASRUN_CONFIG_INVALID' },
    });
  });
});
