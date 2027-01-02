import {
  lstatSync,
  readFileSync,
  readlinkSync,
  mkdirSync,
  mkdtempSync,
  writeFileSync,
  symlinkSync,
  rmSync,
} from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { tmpdir } from 'node:os';
import { git } from './git-baseline.mjs';
import { Blocked } from './exit-code.mjs';

function fields(text) {
  if (!text) return [];
  if (!text.endsWith('\0')) throw new Error('Truncated Git record');
  return text.slice(0, -1).split('\0');
}
function safePath(path) {
  if (
    !path ||
    path.includes('\ufffd') ||
    path.split('/').some((s) => !s || s === '.' || s === '..' || s.toLowerCase() === '.git')
  )
    throw new Error('Unsafe Git path');
  return path;
}
export function parseStatus(text) {
  const tokens = fields(text),
    changes = [];
  for (let i = 0; i < tokens.length;) {
    const code = tokens[i++];
    if (code === 'U') throw new Blocked('Unresolved merge conflict: ' + tokens[i]);
    if (!/^(?:[AMDT]|[RC]\d{0,3})$/.test(code)) throw new Error('Unknown Git status ' + code);
    const oldPath = /^[RC]/.test(code) ? safePath(tokens[i++]) : undefined;
    changes.push({ status: code[0], oldPath, path: safePath(tokens[i++]) });
  }
  return changes;
}

function entries(cwd, ref) {
  const index = ref === 'index';
  const list = git(cwd, index ? ['ls-files', '--stage', '-z'] : ['ls-tree', '-rz', ref]);
  return new Map(
    fields(list).map((row) => {
      const tab = row.indexOf('\t');
      if (tab < 0) throw new Error('Malformed Git tree');
      const [mode, second, third] = row.slice(0, tab).split(' ');
      const path = safePath(row.slice(tab + 1));
      if (index && third !== '0') throw new Blocked('Unresolved merge conflict: ' + path);
      return [path, { mode, oid: index ? second : third }];
    }),
  );
}

// cat-file --batch uses the immutable object IDs of HEAD:<path> and :<path>.
// No pathname, including one containing a newline, is passed to a line-based Git command.
export function readBlobs(cwd, map, paths) {
  const ids = [
    ...new Set(
      paths
        .map((p) => map.get(p))
        .filter((e) => e && e.mode !== '160000')
        .map((e) => e.oid),
    ),
  ];
  const data = new Map();
  if (!ids.length) return data;
  const out = git(cwd, ['cat-file', '--batch'], { binary: true, input: ids.join('\n') + '\n' });
  let start = 0;
  for (const id of ids) {
    const end = out.indexOf(10, start);
    const [hash, type, length] = out.toString('ascii', start, end).split(' ');
    const next = end + 1 + Number(length);
    if (hash !== id || type !== 'blob' || out[next] !== 10) throw new Error('Invalid Git blob ' + id);
    data.set(id, out.subarray(end + 1, next));
    start = next + 1;
  }
  return data;
}

function diskEntry(cwd, path) {
  let dir = cwd;
  for (const part of path.split('/').slice(0, -1)) {
    dir = join(dir, part);
    if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return undefined;
  }
  const full = join(cwd, path);
  const stat = lstatSync(full, { throwIfNoEntry: false });
  if (!stat || stat.isDirectory()) return undefined;
  if (stat.isSymbolicLink()) return { mode: '120000', target: readlinkSync(full) };
  if (!stat.isFile()) throw new Blocked('Unsupported file ' + path);
  return { mode: stat.mode & 0o111 ? '100755' : '100644', full };
}

export function unsafeLink(path, target) {
  const dest = posix.join(posix.dirname(path), target);
  return (
    !target || posix.isAbsolute(target) || dest === '..' || dest.startsWith('../') || dest.split('/').includes('.git')
  );
}

export function discover(cwd, base) {
  const diff = (...args) =>
    parseStatus(
      git(cwd, [
        'diff',
        '--no-ext-diff',
        '--no-textconv',
        '--name-status',
        '-z',
        '-M',
        '-C',
        '--find-copies-harder',
        ...args,
        '--',
      ]),
    );
  const staged = diff('--cached');
  const unstaged = diff();
  const committed = diff(base.mergeBaseSha + '...' + base.headSha);
  const untracked = fields(git(cwd, ['ls-files', '--others', '--exclude-standard', '-z'])).map((path) => ({
    path: safePath(path),
    status: 'A',
  }));
  const changes = { committed, staged, unstaged, untracked };
  const maps = {
    base: entries(cwd, base.mergeBaseSha),
    head: entries(cwd, base.headSha),
    index: entries(cwd, 'index'),
  };
  const paths = {};
  const touched = new Set();
  for (const [name, items] of [
    ['head', committed],
    ['index', staged],
    ['worktree', [...unstaged, ...untracked]],
  ]) {
    for (const { oldPath, path } of items) {
      if (oldPath) touched.add(oldPath);
      touched.add(path);
    }
    paths[name] = [...touched].sort();
  }
  const disk = new Map(
    [...new Set([...paths.worktree, 'tools/css-isolation-ratchet.json'])].map((p) => [p, diskEntry(cwd, p)]),
  );
  const dirty = unstaged.length + untracked.length > 0;
  return {
    cwd,
    changes,
    maps,
    paths,
    disk,
    mirror: { worktree: false, index: dirty, head: dirty || staged.length > 0 },
  };
}

export function filesFor(repo, name, paths, include) {
  const map = name === 'worktree' ? repo.disk : repo.maps[name];
  const blobs =
    name === 'worktree'
      ? null
      : readBlobs(
          repo.cwd,
          map,
          paths.filter((p) => include(p) || map.get(p)?.mode === '120000'),
        );
  return new Map(
    paths.map((path) => {
      const entry = map.get(path);
      if (!entry) return [path, { deleted: true }];
      if (entry.mode === '160000') return [path, { submodule: true }];
      if (entry.mode === '120000') {
        const target = entry.target ?? blobs.get(entry.oid).toString();
        return [path, { target, unsafe: unsafeLink(path, target) }];
      }
      const body = include(path)
        ? (entry.full ? readFileSync(entry.full) : blobs.get(entry.oid)).toString()
        : undefined;
      return [path, { body }];
    }),
  );
}

// Only needed for repository commands when HEAD/index differ from the working tree.
// Never run a command against the wrong source or touch the user's index.
export function materialize(repo, name) {
  const map = repo.maps[name];
  const root = mkdtempSync(join(tmpdir(), 'fasrun-guard-'));
  try {
    const blobs = readBlobs(repo.cwd, map, [...map.keys()]);
    for (const [path, { mode, oid }] of map) {
      const file = join(root, path);
      mkdirSync(dirname(file), { recursive: true });
      if (mode === '160000') throw new Blocked('Submodule in snapshot: ' + path);
      const body = blobs.get(oid);
      if (mode === '120000') {
        if (unsafeLink(path, body.toString())) throw new Blocked('External link: ' + path);
        symlinkSync(body.toString(), file);
      } else writeFileSync(file, body, { mode: mode === '100755' ? 0o755 : 0o644 });
    }
    return root;
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }
}
