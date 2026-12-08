// Orchestrates all three migration check steps and aggregates issues before deciding exit code (SF-1 T013, D-9).
import { runMigrations, type PluginMigrationSource } from '@fasrun/backend-defaults';
import pg from 'pg';
import { runConventionsCheck } from './conventions.js';
import { runDrizzleDiffCheck } from './drizzle-diff.js';
import { runSquawkCheck } from './squawk.js';
import type { MigrationCheckIssue, MigrationCheckReport, PluginCheckTarget } from './types.js';

export interface CheckMigrationsOptions {
  /** PostgreSQL connection URL as `fasrun_owner` (empty test database). */
  readonly ownerUrl: string;
  readonly targets: readonly PluginCheckTarget[];
  readonly squawkConfigPath: string;
  readonly repoRoot: string;
}

/**
 * Executes all three checks (squawk, drizzle-kit diff, pg_catalog conventions) regardless of earlier failures
 * and returns the combined report (SF-1 D-9).
 */
export async function checkMigrations(options: CheckMigrationsOptions): Promise<MigrationCheckReport> {
  const issues: MigrationCheckIssue[] = [];

  // Step 1: Squawk SQL lint on all migration files.
  const squawkIssues = runSquawkCheck({
    targets: options.targets,
    configPath: options.squawkConfigPath,
    repoRoot: options.repoRoot,
  });
  issues.push(...squawkIssues);

  // Run migrations on the empty PostgreSQL database so steps 2 & 3 inspect the resulting live schema.
  const sources: PluginMigrationSource[] = options.targets.map((target) => ({
    schema: target.schema,
    ...(target.migrationsDir ? { migrationsDir: target.migrationsDir } : {}),
    ...(target.migrations ? { migrations: target.migrations } : {}),
  }));

  await runMigrations({
    connectionString: options.ownerUrl,
    plugins: sources,
  });

  const pool = new pg.Pool({ connectionString: options.ownerUrl });
  try {
    // Step 2: Drizzle schema vs migrated PostgreSQL diff.
    const diffIssues = await runDrizzleDiffCheck({
      pool,
      targets: options.targets,
    });
    issues.push(...diffIssues);

    // Step 3: pg_catalog table design convention checks.
    const conventionIssues = await runConventionsCheck({
      pool,
      targets: options.targets,
      repoRoot: options.repoRoot,
    });
    issues.push(...conventionIssues);

    return {
      ok: issues.length === 0,
      issues,
      stepCounts: {
        squawk: squawkIssues.length,
        'drizzle-diff': diffIssues.length,
        conventions: conventionIssues.length,
      },
    };
  } finally {
    await pool.end();
  }
}

export function formatReport(report: MigrationCheckReport): string {
  if (report.ok) {
    return 'migration-check: OK (squawk: 0, drizzle-diff: 0, conventions: 0)';
  }
  const lines = [
    `migration-check: FAILED (${report.issues.length} issue(s) — squawk: ${report.stepCounts.squawk}, drizzle-diff: ${report.stepCounts['drizzle-diff']}, conventions: ${report.stepCounts.conventions})`,
  ];
  for (const issue of report.issues) {
    lines.push(`  [${issue.step}] (${issue.rule}) ${issue.message}`);
  }
  return lines.join('\n');
}
