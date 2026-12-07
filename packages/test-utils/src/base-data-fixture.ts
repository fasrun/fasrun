// Example test-plugin migration and versioned base-data fixture for SF-1 D-8 / R-platform-008.S4 (TC-PLATFORM-027).
// Kept in test-utils so no synthetic tables are added to real capability plugins during M0.

export interface BaseDataFixtureDefinition {
  key: string;
  version: string;
  table: string;
  keyColumn: string;
  rows: ReadonlyArray<Readonly<Record<string, unknown>>>;
  customizableColumns: readonly string[];
}

export const EXAMPLE_BASE_DATA_SCHEMA = 'demo_sync';

export const EXAMPLE_BASE_DATA_MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS "demo_sync"."sample_rule" (
  "code" text NOT NULL,
  "system_note" text NOT NULL,
  "label" text NOT NULL,
  "is_customized" boolean NOT NULL DEFAULT false,
  CONSTRAINT "pk_sample_rule" PRIMARY KEY ("code")
);
`.trim();

/** Initial version (v1) of the example base-data definition with one customizable column (`label`). */
export const EXAMPLE_BASE_DATA_V1: BaseDataFixtureDefinition = {
  key: 'demo_sync.sample_rule',
  version: '1',
  table: 'sample_rule',
  keyColumn: 'code',
  customizableColumns: ['label'],
  rows: [
    { code: 'rule_alpha', system_note: 'fasrun-v1-alpha', label: 'Default Alpha' },
    { code: 'rule_beta', system_note: 'fasrun-v1-beta', label: 'Default Beta' },
  ],
};

/** Updated version (v2): updates Fasrun-managed `system_note` and default `label`; customized rows must keep their `label`. */
export const EXAMPLE_BASE_DATA_V2: BaseDataFixtureDefinition = {
  key: 'demo_sync.sample_rule',
  version: '2',
  table: 'sample_rule',
  keyColumn: 'code',
  customizableColumns: ['label'],
  rows: [
    { code: 'rule_alpha', system_note: 'fasrun-v2-alpha', label: 'Updated Alpha' },
    { code: 'rule_beta', system_note: 'fasrun-v2-beta', label: 'Updated Beta' },
  ],
};
