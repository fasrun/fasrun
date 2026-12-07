import { Flags } from '@oclif/core';
import { BaseCommand } from '../base.js';
import { runSeed, type SeedResult } from '../lib/seed.js';

export default class Seed extends BaseCommand {
  static override summary = 'Load an example dataset into currently existing tables';
  static override description =
    'Loads the named example dataset (e.g. xinghe) as fasrun_app (FASRUN_DATABASE_URL) inside withOrg transactions. Idempotent and refused when FASRUN_ENVIRONMENT=production.';
  static override flags = {
    dataset: Flags.string({
      description: 'Dataset name to load (e.g. xinghe)',
      default: 'xinghe',
    }),
  };

  async run(): Promise<SeedResult> {
    const { flags } = await this.parse(Seed);
    const result = await runSeed({
      dataset: flags.dataset,
      environment: process.env.FASRUN_ENVIRONMENT,
      connectionString: process.env.FASRUN_DATABASE_URL,
    });

    if (!this.jsonEnabled()) {
      if (result.tables.length === 0) {
        this.note(`Dataset "${result.dataset}": no target tables exist yet.`);
      } else {
        for (const item of result.tables) {
          this.note(`Seeded ${item.table}: ${item.upserted} row(s) (${result.dataset})`);
        }
      }
    }
    return result;
  }
}
