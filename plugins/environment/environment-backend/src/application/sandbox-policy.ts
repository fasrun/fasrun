import { CustomEnvSchema } from '@fasrun/plugin-environment-common';
// Shared SandboxPolicyEnforcer and streaming adapter executor for Claude Code, Codex, and Agy (SF-6 T005, D-5, R-environment-005, TC-DSP-006, TC-SEC-007).
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { type ExecutionInbox, JsonConversation, ProgressStream, object, instruction } from './executor-session.js';
import { CodexSession, appServerArgs } from './codex-session.js';
import type { ExecutionProgress } from '@fasrun/plugin-environment-common';
import type { ExecutorActivity } from './stall-watchdog.js';
import type { NodeProcessScope } from './process-scope.js';
import { randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  openSync,
  readFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import type { AuditService } from '@fasrun/backend-plugin-api';
import type { ExecutionUsageSummary, ExecutorKey } from '@fasrun/plugin-environment-common';
import type { ExecutorAdapter, ExecutorInvocationContext, ExecutorStreamEvent } from '@fasrun/plugin-environment-node';
import {
  ExecutionTrace,
  stripImages,
  worktreeState,
  classifyExecutorFailure,
  type ExecutorFailureContext,
} from './executor-diagnostics.js';

export const DEFAULT_SENSITIVE_READ_SUBPATHS = ['.ssh', '.aws', '.config/gh', '.fasrun'] as const;

export const ALLOWED_ENV_KEYS = new Set<string>([
  'PATH',
  'LANG',
  'LC_ALL',
  'TERM',
  'FASRUN_AGENT_TOKEN',
  'FASRUN_MCP_ENDPOINT',
  'FASRUN_WORK_ID',
  'FASRUN_RUN_ID',
  'FASRUN_EXECUTOR',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_BASE_URL',
  'OPENAI_API_KEY',
  'OPENAI_BASE_URL',
  'GEMINI_API_KEY',
  'GOOGLE_GEMINI_BASE_URL',
]);

export interface SandboxPolicyOptions {
  readonly worktreeDir: string;
  readonly tmpDir: string;
  readonly allowedDomains?: readonly string[];
  readonly deniedReadPaths?: readonly string[];
  readonly platform?: NodeJS.Platform;
  readonly seatbeltBinary?: string;
  readonly pnpmStoreDir?: string | undefined;
  readonly cliReleaseDir?: string | undefined;
  readonly requireIsolation?: boolean;
}

export interface SandboxedCommandSpec {
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly mode: 'macos_seatbelt' | 'linux_bubblewrap' | 'node_permission' | 'restricted_env';
  readonly profilePath?: string;
  readonly sandboxHomeDir: string;
}

function safeRealpath(target: string): string {
  try {
    return realpathSync(target);
  } catch {
    return resolve(target);
  }
}

function escapeSeatbeltString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/**
 * Builds the minimal allowlisted environment map for an executor process (D-5, TC-SEC-007).
 * Strictly excludes host database URLs, GitHub App private keys, master keys, and ambient secrets.
 */
export function buildSandboxedEnv(
  ctx: ExecutorInvocationContext,
  options: {
    readonly sandboxHomeDir: string;
    readonly basePath?: string;
    readonly extraAllowedEnv?: Readonly<Record<string, string>>;
  },
): Readonly<Record<string, string>> {
  const env: Record<string, string> = {
    PATH: options.basePath ?? '/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin',
    TMPDIR: join(dirname(options.sandboxHomeDir), 'scratch'),
    ...(ctx.executorKey === 'claude-code'
      ? { CLAUDE_CODE_TMPDIR: ctx.tmpDir, CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS: '0' }
      : {}),
    HOME: options.sandboxHomeDir,
    XDG_RUNTIME_DIR: options.sandboxHomeDir,
    XDG_STATE_HOME: join(options.sandboxHomeDir, 'state'),
    XDG_CONFIG_HOME: join(options.sandboxHomeDir, 'config'),
    XDG_CACHE_HOME: join(options.sandboxHomeDir, 'cache'),
    XDG_DATA_HOME: join(options.sandboxHomeDir, 'data'),
    CODEX_HOME: join(options.sandboxHomeDir, '.codex'),
    CLAUDE_CONFIG_DIR: join(options.sandboxHomeDir, '.claude'),
    LANG: 'en_US.UTF-8',
    FASRUN_AGENT_TOKEN: ctx.agentToken,
    FASRUN_MCP_ENDPOINT: ctx.mcpEndpointUrl,
    FASRUN_WORK_ID: ctx.workId,
    FASRUN_RUN_ID: ctx.runId,
    FASRUN_EXECUTOR: ctx.executorKey,
  };

  if (ctx.callMode === 'team_api' && ctx.modelScopedApiKey) {
    if (ctx.executorKey === 'claude-code') {
      env['ANTHROPIC_API_KEY'] = ctx.modelScopedApiKey;
      if (ctx.modelGatewayUrl) env['ANTHROPIC_BASE_URL'] = ctx.modelGatewayUrl;
    } else if (ctx.executorKey === 'codex') {
      env['OPENAI_API_KEY'] = ctx.modelScopedApiKey;
      env['CODEX_API_KEY'] = ctx.modelScopedApiKey;
      if (ctx.modelGatewayUrl) env['OPENAI_BASE_URL'] = ctx.modelGatewayUrl;
    } else if (ctx.executorKey === 'agy') {
      env['GEMINI_API_KEY'] = ctx.modelScopedApiKey;
      if (ctx.modelGatewayUrl) env['GOOGLE_GEMINI_BASE_URL'] = ctx.modelGatewayUrl;
    }
  }

  if (options.extraAllowedEnv) {
    for (const [key, value] of Object.entries(options.extraAllowedEnv)) {
      // The gateway and key must come from the same scoped dispatch, never an adapter override.
      if (key === 'GOOGLE_GEMINI_BASE_URL' || key === 'GEMINI_API_KEY') continue;
      if (ALLOWED_ENV_KEYS.has(key)) {
        env[key] = value;
      }
    }
  }

  if (ctx.stageRole !== 'ai_review' && ctx.customEnv) Object.assign(env, CustomEnvSchema.parse(ctx.customEnv));
  return env;
}

/** Builds an ephemeral per-run MCP client configuration pointing to FASRUN-CORE-SVC stateless MCP endpoint with short-lived agent JWT. */
export function buildEphemeralMcpConfig(ctx: Pick<ExecutorInvocationContext, 'mcpEndpointUrl' | 'agentToken'>): string {
  return JSON.stringify(
    {
      mcpServers: {
        fasrun: {
          type: 'http',
          url: ctx.mcpEndpointUrl,
          headers: {
            Authorization: `Bearer ${ctx.agentToken}`,
          },
        },
      },
    },
    null,
    2,
  );
}

/** Resolves all sensitive host directories/files denied for reading inside the sandbox. */
export function resolveDeniedReadPaths(extraDeniedPaths: readonly string[] = []): readonly string[] {
  const home = homedir();
  const combined = new Set<string>();
  for (const rel of DEFAULT_SENSITIVE_READ_SUBPATHS) {
    combined.add(safeRealpath(join(home, rel)));
  }
  for (const custom of extraDeniedPaths) {
    combined.add(safeRealpath(custom));
  }
  return [...combined];
}

/** Restrict writes to job paths and devices, with no worktree or PTY writes during review. */
export function buildSeatbeltProfile(options: {
  readonly worktreeDir: string;
  readonly tmpDir: string;
  readonly pnpmStoreDir?: string | undefined;
  readonly cliReleaseDir?: string | undefined;
  readonly deniedReadPaths: readonly string[];
  readonly codexPackages?: boolean;
  readonly readOnlyWorktree?: boolean;
}): string {
  const roots = [safeRealpath(options.worktreeDir), safeRealpath(options.tmpDir)];
  const [worktreeReal, tmpReal] = roots.map(escapeSeatbeltString);
  const denied = options.deniedReadPaths.map(safeRealpath);
  const readOnly = options.pnpmStoreDir ? [safeRealpath(options.pnpmStoreDir)] : [];
  if (options.cliReleaseDir) {
    const cli = safeRealpath(options.cliReleaseDir);
    const base = safeRealpath(join(homedir(), '.fasrun'));
    const relative = cli.slice(base.length + 1);
    // Installer-managed release roots only. Never broaden access to .fasrun, bin or node.
    if (
      !cli.startsWith(base + sep) ||
      !/^\.release-[A-Za-z0-9_-]+\/(?:package|node_modules\/@fasrun\/fasrun-dev-cli)$/.test(relative) ||
      roots.some((dir) => cli === dir || cli.startsWith(dir + sep) || dir.startsWith(cli + sep))
    )
      throw Error('Unsafe CLI release path');
    readOnly.push(cli);
  }
  const packages = options.codexPackages && codexPackagesPath();
  if (packages) readOnly.push(packages);
  const ancestors = new Set<string>();
  // realpath walks from the filesystem root. Grant stat on each denied
  // component, never enumeration or file contents outside the job roots.
  for (const root of [...roots, ...readOnly]) {
    for (const path of denied) {
      if (!root.startsWith(path.endsWith(sep) ? path : path + sep)) continue;
      for (let parent = dirname(root); ; parent = dirname(parent)) {
        ancestors.add(parent);
        if (parent === path) break;
      }
    }
  }

  return [
    '(version 1)',
    '(allow default)',
    '(deny file-write*)',
    options.readOnlyWorktree
      ? `(allow file-write* (subpath "${tmpReal}") (literal "/dev/null"))`
      : `(allow file-write* (subpath "${worktreeReal}") (subpath "${tmpReal}") (literal "/dev/null") (literal "/dev/ptmx") (literal "/dev/tty") (regex #"^/dev/ttys[0-9]+$"))`,
    ...denied.map((path) => `(deny file-read* (subpath "${escapeSeatbeltString(path)}"))`),
    ...Array.from(ancestors, (path) => `(allow file-read-metadata (literal "${escapeSeatbeltString(path)}"))`),
    ...readOnly.map((dir) => '(allow file-read* (subpath "' + escapeSeatbeltString(dir) + '"))'),
    // CLI attempts are nested under the otherwise private ~/.fasrun directory.
    `(allow file-read* (subpath "${worktreeReal}") (subpath "${tmpReal}"))`,
  ]
    .filter((line) => line.length > 0)
    .join('\n');
}

function isNodeExecutable(command: string): boolean {
  const base = command.split('/').pop() ?? command;
  return base === 'node' || command === process.execPath;
}

const seatbeltProbeCache = new Map<string, boolean>();

function canExecuteSeatbelt(seatbeltBin: string): boolean {
  const cached = seatbeltProbeCache.get(seatbeltBin);
  if (cached !== undefined) return cached;
  if (!existsSync(seatbeltBin)) {
    seatbeltProbeCache.set(seatbeltBin, false);
    return false;
  }
  const probe = spawnSync(seatbeltBin, ['-p', '(version 1)(allow default)', '/usr/bin/true'], { stdio: 'ignore' });
  const ok = probe.status === 0;
  seatbeltProbeCache.set(seatbeltBin, ok);
  return ok;
}

/**
 * Wraps an adapter's command with OS/runtime sandbox enforcement (D-5, TC-SEC-007):
 * - On macOS with `/usr/bin/sandbox-exec`: wraps command in a kernel-level Seatbelt profile restricting
 *   writes strictly to `worktreeDir`/`tmpDir` and denying reads to sensitive host credential paths.
 * - On Linux (or when Seatbelt is unavailable) for Node binaries: injects Node 24's native `--permission`
 *   filesystem sandbox restricting writes to `worktreeDir`/`tmpDir` and reads to allowed paths only.
 */
export function wrapCommandWithSandbox(
  adapterCmd: ReturnType<ExecutorAdapter['buildCommand']>,
  ctx: ExecutorInvocationContext,
  options: SandboxPolicyOptions,
): SandboxedCommandSpec {
  const scratchDir = join(options.tmpDir, 'scratch');
  mkdirSync(scratchDir, { recursive: true, mode: 0o700 });
  if (!lstatSync(scratchDir).isDirectory()) throw new Error('Invalid sandbox scratch directory');
  const sandboxHomeDir = mkdtempSync(join(options.tmpDir, 'sandbox-home-'));
  try {
    return prepareCommand(adapterCmd, ctx, options, sandboxHomeDir);
  } catch (error) {
    rmSync(sandboxHomeDir, { recursive: true, force: true });
    throw error;
  }
}

// Copy only executor-owned files into the fresh home. Never follow a linked
// directory or a linked credential, or share a writable inode.
function copyPersonalState(home: string, executor: ExecutorKey, auth: string, seatbelt: boolean) {
  const root = realpathSync(homedir());
  function local(relative: string) {
    const path = join(root, relative);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    return stat && !stat.isSymbolicLink() && realpathSync(path) === path ? stat : undefined;
  }
  function copy(relative: string, limit = 1024 * 1024) {
    const stat = local(relative);
    if (!stat?.isFile() || stat.size > limit || stat.nlink !== 1) return;
    const fd = openSync(join(root, relative), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const file = fstatSync(fd);
      if (file.ino !== stat.ino || file.dev !== stat.dev || !file.isFile() || file.size > limit) return;
      const target = join(home, relative);
      mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
      writeFileSync(target, readFileSync(fd), { flag: 'wx', mode: 0o600 });
    } finally {
      closeSync(fd);
    }
  }
  copy(auth);
  if (executor === 'codex') copy('.codex/config.toml');
  if (executor !== 'agy') return;
  for (const item of [
    'google_accounts.json',
    'antigravity-cli/installation_id',
    'antigravity-cli/jetski_state.pbtxt',
    'antigravity-cli/settings.json',
  ])
    copy(join('.gemini', item));
  if (seatbelt) {
    copy('.gemini/antigravity-unified-session');
    copy('Library/Application Support/antigravity/credential-user-scope');
    // Only the real host directory can be linked. Seatbelt denies writes to its resolved path.
    if (local('Library/Keychains')?.isDirectory()) {
      mkdirSync(join(home, 'Library'), { recursive: true, mode: 0o700 });
      symlinkSync(join(root, 'Library/Keychains'), join(home, 'Library/Keychains'));
      return true;
    }
  }
  return false;
}

function codexPackagesPath() {
  const path = join(safeRealpath(homedir()), '.codex/packages');
  return lstatSync(path, { throwIfNoEntry: false })?.isDirectory() && realpathSync(path) === path ? path : undefined;
}
// agy 1.6.4 sends HTTP header placeholders literally. Its stdio children inherit
// the sandbox env. Entry serves stateless JSON MCP, one HTTP response per request.
const agyMcpBridge = String.raw`
import { createInterface } from 'node:readline';
const token = process.env.FASRUN_AGENT_TOKEN;
const endpoint = process.env.FASRUN_MCP_ENDPOINT;
if (!token || !endpoint) process.exit(1);
const headers = {
  authorization: 'Bearer ' + token,
  accept: 'application/json, text/event-stream',
  'content-type': 'application/json'
};
for await (const line of createInterface({input: process.stdin})) {
  if (!line.trim()) continue;
  const {id} = JSON.parse(line);
  try {
    const response = await fetch(endpoint, {
      method: 'POST', headers, body: line, redirect: 'error', signal: AbortSignal.timeout(60000)
    });
    if (!response.ok) throw new Error();
    const body = await response.text();
    if (id !== undefined) console.log(JSON.stringify(JSON.parse(body)).replaceAll(token, '[REDACTED]'));
  } catch {
    if (id !== undefined) console.log(JSON.stringify({jsonrpc:'2.0', id, error:{code:-32603, message:'MCP request failed'}}));
  }
}
`;

function prepareCommand(
  adapterCmd: ReturnType<ExecutorAdapter['buildCommand']>,
  ctx: ExecutorInvocationContext,
  options: SandboxPolicyOptions,
  sandboxHomeDir: string,
): SandboxedCommandSpec {
  const platform = options.platform ?? process.platform;
  const seatbeltBin = options.seatbeltBinary ?? '/usr/bin/sandbox-exec';
  const seatbelt = platform === 'darwin' && canExecuteSeatbelt(seatbeltBin);
  const authFiles = {
    codex: '.codex/auth.json',
    'claude-code': '.claude/.credentials.json',
    agy: '.gemini/oauth_creds.json',
  };
  const auth = authFiles[ctx.executorKey];
  const copy = join(sandboxHomeDir, auth);
  mkdirSync(dirname(copy), { recursive: true, mode: 0o700 });
  const review = ctx.stageRole === 'ai_review';
  if (review) {
    const tree = safeRealpath(options.worktreeDir);
    const tmp = safeRealpath(options.tmpDir);
    if (tree === tmp || tree.startsWith(tmp + sep) || tmp.startsWith(tree + sep))
      throw Error('Review requires separate temporary and worktree directories');
  }
  let keychain = false;
  // OAuth refreshes may rewrite the file. Never link it back to the host.
  if (
    ctx.callMode === 'personal_subscription' &&
    (seatbelt || (platform === 'linux' && options.requireIsolation && !isNodeExecutable(adapterCmd.command)))
  ) {
    keychain = !!copyPersonalState(sandboxHomeDir, ctx.executorKey, auth, seatbelt);
  }

  if (ctx.executorKey === 'agy' && ctx.mcpEndpointUrl && ctx.agentToken) {
    // agy 1.6.4 reads MCP separately from settings.json. Never serialize the bearer token.
    const dir = join(sandboxHomeDir, '.gemini', 'config');
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const fasrun = { command: process.execPath, args: ['--input-type=module', '-e', agyMcpBridge] };
    writeFileSync(join(dir, 'mcp_config.json'), JSON.stringify({ mcpServers: { fasrun } }), {
      flag: 'wx',
      mode: 0o600,
    });
  }

  const store = options.pnpmStoreDir && safeRealpath(options.pnpmStoreDir);
  const env: Record<string, string> = {
    ...buildSandboxedEnv(ctx, {
      sandboxHomeDir,
      basePath: process.env['PATH'] ?? '/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin',
      extraAllowedEnv: adapterCmd.env,
    }),
    ...(store
      ? {
          PNPM_STORE_DIR: store,
          npm_config_store_dir: store,
          COREPACK_ENABLE_STRICT: '0',
          npm_config_package_import_method: 'copy',
        }
      : {}),
  };

  const runtimeDir = dirname(process.execPath);
  env['PATH'] = [runtimeDir, ...(env['PATH'] ?? '').split(':').filter((dir) => dir && dir !== runtimeDir)].join(':');
  const deniedReadPaths = resolveDeniedReadPaths([
    ...(options.deniedReadPaths ?? []),
    ...(platform === 'darwin'
      ? [
          join(homedir(), 'Library/Application Support/antigravity'),
          ...(keychain ? [] : [join(homedir(), 'Library/Keychains')]),
        ]
      : []),
    ...Object.values(authFiles).map((path) => join(homedir(), dirname(path))),
  ]);

  if (
    store &&
    (store === sep ||
      [options.tmpDir, options.worktreeDir, ...deniedReadPaths].some((dir) => {
        const real = safeRealpath(dir);
        return real === store || real.startsWith(store + sep) || store.startsWith(real + sep);
      }))
  )
    throw Error('Unsafe pnpm store path');
  if (seatbelt) {
    const profilePath = join(options.tmpDir, `sandbox-${ctx.runId}.sb`);
    const profileContent = buildSeatbeltProfile({
      worktreeDir: options.worktreeDir,
      tmpDir: options.tmpDir,
      deniedReadPaths,
      codexPackages: ctx.executorKey === 'codex',
      readOnlyWorktree: review,
      pnpmStoreDir: store,
      cliReleaseDir: options.cliReleaseDir,
    });
    if (options.cliReleaseDir) {
      const bin = join(sandboxHomeDir, 'bin');
      mkdirSync(bin, { mode: 0o700 });
      for (const name of ['fasrun', 'fas'])
        symlinkSync(join(realpathSync(options.cliReleaseDir), 'bin/run.js'), join(bin, name));
      env['PATH'] = [runtimeDir, bin, ...env['PATH'].split(':').slice(1)].join(':');
    }
    // A previous stage could have left a symlink in the shared run tmp directory.
    const staged = join(sandboxHomeDir, 'seatbelt.sb');
    writeFileSync(staged, profileContent, { flag: 'wx', mode: 0o600 });
    renameSync(staged, profilePath);
    return {
      command: seatbeltBin,
      args: ['-f', profilePath, adapterCmd.command, ...adapterCmd.args],
      env,
      mode: 'macos_seatbelt',
      profilePath,
      sandboxHomeDir,
    };
  }

  if (isNodeExecutable(adapterCmd.command)) {
    const writeAllowList = new Set<string>([
      ...(!review ? [resolve(options.worktreeDir), safeRealpath(options.worktreeDir)] : []),
      resolve(options.tmpDir),
      safeRealpath(options.tmpDir),
    ]);
    const readAllowList = new Set([...writeAllowList, resolve(options.worktreeDir), safeRealpath(options.worktreeDir)]);
    const nextArgs = [...adapterCmd.args];
    const scriptArg = nextArgs[0];
    if (scriptArg && existsSync(scriptArg)) {
      const canonicalScript = safeRealpath(scriptArg);
      nextArgs[0] = canonicalScript;
      readAllowList.add(dirname(canonicalScript));
    }

    const permFlags = [
      '--permission',
      ...[...writeAllowList].map((p) => `--allow-fs-write=${p}`),
      ...[...readAllowList].map((p) => `--allow-fs-read=${p}`),
    ];

    return {
      command: adapterCmd.command,
      args: [...permFlags, ...nextArgs],
      env,
      mode: 'node_permission',
      sandboxHomeDir,
    };
  }

  // Real dispatch must never fall through to an environment-only wrapper.
  if (options.requireIsolation) {
    if (platform !== 'linux' || !existsSync('/usr/bin/bwrap')) throw new Error('Filesystem sandbox unavailable');
    const tree = safeRealpath(options.worktreeDir),
      tmp = safeRealpath(options.tmpDir);
    // Bind the two job directories back after masking ~/.fasrun. Use a private
    // PID namespace and /proc so the executor cannot reach host descriptors.
    const packages = ctx.executorKey === 'codex' && codexPackagesPath();
    const masks = deniedReadPaths
      .filter((p) => existsSync(p) && !deniedReadPaths.some((parent) => p.startsWith(parent + '/')))
      .flatMap((p) => [
        '--tmpfs',
        p,
        ...[tree, tmp, ...(packages ? [packages] : [])]
          .filter((dir) => dir.startsWith(p + '/'))
          .flatMap((dir) => ['--dir', dir]),
        '--remount-ro',
        p,
      ]);
    return {
      command: '/usr/bin/bwrap',
      args: [
        '--die-with-parent',
        '--new-session',
        '--unshare-pid',
        '--ro-bind',
        '/',
        '/',
        '--dev',
        '/dev',
        '--proc',
        '/proc',
        ...masks,
        ...(packages ? ['--ro-bind', packages, packages] : []),
        ...(store ? ['--ro-bind', store, store] : []),
        review ? '--ro-bind' : '--bind',
        tree,
        tree,
        '--bind',
        tmp,
        tmp,
        '--chdir',
        tree,
        '--',
        adapterCmd.command,
        ...adapterCmd.args,
      ],
      env,
      mode: 'linux_bubblewrap',
      sandboxHomeDir,
    };
  }

  return {
    command: adapterCmd.command,
    args: adapterCmd.args,
    env,
    mode: 'restricted_env',
    sandboxHomeDir,
  };
}

const SANDBOX_DENIAL_PATTERNS = [
  /ERR_ACCESS_DENIED/i,
  /Access to this API has been restricted/i,
  /Operation not permitted/i,
  /EPERM/i,
  /EACCES/i,
  /Permission denied/i,
  /sandbox-exec/i,
];

export function detectSandboxViolation(
  stderr: string,
  stdout = '',
): {
  readonly violated: boolean;
  readonly evidence?: string;
} {
  const combined = `${stderr}\n${stdout}`
    .split('\n')
    .filter(
      (line) =>
        !/\bENOSPC\b|no space left on device/i.test(line) &&
        !(/xcrun_db/i.test(line) && /operation not permitted/i.test(line)),
    )
    .join('\n');
  for (const pattern of SANDBOX_DENIAL_PATTERNS) {
    const match = pattern.exec(combined);
    if (match) {
      const line = combined.split('\n').find((l) => pattern.test(l)) ?? match[0];
      return { violated: true, evidence: line.trim() };
    }
  }
  return { violated: false };
}

export interface SandboxedExecutionResult {
  readonly executorKey: ExecutorKey;
  readonly exitCode: number;
  readonly cancelled: boolean;
  readonly sandboxMode: SandboxedCommandSpec['mode'];
  readonly sandboxViolation: boolean;
  readonly sandboxViolationEvidence?: string;
  readonly events: readonly ExecutorStreamEvent[];
  readonly usage: ExecutionUsageSummary;
  readonly quotaExhausted: boolean;
  readonly stdout: string;
  readonly stderr: string;
  readonly tempFilesCleaned: boolean;
  readonly appServerUnavailable?: boolean;
  readonly failureContext?: ExecutorFailureContext;
}

/**
 * Runs an `ExecutorAdapter` inside `SandboxPolicyEnforcer`, streaming NDJSON/JSONL lines into
 * `adapter.parseStreamLine`, collecting token usage, handling AbortSignal cancellation, auditing
 * OS sandbox violations, and cleaning up ephemeral MCP/settings/profile files on exit.
 */
export async function executeSandboxedAdapter(input: SandboxedInvocation): Promise<SandboxedExecutionResult> {
  const baseline = await worktreeState(input.ctx.worktreeDir);
  let first = await executeOnce(input, baseline);
  if (first.appServerUnavailable && !input.ctx.signal.aborted) {
    const current = await worktreeState(input.ctx.worktreeDir);
    if (!current || current.dirty || current.head !== baseline?.head) return first;
    input.onEvent?.({ type: 'log', stream: 'stderr', text: 'Codex 双向会话启动失败，切换至单轮执行。' });
    input = { ...input, codexAppServer: false };
    first = await executeOnce(input, current);
  }
  if (!first.failureContext?.retryable || input.ctx.signal.aborted) return first;
  const notice = {
    type: 'log',
    stream: 'stderr',
    text: '执行器启动时断连或未返回内容，确认无执行痕迹，在当前尝试内重试一次。',
  } as const;
  const current = await worktreeState(input.ctx.worktreeDir);
  if (!current || current.dirty || current.head !== baseline?.head || input.ctx.signal.aborted)
    return {
      ...first,
      cancelled: input.ctx.signal.aborted,
      failureContext: {
        ...first.failureContext,
        workspaceChanged: !current || current.dirty,
        commitCreated: !!current && current.head !== baseline?.head,
        retryable: false,
      },
    };
  input.onEvent?.(notice);
  const second = await executeOnce(input, current);
  return {
    ...second,
    ...(second.failureContext ? { failureContext: { ...second.failureContext, retryable: false } } : {}),
    events: [...first.events, notice, ...second.events],
    stdout: [first.stdout, second.stdout].filter(Boolean).join('\n'),
    stderr: [first.stderr, notice.text, second.stderr].filter(Boolean).join('\n'),
    tempFilesCleaned: first.tempFilesCleaned && second.tempFilesCleaned,
  };
}

interface SandboxedInvocation {
  readonly inbox?: ExecutionInbox;
  readonly onQuestion?: (id: string, text: string) => Promise<string>;
  readonly onProgress?: (progress: ExecutionProgress) => void;
  readonly codexAppServer?: boolean;
  readonly appServerStartMs?: number;
  readonly onActivity?: (event: ExecutorActivity) => void;
  readonly processScope?: NodeProcessScope;
  readonly adapter: ExecutorAdapter;
  readonly pnpmStoreDir?: string | undefined;
  readonly cliReleaseDir?: string | undefined;
  readonly requireIsolation?: boolean;
  readonly maskedValues?: readonly string[];
  readonly ctx: ExecutorInvocationContext;
  readonly deniedReadPaths?: readonly string[];
  readonly audit?: AuditService;
  readonly actorId?: string;
  readonly requestId?: string;
  readonly platform?: NodeJS.Platform;
  readonly killGraceMs?: number;
  readonly onEvent?: (event: ExecutorStreamEvent) => void;
  readonly onUsage?: (snapshot: ExecutionUsageSummary) => void;
  readonly onChildProcess?: (child: ChildProcess) => void;
}

async function executeOnce(
  input: SandboxedInvocation,
  before: Awaited<ReturnType<typeof worktreeState>>,
): Promise<SandboxedExecutionResult> {
  const trace = new ExecutionTrace(input.ctx.executorKey, input.onActivity);
  const { adapter, ctx } = input;
  const killGraceMs = input.killGraceMs ?? 200;
  mkdirSync(ctx.tmpDir, { recursive: true });

  const outerSeatbelt =
    (input.platform ?? process.platform) === 'darwin' && canExecuteSeatbelt('/usr/bin/sandbox-exec');
  const outerSandbox = outerSeatbelt || ((input.platform ?? process.platform) === 'linux' && !!input.requireIsolation);
  const inbox = ctx.stageRole === 'ai_review' ? undefined : input.inbox;
  const rpcMode = !!(inbox && ctx.executorKey === 'codex' && input.codexAppServer);
  const streaming = !!inbox && (rpcMode || ctx.executorKey !== 'codex');
  const carried = inbox && !streaming ? inbox.deferred() : [];
  const prompt = [ctx.prompt, ...carried.map(instruction)].join('\n');
  const built = adapter.buildCommand({ ...ctx, prompt, outerSeatbelt, outerSandbox });
  const progress = input.onProgress ? new ProgressStream(input.onProgress) : undefined;
  let json: JsonConversation | undefined;
  let rpc: CodexSession | undefined;
  let started = false;
  let replied = false;
  const createdTempPaths: string[] = [];

  let wrapped: SandboxedCommandSpec;
  let sandboxHomeDir: string | undefined;
  const events: ExecutorStreamEvent[] = [];
  let promptTokens = 0;
  let completionTokens = 0;
  let totalTokens = 0;
  let estimatedCostCents = 0;
  let hasCost = false;
  let cancelled = false;
  let stdout = '';
  let stderr = '';
  let stderrBuffer = '';
  let lineBuffer = '';
  let exitCode: number;

  let streamFailure = 0;
  const sensitive = [
    ...new Set(
      [
        ctx.agentToken,
        ctx.modelScopedApiKey,
        ...(input.maskedValues ?? []),
        ...(ctx.maskedValues ?? Object.values(ctx.customEnv ?? {})),
      ].filter((value): value is string => !!value),
    ),
  ].sort((a, b) => b.length - a.length);
  const redact = (text: string) => {
    for (const value of sensitive) text = text.replaceAll(value, '[REDACTED]');
    return text;
  };
  const consumeLine = (rawLine: string, newline = true): void => {
    let safe = redact(stripImages(rawLine));
    if (progress || json || rpc || carried.length) {
      let row;
      try {
        row = object(JSON.parse(safe));
      } catch {
        if (rpc) return;
      }
      if (row) {
        if (rpc) {
          if (row['method'] === 'turn/plan/updated' && rpc.owns(row)) progress?.observe(row);
          row = rpc.observe(row);
          if (!row) return;
          safe = JSON.stringify(row);
        }
        if (row['type'] === 'user' && row['isReplay'] === true) {
          json?.observe(row);
          return;
        }
        json?.observe(row);
        progress?.observe(row);
        if (row['type'] === 'turn.started' || row['type'] === 'turn.completed') {
          started = true;
          for (const m of carried) inbox?.receipt(m.messageId, 'acknowledged');
        }
        if (row['type'] === 'turn.completed') replied = true;
      }
    }
    stdout += safe + (newline ? '\n' : '');
    const trimmed = safe.trim();
    if (!trimmed) return;
    const parsed = adapter.parseStreamLine(trimmed);
    trace.observe(trimmed, parsed);
    for (const evt of parsed) {
      if (evt.type === 'quota_exhausted' && classifyExecutorFailure(evt.message).failureKind !== 'quota_exhausted')
        continue;
      if (evt.type === 'question' && json && input.onQuestion) {
        json.question(input.onQuestion(evt.questionId, evt.prompt));
        continue;
      }
      events.push(evt);
      if (evt.type === 'result' && evt.exitCode !== 0) streamFailure = evt.exitCode;
      if (evt.type === 'usage') {
        // Some adapters emit per-message deltas followed by an invocation total.
        if (evt.cumulative) {
          promptTokens = completionTokens = totalTokens = estimatedCostCents = 0;
          hasCost = false;
        }
        promptTokens += evt.usage.promptTokens;
        completionTokens += evt.usage.completionTokens;
        totalTokens += evt.usage.totalTokens;
        input.onUsage?.({ promptTokens, completionTokens, totalTokens });
        if (evt.usage.estimatedCostCents !== undefined) {
          estimatedCostCents += evt.usage.estimatedCostCents;
          hasCost = true;
        }
      }
      input.onEvent?.(evt);
    }
  };

  const consumeStderr = (line: string, newline = true) => {
    const safe = redact(stripImages(line));
    stderr += safe + (newline ? '\n' : '');
    if (safe) input.onEvent?.({ type: 'log', stream: 'stderr', text: safe });
  };

  try {
    if (built.tempFiles) {
      for (const file of built.tempFiles) {
        mkdirSync(dirname(file.path), { recursive: true });
        writeFileSync(file.path, file.content, { flag: 'wx', mode: 0o600 });
        createdTempPaths.push(file.path);
      }
    }

    const args = rpcMode
      ? appServerArgs(built.args)
      : streaming && ctx.executorKey === 'claude-code'
        ? [...built.args, '--replay-user-messages']
        : built.args;
    wrapped = wrapCommandWithSandbox({ ...built, args }, ctx, {
      worktreeDir: ctx.worktreeDir,
      tmpDir: ctx.tmpDir,
      allowedDomains: ctx.allowedDomains,
      pnpmStoreDir: input.pnpmStoreDir,
      requireIsolation: input.requireIsolation ?? false,
      ...(input.deniedReadPaths ? { deniedReadPaths: input.deniedReadPaths } : {}),
      ...(input.platform ? { platform: input.platform } : {}),
    });
    sandboxHomeDir = wrapped.sandboxHomeDir;
    if (input.processScope && (input.platform ?? process.platform) === 'linux')
      wrapped = input.processScope.wrap(wrapped);
    if (wrapped.profilePath) {
      createdTempPaths.push(wrapped.profilePath);
    }

    exitCode = await new Promise<number>((resolveCode) => {
      // Regular file stdin is available before the CLI starts its input timeout.
      // Unlink before handing control to the child, leaving only a read-only fd.
      const launch = () => {
        let fd: number | undefined;
        try {
          if (!streaming && built.stdin !== undefined) {
            const path = join(ctx.tmpDir, 'stdin-' + randomUUID());
            const writer = openSync(path, 'wx', 0o600);
            createdTempPaths.push(path);
            try {
              writeFileSync(writer, built.stdin);
            } finally {
              closeSync(writer);
            }
            fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
            rmSync(path);
          }
          return spawn(wrapped.command, [...wrapped.args], {
            cwd: ctx.worktreeDir,
            env: { ...wrapped.env },
            stdio: [streaming ? 'pipe' : (fd ?? 'ignore'), 'pipe', 'pipe'],
          });
        } finally {
          if (fd !== undefined) closeSync(fd);
        }
      };
      if (ctx.signal.aborted) {
        cancelled = true;
        resolveCode(1);
        return;
      }
      const child = launch();
      input.onChildProcess?.(child);

      let settled = false;
      const done = (code: number) => {
        if (settled) return;
        settled = true;
        json?.close();
        rpc?.close();
        ctx.signal.removeEventListener('abort', onAbort);
        resolveCode(code);
      };

      const onAbort = () => {
        cancelled = true;
        if (child.exitCode === null) {
          try {
            child.kill('SIGTERM');
          } catch {
            // ignore
          }
          const forceTimer = setTimeout(() => {
            if (child.exitCode === null) {
              try {
                child.kill('SIGKILL');
              } catch {
                // ignore
              }
            }
          }, killGraceMs);
          forceTimer.unref();
        }
      };

      if (ctx.signal.aborted) {
        onAbort();
      } else {
        ctx.signal.addEventListener('abort', onAbort, { once: true });
      }

      if (streaming && inbox && child.stdin) {
        const stdin = child.stdin;
        stdin.on('error', () => {
          json?.close();
          rpc?.close();
        });
        const write = (s: string) => {
          if (!stdin.writable || ctx.signal.aborted || settled) return false;
          stdin.write(s);
          return true;
        };
        const end = () => stdin.end();
        if (rpcMode)
          rpc = new CodexSession(
            ctx,
            built.stdin ?? '',
            inbox,
            write,
            end,
            () => child.kill('SIGKILL'),
            input.appServerStartMs,
          );
        else json = new JsonConversation(ctx.executorKey === 'agy', built.stdin ?? '', write, end, inbox);
      }
      child.stdout!.setEncoding('utf8').on('data', (text: string) => {
        lineBuffer += text;
        let idx = lineBuffer.indexOf('\n');
        while (idx >= 0) {
          const line = lineBuffer.slice(0, idx);
          lineBuffer = lineBuffer.slice(idx + 1);
          consumeLine(line);
          idx = lineBuffer.indexOf('\n');
        }
      });

      child.stderr!.setEncoding('utf8').on('data', (text: string) => {
        stderrBuffer += text;
        const lines = stderrBuffer.split('\n');
        stderrBuffer = lines.pop() ?? '';
        for (const line of lines) consumeStderr(line);
      });

      child.once('error', (err) => {
        consumeStderr(err.message, false);
        done(1);
      });

      child.once('close', (code) => {
        if (stderrBuffer) consumeStderr(stderrBuffer, false);
        if (lineBuffer.trim().length > 0) {
          consumeLine(lineBuffer, false);
          lineBuffer = '';
        }
        done(code === 0 ? streamFailure || Number(trace.failed) : (code ?? 1));
      });
    });
  } finally {
    progress?.flush();
    if (sandboxHomeDir) rmSync(sandboxHomeDir, { recursive: true, force: true });
    for (const tempPath of createdTempPaths) {
      if (existsSync(tempPath)) {
        rmSync(tempPath, { force: true });
      }
    }
  }

  const tempFilesCleaned = !existsSync(wrapped.sandboxHomeDir) && createdTempPaths.every((p) => !existsSync(p));
  stdout = redact(stdout);
  stderr = redact(stderr);
  const violation = exitCode !== 0 && !cancelled ? detectSandboxViolation(stderr, stdout) : { violated: false };

  const after = await worktreeState(ctx.worktreeDir);
  cancelled ||= ctx.signal.aborted;
  const appServerUnavailable = rpcMode && !rpc?.started && !cancelled && !violation.violated;
  if (appServerUnavailable || (rpcMode && !replied)) exitCode = 1;
  if (replied && !exitCode && !cancelled) for (const m of carried) inbox?.receipt(m.messageId, 'applied');
  const context = trace.diagnose(stderr, exitCode, violation.violated, before, after);
  if (!cancelled && context.retryable && !exitCode) exitCode = 1;
  if (violation.violated && input.audit) {
    await input.audit.record(
      {
        orgId: ctx.orgId,
        actorId: input.actorId ?? `executor:${adapter.executorKey}`,
        requestId: input.requestId ?? `sandbox-${ctx.runId}`,
      },
      'environment.sandbox.violation_blocked',
      {
        runId: ctx.runId,
        workId: ctx.workId,
        executorKey: adapter.executorKey,
        sandboxMode: wrapped.mode,
        evidence: violation.evidence ?? 'Access denied by sandbox policy',
      },
    );
  }

  return {
    ...(appServerUnavailable ? { appServerUnavailable: true } : {}),
    executorKey: adapter.executorKey,
    exitCode,
    cancelled,
    sandboxMode: wrapped.mode,
    sandboxViolation: violation.violated,
    ...(violation.evidence !== undefined ? { sandboxViolationEvidence: violation.evidence } : {}),
    events,
    usage: {
      promptTokens,
      completionTokens,
      totalTokens,
      ...(hasCost ? { estimatedCostCents } : {}),
    },
    ...(!cancelled && exitCode !== 0
      ? { failureContext: started || rpc?.started ? { ...context, retryable: false } : context }
      : {}),
    quotaExhausted: context.failureKind === 'quota_exhausted',
    stdout,
    stderr,
    tempFilesCleaned,
  };
}
