import { resolve } from 'node:path';
import { IDENTITY_PERMISSION_MATRIX_BASE_DATA } from '@fasrun/plugin-identity-backend';
import { migrateDbos as migrateSystemDatabase } from '@fasrun/plugin-orchestration-backend';
import { Flags } from '@oclif/core';
import { discoverPluginMigrations, runMigrations, type MigrateResult } from '@fasrun/backend-defaults';
import { BaseCommand } from '../base.js';
import { CliError, CliErrorCodes } from '../errors.js';

export default class Migrate extends BaseCommand {
  static override summary = 'Run the database migrations of every plugin';
  static override description =
    'Acquires the PostgreSQL advisory lock, runs pending migrations for each plugin schema in fixed order as fasrun_owner (FASRUN_MIGRATE_DATABASE_URL), grants fasrun_app privileges, and syncs versioned base data.';
  static override flags = {
    dir: Flags.string({ description: 'Workspace root containing plugins/ (default: current directory)' }),
  };

  async run(): Promise<MigrateResult> {
    const { flags } = await this.parse(Migrate);
    const connectionString = process.env.FASRUN_MIGRATE_DATABASE_URL;
    if (!connectionString) {
      throw new CliError(
        CliErrorCodes.CONFIG_INVALID,
        'Missing FASRUN_MIGRATE_DATABASE_URL (must connect as fasrun_owner)',
      );
    }

    const root = resolve(flags.dir ?? '.');
    const plugins = discoverPluginMigrations(root).map((plugin) =>
      plugin.schema === 'identity' ? { ...plugin, baseData: [IDENTITY_PERMISSION_MATRIX_BASE_DATA] } : plugin,
    );

    let result: MigrateResult;
    try {
      result = await runMigrations({
        connectionString,
        plugins,
        async migrateDbos(url, applicationRole) {
          // DBOS.migrate logs progress via console.log. Keep CLI stdout a single JSON envelope.
          const log = console.log;
          try {
            console.log = console.error;
            await migrateSystemDatabase(url, applicationRole);
          } finally {
            console.log = log;
          }
        },
      });
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'ETIMEDOUT') {
        throw new CliError(CliErrorCodes.UNREACHABLE, `Cannot connect to database: ${(error as Error).message}`);
      }
      throw new CliError(CliErrorCodes.INTERNAL, error instanceof Error ? error.message : String(error));
    }

    if (!this.jsonEnabled()) {
      if (result.totalApplied === 0) {
        this.note(result.message);
      } else {
        for (const plugin of result.plugins) {
          if (plugin.applied.length > 0) {
            this.note(`${plugin.schema}: applied ${plugin.applied.join(', ')}`);
          }
        }
      }
    }
    return result;
  }
}
