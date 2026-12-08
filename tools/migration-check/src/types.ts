// Types for database migration checks (SF-1 T013, D-9, R-platform-009).
import type { MigrationScript } from '@fasrun/backend-defaults';

export type CheckStep = 'squawk' | 'drizzle-diff' | 'conventions';

/**
 * Per-table exceptions declared alongside Drizzle schema definitions (SF-1 D-9):
 * - `appendOnly`: omits `updated_at` and `version`.
 * - `platformLevel`: omits `org_id` and skips RLS + tenant policy checks.
 */
export interface TableException {
  readonly appendOnly?: boolean;
  readonly platformLevel?: boolean;
}

export interface MigrationCheckIssue {
  readonly step: CheckStep;
  readonly rule: string;
  readonly message: string;
  readonly file?: string;
  readonly table?: string;
  readonly column?: string;
}

export interface PluginCheckTarget {
  readonly schema: string;
  /** Directory containing `meta/_journal.json` and `<tag>.sql` files. */
  readonly migrationsDir?: string;
  /** Inline migration scripts used in synthetic test fixtures. */
  readonly migrations?: readonly MigrationScript[];
  /** Exported Drizzle schema module (`pgSchema`, tables, etc.) for diffing. */
  readonly drizzleSchema: Record<string, unknown>;
  /** Optional exception map keyed by table name (unqualified or `schema.table`). */
  readonly tableExceptions?: Readonly<Record<string, TableException>>;
}

export interface MigrationCheckReport {
  readonly ok: boolean;
  readonly issues: readonly MigrationCheckIssue[];
  readonly stepCounts: Readonly<Record<CheckStep, number>>;
}
