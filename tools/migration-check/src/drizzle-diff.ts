// Step 2: Compare migrated PostgreSQL database against Drizzle table definitions via drizzle-kit/api (SF-1 T013, D-9, R-platform-009.S3).
import { createRequire } from 'node:module';
import { drizzle } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import type { MigrationCheckIssue, PluginCheckTarget } from './types.js';

interface PushSchemaResult {
  hasDataLoss: boolean;
  warnings: string[];
  statementsToExecute: string[];
  apply: () => Promise<void>;
}

type PushSchemaFn = (
  imports: Record<string, unknown>,
  drizzleInstance: ReturnType<typeof drizzle>,
  schemaFilters?: string[],
  tablesFilter?: string[],
) => Promise<PushSchemaResult>;

function loadPushSchema(): PushSchemaFn {
  // drizzle-kit/api is a CommonJS/ESM hybrid export; createRequire loads it reliably in Node ESM.
  const require = createRequire(import.meta.url);
  const api = require('drizzle-kit/api') as { pushSchema: PushSchemaFn };
  return api.pushSchema;
}

const INTERNAL_TABLES = new Set(['schema_migration', 'base_data_sync']);

/** True when a generated DDL statement targets only internal runner bookkeeping tables or RLS policies (custom migrations). */
function isIgnoredDiffStatement(stmt: string): boolean {
  const normalized = stmt.replace(/\s+/g, ' ').trim();
  for (const internal of INTERNAL_TABLES) {
    if (new RegExp(`\\b(DROP|ALTER|CREATE)\\s+TABLE\\s+(?:"[^"]+"\\.)?"?${internal}"?\\b`, 'i').test(normalized)) {
      return true;
    }
  }
  // Custom migrations manage RLS policies and ENABLE/FORCE ROW LEVEL SECURITY (D-7); Drizzle schema definitions do not.
  if (/^(CREATE|DROP|ALTER)\s+POLICY\b/i.test(normalized)) return true;
  if (/^ALTER\s+TABLE\s+.+\s+(ENABLE|DISABLE|FORCE|NO\s+FORCE)\s+ROW\s+LEVEL\s+SECURITY\b/i.test(normalized)) {
    return true;
  }
  return false;
}

function extractTableAndColumn(statement: string, defaultSchema: string): { table?: string; column?: string } {
  const tableMatch = statement.match(
    /(?:ALTER|CREATE|DROP)\s+TABLE\s+(?:"([^"]+)"\.)?"([^"]+)"|(?:CREATE(?:\s+UNIQUE)?\s+INDEX\s+"[^"]+"\s+ON\s+)(?:"([^"]+)"\.)?"([^"]+)"/i,
  );
  const schema = tableMatch?.[1] ?? tableMatch?.[3] ?? defaultSchema;
  const tableName = tableMatch?.[2] ?? tableMatch?.[4];
  const table = tableName ? `${schema}.${tableName}` : undefined;

  const colMatch = statement.match(/(?:ADD|DROP|ALTER)\s+COLUMN\s+(?:IF\s+(?:NOT\s+)?EXISTS\s+)?"([^"]+)"/i);
  const column = colMatch?.[1];

  return {
    ...(table ? { table } : {}),
    ...(column ? { column } : {}),
  };
}

/**
 * Filters out drizzle-kit 0.31's known no-op pair when a single-column primary key is declared via
 * `primaryKey({ name: 'pk_...', columns: [t.id] })`: drizzle-kit introspects it on the column, then emits
 * `DROP CONSTRAINT "pk_..."` + `ADD CONSTRAINT "pk_..." PRIMARY KEY("id")` even when the DB already matches.
 * Composite UNIQUE columns may also be introspected out of order. Only suppress pairs verified
 * against the actual constraint kind, name and ordered columns, with default UNIQUE semantics.
 */
async function filterNoopNamedKeyPairs(pool: pg.Pool, statements: string[], defaultSchema: string): Promise<string[]> {
  const dropRe = /^ALTER\s+TABLE\s+(?:"([^"]+)"\.)?"([^"]+)"\s+DROP\s+CONSTRAINT\s+"([^"]+)";?$/i;
  const addKeyRe =
    /^ALTER\s+TABLE\s+(?:"([^"]+)"\.)?"([^"]+)"\s+ADD\s+CONSTRAINT\s+"([^"]+)"\s+(PRIMARY\s+KEY|UNIQUE)\(([^)]+)\);?$/i;

  const toSkip = new Set<number>();
  for (let i = 0; i < statements.length; i++) {
    const dropMatch = statements[i]?.match(dropRe);
    if (!dropMatch) continue;
    const schema = dropMatch[1] ?? defaultSchema;
    const table = dropMatch[2]!;
    const conName = dropMatch[3]!;

    for (let j = 0; j < statements.length; j++) {
      if (j === i || toSkip.has(j)) continue;
      const addMatch = statements[j]?.match(addKeyRe);
      if (!addMatch) continue;
      const addSchema = addMatch[1] ?? defaultSchema;
      const addTable = addMatch[2]!;
      const addConName = addMatch[3]!;
      if (addSchema !== schema || addTable !== table || addConName !== conName) continue;

      const kind = addMatch[4]!.toUpperCase() === 'UNIQUE' ? 'u' : 'p';
      const expectedCols = addMatch[5]!.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));

      const { rows } = await pool.query<{ cols: string[] }>(
        `
        SELECT array_agg(a.attname::text ORDER BY ord.n) AS cols
        FROM pg_catalog.pg_constraint con
        JOIN pg_catalog.pg_class c ON c.oid = con.conrelid
        JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        JOIN LATERAL unnest(con.conkey) WITH ORDINALITY AS ord(attnum, n) ON true
        JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid AND a.attnum = ord.attnum
        WHERE n.nspname = $1
          AND c.relname = $2
          AND con.conname = $3
          AND con.contype = $4
          AND NOT con.condeferrable
          AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_index idx WHERE idx.indexrelid=con.conindid AND idx.indnullsnotdistinct)
        GROUP BY con.oid
        `,
        [schema, table, conName, kind],
      );
      const actualCols = rows[0]?.cols;
      if (
        actualCols &&
        actualCols.length === expectedCols.length &&
        actualCols.every((col, idx) => col === expectedCols[idx])
      ) {
        toSkip.add(i);
        toSkip.add(j);
        break;
      }
    }
  }

  return statements.filter((_, idx) => !toSkip.has(idx));
}

export interface RunDrizzleDiffOptions {
  readonly pool: pg.Pool;
  readonly targets: readonly PluginCheckTarget[];
}

/**
 * Uses drizzle-kit's `pushSchema` introspection diff to verify that every plugin's migrated PostgreSQL schema
 * matches its Drizzle TypeScript table definitions with zero pending DDL statements.
 */
export async function runDrizzleDiffCheck(options: RunDrizzleDiffOptions): Promise<MigrationCheckIssue[]> {
  const pushSchema = loadPushSchema();
  const db = drizzle(options.pool);
  const issues: MigrationCheckIssue[] = [];

  for (const target of options.targets) {
    const result = await pushSchema(
      target.drizzleSchema,
      db,
      [target.schema],
      ['!schema_migration', '!base_data_sync'],
    );
    const rawPending = result.statementsToExecute
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && !isIgnoredDiffStatement(s));
    const pending = await filterNoopNamedKeyPairs(options.pool, rawPending, target.schema);

    for (const stmt of pending) {
      const { table, column } = extractTableAndColumn(stmt, target.schema);
      const location = table ? (column ? `${table}.${column}` : table) : target.schema;
      issues.push({
        step: 'drizzle-diff',
        rule: 'drizzle/schema-drift',
        ...(table ? { table } : {}),
        ...(column ? { column } : {}),
        message: `Schema drift in ${location}: migrations do not match Drizzle definition -> ${stmt}`,
      });
    }
  }

  return issues;
}
