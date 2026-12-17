import { Flags } from '@oclif/core';
import { BaseCommand } from '../base.js';
import { runPluginTest, type PluginContractTestReport } from '../lib/plugin-lifecycle.js';

export default class PluginTest extends BaseCommand {
  static override summary =
    'Run plugin unit and contract checks and emit a structured JSON report for C5 security review';
  static override flags = {
    dir: Flags.string({ description: 'Plugin project directory' }),
  };

  async run(): Promise<PluginContractTestReport> {
    const { flags } = await this.parse(PluginTest);
    const report = runPluginTest(process.cwd(), {
      ...(flags.dir ? { dir: flags.dir } : {}),
    });
    if (!this.jsonEnabled()) {
      this.note(
        `Plugin contract test passed (${String(report.summary.passed)}/${String(report.summary.total)}): ${report.reportPath}`,
      );
    }
    return report;
  }
}
