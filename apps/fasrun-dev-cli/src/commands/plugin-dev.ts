import { Flags } from '@oclif/core';
import { BaseCommand } from '../base.js';
import { runPluginDev, type PluginDevResult } from '../lib/plugin-lifecycle.js';

export default class PluginDev extends BaseCommand {
  static override summary =
    'Run local plugin dev host or attach to a staging validation environment (never production)';
  static override flags = {
    dir: Flags.string({ description: 'Plugin project directory' }),
    attach: Flags.string({ description: 'Staging environment URL to attach to (production is strictly rejected)' }),
    envKind: Flags.string({ description: 'Explicit environment tier classification (staging|production)' }),
    once: Flags.boolean({ description: 'Verify local dev host startup and exit immediately', default: true }),
  };

  async run(): Promise<PluginDevResult> {
    const { flags } = await this.parse(PluginDev);
    const result = await runPluginDev(process.cwd(), {
      ...(flags.dir ? { dir: flags.dir } : {}),
      ...(flags.attach ? { attach: flags.attach } : {}),
      ...(flags.envKind ? { envKind: flags.envKind } : {}),
      once: flags.once,
    });
    if (!this.jsonEnabled()) {
      if (result.mode === 'attach') {
        this.note(`Attached ${result.pluginName} to staging ${result.attachedTarget ?? ''} (audit logged)`);
      } else {
        this.note(`Local dev host ready for ${result.pluginName} at ${result.devUrl ?? ''}`);
      }
    }
    return result;
  }
}
