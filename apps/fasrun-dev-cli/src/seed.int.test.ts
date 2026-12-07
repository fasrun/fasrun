// CLI integration tests for `fasrun seed --dataset xinghe` (SF-1 T017, D-15, R-platform-011).
// TC-PLATFORM-034 — R-platform-011.S1: two sequential `fasrun seed --dataset xinghe` runs yield identical rows.
// TC-PLATFORM-035 — R-platform-011.S2: `FASRUN_ENVIRONMENT=production` refuses before connecting and writes zero rows.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createTestDatabase, XINGHE_ORG_ID, type TestDatabase } from '@fasrun/test-utils';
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
    const clean: NodeJS.ProcessEnv = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (!k.startsWith('FASRUN_')) clean[k] = v;
    }
    const child = spawn(process.execPath, [BIN, ...args], {
      cwd: REPO,
      env: { ...clean, ...env },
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

async function queryOrganizations(connectionString: string) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const { rows } = await client.query<{
      id: string;
      org_id: string;
      name: string;
      slug: string;
      deactivated_at: Date | null;
      created_at: Date;
      updated_at: Date;
      created_by: string;
      version: number;
    }>(
      'select id, org_id, name, slug, deactivated_at, created_at, updated_at, created_by, version from identity.organization order by id',
    );
    return rows;
  } finally {
    await client.end();
  }
}

describe('fasrun seed CLI (R-platform-011)', () => {
  it('TC-PLATFORM-034 running fasrun seed --dataset xinghe twice as fasrun_app yields identical rows and contents', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);

    const migrated = await runCli(['migrate', '--json'], { FASRUN_MIGRATE_DATABASE_URL: db.ownerUrl });
    expect(migrated.code, migrated.stderr).toBe(0);

    const first = await runCli(['seed', '--dataset', 'xinghe', '--json'], {
      FASRUN_DATABASE_URL: db.appUrl,
      FASRUN_ENVIRONMENT: 'test',
    });
    expect(first.code, first.stderr).toBe(0);
    expect(JSON.parse(first.stdout)).toMatchObject({
      ok: true,
      command: 'seed',
      result: {
        dataset: 'xinghe',
        environment: 'test',
        totalUpserted: 1,
        tables: [{ table: 'identity.organization', upserted: 1 }],
      },
    });
    const afterFirst = await queryOrganizations(db.ownerUrl);
    expect(afterFirst).toHaveLength(1);
    expect(afterFirst[0]).toMatchObject({
      id: XINGHE_ORG_ID,
      org_id: XINGHE_ORG_ID,
      name: '星河科技',
      slug: 'xinghe',
      deactivated_at: null,
      version: 1,
    });

    const second = await runCli(['seed', '--dataset', 'xinghe', '--json'], {
      FASRUN_DATABASE_URL: db.appUrl,
      FASRUN_ENVIRONMENT: 'test',
    });
    expect(second.code, second.stderr).toBe(0);
    const afterSecond = await queryOrganizations(db.ownerUrl);
    expect(afterSecond).toEqual(afterFirst);
  });

  it('TC-PLATFORM-035 refuses to run in production before connecting and writes zero rows', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);

    const migrated = await runCli(['migrate', '--json'], { FASRUN_MIGRATE_DATABASE_URL: db.ownerUrl });
    expect(migrated.code, migrated.stderr).toBe(0);

    const prod = await runCli(['seed', '--dataset', 'xinghe', '--json'], {
      FASRUN_DATABASE_URL: db.appUrl,
      FASRUN_ENVIRONMENT: 'production',
    });
    expect(prod.code).toBe(3);
    expect(JSON.parse(prod.stdout)).toMatchObject({
      ok: false,
      command: 'seed',
      error: { code: 'FASRUN_CONFIG_INVALID' },
    });

    const rows = await queryOrganizations(db.ownerUrl);
    expect(rows).toHaveLength(0);

    // Also proves production check rejects before opening any connection (even with an unreachable URL).
    const prodUnreachable = await runCli(['seed', '--dataset', 'xinghe', '--json'], {
      FASRUN_DATABASE_URL: 'postgres://fasrun_app:x@127.0.0.1:1/nonexistent',
      FASRUN_ENVIRONMENT: 'production',
    });
    expect(prodUnreachable.code).toBe(3);
    expect(JSON.parse(prodUnreachable.stdout)).toMatchObject({
      ok: false,
      error: { code: 'FASRUN_CONFIG_INVALID' },
    });
  });
});
