import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../base.js';
import { runSpecArchive, type SpecArchiveOutput } from '../lib/spec-archive.js';

export default class SpecArchive extends BaseCommand {
  static override summary = 'Merge a delivered change into the current specs and archive it';
  static override description =
    'Validates the spec directory, merges ADDED/MODIFIED/REMOVED/RENAMED deltas into specs/, re-validates, and moves the change directory into changes/archive/<date>-<name>/. Makes no changes on any error.';
  static override args = { change: Args.string({ description: 'Change directory', required: true }) };
  static override flags = {
    date: Flags.string({ description: 'Archive date YYYY-MM-DD (default: today, UTC)' }),
  };

  async run(): Promise<SpecArchiveOutput> {
    const { args, flags } = await this.parse(SpecArchive);
    const result = runSpecArchive(args.change, flags.date);
    if (!this.jsonEnabled()) {
      this.note(`Archived ${result.archivedFrom} -> ${result.archivedTo}`);
      if (result.updatedSpecs.length > 0) {
        this.note(`Updated specs: ${result.updatedSpecs.join(', ')}`);
      }
    }
    return result;
  }
}
