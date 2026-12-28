// Deterministic member machine join wizard for `fasrun node join` (SF-7 T010, D-9, R-platform-020.S2, TC-PLATFORM-067).
import { execFileSync } from 'node:child_process';
import { realpathSync, statSync, chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, isAbsolute } from 'node:path';
import { CliError, CliErrorCodes } from '../errors.js';

import { hostname, homedir } from 'node:os';
import { grantTrust, nodeEndpoint, nodeFetch, savedTrust } from './node-lan.js';
import { CLI_MANIFEST_PATH, isPrivateIPv4 } from '@fasrun/plugin-environment-common';
import { installedVersion } from './node-version.js';
import { enrollNode } from './node-connection.js';
export function detectPnpmStore() {
  try {
    const path = execFileSync('pnpm', ['store', 'path'], {
      encoding: 'utf8',
      timeout: 3000,
      stdio: ['ignore', 'pipe', 'ignore'],
      cwd: homedir(),
    }).trim();
    if (isAbsolute(path) && statSync(path).isDirectory()) return realpathSync(path);
  } catch {
    /* Optional local cache. */
  }
  return undefined;
}
export type NodeCallMode = 'personal_subscription' | 'team_api';

export type NodeJoinStepId =
  'validate_and_guard_credentials' | 'check_version_compatibility' | 'write_node_config' | 'connectivity_self_check';

export type NodeJoinStepStatus = 'pending' | 'completed' | 'failed';

export interface NodeJoinQuestion {
  readonly order: number;
  readonly field: 'controlPlaneUrl' | 'joinToken' | 'nodeName' | 'callMode';
  readonly prompt: string;
  readonly defaultValue?: string;
}

export const NODE_JOIN_QUESTIONS: readonly NodeJoinQuestion[] = [
  {
    order: 1,
    field: 'controlPlaneUrl',
    prompt: '请提供团队 Fasrun 控制平面地址（例如 https://fasrun.example.com）',
  },
  {
    order: 2,
    field: 'joinToken',
    prompt: '在执行节点页生成令牌，在本机终端用 --token-stdin 隐藏输入。',
  },
  {
    order: 3,
    field: 'nodeName',
    defaultValue: hostname(),
    prompt: '请提供本机节点名称与可选标签（例如 lu-workstation.local）',
  },
  {
    order: 4,
    field: 'callMode',
    prompt: '请选择模型调用方式：personal_subscription（个人订阅，默认，不计金额）或 team_api（团队 API 预算）',
    defaultValue: 'personal_subscription',
  },
];

export interface NodeJoinStepRecord {
  readonly id: NodeJoinStepId;
  readonly title: string;
  status: NodeJoinStepStatus;
  completedAt?: string;
  error?: string;
  detail?: string;
}

export interface NodeJoinStateFile {
  readonly version: 1;
  readonly inputs: {
    readonly controlPlaneUrl: string;
    readonly nodeName: string;
    readonly labels: Readonly<Record<string, string>>;
    readonly callMode: NodeCallMode;
    readonly nodeVersion: string;
    readonly minSupportedVersion: string;
    readonly maxSupportedVersion: string;
    readonly outputDir: string;
  };
  readonly steps: NodeJoinStepRecord[];
  updatedAt: string;
}

export interface NodeJoinOptions {
  readonly controlPlaneUrl?: string;
  readonly joinToken?: string;
  readonly nodeName?: string;
  readonly labels?: Readonly<Record<string, string>>;
  readonly callMode?: NodeCallMode;
  readonly nodeVersion?: string;
  readonly minSupportedVersion?: string;
  readonly maxSupportedVersion?: string;
  readonly outputDir?: string;
  readonly stateFile?: string;
  readonly skipConnectivityCheck?: boolean;
  readonly planOnly?: boolean;
  readonly confirm?: boolean;
  readonly resume?: string;
}

export interface NodeJoinDeps {
  readonly fetch?: typeof fetch;
  readonly enroll?: typeof enrollNode;
  readonly now?: () => string;
  readonly onBeforeStep?: (stepId: NodeJoinStepId) => void;
}

export interface NodeJoinResult {
  readonly mode: 'plan' | 'applied';
  readonly requiresConfirmation: boolean;
  readonly resumedFromState: boolean;
  readonly skippedSteps: readonly NodeJoinStepId[];
  readonly executedSteps: readonly NodeJoinStepId[];
  readonly writesPerformed: readonly string[];
  readonly configFile: string;
  readonly stateFile: string;
  readonly callMode: NodeCallMode;
  readonly personalCredentialsPersisted: false;
  readonly versionCheck: {
    readonly nodeVersion: string;
    readonly minSupportedVersion: string;
    readonly maxSupportedVersion: string;
    readonly compatible: boolean;
  };
  readonly connectivityCheck: {
    readonly status: 'passed' | 'skipped_offline' | 'pending';
    readonly endpointsChecked: readonly string[];
  };
  readonly questions: readonly NodeJoinQuestion[];
  readonly steps: readonly NodeJoinStepRecord[];
}

const FORBIDDEN_CREDENTIAL_PATTERNS: readonly RegExp[] = [
  /ANTHROPIC_API_KEY/i,
  /OPENAI_API_KEY/i,
  /CLAUDE_CODE_OAUTH_TOKEN/i,
  /GEMINI_API_KEY/i,
  /CODEX_API_KEY/i,
  new RegExp(`${['sk', 'ant'].join('-')}[a-zA-Z0-9_-]{4,}`),
  new RegExp(`${['sk', 'proj'].join('-')}[a-zA-Z0-9_-]{4,}`),
  new RegExp(`${['ghp', ''].join('_')}[a-zA-Z0-9]{10,}`),
];

export function assertNoPersonalCredentials(serialized: string, joinToken?: string): void {
  for (const pattern of FORBIDDEN_CREDENTIAL_PATTERNS) {
    if (pattern.test(serialized)) {
      throw new CliError(
        CliErrorCodes.CONFIG_INVALID,
        'Personal subscription credentials must never be stored in node configuration or uploaded to control plane',
      );
    }
  }
  if (joinToken && joinToken.trim().length > 0 && serialized.includes(joinToken.trim())) {
    throw new CliError(
      CliErrorCodes.CONFIG_INVALID,
      'One-time join token must never be persisted to disk configuration',
    );
  }
}

export function compareSemver(a: string, b: string): number {
  const pa = a
    .split('-')[0]!
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  const pb = b
    .split('-')[0]!
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function isNodeVersionCompatible(version: string, min: string, max: string): boolean {
  return compareSemver(version, min) >= 0 && compareSemver(version, max) <= 0;
}

export function parseLabelPairs(raw: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!raw || !raw.trim()) return result;
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0 || eqIdx === trimmed.length - 1) {
      throw new CliError(CliErrorCodes.USAGE, `Invalid label "${trimmed}"; expected key=value`);
    }
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    result[key] = val;
  }
  return result;
}

function defaultSteps(): NodeJoinStepRecord[] {
  return [
    { id: 'validate_and_guard_credentials', title: '校验接入参数并阻断个人订阅凭据落盘', status: 'pending' },
    { id: 'check_version_compatibility', title: '核对本机节点版本与控制平面兼容策略', status: 'pending' },
    { id: 'write_node_config', title: '交换一次性授权并写入节点证书与配置（0600）', status: 'pending' },
    { id: 'connectivity_self_check', title: '执行控制平面连通性与健康自检', status: 'pending' },
  ];
}

function writeJsonSecure(filePath: string, payload: unknown): void {
  mkdirSync(dirname(filePath), { recursive: true, mode: 0o700 });
  writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  chmodSync(filePath, 0o600);
}

export async function runNodeJoinWizard(options: NodeJoinOptions, deps: NodeJoinDeps = {}): Promise<NodeJoinResult> {
  const now = deps.now ?? (() => new Date().toISOString());

  let loadedState: NodeJoinStateFile | null = null;
  let resumedFromState = false;
  const resumePath = options.resume ? resolve(options.resume) : null;

  if (resumePath) {
    if (!existsSync(resumePath)) {
      throw new CliError(CliErrorCodes.CONFIG_INVALID, `Resume state file does not exist: ${resumePath}`);
    }
    loadedState = JSON.parse(readFileSync(resumePath, 'utf8')) as NodeJoinStateFile;
    resumedFromState = true;
  }

  const rawControlPlane = (options.controlPlaneUrl ?? loadedState?.inputs.controlPlaneUrl ?? '').trim();
  if (!rawControlPlane) {
    throw new CliError(CliErrorCodes.USAGE, 'Missing required flag --control-plane (or provide --resume <stateFile>)');
  }
  let parsedUrl: URL;
  try {
    parsedUrl = nodeEndpoint(rawControlPlane);
  } catch {
    throw new CliError(CliErrorCodes.USAGE, `Invalid --control-plane URL: "${rawControlPlane}"`);
  }
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new CliError(CliErrorCodes.USAGE, '--control-plane must use http: or https: protocol');
  }
  if (parsedUrl.username || parsedUrl.password || parsedUrl.search || parsedUrl.hash)
    throw new CliError(CliErrorCodes.USAGE, '请提供不含凭据和查询参数的控制平面地址。');
  if (parsedUrl.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(parsedUrl.hostname))
    throw new CliError(CliErrorCodes.CONFIG_INVALID, '远程接入必须使用 HTTPS。');
  const controlPlaneUrl = parsedUrl.href.replace(/\/+$/, '');

  const nodeName = (options.nodeName ?? loadedState?.inputs.nodeName ?? hostname()).trim();
  if (!nodeName) {
    throw new CliError(CliErrorCodes.USAGE, 'Missing required flag --name (or provide --resume <stateFile>)');
  }

  const callMode: NodeCallMode = options.callMode ?? loadedState?.inputs.callMode ?? 'personal_subscription';
  if (callMode !== 'personal_subscription' && callMode !== 'team_api') {
    throw new CliError(CliErrorCodes.USAGE, `Invalid --call-mode "${String(callMode)}"`);
  }

  const labels = options.labels ?? loadedState?.inputs.labels ?? {};
  const nodeVersion = (options.nodeVersion ?? loadedState?.inputs.nodeVersion ?? installedVersion()).trim();
  let minSupportedVersion = (options.minSupportedVersion ?? loadedState?.inputs.minSupportedVersion ?? '0.1.0').trim();
  let maxSupportedVersion = (options.maxSupportedVersion ?? loadedState?.inputs.maxSupportedVersion ?? '2.0.0').trim();
  const outputDir = resolve(options.outputDir ?? loadedState?.inputs.outputDir ?? join(homedir(), '.fasrun/node'));
  const configFile = join(outputDir, 'node-config.json');
  const stateFile = resolve(options.stateFile ?? resumePath ?? join(outputDir, 'join-state.json'));

  // Always check credentials guard upfront even in plan mode
  assertNoPersonalCredentials(JSON.stringify({ nodeName, labels, callMode }));

  const steps: NodeJoinStepRecord[] = loadedState ? loadedState.steps.map((s) => ({ ...s })) : defaultSteps();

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
      configFile,
      stateFile,
      callMode,
      personalCredentialsPersisted: false,
      versionCheck: {
        nodeVersion,
        minSupportedVersion,
        maxSupportedVersion,
        compatible: isNodeVersionCompatible(nodeVersion, minSupportedVersion, maxSupportedVersion),
      },
      connectivityCheck: {
        status: 'pending',
        endpointsChecked: [`${controlPlaneUrl}/healthz`, `${controlPlaneUrl}/readyz`],
      },
      questions: NODE_JOIN_QUESTIONS,
      steps,
    };
  }

  const registered = steps.some((step) => step.id === 'write_node_config' && step.status === 'completed');
  if (!registered && existsSync(configFile))
    throw new CliError(
      CliErrorCodes.CONFIG_INVALID,
      `配置已存在。重连请使用 fasrun node join --resume "${stateFile}" --confirm，接入新节点请指定新的 --output-dir。`,
    );
  if (registered && !existsSync(configFile))
    throw new CliError(CliErrorCodes.CONFIG_INVALID, '找不到已登记的节点配置，请检查恢复路径或使用新目录重新接入。');
  if (!options.joinToken && !registered) {
    if (!isNodeVersionCompatible(nodeVersion, minSupportedVersion, maxSupportedVersion))
      throw new CliError(CliErrorCodes.CHECK_FAILED, 'Node version incompatible with control plane policy.');
    throw new CliError(CliErrorCodes.USAGE, '接入需要一次性令牌，请使用 --token-stdin 或 FASRUN_JOIN_TOKEN。');
  }
  assertNoPersonalCredentials(
    JSON.stringify({ controlPlaneUrl, nodeName, labels, callMode, nodeVersion, outputDir }),
    options.joinToken,
  );
  const trust =
    parsedUrl.protocol === 'https:' && (isPrivateIPv4(parsedUrl.hostname) || parsedUrl.hostname === '127.0.0.1')
      ? registered
        ? savedTrust(outputDir, parsedUrl.origin)
        : grantTrust(options.joinToken ?? '')
      : undefined;
  const fetchFn = deps.fetch ?? (trust ? nodeFetch(parsedUrl.origin, trust) : fetch);
  const statePayload: NodeJoinStateFile = {
    version: 1,
    inputs: {
      controlPlaneUrl,
      nodeName,
      labels,
      callMode,
      nodeVersion,
      minSupportedVersion,
      maxSupportedVersion,
      outputDir,
    },
    steps,
    updatedAt: now(),
  };

  const skippedSteps: NodeJoinStepId[] = [];
  const executedSteps: NodeJoinStepId[] = [];
  const writesPerformed: string[] = [];
  let connectivityStatus: 'passed' | 'skipped_offline' | 'pending' = 'skipped_offline';
  const endpointsChecked: string[] = [];

  for (const step of steps) {
    if (step.status === 'completed') {
      skippedSteps.push(step.id);
      if (step.id === 'connectivity_self_check' && !options.skipConnectivityCheck) {
        connectivityStatus = 'passed';
      }
      continue;
    }

    try {
      deps.onBeforeStep?.(step.id);

      if (step.id === 'validate_and_guard_credentials') {
        assertNoPersonalCredentials(JSON.stringify({ nodeName, labels, callMode }));
        step.detail = `validated nodeName=${nodeName}, callMode=${callMode}, zero personal credentials`;
      } else if (step.id === 'check_version_compatibility') {
        if (!options.skipConnectivityCheck) {
          try {
            const aboutRes = await fetchFn(`${controlPlaneUrl}${CLI_MANIFEST_PATH}`, {
              method: 'GET',
              redirect: 'error',
              signal: AbortSignal.timeout(5000),
            });
            if (aboutRes.ok) {
              const aboutJson = (await aboutRes.json()) as {
                nodeVersionPolicy?: { minSupportedVersion?: string; maxSupportedVersion?: string };
              };
              if (aboutJson.nodeVersionPolicy?.minSupportedVersion) {
                minSupportedVersion = aboutJson.nodeVersionPolicy.minSupportedVersion;
              }
              if (aboutJson.nodeVersionPolicy?.maxSupportedVersion) {
                maxSupportedVersion = aboutJson.nodeVersionPolicy.maxSupportedVersion;
              }
            }
          } catch {
            // Fall back to explicit/default policy when /api/identity/v1/about is unreachable
          }
        }
        if (!isNodeVersionCompatible(nodeVersion, minSupportedVersion, maxSupportedVersion)) {
          throw new CliError(
            CliErrorCodes.CHECK_FAILED,
            `Node version ${nodeVersion} is incompatible with control plane policy ${minSupportedVersion} ~ ${maxSupportedVersion}. Upgrade before joining.`,
          );
        }
        step.detail = `nodeVersion=${nodeVersion} within ${minSupportedVersion} ~ ${maxSupportedVersion}`;
      } else if (step.id === 'write_node_config') {
        const connection = await (deps.enroll ?? enrollNode)(statePayload.inputs, options.joinToken ?? '', fetchFn);
        const pnpmStoreDir = detectPnpmStore();
        const nodeConfig = {
          ...(pnpmStoreDir ? { pnpmStoreDir } : {}),
          prewarmDependencies: false,
          connection,
          ...(trust ? { lanServerName: trust.name } : {}),
          version: 1,
          controlPlaneUrl,
          nodeName,
          labels,
          callMode,
          nodeVersion,
          tls: {
            mode: 'mtls',
            certPath: join(outputDir, 'certs', 'node.crt'),
            keyPath: join(outputDir, 'certs', 'node.key'),
            caPath: join(outputDir, 'certs', 'ca.crt'),
          },
          telemetrySpool: {
            dir: join(outputDir, 'telemetry-spool'),
            maxBytes: 1_073_741_824,
          },
          localHealthBind: '127.0.0.1',
          personalCredentialsStored: false,
          joinTokenConsumed: Boolean(options.joinToken),
          generatedAt: now(),
        };
        const serialized = JSON.stringify(nodeConfig, null, 2);
        assertNoPersonalCredentials(serialized, options.joinToken);
        writeJsonSecure(configFile, nodeConfig);
        writesPerformed.push(configFile);
        step.detail = `wrote non-sensitive node config to ${configFile}`;
      } else if (step.id === 'connectivity_self_check') {
        if (options.skipConnectivityCheck) {
          connectivityStatus = 'skipped_offline';
          step.detail = 'connectivity self-check skipped (--skip-connectivity-check)';
        } else {
          for (const suffix of ['/healthz', '/readyz']) {
            const target = `${controlPlaneUrl}${suffix}`;
            endpointsChecked.push(target);
            const res = await fetchFn(target, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(5000) });
            if (!res.ok) {
              throw new CliError(
                CliErrorCodes.CHECK_FAILED,
                `Control plane connectivity check failed at ${target} (HTTP ${String(res.status)})`,
              );
            }
          }
          connectivityStatus = 'passed';
          step.detail = `connectivity verified (${endpointsChecked.join(', ')})`;
        }
      }

      step.status = 'completed';
      step.completedAt = now();
      delete step.error;
      executedSteps.push(step.id);
      statePayload.updatedAt = now();
      assertNoPersonalCredentials(JSON.stringify(statePayload), options.joinToken);
      writeJsonSecure(stateFile, statePayload);
      if (!writesPerformed.includes(stateFile)) {
        writesPerformed.push(stateFile);
      }
    } catch (error) {
      step.status = 'failed';
      step.error = error instanceof CliError ? error.message : '接入步骤失败，请检查控制平面连接和本地配置。';
      statePayload.updatedAt = now();
      writeJsonSecure(stateFile, statePayload);
      if (error instanceof CliError) throw error;
      throw new CliError(
        CliErrorCodes.UNREACHABLE,
        `Node join step "${step.id}" failed: ${step.error}. Resume with --resume ${stateFile} --confirm`,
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
    configFile,
    stateFile,
    callMode,
    personalCredentialsPersisted: false,
    versionCheck: {
      nodeVersion,
      minSupportedVersion,
      maxSupportedVersion,
      compatible: true,
    },
    connectivityCheck: {
      status: connectivityStatus,
      endpointsChecked,
    },
    questions: NODE_JOIN_QUESTIONS,
    steps,
  };
}
