// Example dataset loader (SF-1 T017, D-15, R-platform-011).
// Always connects as `fasrun_app` and writes inside `withOrg(orgId, ...)` so RLS is enforced.
import { createDatabaseService } from '@fasrun/backend-defaults';
// eslint-disable-next-line fasrun/dependency-direction -- SF-1 D-10 explicitly routes `fasrun seed` to @fasrun/test-utils datasets.
import { XINGHE_DATASET, XINGHE_DATASET_NAME } from '@fasrun/test-utils';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import { CliError, CliErrorCodes } from '../errors.js';

export const ALLOWED_ENVIRONMENTS = ['development', 'test', 'staging', 'production'] as const;
export type FasrunEnvironment = (typeof ALLOWED_ENVIRONMENTS)[number];

export const KNOWN_DATASETS = [XINGHE_DATASET_NAME] as const;
export type KnownDataset = (typeof KNOWN_DATASETS)[number];

export interface SeedTableReport {
  table: string;
  upserted: number;
}

export interface SeedResult {
  dataset: KnownDataset;
  environment: Exclude<FasrunEnvironment, 'production'>;
  tables: SeedTableReport[];
  totalUpserted: number;
}

export interface RunSeedOptions {
  dataset: string;
  environment?: string | undefined;
  connectionString?: string | undefined;
}

export function resolveSeedEnvironment(raw: string | undefined): Exclude<FasrunEnvironment, 'production'> {
  const value = (raw ?? 'development').trim().toLowerCase();
  if (value === 'production') {
    throw new CliError(
      CliErrorCodes.CONFIG_INVALID,
      'Refusing to run `fasrun seed` when FASRUN_ENVIRONMENT=production; no database connection was opened.',
    );
  }
  if (!ALLOWED_ENVIRONMENTS.includes(value as FasrunEnvironment)) {
    throw new CliError(
      CliErrorCodes.CONFIG_INVALID,
      `Invalid FASRUN_ENVIRONMENT "${raw ?? ''}". Allowed values: ${ALLOWED_ENVIRONMENTS.join(', ')}`,
    );
  }
  return value as Exclude<FasrunEnvironment, 'production'>;
}

export function resolveDatasetName(dataset: string): KnownDataset {
  if (dataset !== XINGHE_DATASET_NAME) {
    throw new CliError(
      CliErrorCodes.USAGE,
      `Unknown dataset "${dataset}". Available datasets: ${KNOWN_DATASETS.join(', ')}`,
    );
  }
  return dataset;
}

/**
 * Loads the named example dataset into currently existing tables as `fasrun_app` via `withOrg`.
 * Rejects `FASRUN_ENVIRONMENT=production` before opening any database connection (R-platform-011.S2).
 */
export async function runSeed(options: RunSeedOptions): Promise<SeedResult> {
  const dataset = resolveDatasetName(options.dataset);
  const environment = resolveSeedEnvironment(options.environment);

  const connectionString = options.connectionString?.trim();
  if (!connectionString) {
    throw new CliError(CliErrorCodes.CONFIG_INVALID, 'Missing FASRUN_DATABASE_URL (must connect as fasrun_app)');
  }

  const pool = new pg.Pool({ connectionString });
  try {
    const dbService = createDatabaseService(pool, 'identity');
    let organizationsUpserted = 0;
    let organizationTableExists = false;

    for (const org of XINGHE_DATASET.organizations) {
      await dbService.withOrg(org.id, async (tx) => {
        const reg = await tx.execute<{ present: string | null }>(
          sql`SELECT to_regclass('identity.organization') AS present`,
        );
        if (!reg.rows[0]?.present) return;
        organizationTableExists = true;
        await tx.execute(sql`
          INSERT INTO "identity"."organization" (
            "id", "org_id", "name", "slug", "deactivated_at",
            "created_at", "updated_at", "created_by", "version"
          )
          VALUES (
            ${org.id}, ${org.orgId}, ${org.name}, ${org.slug}, ${org.deactivatedAt},
            ${org.createdAt}, ${org.updatedAt}, ${org.createdBy}, ${org.version}
          )
          ON CONFLICT ("id") DO UPDATE SET
            "name" = EXCLUDED."name",
            "slug" = EXCLUDED."slug",
            "deactivated_at" = EXCLUDED."deactivated_at",
            "updated_at" = EXCLUDED."updated_at",
            "version" = EXCLUDED."version"
        `);
        organizationsUpserted += 1;
      });
    }

    const tables: SeedTableReport[] = organizationTableExists
      ? [{ table: 'identity.organization', upserted: organizationsUpserted }]
      : [];
    const totalUpserted = tables.reduce((sum, item) => sum + item.upserted, 0);

    return { dataset, environment, tables, totalUpserted };
  } catch (error) {
    if (error instanceof CliError) throw error;
    const code = (error as { code?: string })?.code;
    if (code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'ETIMEDOUT') {
      throw new CliError(CliErrorCodes.UNREACHABLE, `Cannot connect to database: ${(error as Error).message}`);
    }
    throw new CliError(CliErrorCodes.INTERNAL, error instanceof Error ? error.message : String(error));
  } finally {
    await pool.end();
  }
}
