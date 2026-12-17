import { Flags } from '@oclif/core';
import { BaseCommand } from '../base.js';
import { runPluginBuild, type PluginBuildResult } from '../lib/plugin-lifecycle.js';

export default class PluginBuild extends BaseCommand {
  static override summary = 'Build plugin artifact with SHA-256 content hash and optional offline bundle archive';
  static override flags = {
    dir: Flags.string({ description: 'Plugin project directory' }),
    offline: Flags.boolean({
      description: 'Package self-contained offline archive with manifest, deps, and signature slot',
      default: false,
    }),
  };

  async run(): Promise<PluginBuildResult> {
    const { flags } = await this.parse(PluginBuild);
    const result = runPluginBuild(process.cwd(), {
      ...(flags.dir ? { dir: flags.dir } : {}),
      offline: flags.offline,
    });
    if (!this.jsonEnabled()) {
      this.note(
        `Built ${result.pluginName}@${result.pluginVersion} (${result.runtimeMode}) sha256=${result.contentSha256}`,
      );
      if (result.offlineBundlePath) {
        this.note(`Offline bundle: ${result.offlineBundlePath}`);
      }
    }
    return result;
  }
}
