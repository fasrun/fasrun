// `fasrun node join` — member machine onboarding wizard with version compatibility, zero personal credentials on disk & connectivity self-check (SF-7 T010, D-9, TC-PLATFORM-067).
import { Flags } from '@oclif/core';
import { BaseCommand } from '../base.js';
import { parseLabelPairs, runNodeJoinWizard, type NodeCallMode, type NodeJoinResult } from '../lib/node-join-wizard.js';

export default class NodeJoin extends BaseCommand {
  static override summary = 'Join a member machine as a Fasrun execution node';
  static override description =
    'Deterministic node join wizard following JOIN.md: verifies node version compatibility, enforces zero personal subscription credentials on disk or wire, performs zero writes before --confirm, supports --resume, and runs connectivity self-checks.';

  static override flags = {
    'control-plane': Flags.string({ description: 'Control plane base URL (e.g. https://fasrun.example.com)' }),
    'join-token': Flags.string({
      description: 'One-time join token (prefers FASRUN_JOIN_TOKEN env; never written to disk)',
    }),
    name: Flags.string({ description: 'Execution node hostname or label (e.g. lu-workstation.local)' }),
    labels: Flags.string({ description: 'Comma-separated key=value node labels (e.g. team=product-eng,os=darwin)' }),
    'call-mode': Flags.string({
      description: 'Model invocation mode: personal_subscription (default) or team_api',
      options: ['personal_subscription', 'team_api'],
      default: 'personal_subscription',
    }),
    'node-version': Flags.string({ description: 'Local node software version to validate', default: '0.1.0' }),
    'min-supported-version': Flags.string({ description: 'Override minimum supported node version' }),
    'max-supported-version': Flags.string({ description: 'Override maximum supported node version' }),
    'output-dir': Flags.string({ description: 'Directory for generated non-sensitive node-config.json' }),
    'state-file': Flags.string({ description: 'Explicit path for join state file' }),
    'skip-connectivity-check': Flags.boolean({
      description: 'Skip live HTTP connectivity check for offline preparation',
      default: false,
    }),
    'plan-only': Flags.boolean({ description: 'Print join plan with zero disk writes', default: false }),
    confirm: Flags.boolean({ description: 'Confirm and apply the join plan', default: false }),
    resume: Flags.string({ description: 'Resume an interrupted join run from its state file' }),
  };

  async run(): Promise<NodeJoinResult> {
    const { flags } = await this.parse(NodeJoin);
    const joinToken = flags['join-token'] ?? process.env.FASRUN_JOIN_TOKEN;
    const labels = flags.labels !== undefined ? parseLabelPairs(flags.labels) : undefined;

    const result = await runNodeJoinWizard({
      ...(flags['control-plane'] !== undefined ? { controlPlaneUrl: flags['control-plane'] } : {}),
      ...(joinToken !== undefined ? { joinToken } : {}),
      ...(flags.name !== undefined ? { nodeName: flags.name } : {}),
      ...(labels !== undefined ? { labels } : {}),
      callMode: flags['call-mode'] as NodeCallMode,
      nodeVersion: flags['node-version'],
      ...(flags['min-supported-version'] !== undefined ? { minSupportedVersion: flags['min-supported-version'] } : {}),
      ...(flags['max-supported-version'] !== undefined ? { maxSupportedVersion: flags['max-supported-version'] } : {}),
      ...(flags['output-dir'] !== undefined ? { outputDir: flags['output-dir'] } : {}),
      ...(flags['state-file'] !== undefined ? { stateFile: flags['state-file'] } : {}),
      skipConnectivityCheck: flags['skip-connectivity-check'],
      planOnly: flags['plan-only'],
      confirm: flags.confirm,
      ...(flags.resume !== undefined ? { resume: flags.resume } : {}),
    });

    if (!this.jsonEnabled()) {
      if (result.mode === 'plan') {
        this.log(
          `[PLAN ONLY] Node join plan ready (callMode=${result.callMode}, version=${result.versionCheck.nodeVersion}, compatible=${String(result.versionCheck.compatible)}). Re-run with --confirm to write ${result.configFile} (zero writes performed).`,
        );
      } else {
        this.log(
          `Node joined cleanly (config=${result.configFile}, connectivity=${result.connectivityCheck.status}, personalCredentialsPersisted=false).`,
        );
      }
    }
    return result;
  }
}
