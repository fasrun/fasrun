import { installedVersion } from './node-version.js';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir, hostname } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { redactNodeText } from '@fasrun/plugin-environment-backend';
import { servicePath } from './node-capabilities.js';
import { CliError, CliErrorCodes } from '../errors.js';
import { serveNode } from './node-connection.js';

export const defaultNodeDir = join(homedir(), '.fasrun', 'node');
export const actions = ['start', 'restart', 'stop', 'status', 'uninstall', 'run'] as const;
export type ServiceAction = (typeof actions)[number];
export interface Report {
  state: 'online' | 'connecting' | 'rejected' | 'invalid' | 'stopped' | 'absent';
  pid?: number;
  version?: string;
  nodeId?: string;
  nodeCode?: string;
  detail?: string;
}
const description = {
  online: '节点已上线',
  connecting: '服务已启动，正在连接控制平面',
  rejected: '节点授权已失效，请检查证书和授权',
  invalid: '无法读取节点配置或证书',
  stopped: '服务已停止',
  absent: '未安装节点服务',
};
export function describeService(report: Report) {
  const detail = report.state === 'invalid' || report.state === 'rejected' ? report.detail : undefined;
  return [
    detail || description[report.state],
    report.nodeCode ?? (report.nodeId ? hostname() + ' · ' + report.nodeId : undefined),
    report.pid && 'PID ' + report.pid,
  ]
    .filter(Boolean)
    .join(' · ');
}
function xml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}
const serviceHash = (dir: string) => createHash('sha256').update(dir).digest('hex').slice(0, 16);
const launchLabel = (dir: string) => 'dev.fasrun.node.' + serviceHash(dir);
const linuxUnit = (dir: string) => 'fasrun-node-' + serviceHash(dir) + '.service';
const linuxConfig = () => process.env.XDG_CONFIG_HOME || join(homedir(), '.config');

function installedRuntime(path: string): string | undefined {
  if (!existsSync(path)) return;
  const text = readFileSync(path, 'utf8');
  if (path.endsWith('.plist')) {
    const first = /<key>ProgramArguments<\/key>\s*<array>\s*<string>([^<]+)<\/string>/.exec(text)?.[1];
    return first?.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
  }
  const first = /^ExecStart=("(?:[^"\\]|\\.)*"|\S+)/m.exec(text)?.[1];
  if (!first) return;
  try {
    const decoded: unknown = first.startsWith('"') ? JSON.parse(first) : first;
    if (typeof decoded === 'string') return decoded.replaceAll('%%', '%').replaceAll('$$', '$');
  } catch {
    // Malformed service definition. Fall back to discovery without evaluating shell syntax.
  }
}

export function serviceRuntime(dir: string, platform = process.platform, configHome = linuxConfig()) {
  if (Number.parseInt(process.versions.node, 10) >= 24) return process.execPath;
  const path =
    platform === 'darwin'
      ? join(homedir(), 'Library/LaunchAgents', launchLabel(dir) + '.plist')
      : join(configHome, 'systemd/user', linuxUnit(dir));
  const previous = installedRuntime(path);
  const supported = (candidate: string) => {
    if (!isAbsolute(candidate) || basename(candidate) !== 'node' || !existsSync(candidate)) return false;
    const probe = spawnSync(candidate, ['--version'], {
      encoding: 'utf8',
      timeout: 3000,
      env: { PATH: servicePath(), HOME: homedir() },
    });
    return probe.status === 0 && Number(/^v(\d+)\./.exec(probe.stdout)?.[1]) >= 24;
  };
  if (previous && supported(previous)) return previous;
  for (const folder of new Set((process.env.PATH ?? '').split(delimiter))) {
    const candidate = join(folder, 'node');
    if (supported(candidate)) return candidate;
  }
  const nvm = join(process.env.NVM_DIR || join(homedir(), '.nvm'), 'versions/node');
  if (existsSync(nvm)) {
    for (const version of readdirSync(nvm).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))) {
      if (!/^v\d+\.\d+\.\d+$/.test(version)) continue;
      const candidate = join(nvm, version, 'bin/node');
      if (supported(candidate)) return candidate;
    }
  }
  throw new CliError(
    CliErrorCodes.CONFIG_INVALID,
    '节点服务需要 Node.js 24 或更高版本，请通过 PATH 或 nvm 安装后重试。',
  );
}

function runtimePath(node: string) {
  const path = servicePath();
  return node === process.execPath ? path : [...new Set([dirname(node), ...path.split(delimiter)])].join(delimiter);
}

export function launchAgent(dir: string, entry: string, node = process.execPath) {
  const label = launchLabel(dir);
  const args = [node, entry, 'node', 'service', 'run', '--output-dir', dir];
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>ProgramArguments</key><array>${args.map((arg) => '<string>' + xml(arg) + '</string>').join('')}</array>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>${xml(runtimePath(node))}</string></dict>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
<key>ThrottleInterval</key><integer>15</integer>
</dict></plist>
`;
  return { label, plist };
}
function save(path: string, value: string) {
  const temp = path + '.' + process.pid + '.tmp';
  writeFileSync(temp, value, { mode: 0o600, flag: 'wx' });
  renameSync(temp, path);
}
async function worker(dir: string, statusFile: string) {
  const report = (state: Report['state'], nodeId?: string, detail?: string, nodeCode?: string) =>
    save(
      statusFile,
      JSON.stringify({ state, nodeId, nodeCode, detail, pid: process.pid, version: installedVersion() }),
    );
  report('connecting');
  try {
    await serveNode(join(dir, 'node-config.json'), (id, code) =>
      report(id ? 'online' : 'connecting', id, undefined, code),
    );
    report('stopped');
  } catch (error) {
    // A permanent credentials failure should not start a launchd crash loop.
    if (error instanceof CliError) {
      report(
        error.code === CliErrorCodes.AUTH_DENIED ? 'rejected' : 'invalid',
        undefined,
        redactNodeText(error.message),
      );
    } else if (
      error instanceof SyntaxError ||
      ['ENOENT', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '')
    )
      report('invalid');
    else throw error;
  }
}
function ctl(args: string[], required = true) {
  const result = spawnSync('/bin/launchctl', args, { encoding: 'utf8', timeout: 8000 });
  if (result.status === 0) return result.stdout;
  if (required)
    throw new CliError(
      CliErrorCodes.CONFIG_INVALID,
      '无法管理 macOS 登录服务，请检查当前用户的登录项权限。' + result.stderr?.trim(),
    );
  return undefined;
}
export function systemdUnit(dir: string, entry: string, node = process.execPath) {
  const unit = linuxUnit(dir);
  const quote = (arg: string) => JSON.stringify(arg.replaceAll('%', '%%').replaceAll('$', '$$$$'));
  const command = [node, entry, 'node', 'service', 'run', '--output-dir', dir].map(quote).join(' ');
  return {
    unit,
    content: `[Unit]
Description=Fasrun execution node

[Service]
Type=simple
Environment=${JSON.stringify('PATH=' + runtimePath(node).replaceAll('%', '%%'))}
ExecStart=${command}
Restart=on-failure
RestartSec=15

[Install]
WantedBy=default.target
`,
  };
}
function systemctl(args: string[], required = true) {
  const cmd = spawnSync('systemctl', ['--user', ...args], { encoding: 'utf8', timeout: 20000 });
  if (cmd.status === 0) return cmd.stdout;
  if (required)
    throw new CliError(
      CliErrorCodes.CONFIG_INVALID,
      '无法使用 systemd 用户服务。请检查登录会话或使用 --foreground。' + (cmd.stderr?.trim() ?? ''),
    );
  return undefined;
}
function readStatus(statusFile: string, pid: number): Report {
  if (existsSync(statusFile)) {
    const report = JSON.parse(readFileSync(statusFile, 'utf8')) as Report;
    if (pid && pid === report.pid) return report;
    if (!pid && (report.state === 'rejected' || report.state === 'invalid'))
      return { state: report.state, ...(report.detail ? { detail: report.detail } : {}) };
  }
  return pid ? { state: 'connecting', pid } : { state: 'stopped' };
}
async function waitForService(inspect: () => Report) {
  let result = inspect();
  for (let retry = 0; retry < 120 && result.state !== 'online'; retry++) {
    await delay(200);
    result = inspect();
    if (result.state === 'invalid' || result.state === 'rejected')
      throw new CliError(CliErrorCodes.CONFIG_INVALID, describeService(result));
  }
  if (!result.pid) throw new CliError(CliErrorCodes.UNREACHABLE, '后台服务未启动，请检查用户服务。');
  return result;
}
export async function linuxService(
  action: Exclude<ServiceAction, 'run'>,
  dir: string,
  entry: string,
  ctl = systemctl,
  configHome = linuxConfig(),
): Promise<Report> {
  const unit = linuxUnit(dir);
  const folder = join(configHome, 'systemd/user');
  const path = join(folder, unit);
  const inspect = (): Report => {
    if (!existsSync(path)) return { state: 'absent' };
    const pid = Number(ctl(['show', '--property=MainPID', '--value', unit]));
    return readStatus(join(dir, 'node-service.json'), pid);
  };
  if (action === 'status') return inspect();
  if (action === 'stop' || action === 'uninstall') {
    if (!existsSync(path)) return { state: 'absent' };
    ctl(['disable', '--now', unit]);
    if (action === 'stop') return { state: 'stopped' };
    unlinkSync(path);
    ctl(['daemon-reload']);
    return { state: 'absent' };
  }
  if (!existsSync(join(dir, 'node-config.json'))) throw new CliError(CliErrorCodes.CONFIG_INVALID, '请先接入节点。');
  const { content } = systemdUnit(dir, entry, serviceRuntime(dir, 'linux', configHome));
  const changed = !existsSync(path) || readFileSync(path, 'utf8') !== content;
  if (changed) {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    save(path, content);
    ctl(['daemon-reload']);
  }
  ctl(['enable', unit]);
  ctl([changed || action === 'restart' ? 'restart' : 'start', unit]);
  return waitForService(inspect);
}
export async function nodeService(action: ServiceAction, outputDir = defaultNodeDir): Promise<Report> {
  if (process.platform !== 'darwin' && process.platform !== 'linux')
    throw new CliError(CliErrorCodes.NOT_IMPLEMENTED, '当前系统暂不支持后台服务。请使用 --foreground。');
  const dir = existsSync(outputDir) ? realpathSync(outputDir) : resolve(outputDir);
  const statusFile = join(dir, 'node-service.json');
  if (action === 'run') {
    await worker(dir, statusFile);
    return { state: 'stopped' };
  }
  const entry = fileURLToPath(new URL('../bin/run.js', import.meta.url));
  if (process.platform === 'linux') return linuxService(action, dir, entry);
  const label = launchLabel(dir);
  const agents = join(homedir(), 'Library', 'LaunchAgents');
  const path = join(agents, label + '.plist');
  const domain = 'gui/' + process.getuid!();
  const target = domain + '/' + label;
  const inspect = (): Report => {
    const info = ctl(['print', target], false);
    if (!info) return { state: existsSync(path) ? 'stopped' : 'absent' };
    const pid = Number(info.match(/^\s*pid = (\d+)/m)?.[1]);
    return readStatus(statusFile, pid);
  };
  if (action === 'status') return inspect();
  const loaded = ctl(['print', target], false) !== undefined;
  async function unload() {
    ctl(['bootout', target]);
    // bootout can return before launchd has removed the old job.
    for (let retry = 0; retry < 50; retry++) {
      await delay(100);
      if (ctl(['print', target], false) === undefined) return;
    }
    throw new CliError(CliErrorCodes.UNREACHABLE, '正在等待旧服务停止，请稍后重试。');
  }
  if (action === 'stop' || action === 'uninstall') {
    if (loaded) await unload();
    if (existsSync(path)) {
      if (action === 'stop') ctl(['disable', target]);
      else {
        unlinkSync(path);
        ctl(['enable', target]);
      }
    }
    return { state: existsSync(path) ? 'stopped' : 'absent' };
  }
  if (!existsSync(join(dir, 'node-config.json')))
    throw new CliError(CliErrorCodes.CONFIG_INVALID, '请先运行 fasrun node join 完成登记。');
  const { plist } = launchAgent(dir, entry, serviceRuntime(dir));
  const changed = !existsSync(path) || readFileSync(path, 'utf8') !== plist;
  mkdirSync(agents, { recursive: true, mode: 0o700 });
  if (changed) save(path, plist);
  ctl(['enable', target]);
  if (loaded && (changed || action === 'restart')) await unload();
  if (!loaded || changed || action === 'restart') ctl(['bootstrap', domain, path]);
  else if (!inspect().pid) ctl(['kickstart', target]);
  return waitForService(inspect);
}
