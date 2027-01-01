// Plugin schema migration runner and versioned base-data sync (tech plan 2.3, SF-1 D-8, R-platform-008).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import pg from 'pg';

/** Fixed 2x32-bit advisory lock keys ("FASR", "MIGR") held for the full migration run. */
export const MIGRATE_LOCK_KEY_1 = 0x46415352;
export const MIGRATE_LOCK_KEY_2 = 0x4d494752;

export const NO_PENDING_MIGRATIONS_MESSAGE = '没有待执行的迁移';

/** Fixed deterministic order of the nine capability plugins (SF-1 D-8). */
export const DEFAULT_PLUGIN_ORDER = [
  'identity',
  'governance',
  'knowledge',
  'spec',
  'orchestration',
  'environment',
  'insight',
  'entry',
  'connect',
  'workflow',
] as const;

const IDENTIFIER_RE = /^[a-z][a-z0-9_]*$/;

function quoteIdent(name: string): string {
  if (!IDENTIFIER_RE.test(name)) {
    throw new FasrunError(ErrorCodes.CONFIG_INVALID, `Invalid PostgreSQL identifier "${name}"`, { name });
  }
  return `"${name}"`;
}

export interface MigrationScript {
  filename: string;
  sql: string;
}

export interface BaseDataDefinition {
  key: string;
  version: string;
  table: string;
  keyColumn: string;
  rows: ReadonlyArray<Readonly<Record<string, unknown>>>;
  customizableColumns: readonly string[];
}

export interface PluginMigrationSource {
  /** Plugin name and PostgreSQL schema name (lowercase snake_case). */
  schema: string;
  /** Directory containing `meta/_journal.json` and `<tag>.sql` files. */
  migrationsDir?: string;
  /** Optional inline migrations (used in tests or synthetic plugins). */
  migrations?: readonly MigrationScript[];
  /** Optional versioned base-data definitions synced after all migrations succeed. */
  baseData?: readonly BaseDataDefinition[];
}

export interface RunMigrationsOptions {
  /** Connection string as `fasrun_owner` (BYPASSRLS). */
  connectionString: string;
  /** Plugins to migrate in fixed order. */
  plugins: readonly PluginMigrationSource[];
  /** Application role granted schema/table privileges (default: `fasrun_app`). */
  appRole?: string;
  /** Apply SDK system migrations under the same lock, before the runtime uses the less privileged role. */
  migrateDbos?: (connectionString: string, applicationRole?: string) => Promise<void>;
}

export interface PluginMigrateReport {
  schema: string;
  applied: string[];
  skipped: string[];
}

export interface BaseDataSyncReport {
  schema: string;
  key: string;
  version: string;
  status: 'synced' | 'skipped';
}

export interface MigrateResult {
  plugins: PluginMigrateReport[];
  totalApplied: number;
  baseDataSynced: BaseDataSyncReport[];
  message: string;
}

interface DrizzleJournal {
  entries: Array<{ idx: number; tag: string }>;
}

function sha256(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

function readJournalMigrations(migrationsDir: string): MigrationScript[] {
  const journalPath = join(migrationsDir, 'meta/_journal.json');
  if (!existsSync(journalPath)) return [];
  const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as DrizzleJournal;
  const sorted = [...journal.entries].sort((a, b) => a.idx - b.idx);
  return sorted.map((entry) => {
    const filename = `${entry.tag}.sql`;
    const sqlPath = join(migrationsDir, filename);
    if (!existsSync(sqlPath)) {
      throw new FasrunError(ErrorCodes.CONFIG_INVALID, `Missing migration file ${sqlPath}`, { filename, sqlPath });
    }
    return { filename, sql: readFileSync(sqlPath, 'utf8') };
  });
}

function splitStatements(sqlText: string): string[] {
  return sqlText
    .split('--> statement-breakpoint')
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0);
}

/** Discovers capability plugins with Drizzle journals under `<workspaceRoot>/plugins/` in fixed order. */
export function discoverPluginMigrations(
  workspaceRoot: string,
  order: readonly string[] = DEFAULT_PLUGIN_ORDER,
): PluginMigrationSource[] {
  const sources: PluginMigrationSource[] = [];
  for (const plugin of order) {
    const migrationsDir = join(workspaceRoot, 'plugins', plugin, `${plugin}-backend`, 'migrations');
    if (existsSync(join(migrationsDir, 'meta/_journal.json'))) {
      sources.push({ schema: plugin.replaceAll('-', '_'), migrationsDir });
    }
  }
  return sources;
}

async function syncPluginBaseData(
  client: pg.Client,
  schema: string,
  definitions: readonly BaseDataDefinition[],
): Promise<BaseDataSyncReport[]> {
  const reports: BaseDataSyncReport[] = [];
  if (definitions.length === 0) return reports;

  const qSchema = quoteIdent(schema);
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${qSchema}."base_data_sync" (
      "key" text PRIMARY KEY,
      "version" text NOT NULL,
      "synced_at" timestamp with time zone NOT NULL DEFAULT now()
    )
  `);

  for (const def of definitions) {
    const existing = await client.query<{ version: string }>(
      `SELECT "version" FROM ${qSchema}."base_data_sync" WHERE "key" = $1`,
      [def.key],
    );
    if (existing.rows[0]?.version === def.version) {
      reports.push({ schema, key: def.key, version: def.version, status: 'skipped' });
      continue;
    }

    const qTable = `${qSchema}.${quoteIdent(def.table)}`;
    const qKey = quoteIdent(def.keyColumn);
    const customSet = new Set(def.customizableColumns);

    await client.query('BEGIN');
    try {
      for (const row of def.rows) {
        const columns = Object.keys(row);
        if (!columns.includes(def.keyColumn)) {
          throw new FasrunError(
            ErrorCodes.CONFIG_INVALID,
            `Base data row for "${def.key}" is missing key column "${def.keyColumn}"`,
            { key: def.key, keyColumn: def.keyColumn },
          );
        }
        const qCols = columns.map(quoteIdent);
        const placeholders = columns.map((_, index) => `$${index + 1}`);
        const values = columns.map((col) => row[col]);

        const updateClauses: string[] = [];
        for (const col of columns) {
          if (col === def.keyColumn || col === 'is_customized') continue;
          const qCol = quoteIdent(col);
          if (customSet.has(col)) {
            updateClauses.push(
              `${qCol} = CASE WHEN ${qTable}."is_customized" THEN ${qTable}.${qCol} ELSE EXCLUDED.${qCol} END`,
            );
          } else {
            updateClauses.push(`${qCol} = EXCLUDED.${qCol}`);
          }
        }

        const onConflict =
          updateClauses.length > 0
            ? `ON CONFLICT (${qKey}) DO UPDATE SET ${updateClauses.join(', ')}`
            : `ON CONFLICT (${qKey}) DO NOTHING`;

        await client.query(
          `INSERT INTO ${qTable} (${qCols.join(', ')}) VALUES (${placeholders.join(', ')}) ${onConflict}`,
          values,
        );
      }

      await client.query(
        `INSERT INTO ${qSchema}."base_data_sync" ("key", "version", "synced_at")
         VALUES ($1, $2, now())
         ON CONFLICT ("key") DO UPDATE SET "version" = EXCLUDED."version", "synced_at" = now()`,
        [def.key, def.version],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }

    reports.push({ schema, key: def.key, version: def.version, status: 'synced' });
  }

  return reports;
}

/**
 * Executes all pending plugin migrations under a PostgreSQL advisory lock, then syncs versioned base data.
 * Stops immediately on the first failing migration without running subsequent plugins (SF-1 D-8, R-platform-008).
 */
export async function runMigrations(options: RunMigrationsOptions): Promise<MigrateResult> {
  const appRole = options.appRole ?? 'fasrun_app';
  const qAppRole = quoteIdent(appRole);
  const client = new pg.Client({ connectionString: options.connectionString });
  await client.connect();

  let lockHeld = false;
  try {
    // A blocking SELECT holds a snapshot that DBOS CREATE INDEX CONCURRENTLY must
    // wait for. Release the snapshot between attempts while retaining session locking.
    for (;;) {
      const result = await client.query<{ locked: boolean }>('SELECT pg_try_advisory_lock($1, $2) AS locked', [
        MIGRATE_LOCK_KEY_1,
        MIGRATE_LOCK_KEY_2,
      ]);
      if (result.rows[0]?.locked) break;
      await delay(100);
    }
    lockHeld = true;

    // DBOS creates runtime objects as the application role, without database-wide CREATE.
    await client.query('CREATE SCHEMA IF NOT EXISTS dbos');
    await client.query(`GRANT USAGE, CREATE ON SCHEMA dbos TO ${qAppRole}`);
    // Existing runtime objects belong to fasrun_app. The migrator cannot re-grant their privileges.
    await client.query(
      `ALTER DEFAULT PRIVILEGES IN SCHEMA dbos GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${qAppRole}`,
    );
    await client.query(
      `ALTER DEFAULT PRIVILEGES IN SCHEMA dbos GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO ${qAppRole}`,
    );

    await client.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA dbos GRANT EXECUTE ON FUNCTIONS TO ${qAppRole}`);

    if (options.migrateDbos) {
      // DBOS 5.7 issues GRANT ON ALL ... IN SCHEMA when given a role. On a mixed-owner
      // installation this can fail on runtime-created objects. Use scoped grants below instead.
      const foreignObjects = await client.query(`
        SELECT 1 FROM pg_class
        WHERE relnamespace = 'dbos'::regnamespace AND relowner <> current_user::regrole
        UNION ALL
        SELECT 1 FROM pg_proc
        WHERE pronamespace = 'dbos'::regnamespace AND proowner <> current_user::regrole
        LIMIT 1`);
      await options.migrateDbos(options.connectionString, foreignObjects.rows.length ? undefined : appRole);
    }

    // Default privileges only cover new objects. Qualify overloads by their complete signature.
    await client.query(`
      DO $$
      DECLARE obj record;
      BEGIN
        FOR obj IN
          SELECT relkind, relname FROM pg_class
          WHERE relnamespace = 'dbos'::regnamespace AND relowner = current_user::regrole
            AND relkind IN ('r', 'p', 'S')
        LOOP
          IF obj.relkind = 'S' THEN
            EXECUTE format('GRANT USAGE, SELECT, UPDATE ON SEQUENCE dbos.%I TO ${qAppRole}', obj.relname);
          ELSE
            EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE dbos.%I TO ${qAppRole}', obj.relname);
          END IF;
        END LOOP;
        FOR obj IN
          SELECT oid::regprocedure AS signature FROM pg_proc
          WHERE pronamespace = 'dbos'::regnamespace AND proowner = current_user::regrole AND prokind = 'f'
        LOOP
          EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO ${qAppRole}', obj.signature);
        END LOOP;
      END $$`);

    const pluginReports: PluginMigrateReport[] = [];
    let totalApplied = 0;

    for (const plugin of options.plugins) {
      const qSchema = quoteIdent(plugin.schema);
      await client.query(`CREATE SCHEMA IF NOT EXISTS ${qSchema}`);
      await client.query(`GRANT USAGE ON SCHEMA ${qSchema} TO ${qAppRole}`);
      await client.query(
        `ALTER DEFAULT PRIVILEGES IN SCHEMA ${qSchema} GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${qAppRole}`,
      );
      await client.query(`
        CREATE TABLE IF NOT EXISTS ${qSchema}."schema_migration" (
          "filename" text PRIMARY KEY,
          "checksum" text NOT NULL,
          "applied_at" timestamp with time zone NOT NULL DEFAULT now()
        )
      `);

      const scripts = plugin.migrations
        ? [...plugin.migrations]
        : plugin.migrationsDir
          ? readJournalMigrations(plugin.migrationsDir)
          : [];

      const existingRows = await client.query<{ filename: string; checksum: string }>(
        `SELECT "filename", "checksum" FROM ${qSchema}."schema_migration"`,
      );
      const recorded = new Map(existingRows.rows.map((row) => [row.filename, row.checksum]));

      const applied: string[] = [];
      const skipped: string[] = [];

      for (const script of scripts) {
        const checksum = sha256(script.sql);
        const previousChecksum = recorded.get(script.filename);
        if (previousChecksum !== undefined) {
          if (previousChecksum !== checksum) {
            throw new FasrunError(
              ErrorCodes.CONFIG_INVALID,
              `Migration "${plugin.schema}/${script.filename}" checksum mismatch: applied migrations are immutable`,
              { schema: plugin.schema, filename: script.filename },
            );
          }
          skipped.push(script.filename);
          continue;
        }

        await client.query('BEGIN');
        try {
          for (const stmt of splitStatements(script.sql)) {
            await client.query(stmt);
          }
          await client.query(`INSERT INTO ${qSchema}."schema_migration" ("filename", "checksum") VALUES ($1, $2)`, [
            script.filename,
            checksum,
          ]);
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
        applied.push(script.filename);
        totalApplied += 1;
      }

      await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${qSchema} TO ${qAppRole}`);
      pluginReports.push({ schema: plugin.schema, applied, skipped });
    }

    const baseDataSynced: BaseDataSyncReport[] = [];
    for (const plugin of options.plugins) {
      if (plugin.baseData?.length) {
        baseDataSynced.push(...(await syncPluginBaseData(client, plugin.schema, plugin.baseData)));
      }
    }

    const message = totalApplied === 0 ? NO_PENDING_MIGRATIONS_MESSAGE : `已执行 ${totalApplied} 个迁移`;
    return { plugins: pluginReports, totalApplied, baseDataSynced, message };
  } finally {
    if (lockHeld) {
      await client.query('SELECT pg_advisory_unlock($1, $2)', [MIGRATE_LOCK_KEY_1, MIGRATE_LOCK_KEY_2]).catch(() => {});
    }
    await client.end();
  }
}
