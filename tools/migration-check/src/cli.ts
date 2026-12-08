// CLI entry point for local and CI migration checks (SF-1 T013, D-9, R-platform-009).
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
// eslint-disable-next-line fasrun/dependency-direction -- migration-check is a CI verification tool reusing test-utils PostgreSQL setup (SF-1 D-9).
import { createTestDatabase, prepareTestPostgres } from '@fasrun/test-utils';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { discoverWorkspaceTargets } from './discover.js';
import { checkMigrations, formatReport } from './runner.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const POSTGRES_IMAGE = 'postgres:18-alpine';

async function main(): Promise<number> {
  const targets = await discoverWorkspaceTargets(REPO_ROOT);
  const squawkConfigPath = join(REPO_ROOT, '.squawk.toml');

  const container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  try {
    const pgInfo = await prepareTestPostgres(container.getConnectionUri());
    const db = await createTestDatabase(pgInfo);
    try {
      const report = await checkMigrations({
        ownerUrl: db.ownerUrl,
        targets,
        squawkConfigPath,
        repoRoot: REPO_ROOT,
      });
      const output = formatReport(report);
      if (report.ok) {
        process.stdout.write(`${output}\n`);
        return 0;
      }
      process.stderr.write(`${output}\n`);
      return 1;
    } finally {
      await db.drop();
    }
  } finally {
    await container.stop();
  }
}

process.exitCode = await main();
