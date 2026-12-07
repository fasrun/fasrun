// Database conventions and tenant transaction context (tech plan 2.4, SF-1 D-7).
import type { DatabaseService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, idPattern, isId } from '@fasrun/contracts-core';
import { getTableName, sql } from 'drizzle-orm';
import { check, type AnyPgColumn, type CheckBuilder } from 'drizzle-orm/pg-core';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type pg from 'pg';

export const ORG_SETTING_NAME = 'fasrun.org_id';

export type DatabaseTransaction = Parameters<Parameters<NodePgDatabase['transaction']>[0]>[0];

/** Default database service implementation with transaction-local organization context (SF-1 D-7). */
export interface OrgScopedDatabaseService extends DatabaseService {
  withOrg<T>(orgId: string, fn: (tx: DatabaseTransaction) => Promise<T>): Promise<T>;
}

/**
 * Generates the table's `ck_<table>_<column>` check constraint enforcing a prefixed ULID (SF-1 D-7).
 * Example: `idCheck(t.id, 'org')` on `organization` produces `ck_organization_id`.
 */
export function idCheck(column: AnyPgColumn, prefix: string): CheckBuilder {
  const pattern = idPattern(prefix);
  const tableName = getTableName(column.table);
  return check(`ck_${tableName}_${column.name}`, sql`${column} ~ '${sql.raw(pattern)}'`);
}

/**
 * Runs `fn` inside a transaction with `fasrun.org_id` set locally via `set_config(..., true)`.
 * Because `is_local` is true, the tenant context clears when the transaction ends and never leaks on pooled connections.
 */
export async function withOrg<T>(
  db: NodePgDatabase,
  orgId: string,
  fn: (tx: DatabaseTransaction) => Promise<T>,
): Promise<T> {
  if (!isId('org', orgId)) {
    throw new FasrunError(ErrorCodes.CONFIG_INVALID, `Invalid organization id "${orgId}"`, { orgId });
  }
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config(${ORG_SETTING_NAME}, ${orgId}, true)`);
    return fn(tx);
  });
}

/** Creates a plugin-scoped database service backed by `pool` with `withOrg` tenant transactions. */
export function createDatabaseService(pool: pg.Pool, schema: string): OrgScopedDatabaseService {
  const db = drizzle(pool);
  return {
    schema,
    db,
    withOrg: (orgId, fn) => withOrg(db, orgId, fn),
  };
}
