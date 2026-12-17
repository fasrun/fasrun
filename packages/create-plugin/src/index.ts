// Apache-2.0 `npx @fasrun/create-plugin` standalone third-party plugin scaffold CLI (SF-9 T002, D-2, R-platform-024.S1).
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import {
  renderStandalonePlugin,
  STANDALONE_PLUGIN_ROLES,
  STANDALONE_RUNTIME_MODES,
  type StandalonePluginOptions,
  type StandalonePluginRole,
  type StandaloneRuntimeMode,
} from '@fasrun/cli-templates';

export interface CreatePluginCliOptions extends StandalonePluginOptions {
  readonly targetDir: string;
  readonly json: boolean;
}

export interface CreatePluginResult {
  readonly name: string;
  readonly publisher: string;
  readonly runtimeMode: StandaloneRuntimeMode;
  readonly role: StandalonePluginRole;
  readonly directory: string;
  readonly files: readonly string[];
}

export function parseCreatePluginArgs(argv: readonly string[], cwd = process.cwd()): CreatePluginCliOptions {
  let name = '';
  let publisher = 'acme-dev';
  let runtimeMode: StandaloneRuntimeMode = 'wasm_sandbox';
  let role: StandalonePluginRole = 'backend-module';
  let extensionPoint: string | undefined;
  let description: string | undefined;
  let dirArg: string | undefined;
  let json = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--json') {
      json = true;
    } else if (arg === '--name' && argv[i + 1]) {
      name = argv[++i]!;
    } else if (arg === '--publisher' && argv[i + 1]) {
      publisher = argv[++i]!;
    } else if ((arg === '--mode' || arg === '--runtime-mode') && argv[i + 1]) {
      const m = argv[++i]! as StandaloneRuntimeMode;
      if (!STANDALONE_RUNTIME_MODES.includes(m)) {
        throw new Error(`Invalid --mode "${m}". Expected one of: ${STANDALONE_RUNTIME_MODES.join(', ')}`);
      }
      runtimeMode = m;
    } else if (arg === '--role' && argv[i + 1]) {
      const r = argv[++i]! as StandalonePluginRole;
      if (!STANDALONE_PLUGIN_ROLES.includes(r)) {
        throw new Error(`Invalid --role "${r}". Expected one of: ${STANDALONE_PLUGIN_ROLES.join(', ')}`);
      }
      role = r;
    } else if (arg === '--extension-point' && argv[i + 1]) {
      extensionPoint = argv[++i]!;
    } else if (arg === '--description' && argv[i + 1]) {
      description = argv[++i]!;
    } else if ((arg === '--dir' || arg === '-d') && argv[i + 1]) {
      dirArg = argv[++i]!;
    } else if (!arg.startsWith('-') && !name) {
      name = arg;
    } else {
      throw new Error(`Unknown or incomplete argument "${arg}"`);
    }
  }

  if (!name) {
    throw new Error('Plugin name is required. Usage: create-plugin <name> [--mode wasm_sandbox|container|in_process]');
  }

  const targetDir = resolve(cwd, dirArg ?? name);
  return {
    name,
    publisher,
    runtimeMode,
    role,
    ...(extensionPoint ? { extensionPoint } : {}),
    ...(description ? { description } : {}),
    targetDir,
    json,
  };
}

/** Materializes a standalone third-party Fasrun plugin project on disk atomically (fails if non-empty target exists). */
export function createStandalonePluginProject(options: CreatePluginCliOptions): CreatePluginResult {
  if (existsSync(join(options.targetDir, 'fasrun-plugin.json'))) {
    throw new Error(`Target directory "${options.targetDir}" already contains a Fasrun plugin (fasrun-plugin.json)`);
  }
  const rendered = renderStandalonePlugin(options);
  mkdirSync(options.targetDir, { recursive: true });
  for (const file of rendered) {
    const abs = join(options.targetDir, file.path);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, file.content, 'utf8');
  }
  return {
    name: options.name,
    publisher: options.publisher,
    runtimeMode: options.runtimeMode,
    role: options.role,
    directory: options.targetDir,
    files: rendered.map((f) => f.path),
  };
}

export function runCreatePluginCli(
  argv: readonly string[],
  io: {
    readonly cwd?: string;
    readonly stdout?: (line: string) => void;
    readonly stderr?: (line: string) => void;
  } = {},
): number {
  const stdout = io.stdout ?? ((line) => process.stdout.write(`${line}\n`));
  const stderr = io.stderr ?? ((line) => process.stderr.write(`${line}\n`));
  try {
    const opts = parseCreatePluginArgs(argv, io.cwd ?? process.cwd());
    const result = createStandalonePluginProject(opts);
    if (opts.json) {
      stdout(JSON.stringify({ ok: true, result }));
    } else {
      stdout(`Created Fasrun ${result.runtimeMode} plugin "${result.name}" in ${result.directory}`);
      stdout(`Generated ${String(result.files.length)} files including DEVELOP.md, AGENTS.md, and CI templates.`);
    }
    return 0;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (argv.includes('--json')) {
      stdout(JSON.stringify({ ok: false, error: msg }));
    } else {
      stderr(`Error: ${msg}`);
    }
    return 2;
  }
}
