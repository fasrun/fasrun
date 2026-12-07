import { resolve } from 'node:path';
import { Args } from '@oclif/core';
import { BaseCommand } from '../base.js';
import { CliError, CliErrorCodes } from '../errors.js';
import { formatCheckFailures, runCheck, type CheckResult } from '../lib/check.js';

export default class Check extends BaseCommand {
  static override summary = 'Run spec validation and the fasrun.yaml and Fasfile schema checks';
  static override description =
    'Runs fasrun spec validate on the configured spec root, then validates Fasfile and fasrun.yaml against the minimal schema.';
  static override args = { directory: Args.string({ description: 'Repository root (default: current directory)' }) };

  async run(): Promise<CheckResult> {
    const { args } = await this.parse(Check);
    const result = runCheck(resolve(args.directory ?? '.'));
    if (!result.ok) {
      throw new CliError(CliErrorCodes.CHECK_FAILED, formatCheckFailures(result));
    }
    if (!this.jsonEnabled()) {
      this.note(
        `Check passed (${result.checkedSpecFiles} spec file(s) under ${result.specRoot}, Fasfile and fasrun.yaml valid)`,
      );
    }
    return result;
  }
}
