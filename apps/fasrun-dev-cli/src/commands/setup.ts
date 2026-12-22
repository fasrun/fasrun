// `fasrun setup` — self-hosted deployment wizard with plan-only confirmation gate, idempotent steps & resume (SF-7 T010, D-9, TC-PLATFORM-067).
import { Flags } from '@oclif/core';
import { BaseCommand } from '../base.js';
import { runSetupWizard, type SetupWizardResult } from '../lib/setup-wizard.js';

export default class Setup extends BaseCommand {
  static override summary = 'Run the self-hosted Fasrun deployment wizard';
  static override description =
    'Deterministic deployment wizard following SETUP.md: collects domain, identity URL, storage location, and telemetry level (default 0/off), performs zero writes before --confirm, supports idempotent re-runs and --resume <stateFile>, and runs /healthz + /readyz self-checks.';

  static override flags = {
    domain: Flags.string({ description: 'Portal and control plane domain (e.g. fasrun.example.com)' }),
    'identity-url': Flags.string({ description: 'OIDC / Keycloak issuer URL' }),
    storage: Flags.string({ description: 'PostgreSQL and object storage location identifier (no raw passwords)' }),
    telemetry: Flags.integer({
      description: 'Product telemetry level: 0=off (default), 1=summary, 2=detailed',
      default: 0,
      options: ['0', '1', '2'],
    }),
    'enable-observability': Flags.boolean({
      description: 'Enable optional built-in Helm observability backend (default false)',
      default: false,
    }),
    'output-dir': Flags.string({ description: 'Directory for generated Helm values override and state file' }),
    'state-file': Flags.string({ description: 'Explicit path for wizard state file (supports --resume)' }),
    'core-url': Flags.string({ description: 'Optional control plane URL for /healthz and /readyz smoke check' }),
    'plan-only': Flags.boolean({ description: 'Print execution plan with zero disk writes', default: false }),
    confirm: Flags.boolean({ description: 'Confirm and apply the deployment plan', default: false }),
    resume: Flags.string({ description: 'Resume an interrupted wizard run from its state file' }),
  };

  async run(): Promise<SetupWizardResult> {
    const { flags } = await this.parse(Setup);
    const result = await runSetupWizard({
      ...(flags.domain !== undefined ? { domain: flags.domain } : {}),
      ...(flags['identity-url'] !== undefined ? { identityUrl: flags['identity-url'] } : {}),
      ...(flags.storage !== undefined ? { storageLocation: flags.storage } : {}),
      telemetryLevel: flags.telemetry,
      observabilityEnabled: flags['enable-observability'],
      ...(flags['output-dir'] !== undefined ? { outputDir: flags['output-dir'] } : {}),
      ...(flags['state-file'] !== undefined ? { stateFile: flags['state-file'] } : {}),
      ...(flags['core-url'] !== undefined ? { coreUrl: flags['core-url'] } : {}),
      planOnly: flags['plan-only'],
      confirm: flags.confirm,
      ...(flags.resume !== undefined ? { resume: flags.resume } : {}),
    });

    if (!this.jsonEnabled()) {
      if (result.mode === 'plan') {
        this.log(
          `[PLAN ONLY] Telemetry level=${String(result.telemetryLevel)} (off by default), observability=${String(result.observabilityEnabled)}. Re-run with --confirm to execute ${String(result.steps.length)} steps (zero writes performed).`,
        );
      } else {
        this.log(
          `Setup completed (executed=${String(result.executedSteps.length)}, skipped=${String(result.skippedSteps.length)}, health=${result.healthCheck.status}). State saved to ${result.stateFile}. Next: fasrun startup --web --confirm`,
        );
      }
    }
    return result;
  }
}
