import { execFile, spawn } from 'node:child_process';
import { accessSync, constants, existsSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { delimiter, dirname, isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import type { ExecutorKey } from '@fasrun/plugin-environment-common';

const exec = promisify(execFile);
export function servicePath() {
  const home = homedir();
  const dirs = [
    ...(process.env.PATH ?? '').split(delimiter),
    dirname(process.execPath),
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
function loggedIn(key: ExecutorKey, command: string): Promise<boolean> {
  const commandPath = executable(command);
  if (!commandPath) return Promise.resolve(false);
  const markers = {
    codex: ['.codex/auth.json'],
    'claude-code': ['.claude/.credentials.json'],
    agy: ['.gemini/oauth_creds.json', '.gemini/google_accounts.json'],
  }[key];
  if (markers.some((marker) => existsSync(join(homedir(), marker)))) return Promise.resolve(true);
  return new Promise((resolve) => {
    const child = spawn(
      commandPath,
      key === 'codex' ? ['login', 'status'] : key === 'agy' ? ['usage'] : ['auth', 'status'],
      {
        env: env(),
        stdio: 'ignore',
        timeout: 4000,
        killSignal: 'SIGKILL',
      },
    );
    child.once('error', () => resolve(false));
    child.once('close', (code) => resolve(code === 0));
  });
}
export async function executors(overrides: Partial<Record<ExecutorKey, boolean>> = {}) {
  const results = await Promise.all(
    (['codex', 'claude-code', 'agy'] as const).map(async (executor) => {
      const command = executor === 'claude-code' ? 'claude' : executor;
      const installed = await version(command, ['--version'], /(\d+\.\d+(?:\.\d+)?)/);
      return installed
        ? {
            executor,
            version: installed,
            personalSubscriptionLoggedIn: overrides[executor] ?? (await loggedIn(executor, command)),
          }
        : undefined;
    }),
  );
  return results.filter((item) => item !== undefined);
}
