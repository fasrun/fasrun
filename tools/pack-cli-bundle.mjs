// Run after building the CLI and its workspace dependencies. No registry or package manager at runtime.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../apps/fasrun-dev-cli/', import.meta.url));
const args = process.argv.slice(2);
const output = resolve(args[0] === '--out-dir' ? args[1] : (args[0] ?? 'dist/cli'));
const version = args.includes('--version')
  ? args[args.indexOf('--version') + 1]
  : JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Expected --version x.y.z');
mkdirSync(output, { recursive: true });
const tmp = mkdtempSync(join(output, '.pack-'));
const dest = join(tmp, 'package');
// npm discards symlinks from downloaded archives. Hoist dependencies, nesting conflicting versions.
const locations = new Map();
const queue = [{ src: root, dir: dest, parents: [] }];
function dependency(from, name) {
  for (let dir = from; dirname(dir) !== dir; dir = dirname(dir)) {
    const ref = join(dir, 'node_modules', name);
    if (existsSync(join(ref, 'package.json'))) return realpathSync(ref);
  }
}
function copy({ src, dir, parents }) {
  const meta = JSON.parse(readFileSync(join(src, 'package.json'), 'utf8'));
  if (meta.name.startsWith('@fasrun/')) {
    mkdirSync(dir, { recursive: true });
    for (const f of ['dist', 'bin', 'LICENSE', 'templates', 'migrations']) {
      if (existsSync(join(src, f)))
        cpSync(join(src, f), join(dir, f), {
          recursive: true,
          filter: (path) => !path.endsWith('.map') && !path.endsWith('/tsc'),
        });
    }
    delete meta.devDependencies;
    delete meta.scripts;
    if (src === root) {
      // The source workspace stays private. Only the standalone archive is published.
      meta.name = '@fasrun/cli';
      meta.repository = { type: 'git', url: 'git+https://github.com/fasrun/fasrun.git' };
      meta.description = 'Fasrun command line and execution node service for macOS and Linux';
      delete meta.private;
      delete meta.files;
      meta.version = version;
      meta.engines = { node: '>=24' };
      meta.bundleDependencies = Object.keys(meta.dependencies);
      cpSync(join(root, '../../LICENSE'), join(dir, 'LICENSE'));
    }
  } else {
    cpSync(src, dir, {
      recursive: true,
      dereference: true,
      filter: (path) =>
        !['node_modules', 'test', 'tests', '__tests__', '.npmrc', '.env', '.git'].includes(basename(path)) &&
        !/\.(map|pem|key|exe)$/.test(path),
    });
  }
  for (const name of Object.keys({ ...meta.dependencies, ...meta.peerDependencies })) {
    if (meta.peerDependenciesMeta?.[name]?.optional && !meta.dependencies?.[name]) continue;
    const child = dependency(src, name);
    if (!child) {
      if (meta.peerDependenciesMeta?.[name]?.optional || name in (meta.optionalDependencies ?? {})) continue;
      throw Error('Missing runtime dependency ' + name + ' for ' + meta.name);
    }
    if (meta.dependencies?.[name]?.startsWith('workspace:'))
      meta.dependencies[name] = JSON.parse(readFileSync(join(child, 'package.json'), 'utf8')).version;
    const nearest = parents.find((parent) => locations.has(join(parent, 'node_modules', name)));
    if (nearest && locations.get(join(nearest, 'node_modules', name)) === child) continue;
    const parent = nearest ? dir : dest;
    const target = join(parent, 'node_modules', name);
    locations.set(target, child);
    queue.push({ src: child, dir: target, parents: parent === dest ? [dest] : [dir, ...parents] });
  }
  if (meta.name.startsWith('@fasrun/')) writeFileSync(join(dir, 'package.json'), JSON.stringify(meta));
}
try {
  for (const entry of queue) copy(entry);
  chmodSync(join(dest, 'bin/run.js'), 0o755);
  execFileSync(process.execPath, [join(dest, 'bin/run.js'), 'node', 'join', '--help'], { cwd: tmp });
  const name = 'fasrun-cli-' + version + '.tgz';
  const archive = join(tmp, name);
  execFileSync('tar', ['--no-xattrs', '-czf', archive, '-C', tmp, 'package'], {
    env: { ...process.env, COPYFILE_DISABLE: '1' },
  });
  const hash = createHash('sha256').update(readFileSync(archive)).digest('hex');
  writeFileSync(archive + '.sha256', hash + '  ' + name + '\n');
  renameSync(archive + '.sha256', join(output, name + '.sha256'));
  renameSync(archive, join(output, name));
  console.log(join(output, name), hash);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
