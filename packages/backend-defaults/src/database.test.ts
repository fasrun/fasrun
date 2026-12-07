// Database table conventions and transaction-local tenant context (SF-1 D-7, R-platform-007).
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import { getTableConfig, pgSchema, text } from 'drizzle-orm/pg-core';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { describe, expect, it, vi } from 'vitest';
import { idCheck, ORG_SETTING_NAME, withOrg } from './database.js';

describe('database helpers (SF-1 D-7)', () => {
  it('idCheck builds a ck_<table>_<column> constraint matching the prefixed ULID pattern', () => {
    const demoSchema = pgSchema('demo');
    const item = demoSchema.table(
      'item',
      {
        id: text('id').notNull(),
      },
      (t) => [idCheck(t.id, 'itm')],
    );
    const { checks } = getTableConfig(item);
    expect(checks).toHaveLength(1);
    expect(checks[0]?.name).toBe('ck_item_id');
    expect(() => idCheck(item.id, 'BAD_PREFIX')).toThrow(RangeError);
  });

  it('withOrg sets fasrun.org_id locally inside a transaction and rejects invalid org ids', async () => {
    const orgId = newId('org');
    const executed: unknown[] = [];
    const tx = {
      execute: vi.fn((query: unknown) => {
        executed.push(query);
        return Promise.resolve({ rows: [] });
      }),
    };
    const db = {
      transaction: vi.fn((fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as NodePgDatabase;

    const result = await withOrg(db, orgId, (activeTx) => {
      expect(activeTx).toBe(tx);
      return Promise.resolve('ok');
    });
    expect(result).toBe('ok');
    expect(tx.execute).toHaveBeenCalledTimes(1);
    const queryChunks = JSON.stringify(executed[0]);
    expect(queryChunks).toContain('set_config');
    expect(queryChunks).toContain(ORG_SETTING_NAME);
    expect(queryChunks).toContain(orgId);

    await expect(withOrg(db, 'wrk_00000000000000000000000000', () => Promise.resolve('nope'))).rejects.toThrow(
      FasrunError,
    );
    await expect(withOrg(db, 'not-an-org', () => Promise.resolve('nope'))).rejects.toMatchObject({
      code: ErrorCodes.CONFIG_INVALID,
    });
  });
});
