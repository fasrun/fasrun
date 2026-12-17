import { Flags } from '@oclif/core';
import { BaseCommand } from '../base.js';
import { runPluginPublish, type PluginPublishResult } from '../lib/plugin-lifecycle.js';

export default class PluginPublish extends BaseCommand {
  static override summary = 'Sign built plugin artifact with local developer private key and emit publish receipt';
  static override flags = {
    dir: Flags.string({ description: 'Plugin project directory' }),
    signingKeyEnv: Flags.string({ description: 'Environment variable containing the local signing key' }),
    signingKeyFile: Flags.string({ description: 'Path to local signing key file (never uploaded or logged)' }),
  };

  async run(): Promise<PluginPublishResult> {
    const { flags } = await this.parse(PluginPublish);
    const result = runPluginPublish(process.cwd(), {
      ...(flags.dir ? { dir: flags.dir } : {}),
      ...(flags.signingKeyEnv ? { signingKeyEnv: flags.signingKeyEnv } : {}),
      ...(flags.signingKeyFile ? { signingKeyFile: flags.signingKeyFile } : {}),
    });
    if (!this.jsonEnabled()) {
      this.note(
        `Signed and prepared publish receipt for ${result.pluginName}@${result.pluginVersion}: ${result.receiptPath}`,
      );
    }
    return result;
  }
}
