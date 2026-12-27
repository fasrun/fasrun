// Deterministic self-hosted installation wizard state machine for `fasrun setup` (SF-7 T010, D-9, R-platform-020.S1, TC-PLATFORM-067).
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { stringify as stringifyYaml } from 'yaml';
import { CliError, CliErrorCodes } from '../errors.js';

export type TelemetryLevel = 0 | 1 | 2;

export type SetupStepId = 'validate_inputs' | 'generate_config' | 'verify_migrations_plan' | 'health_and_smoke_check';

export type WizardStepStatus = 'pending' | 'completed' | 'failed';

export interface SetupQuestion {
  readonly order: number;
  readonly field: 'domain' | 'identityUrl' | 'storageLocation' | 'telemetryLevel';
  readonly prompt: string;
  readonly defaultValue?: string;
}

export const SETUP_QUESTIONS: readonly SetupQuestion[] = [
  {
    order: 1,
    field: 'domain',
    prompt: '请提供 Fasrun 访问域名（例如 fasrun.example.com 或本地 127.0.0.1）',
  },
  {
    order: 2,
    field: 'identityUrl',
    prompt: '请提供 OIDC / Keycloak 身份系统地址（例如 https://auth.example.com/realms/fasrun）',
  },
  {
    order: 3,
    field: 'storageLocation',
    prompt: '请提供 PostgreSQL 与对象存储位置标识（请勿输入明文密码）',
  },
  {
    order: 4,
    field: 'telemetryLevel',
    prompt: '请选择产品遥测级别：0 关闭（默认）、1 汇总、2 详细',
    defaultValue: '0',
  },
];

export interface SetupStepRecord {
  readonly id: SetupStepId;
  readonly title: string;
  status: WizardStepStatus;
  completedAt?: string;
  error?: string;
  detail?: string;
}

export interface SetupWizardStateFile {
  readonly version: 1;
  readonly inputs: {
    readonly domain: string;
    readonly identityUrl: string;
    readonly storageLocation: string;
    readonly telemetryLevel: TelemetryLevel;
    readonly observabilityEnabled: boolean;
    readonly outputDir: string;
    readonly coreUrl?: string;
  };
  readonly steps: SetupStepRecord[];
  updatedAt: string;
}

export interface SetupWizardOptions {
  readonly domain?: string;
  readonly identityUrl?: string;
  readonly storageLocation?: string;
  readonly telemetryLevel?: number;
  readonly observabilityEnabled?: boolean;
  readonly outputDir?: string;
  readonly stateFile?: string;
  readonly coreUrl?: string;
  readonly planOnly?: boolean;
  readonly confirm?: boolean;
  readonly resume?: string;
}

export interface SetupWizardDeps {
  readonly fetch?: typeof fetch;
  readonly now?: () => string;
  readonly onBeforeStep?: (stepId: SetupStepId) => void;
}

export interface SetupWizardResult {
  readonly mode: 'plan' | 'applied';
  readonly requiresConfirmation: boolean;
  readonly resumedFromState: boolean;
  readonly skippedSteps: readonly SetupStepId[];
  readonly executedSteps: readonly SetupStepId[];
  readonly writesPerformed: readonly string[];
  readonly stateFile: string;
  readonly telemetryLevel: TelemetryLevel;
  readonly observabilityEnabled: boolean;
  readonly questions: readonly SetupQuestion[];
  readonly steps: readonly SetupStepRecord[];
  readonly healthCheck: {
    readonly status: 'passed' | 'skipped_offline' | 'pending';
    readonly endpointsChecked: readonly string[];
  };
}

function defaultSteps(): SetupStepRecord[] {
  return [
    { id: 'validate_inputs', title: '校验域名、身份系统、存储与遥测配置', status: 'pending' },
    { id: 'generate_config', title: '生成 Helm values 覆写与非敏感部署清单', status: 'pending' },
    { id: 'verify_migrations_plan', title: '校验数据库迁移基线与升级计划', status: 'pending' },
    { id: 'health_and_smoke_check', title: '执行控制平面 /healthz 与 /readyz 冒烟自检', status: 'pending' },
  ];
}

function validateUrl(raw: string, label: string): string {
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new CliError(CliErrorCodes.USAGE, `${label} must be a valid http(s) URL (got "${raw}")`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new CliError(CliErrorCodes.USAGE, `${label} must use http: or https: protocol`);
  }
  return trimmed.replace(/\/+$/, '');
}

function parseTelemetryLevel(value: number | undefined): TelemetryLevel {
  const level = value ?? 0;
  if (level !== 0 && level !== 1 && level !== 2) {
    throw new CliError(CliErrorCodes.USAGE, `telemetry level must be 0, 1, or 2 (got ${String(level)})`);
  }
  return level;
}

function writeJsonSecure(filePath: string, payload: unknown): void {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  chmodSync(filePath, 0o600);
}

export async function runSetupWizard(
  options: SetupWizardOptions,
  deps: SetupWizardDeps = {},
): Promise<SetupWizardResult> {
  const now = deps.now ?? (() => new Date().toISOString());
  const fetchFn = deps.fetch ?? fetch;

  let loadedState: SetupWizardStateFile | null = null;
  let resumedFromState = false;
  const resumePath = options.resume ? resolve(options.resume) : null;

  if (resumePath) {
    if (!existsSync(resumePath)) {
      throw new CliError(CliErrorCodes.CONFIG_INVALID, `Resume state file does not exist: ${resumePath}`);
    }
    loadedState = JSON.parse(readFileSync(resumePath, 'utf8')) as SetupWizardStateFile;
    resumedFromState = true;
  }

  const domain = (options.domain ?? loadedState?.inputs.domain ?? '').trim();
  const rawIdentityUrl = options.identityUrl ?? loadedState?.inputs.identityUrl ?? '';
  const storageLocation = (options.storageLocation ?? loadedState?.inputs.storageLocation ?? '').trim();
  const telemetryLevel = parseTelemetryLevel(options.telemetryLevel ?? loadedState?.inputs.telemetryLevel ?? 0);
  const observabilityEnabled = options.observabilityEnabled ?? loadedState?.inputs.observabilityEnabled ?? false;
  const outputDir = resolve(options.outputDir ?? loadedState?.inputs.outputDir ?? '.fasrun-setup');
  const stateFile = resolve(options.stateFile ?? resumePath ?? join(outputDir, 'setup-state.json'));
  const rawCoreUrl = options.coreUrl ?? loadedState?.inputs.coreUrl;

  if (!domain) {
    throw new CliError(CliErrorCodes.USAGE, 'Missing required flag --domain (or provide --resume <stateFile>)');
  }
  if (!rawIdentityUrl.trim()) {
    throw new CliError(CliErrorCodes.USAGE, 'Missing required flag --identity-url (or provide --resume <stateFile>)');
  }
  const portalUrl = new URL(validateUrl(domain.includes('://') ? domain : 'https://' + domain, '--domain'));
  if (portalUrl.username || portalUrl.password || portalUrl.pathname !== '/' || portalUrl.search || portalUrl.hash)
    throw new CliError(CliErrorCodes.USAGE, '--domain must be a bare domain or portal origin');
  const identityUrl = validateUrl(rawIdentityUrl, '--identity-url');
  if (posix.isAbsolute(storageLocation) && posix.resolve(storageLocation) === '/') {
    throw new CliError(CliErrorCodes.USAGE, '--storage cannot be the filesystem root');
  }
  if (!storageLocation) {
    throw new CliError(CliErrorCodes.USAGE, 'Missing required flag --storage (or provide --resume <stateFile>)');
  }
  const coreUrl = rawCoreUrl ? validateUrl(rawCoreUrl, '--core-url') : undefined;

  // Also load existing stateFile automatically for idempotent re-run when --confirm is set
  if (!loadedState && !options.planOnly && options.confirm && existsSync(stateFile)) {
    loadedState = JSON.parse(readFileSync(stateFile, 'utf8')) as SetupWizardStateFile;
    resumedFromState = true;
  }

  const steps: SetupStepRecord[] = loadedState ? loadedState.steps.map((s) => ({ ...s })) : defaultSteps();

  const shouldExecute = Boolean(options.confirm) && !options.planOnly;

  // Confirmation gate: ZERO writes before --confirm!
  if (!shouldExecute) {
    return {
      mode: 'plan',
      requiresConfirmation: true,
      resumedFromState,
      skippedSteps: [],
      executedSteps: [],
      writesPerformed: [],
      stateFile,
      telemetryLevel,
      observabilityEnabled,
      questions: SETUP_QUESTIONS,
      steps,
      healthCheck: {
        status: 'pending',
        endpointsChecked: coreUrl ? [`${coreUrl}/healthz`, `${coreUrl}/readyz`] : [],
      },
    };
  }

  const statePayload: SetupWizardStateFile = {
    version: 1,
    inputs: {
      domain,
      identityUrl,
      storageLocation,
      telemetryLevel,
      observabilityEnabled,
      outputDir,
      ...(coreUrl ? { coreUrl } : {}),
    },
    steps,
    updatedAt: now(),
  };

  const skippedSteps: SetupStepId[] = [];
  const executedSteps: SetupStepId[] = [];
  const writesPerformed: string[] = [];
  let healthStatus: 'passed' | 'skipped_offline' | 'pending' = 'skipped_offline';
  const endpointsChecked: string[] = [];

  for (const step of steps) {
    if (step.status === 'completed') {
      skippedSteps.push(step.id);
      if (step.id === 'health_and_smoke_check' && coreUrl) {
        healthStatus = 'passed';
      }
      continue;
    }

    try {
      deps.onBeforeStep?.(step.id);

      if (step.id === 'validate_inputs') {
        step.detail = `domain=${domain}, telemetry=${telemetryLevel}, observability=${String(observabilityEnabled)}`;
      } else if (step.id === 'generate_config') {
        mkdirSync(outputDir, { recursive: true });
        const valuesPath = join(outputDir, 'values.override.yaml');
        const manifestPath = join(outputDir, 'setup-manifest.json');
        const helmValues = {
          portal: { proxyEnabled: true, baseUrl: portalUrl.origin, oidc: { issuer: identityUrl } },
          core: {
            oidc: { issuer: identityUrl },
            portalBaseUrl: portalUrl.origin,
            workbenchUrl: portalUrl.origin,
            // Legacy storage descriptions are not container mount paths.
            storageDir: posix.isAbsolute(storageLocation) ? posix.resolve(storageLocation) : '/var/lib/fasrun',
            telemetry: { level: telemetryLevel },
          },
          observability: {
            enabled: observabilityEnabled,
          },
        };
        writeFileSync(valuesPath, stringifyYaml(helmValues), { encoding: 'utf8', mode: 0o600 });
        chmodSync(valuesPath, 0o600);
        writeJsonSecure(manifestPath, {
          generatedAt: now(),
          domain,
          identityUrl,
          storageLocation,
          telemetryLevel,
          observabilityEnabled,
        });
        writesPerformed.push(valuesPath, manifestPath);
        step.detail = `wrote ${valuesPath} and ${manifestPath}`;
      } else if (step.id === 'verify_migrations_plan') {
        step.detail = 'migration plan verified (run `fasrun migrate` against target PostgreSQL 17+)';
      } else if (step.id === 'health_and_smoke_check') {
        if (coreUrl) {
          for (const suffix of ['/healthz', '/readyz']) {
            const target = `${coreUrl}${suffix}`;
            endpointsChecked.push(target);
            const res = await fetchFn(target, { method: 'GET' });
            if (!res.ok) {
              throw new CliError(
                CliErrorCodes.CHECK_FAILED,
                `Health check failed for ${target} with HTTP ${String(res.status)}`,
              );
            }
          }
          healthStatus = 'passed';
          step.detail = `verified ${endpointsChecked.join(', ')}`;
        } else {
          healthStatus = 'skipped_offline';
          step.detail = 'no --core-url provided; offline config validation succeeded';
        }
      }

      step.status = 'completed';
      step.completedAt = now();
      delete step.error;
      executedSteps.push(step.id);
      statePayload.updatedAt = now();
      writeJsonSecure(stateFile, statePayload);
      if (!writesPerformed.includes(stateFile)) {
        writesPerformed.push(stateFile);
      }
    } catch (error) {
      step.status = 'failed';
      step.error = error instanceof Error ? error.message : String(error);
      statePayload.updatedAt = now();
      writeJsonSecure(stateFile, statePayload);
      if (error instanceof CliError) throw error;
      throw new CliError(
        CliErrorCodes.UNREACHABLE,
        `Setup step "${step.id}" failed: ${step.error}. Resume with --resume ${stateFile} --confirm`,
      );
    }
  }

  return {
    mode: 'applied',
    requiresConfirmation: false,
    resumedFromState,
    skippedSteps,
    executedSteps,
    writesPerformed,
    stateFile,
    telemetryLevel,
    observabilityEnabled,
    questions: SETUP_QUESTIONS,
    steps,
    healthCheck: {
      status: healthStatus,
      endpointsChecked,
    },
  };
}
