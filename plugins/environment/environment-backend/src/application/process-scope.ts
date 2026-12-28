import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import type { SandboxedCommandSpec } from './sandbox-policy.js';

const flags = [
  '--user',
  '--scope',
  '--quiet',
  '--collect',
  '--expand-environment=no',
  '--property=TimeoutStopSec=10',
  '--property=OOMPolicy=continue',
];
const managerEnv = () => {
  const runtime = '/run/user/' + process.getuid!();
  return { XDG_RUNTIME_DIR: runtime, DBUS_SESSION_BUS_ADDRESS: 'unix:path=' + runtime + '/bus' };
};
const run = async (cmd: string, args: string[]) => {
  try {
    await promisify(execFile)(cmd, args, { env: managerEnv(), timeout: 4000, killSignal: 'SIGKILL', maxBuffer: 8192 });
    return true;
  } catch {
    return false;
  }
};

export async function nodeProcessScope(nodeId: string, platform = process.platform, exec = run) {
  if (platform !== 'linux' || !nodeId) return;
  const prefix = 'fasrun-' + createHash('sha256').update(nodeId).digest('hex').slice(0, 24) + '-';
  const command = '/usr/bin/systemd-run';
  // Probe the complete property set: older user managers reject some of these flags.
  if (!(await exec(command, [...flags, '--', '/usr/bin/true']))) return;
  return {
    async cleanup() {
      await exec('/usr/bin/systemctl', ['--user', 'stop', prefix + '*.scope']);
    },
    wrap(spec: SandboxedCommandSpec): SandboxedCommandSpec {
      // Only systemd-run needs the user bus. Do not pass it (or any host environment) to the sandbox.
      return {
        ...spec,
        command,
        args: [
          ...flags,
          '--unit=' + prefix + randomUUID() + '.scope',
          '--',
          '/usr/bin/env',
          '-u',
          'DBUS_SESSION_BUS_ADDRESS',
          'XDG_RUNTIME_DIR=' + spec.env['XDG_RUNTIME_DIR'],
          spec.command,
          ...spec.args,
        ],
        env: { ...spec.env, ...managerEnv() },
      };
    },
  };
}
export type NodeProcessScope = NonNullable<Awaited<ReturnType<typeof nodeProcessScope>>>;
