import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import {
  belowRecommended,
  CLI_MANIFEST_PATH,
  evaluateNodeVersionPolicy,
  parseSemver,
  type CliManifest,
} from '@fasrun/plugin-environment-common';
import { nodeService, serviceRuntime, defaultNodeDir, type Report } from './node-service.js';
import { nodeEndpoint, nodeFetch, savedTrust } from './node-lan.js';
import { installedVersion } from './node-version.js';

interface UpgradeOptions {
  controlPlane?: string | undefined;
  outputDir?: string | undefined;
  prefix?: string | undefined;
  confirm?: boolean | undefined;
  check?: boolean | undefined;
  fetcher?: typeof fetch;
  service?: typeof nodeService;
}
interface Config {
  controlPlaneUrl: string;
  nodeVersion: string;
  connection?: { nodeId: string; declaration: { nodeVersion: string } };
}
function secure(raw: string) {
  const u = new URL(raw);
  if (
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    !(u.protocol === 'https:' || (u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)))
  )
    throw Error('升级需要 HTTPS 控制平面或本机回环地址。');
  return u;
}
function link(path: string, target: string, temp: string) {
  symlinkSync(target, temp);
  renameSync(temp, path);
}
function restart(entry: string, dir: string, runtime: string) {
  const result = execFileSync(runtime, [entry, 'node', 'service', 'restart', '--output-dir', dir, '--json'], {
    encoding: 'utf8',
    timeout: 60000,
    env: { ...process.env, PATH: dirname(runtime) + ':' + (process.env.PATH ?? '') },
  });
  return (JSON.parse(result) as { result: Report }).result;
}
export async function upgradeNode(options: UpgradeOptions) {
  const dir = resolve(options.outputDir ?? defaultNodeDir);
  const config = join(dir, 'node-config.json');
  const original = existsSync(config) ? readFileSync(config, 'utf8') : undefined;
  const saved = original ? (JSON.parse(original) as Config) : undefined;
  const addr = options.controlPlane ?? saved?.controlPlaneUrl;
  if (!addr) throw Error('请指定 --control-plane 或已接入节点的 --output-dir。');
  const base = secure(nodeEndpoint(addr).href);
  const trust = saved && savedTrust(dir, base.origin);
  const fetcher = options.fetcher ?? (trust ? nodeFetch(base.origin, trust) : fetch);
  const get = async (url: string) => {
    const res = await fetcher(url, { redirect: 'error', signal: AbortSignal.timeout(120000) });
    if (!res.ok) throw Error('下载失败 HTTP ' + res.status);
    return res;
  };
  const manifest = (await (await get(base.href.replace(/\/+$/, '') + CLI_MANIFEST_PATH)).json()) as CliManifest;
  const {
    nodeVersionPolicy: policy,
    channels: { tarball },
  } = manifest;
  const local = saved?.nodeVersion ?? installedVersion();
  const target = policy.recommendedVersion;
  if (!parseSemver(target) || !evaluateNodeVersionPolicy(target, policy).compatible)
    throw Error('推荐版本不在支持范围内。');
  const compatible = evaluateNodeVersionPolicy(local, policy).compatible;
  const needsUpgrade = !compatible || belowRecommended(local, target);
  const plan = {
    local,
    target,
    compatible,
    needsUpgrade,
    minimum: policy.minSupportedVersion,
    sha256: tarball?.sha256 ?? null,
  };
  if (!options.confirm || options.check || !needsUpgrade) return { ...plan, updated: false };
  if (!tarball || tarball.version !== target || !/^[a-f0-9]{64}$/i.test(tarball.sha256))
    throw Error('控制平面未提供带 SHA-256 的匹配安装包，请联系管理员。');
  if (secure(tarball.url).origin !== base.origin) throw Error('安装包来源与控制平面不符。');
  const data = Buffer.from(await (await get(tarball.url)).arrayBuffer());
  if (createHash('sha256').update(data).digest('hex') !== tarball.sha256.toLowerCase())
    throw Error('SHA-256 校验失败，已取消升级。');
  const prefix = resolve(options.prefix ?? join(homedir(), '.fasrun'));
  const cli = join(prefix, 'cli');
  const bin = join(prefix, 'bin');
  if ([cli, bin].some((path) => dir === path || dir.startsWith(path + '/'))) throw Error('安装路径与节点目录冲突。');
  const service = options.service ?? nodeService;
  const running =
    saved && (process.platform === 'darwin' || process.platform === 'linux') && (await service('status', dir)).pid;
  const previous = lstatSync(cli, { throwIfNoEntry: false });
  if (previous && !previous.isSymbolicLink()) throw Error('cli 目录不受安装器管理，请指定独立 --prefix。');
  const old = previous ? readlinkSync(cli) : undefined;
  mkdirSync(prefix, { recursive: true, mode: 0o700 });
  const stage = mkdtempSync(join(prefix, '.release-'));
  const rollback: Array<() => void> = [];
  const tmp = join(stage, 'link');
  const configTmp = config + '.' + process.pid + '.upgrade';
  let switched = false;
  try {
    const archive = join(stage, 'cli.tgz');
    writeFileSync(archive, data);
    const entries = execFileSync('tar', ['-tzf', archive], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    if (
      entries
        .trimEnd()
        .split('\n')
        .some((path) => !path.startsWith('package/') || path.split('/').includes('..'))
    )
      throw Error('安装包路径无效。');
    execFileSync('tar', ['-xzf', archive, '-C', stage]);
    unlinkSync(archive);
    const dest = join(stage, 'package');
    const entry = join(dest, 'bin/run.js');
    if ((JSON.parse(readFileSync(join(dest, 'package.json'), 'utf8')) as { version: string }).version !== target)
      throw Error('安装包版本不匹配。');
    const runtime = serviceRuntime(saved ? realpathSync(dir) : dir);
    execFileSync(runtime, [entry, 'node', 'join', '--help'], { timeout: 30000 });
    mkdirSync(bin, { recursive: true });
    for (const name of ['fasrun', 'fas']) {
      const path = join(bin, name);
      const prior = lstatSync(path, { throwIfNoEntry: false });
      if (prior && !prior.isSymbolicLink()) throw Error('拒绝覆盖现有文件 ' + path);
      const value = prior ? readlinkSync(path) : undefined;
      if (value === join(cli, 'bin/run.js')) continue;
      link(path, join(cli, 'bin/run.js'), tmp);
      rollback.push(() => (value ? link(path, value, tmp) : unlinkSync(path)));
    }
    link(cli, dest, tmp);
    rollback.push(() => (old ? link(cli, old, tmp) : unlinkSync(cli)));
    if (saved && original) {
      if (readFileSync(config, 'utf8') !== original) throw Error('接入配置已变更，请重试。');
      saved.nodeVersion = target;
      if (saved.connection) saved.connection.declaration.nodeVersion = target;
      writeFileSync(configTmp, JSON.stringify(saved, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      renameSync(configTmp, config);
      rollback.push(() => {
        writeFileSync(configTmp, original, { flag: 'wx', mode: 0o600 });
        renameSync(configTmp, config);
      });
    }
    if (running) {
      switched = true;
      const status = options.service ? await service('restart', dir) : restart(entry, dir, runtime);
      if (status.state !== 'online' || status.nodeId !== saved?.connection?.nodeId || status.version !== target)
        throw Error('升级后的节点未按期上线，正在回退。');
    }
    // A cleanup error must never roll back a verified upgrade.
    try {
      const nodeDir = saved ? realpathSync(dir) : dir;
      const keep = new Set([realpathSync(stage), ...(old ? [dirname(realpathSync(resolve(prefix, old)))] : [])]);
      for (const item of readdirSync(prefix, { withFileTypes: true })) {
        if (!item.isDirectory() || !item.name.startsWith('.release-')) continue;
        const path = join(prefix, item.name);
        const real = realpathSync(path);
        if (
          !keep.has(real) &&
          !nodeDir.startsWith(real + '/') &&
          real !== nodeDir &&
          existsSync(join(path, 'package/bin/run.js'))
        )
          rmSync(path, { recursive: true, force: true });
      }
    } catch {
      /* Retry on the next verified upgrade. */
    }
    return { ...plan, updated: true, entry: join(bin, 'fasrun') };
  } catch (error) {
    rmSync(tmp, { force: true });
    for (const revert of rollback.reverse()) revert();
    rmSync(stage, { recursive: true, force: true });
    if (switched) await service('restart', dir);
    throw error;
  }
}
