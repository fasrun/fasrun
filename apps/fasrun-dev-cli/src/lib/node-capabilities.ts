import { execFile, spawn } from 'node:child_process';
import { assertNoLocalCredentialFields, redactNodeText } from '@fasrun/plugin-environment-backend';
import { accessSync, constants, existsSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { delimiter, dirname, isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import {
  ExecutorModelSchema,
  type ExecutorKey,
  type InstalledExecutor,
  type ExecutorModel,
  type ReasoningEffort,
} from '@fasrun/plugin-environment-common';

const exec = promisify(execFile);
export function servicePath() {
  const home = homedir();
  const dirs = [
    ...(process.env.PATH ?? '').split(delimiter),
    dirname(process.execPath),
    join(home, 'Library/pnpm'),
    join(home, '.npm-global/bin'),
    join(home, '.volta/bin'),
    join(home, '.local/bin'),
    join(home, '.fasrun/bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    '/usr/bin',
    '/bin',
    '/usr/sbin',
    '/sbin',
  ];
  return [...new Set(dirs.filter(isAbsolute))].join(delimiter);
}
const env = () => ({ HOME: homedir(), PATH: servicePath(), USER: process.env.USER ?? userInfo().username });
const version = async (command: string, args: string[], pattern: RegExp) => {
  const commandPath = executable(command);
  if (!commandPath) return undefined;
  try {
    return (
      await exec(commandPath, args, { env: env(), timeout: 4000, killSignal: 'SIGKILL', maxBuffer: 8192 })
    ).stdout.match(pattern)?.[1];
  } catch {
    return undefined;
  }
};
export function executable(command: string) {
  return servicePath()
    .split(delimiter)
    .map((dir) => join(dir, command))
    .find((file) => {
      try {
        accessSync(file, constants.X_OK);
        return true;
      } catch {
        return false;
      }
    });
}
export async function runtimeLabels() {
  const [go, psql, postgres] = await Promise.all([
    version('go', ['version'], /go(\d+\.\d+)/),
    version('psql', ['--version'], /(\d+)\./),
    version('postgres', ['--version'], /(\d+)\./),
  ]);
  const chrome =
    ['google-chrome', 'chromium', 'chromium-browser', 'google-chrome-stable'].some(executable) ||
    ['Google Chrome', 'Chromium'].some((name) => existsSync('/Applications/' + name + '.app/Contents/MacOS/' + name));
  return {
    node: process.versions.node.split('.')[0]!,
    ...(go ? { go } : {}),
    ...(psql || postgres ? { postgres: (psql ?? postgres)! } : {}),
    ...(chrome ? { chrome: 'true' } : {}),
  };
}
// Never open a credential file or capture the output of an authentication command.
function probeLogin(key: ExecutorKey, command: string): Promise<boolean | undefined> {
  const commandPath = executable(command);
  if (!commandPath) return Promise.resolve(false);
  const markers = {
    codex: ['.codex/auth.json'],
    'claude-code': ['.claude/.credentials.json'],
    agy: [],
  }[key];
  if (markers.some((marker) => existsSync(join(homedir(), marker)))) return Promise.resolve(true);
  return new Promise((resolve) => {
    const child = spawn(
      commandPath,
      key === 'codex' ? ['login', 'status'] : key === 'agy' ? ['login', '--status'] : ['auth', 'status'],
      {
        env: env(),
        stdio: 'ignore',
        timeout: key === 'agy' ? 15000 : 4000,
        killSignal: 'SIGKILL',
      },
    );
    child.once('error', () => resolve(undefined));
    child.once('close', (code, signal) => resolve(signal || code === null || code < 0 ? undefined : code === 0));
  });
}
export async function loggedIn(key: ExecutorKey, command: string) {
  return (await probeLogin(key, command)) ?? false;
}
const isEffort = (value: unknown): value is ReasoningEffort =>
  value === 'low' || value === 'medium' || value === 'high' || value === 'xhigh';

function claudeInit(path: string) {
  const args = [
    '-p',
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    '--verbose',
    '--no-session-persistence',
    '--tools',
    '',
    '--strict-mcp-config',
    '--setting-sources',
    '',
    '--disable-slash-commands',
  ];
  return new Promise<string>((resolve) => {
    const child = execFile(
      path,
      args,
      { env: env(), timeout: 8000, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024 },
      (err, stdout) => resolve(err ? '' : stdout),
    );
    child.stdin?.on('error', () => resolve(''));
    child.stdin?.end(
      JSON.stringify({ type: 'control_request', request_id: '1', request: { subtype: 'initialize' } }) + '\n',
    );
  });
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

export async function discoverModels(executor: ExecutorKey, commandPath: string): Promise<ExecutorModel[]> {
  const aliases = [
    { id: 'sonnet', label: 'Claude Sonnet' },
    { id: 'opus', label: 'Claude Opus' },
    { id: 'haiku', label: 'Claude Haiku' },
  ];
  const catalog = new Map<string, ExecutorModel>();
  function add(item: unknown) {
    const parsed = ExecutorModelSchema.safeParse(item);
    if (!parsed.success || parsed.data.id === 'unknown' || catalog.has(parsed.data.id)) return;
    try {
      assertNoLocalCredentialFields(parsed.data);
    } catch {
      return;
    }
    for (const field of [parsed.data.id, parsed.data.label]) {
      if (
        field &&
        (field !== redactNodeText(field, 160) ||
          /[\r\n]|bearer\s|(?:sk-|ghp_|github_pat_|ya29\.)[\w-]{6,}|(?:token|password|api[_-]?key)\s*[:=]/i.test(field))
      )
        return;
    }
    catalog.set(parsed.data.id, parsed.data);
  }
  try {
    if (executor === 'claude-code') {
      for (const line of (await claudeInit(commandPath)).split(/\r?\n/)) {
        let frame;
        try {
          frame = object(JSON.parse(line));
        } catch {
          continue;
        }
        const response = object(frame['response']);
        if (
          frame['type'] !== 'control_response' ||
          response['subtype'] === 'error' ||
          (response['request_id'] != null && response['request_id'] !== '1')
        )
          continue;
        const rows = response['models'] ?? object(response['response'])['models'];
        if (!Array.isArray(rows)) continue;
        for (const item of rows) {
          const row = object(item);
          const id = row['value'] ?? row['id'];
          const levels = row['supportedEffortLevels'];
          const efforts = Array.isArray(levels) ? [...new Set(levels.filter(isEffort))] : [];
          const defaultEffort = row['defaultEffort'] ?? row['defaultEffortLevel'];
          add({
            id,
            label: row['displayName'] ?? row['label'] ?? id,
            ...(efforts.length ? { supportedEfforts: efforts } : {}),
            ...(isEffort(defaultEffort) && (!efforts.length || efforts.includes(defaultEffort))
              ? { defaultEffort }
              : {}),
          });
          if (catalog.size === 100) break;
        }
        if (catalog.size) return [...catalog.values()];
      }
      return aliases;
    }
    const codex = executor === 'codex';
    const { stdout } = await exec(commandPath, codex ? ['debug', 'models'] : ['models'], {
      env: env(),
      timeout: codex ? 10000 : 20000,
      killSignal: 'SIGKILL',
      maxBuffer: (codex ? 16 : 1) * 1024 * 1024,
    });
    if (!codex) {
      for (const line of stdout.split(/\r?\n/)) {
        const match = /^\s*([A-Za-z0-9][A-Za-z0-9._:/-]{0,127})(?:\t|\s{2,})(.+?)\s*$/.exec(line);
        if (match) {
          // A variant is itself a selectable ID. Do not invent a base model or offer incompatible efforts.
          const level = /-(low|medium|high|xhigh)$/i.exec(match[1]!)?.[1]?.toLowerCase();
          add({
            id: match[1],
            label: match[2],
            ...(isEffort(level) ? { defaultEffort: level, supportedEfforts: [level] } : {}),
          });
        }
        if (catalog.size === 100) break;
      }
    } else {
      const json = JSON.parse(stdout) as { models?: unknown };
      if (!Array.isArray(json.models)) return [];
      const rows = json.models.filter((m): m is Record<string, unknown> => !!m && typeof m === 'object');
      const visibility = rows.some((m) => 'visibility' in m);
      const priority = (m: Record<string, unknown>) => (typeof m['priority'] === 'number' ? m['priority'] : Infinity);
      for (const row of rows.sort((a, b) => priority(a) - priority(b))) {
        if (visibility && row['visibility'] !== 'list') continue;
        const levels = row['supported_reasoning_levels'];
        const efforts = Array.isArray(levels)
          ? [
              ...new Set(
                levels
                  .map((v: unknown) => (v && typeof v === 'object' && 'effort' in v ? v.effort : v))
                  .filter(isEffort),
              ),
            ]
          : [];
        const defaultEffort = row['default_reasoning_level'];
        add({
          id: row['slug'],
          label: (typeof row['display_name'] === 'string' && row['display_name'].trim()) || row['slug'],
          ...(isEffort(defaultEffort) ? { defaultEffort } : {}),
          ...(efforts.length ? { supportedEfforts: efforts } : {}),
        });
        if (catalog.size === 100) break;
      }
    }
    return [...catalog.values()];
  } catch {
    return executor === 'claude-code' ? aliases : [];
  }
}
export async function executors(
  overrides: Partial<Record<ExecutorKey, boolean>> = {},
  options?: {
    startupBudgetMs?: number;
    previous?: readonly InstalledExecutor[];
    onTransient?: () => void;
    onDiscovery?: (entries: InstalledExecutor[]) => void;
  },
) {
  const probes = new Map<ExecutorKey, Promise<ExecutorModel[]>>();
  // Don't let an unavailable model endpoint hold up registration or reconnection.
  const budget =
    options?.startupBudgetMs !== undefined &&
    new Promise<ExecutorModel[]>((resolve) => setTimeout(() => resolve([]), options.startupBudgetMs).unref());
  const results = await Promise.all(
    (['codex', 'claude-code', 'agy'] as const).map(async (executor) => {
      const command = executor === 'claude-code' ? 'claude' : executor;
      const path = executable(command);
      if (!path) return undefined;
      // Commands for one CLI share its daemon. Only probe different executors in parallel.
      const previous = options?.previous?.find((e) => e.executor === executor);
      const installed = await version(command, ['--version'], /(\d+\.\d+(?:\.\d+)?)/);
      if (!installed) {
        options?.onTransient?.();
        return previous ? { ...previous, models: previous.models ?? [] } : undefined;
      }
      const login = overrides[executor] ?? (await probeLogin(executor, command));
      if (login === undefined) options?.onTransient?.();
      // A transient empty result may reuse only this daemon's current verified
      // catalog. A changed stamp discards both the cache and its login flag.
      const cached =
        previous?.version === installed && previous.personalSubscriptionLoggedIn && login !== false
          ? (previous.models ?? [])
          : [];
      const probe = discoverModels(executor, path).then((models) => {
        if (models.length || !cached.length) return models;
        options?.onTransient?.();
        return cached;
      });
      probes.set(executor, probe);
      const reported = await (budget ? Promise.race([budget, probe]) : probe);
      const models = reported.length ? reported : cached;
      return {
        executor,
        version: installed,
        personalSubscriptionLoggedIn: login ?? previous?.personalSubscriptionLoggedIn ?? false,
        models,
      };
    }),
  );
  const entries = results.filter((item) => item !== undefined);
  if (options?.onDiscovery) {
    void Promise.all(
      entries.map(async (entry) => ({ ...entry, models: (await probes.get(entry.executor)) ?? entry.models })),
    ).then((full) => {
      if (full.some((e, i) => e.models !== entries[i]?.models)) options.onDiscovery?.(full);
    });
  }
  return entries;
}
