import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../base.js';
import { runPluginAdd, type PluginAddResult } from '../lib/plugin-lifecycle.js';

export default class PluginAdd extends BaseCommand {
  static override summary = 'Add an extension point capability skeleton and contract test to a Fasrun plugin';
  static override args = {
    extensionPoint: Args.string({ description: 'Extension point id, e.g. connect.external_check', required: true }),
  };
  static override flags = {
    dir: Flags.string({ description: 'Plugin project directory (defaults to current working directory)' }),
    capabilityId: Flags.string({ description: 'Optional explicit capabilityId override' }),
  };

  async run(): Promise<PluginAddResult> {
    const { args, flags } = await this.parse(PluginAdd);
    const result = runPluginAdd(process.cwd(), {
      extensionPoint: args.extensionPoint,
      ...(flags.dir ? { dir: flags.dir } : {}),
      ...(flags.capabilityId ? { capabilityId: flags.capabilityId } : {}),
    });
    if (!this.jsonEnabled()) {
      this.note(`Added ${result.capabilityId} (${result.extensionPoint}) -> ${result.createdFiles.join(', ')}`);
    }
    return result;
  }
}
