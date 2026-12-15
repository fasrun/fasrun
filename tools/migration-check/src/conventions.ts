// Step 3: pg_catalog convention checks on migrated tables (SF-1 T013, D-9, R-platform-009.S2/S4).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import type pg from 'pg';
import type { MigrationCheckIssue, PluginCheckTarget, TableException } from './types.js';

const INTERNAL_TABLES = new Set(['schema_migration', 'base_data_sync']);

interface TableRow {
  oid: number;
  table_name: string;
  rls_enabled: boolean;
  rls_forced: boolean;
  table_comment: string | null;
}

interface ColumnRow {
  table_name: string;
  column_name: string;
  data_type: string;
  udt_name: string;
  column_comment: string | null;
}

interface ConstraintRow {
  table_name: string;
  constraint_name: string;
  contype: 'p' | 'f' | 'u' | 'c';
  definition: string;
}

interface IndexRow {
  table_name: string;
  index_name: string;
  is_unique: boolean;
}

interface PolicyRow {
  table_name: string;
  policy_name: string;
  qual: string | null;
  with_check: string | null;
}

/** Finds the migration file that created each table (`CREATE TABLE ...`) for error attribution (SF-1 D-9). */
function mapTableCreationFiles(target: PluginCheckTarget, repoRoot: string): Map<string, string> {
  const result = new Map<string, string>();
  const entries: Array<{ displayPath: string; sql: string }> = [];

  if (target.migrationsDir && existsSync(target.migrationsDir)) {
    const files = readdirSync(target.migrationsDir)
      .filter((name) => name.endsWith('.sql'))
      .sort();
    for (const file of files) {
      const absPath = join(target.migrationsDir, file);
      entries.push({
        displayPath: relative(repoRoot, absPath),
        sql: readFileSync(absPath, 'utf8'),
      });
    }
  } else if (target.migrations) {
    for (const script of target.migrations) {
      entries.push({ displayPath: `${target.schema}/${script.filename}`, sql: script.sql });
    }
  }

  const createTableRe =
    /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:(?:"([^"]+)"|([a-z_][a-z0-9_]*))\s*\.\s*)?(?:"([^"]+)"|([a-z_][a-z0-9_]*))/gi;
  for (const entry of entries) {
    for (const match of entry.sql.matchAll(createTableRe)) {
      const schemaName = match[1] ?? match[2] ?? target.schema;
      const tableName = match[3] ?? match[4];
      if (!tableName) continue;
      if (schemaName === target.schema && !result.has(tableName)) {
        result.set(tableName, entry.displayPath);
      }
    }
  }

  return result;
}

function getException(target: PluginCheckTarget, tableName: string): TableException {
  const exceptions = target.tableExceptions;
  if (!exceptions) return {};
  return exceptions[`${target.schema}.${tableName}`] ?? exceptions[tableName] ?? {};
}

export interface RunConventionsOptions {
  readonly pool: pg.Pool;
  readonly targets: readonly PluginCheckTarget[];
  readonly repoRoot: string;
}

/**
 * Inspects `pg_catalog` for every table in each plugin schema and validates naming prefixes, standard columns,
 * column types, id prefix CHECK constraint, ENABLE+FORCE RLS with org isolation policy, and table/column comments.
 */
export async function runConventionsCheck(options: RunConventionsOptions): Promise<MigrationCheckIssue[]> {
  const issues: MigrationCheckIssue[] = [];

  for (const target of options.targets) {
    const fileByTable = mapTableCreationFiles(target, options.repoRoot);

    const tablesRes = await options.pool.query<TableRow>(
      `
      SELECT
        c.oid::int AS oid,
        c.relname AS table_name,
        c.relrowsecurity AS rls_enabled,
        c.relforcerowsecurity AS rls_forced,
        obj_description(c.oid, 'pg_class') AS table_comment
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = $1
        AND c.relkind IN ('r', 'p')
      ORDER BY c.relname
      `,
      [target.schema],
    );

    const userTables = tablesRes.rows.filter((row) => !INTERNAL_TABLES.has(row.table_name));
    if (userTables.length === 0) continue;

    const columnsRes = await options.pool.query<ColumnRow>(
      `
      SELECT
        c.relname AS table_name,
        a.attname AS column_name,
        pg_catalog.format_type(a.atttypid, a.atttypmod) AS data_type,
        t.typname AS udt_name,
        pg_catalog.col_description(c.oid, a.attnum) AS column_comment
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
      JOIN pg_catalog.pg_type t ON t.oid = a.atttypid
      WHERE n.nspname = $1
        AND c.relkind IN ('r', 'p')
        AND a.attnum > 0
        AND NOT a.attisdropped
      ORDER BY c.relname, a.attnum
      `,
      [target.schema],
    );

    const constraintsRes = await options.pool.query<ConstraintRow>(
      `
      SELECT
        c.relname AS table_name,
        con.conname AS constraint_name,
        con.contype AS contype,
        pg_catalog.pg_get_constraintdef(con.oid) AS definition
      FROM pg_catalog.pg_constraint con
      JOIN pg_catalog.pg_class c ON c.oid = con.conrelid
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = $1
        AND con.contype IN ('p', 'f', 'u', 'c')
      ORDER BY c.relname, con.conname
      `,
      [target.schema],
    );

    // Non-constraint standalone indexes (indexes backing PK/UQ constraints are already checked via pg_constraint).
    const indexesRes = await options.pool.query<IndexRow>(
      `
      SELECT
        t.relname AS table_name,
        i.relname AS index_name,
        ix.indisunique AS is_unique
      FROM pg_catalog.pg_index ix
      JOIN pg_catalog.pg_class t ON t.oid = ix.indrelid
      JOIN pg_catalog.pg_class i ON i.oid = ix.indexrelid
      JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
      LEFT JOIN pg_catalog.pg_constraint con ON con.conindid = i.oid
      WHERE n.nspname = $1
        AND con.oid IS NULL
      ORDER BY t.relname, i.relname
      `,
      [target.schema],
    );

    const policiesRes = await options.pool.query<PolicyRow>(
      `
      SELECT
        c.relname AS table_name,
        p.polname AS policy_name,
        pg_catalog.pg_get_expr(p.polqual, p.polrelid) AS qual,
        pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid) AS with_check
      FROM pg_catalog.pg_policy p
      JOIN pg_catalog.pg_class c ON c.oid = p.polrelid
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = $1
      ORDER BY c.relname, p.polname
      `,
      [target.schema],
    );

    for (const table of userTables) {
      const fqTable = `${target.schema}.${table.table_name}`;
      const file = fileByTable.get(table.table_name);
      const exception = getException(target, table.table_name);
      const cols = columnsRes.rows.filter((c) => c.table_name === table.table_name);
      const colNames = new Set(cols.map((c) => c.column_name));
      const cons = constraintsRes.rows.filter((c) => c.table_name === table.table_name);
      const idxs = indexesRes.rows.filter((i) => i.table_name === table.table_name);
      const pols = policiesRes.rows.filter((p) => p.table_name === table.table_name);

      const report = (rule: string, message: string, column?: string) => {
        issues.push({
          step: 'conventions',
          rule,
          table: fqTable,
          ...(column ? { column } : {}),
          ...(file ? { file } : {}),
          message: `${fqTable}${column ? `.${column}` : ''}${file ? ` (${file})` : ''}: ${message}`,
        });
      };

      // 1. Constraint & index naming prefixes (pk_, fk_, uq_, ix_, ck_).
      const expectedPrefix: Record<ConstraintRow['contype'], string> = {
        p: 'pk_',
        f: 'fk_',
        u: 'uq_',
        c: 'ck_',
      };
      for (const con of cons) {
        const prefix = expectedPrefix[con.contype];
        if (!con.constraint_name.startsWith(prefix)) {
          report('convention/naming-prefix', `Constraint "${con.constraint_name}" must start with "${prefix}"`);
        }
      }
      for (const idx of idxs) {
        const valid = idx.is_unique
          ? idx.index_name.startsWith('uq_') || idx.index_name.startsWith('ix_')
          : idx.index_name.startsWith('ix_');
        if (!valid) {
          report(
            'convention/naming-prefix',
            `Index "${idx.index_name}" must start with "${idx.is_unique ? 'uq_" or "ix_' : 'ix_'}"`,
          );
        }
      }

      // 2. Standard columns.
      const requiredCols = ['id', 'created_at', 'created_by'];
      if (!exception.appendOnly) requiredCols.push('updated_at', 'version');
      if (!exception.platformLevel) requiredCols.push('org_id');
      for (const req of requiredCols) {
        if (!colNames.has(req)) {
          report('convention/standard-columns', `Missing required standard column "${req}"`, req);
        }
      }

      // 3. Column types (no varchar(n), no float/real/double, timestamptz only) & column comments.
      for (const col of cols) {
        if (col.udt_name === 'varchar' || col.data_type.startsWith('character varying')) {
          report(
            'convention/no-varchar',
            `Column "${col.column_name}" uses "${col.data_type}"; use "text" with a length CHECK constraint instead`,
            col.column_name,
          );
        }
        if (
          col.udt_name === 'float4' ||
          col.udt_name === 'float8' ||
          col.data_type === 'real' ||
          col.data_type === 'double precision'
        ) {
          report(
            'convention/no-float',
            `Column "${col.column_name}" uses floating-point type "${col.data_type}"; use numeric or integer minor units`,
            col.column_name,
          );
        }
        if (col.udt_name === 'timestamp' || col.data_type === 'timestamp without time zone') {
          report(
            'convention/timestamptz',
            `Column "${col.column_name}" uses "${col.data_type}"; use "timestamp with time zone" (timestamptz)`,
            col.column_name,
          );
        }
        if (!col.column_comment || col.column_comment.trim().length === 0) {
          report('convention/column-comment', `Column "${col.column_name}" is missing a COMMENT`, col.column_name);
        }
      }

      // 4. Table comment.
      if (!table.table_comment || table.table_comment.trim().length === 0) {
        report('convention/table-comment', `Table "${fqTable}" is missing a COMMENT`);
      }

      // 5. Primary key `id` prefix CHECK constraint (`ck_<table>_id`).
      if (colNames.has('id')) {
        const expectedIdCheckName = `ck_${table.table_name}_id`;
        const hasIdCheck = cons.some(
          (con) => con.contype === 'c' && con.constraint_name === expectedIdCheckName && con.definition.includes('~'),
        );
        if (!hasIdCheck) {
          report(
            'convention/id-prefix-check',
            `Missing prefixed ULID CHECK constraint "${expectedIdCheckName}" on column "id"`,
            'id',
          );
        }
      }

      // 6. Row-level security (ENABLE + FORCE + org isolation policy) unless platformLevel.
      if (exception.platformLevel) {
        if (colNames.has('org_id')) {
          report(
            'convention/platform-level-no-org-id',
            `Table "${fqTable}" declares platformLevel=true but has an "org_id" column; tenant tables must NOT bypass RLS`,
            'org_id',
          );
        }
      } else {
        if (!table.rls_enabled) {
          report('convention/rls-enabled', `Table "${fqTable}" must ENABLE ROW LEVEL SECURITY`);
        }
        if (!table.rls_forced) {
          report('convention/rls-forced', `Table "${fqTable}" must FORCE ROW LEVEL SECURITY`);
        }
        const hasOrgPolicy = pols.some(
          (p) => (p.qual?.includes('fasrun.org_id') ?? false) || (p.with_check?.includes('fasrun.org_id') ?? false),
        );
        if (!hasOrgPolicy) {
          report(
            'convention/rls-policy',
            `Table "${fqTable}" must define a row-level security policy referencing current_setting('fasrun.org_id', true)`,
          );
        }
      }
    }
  }

  return issues;
}
