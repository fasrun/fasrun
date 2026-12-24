import { execFile, spawn } from 'node:child_process';
import { accessSync, constants, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { promisify } from 'node:util';
import type { ExecutorKey } from '@fasrun/plugin-environment-common';

const exec = promisify(execFile);
const env = () => ({ HOME: homedir(), PATH: process.env.PATH });
const version = async (command: string, args: string[], pattern: RegExp) => {
  try {
    return (
      await exec(command, args, { env: env(), timeout: 1500, killSignal: 'SIGKILL', maxBuffer: 8192 })
    ).stdout.match(pattern)?.[1];
  } catch {
    return undefined;
  }
};
export function executable(command: string) {
  return (process.env.PATH ?? '')
    .split(delimiter)
    .filter((dir) => dir.startsWith('/'))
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
  const marker =
    key === 'codex'
      ? '.codex/auth.json'
      : key === 'claude-code'
        ? '.claude/.credentials.json'
        : '.gemini/oauth_creds.json';
  if (existsSync(join(homedir(), marker))) return Promise.resolve(true);
  return new Promise((resolve) => {
    const child = spawn(
      command,
      key === 'codex' ? ['login', 'status'] : key === 'agy' ? ['usage'] : ['auth', 'status'],
      {
        env: env(),
        stdio: 'ignore',
        timeout: 1500,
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
