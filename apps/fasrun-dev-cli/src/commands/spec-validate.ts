import { resolve } from 'node:path';
import { Args } from '@oclif/core';
import { BaseCommand } from '../base.js';
import { CliError, CliErrorCodes } from '../errors.js';
import { formatSpecErrors, runSpecValidate, type SpecValidateOutput } from '../lib/spec-validate.js';

export default class SpecValidate extends BaseCommand {
  static override summary = 'Validate the specs and change directories';
  static override description =
    'Checks specification format (R-spec-001) and coverage, task dependencies and allowed scope (R-spec-002).';
  static override args = { root: Args.string({ description: 'Spec root (default: fasrun/)' }) };

  async run(): Promise<SpecValidateOutput> {
    const { args } = await this.parse(SpecValidate);
    const root = resolve(args.root ?? 'fasrun');
    const result = runSpecValidate(root);
    if (!result.ok) {
      throw new CliError(CliErrorCodes.CHECK_FAILED, formatSpecErrors(result));
    }
    if (!this.jsonEnabled()) {
      this.note(`Validated ${result.checkedFiles} spec file(s) under ${args.root ?? 'fasrun/'}: OK`);
    }
    return result;
  }
}
