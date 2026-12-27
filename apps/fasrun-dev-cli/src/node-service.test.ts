import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CliError, CliErrorCodes } from './errors.js';
import { serveNode } from './lib/node-connection.js';
import {
  describeService,
  launchAgent,
  linuxService,
  nodeService,
  serviceRuntime,
  systemdUnit,
} from './lib/node-service.js';

vi.mock('./lib/node-connection.js', () => ({ serveNode: vi.fn() }));
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('node service', () => {
  it('binds the service only to its configuration directory and starts the worker directly', () => {
    vi.stubEnv('HOME', '/Users/alice');
    vi.stubEnv('PATH', '/usr/bin:/bin:.:relative::/usr/bin:/Work & Lab/%x');
    const dir = '/Users/alice/Work & Lab/<local>';
    const entry = '/opt/Fasrun CLI/bin/run.js';
    const { label, plist } = launchAgent(dir, entry);
    expect(label).toBe(launchAgent(dir, '/new/run.js').label);
    expect(label).not.toBe(launchAgent(dir + '2', entry).label);
    expect(plist).toContain('<string>' + process.execPath + '</string><string>' + entry + '</string>');
    expect(plist).toContain('<string>node</string><string>service</string><string>run</string>');
    expect(plist).toContain('<string>--output-dir</string><string>/Users/alice/Work &amp; Lab/&lt;local&gt;</string>');
    expect(plist).toContain('<key>RunAtLoad</key><true/>');
    expect(plist).toContain('<key>SuccessfulExit</key><false/>');
    expect(plist).not.toMatch(/token|\/bin\/sh|node\.key|join-state/);
    const paths = [
      '/usr/bin',
      '/bin',
      '/Work & Lab/%x',
      dirname(process.execPath),
      '/Users/alice/Library/pnpm',
      '/Users/alice/.npm-global/bin',
      '/Users/alice/.volta/bin',
      '/Users/alice/.local/bin',
      '/Users/alice/.fasrun/bin',
      '/opt/homebrew/bin',
      '/usr/local/bin',
      '/usr/sbin',
      '/sbin',
    ];
    const path = [...new Set(paths)].join(':');
    expect(plist).toContain(
      '<key>EnvironmentVariables</key><dict><key>PATH</key><string>' + path.replace('&', '&amp;') + '</string></dict>',
    );
    expect(systemdUnit(dir, entry).content).toContain('Environment="PATH=' + path.replace('%', '%%') + '"');
  });

  it.each([
    [CliErrorCodes.CONFIG_INVALID, 'invalid', '未检测到执行器'],
    [CliErrorCodes.AUTH_DENIED, 'rejected', '控制平面拒绝连接'],
  ] as const)('retains sanitized %s details after the worker exits', async (code, state, reason) => {
    const dir = mkdtempSync(join(tmpdir(), 'fasrun-service-'));
    try {
      vi.mocked(serveNode).mockRejectedValueOnce(new CliError(code, reason + ' token=private-fixture'));
      await nodeService('run', dir);
      const raw = readFileSync(join(dir, 'node-service.json'), 'utf8');
      expect(raw).not.toContain('private-fixture');
      const detail = reason + ' token=[REDACTED]';
      expect(JSON.parse(raw)).toMatchObject({ state, detail });
      const folder = join(dir, 'systemd/user');
      mkdirSync(folder, { recursive: true });
      const { unit, content } = systemdUnit(dir, '/cli');
      writeFileSync(join(folder, unit), content);
      const report = await linuxService('status', dir, '/cli', () => '0', dir);
      expect(report).toEqual({ state, detail });
      expect(describeService(report)).toBe(detail);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

it('retains a working Node 24 service across CLI rewrites from Node 22, then discovers PATH and nvm', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fas-runtime-'));
  const version = process.versions.node;
  const stub = (folder: string, major: number) => {
    mkdirSync(folder, { recursive: true });
    const node = join(folder, 'node');
    writeFileSync(node, '#!/bin/sh\necho v' + major + '.0.0\n', { mode: 0o700 });
    return node;
  };
  try {
    Object.defineProperty(process.versions, 'node', { value: '22.0.0' });
    vi.stubEnv('HOME', dir);
    vi.stubEnv('NVM_DIR', join(dir, '.nvm'));
    const existing = stub(join(dir, 'Node & Lab %x $'), 24);
    const old = stub(join(dir, 'v22'), 22);
    const newer = stub(join(dir, 'v25'), 25);
    vi.stubEnv('PATH', dirname(old) + ':' + dirname(newer));
    const { plist, label } = launchAgent(dir, '/old', existing);
    const { content, unit } = systemdUnit(dir, '/old', existing);
    const linux = join(dir, 'systemd/user');
    mkdirSync(linux, { recursive: true });
    writeFileSync(join(linux, unit), content);
    const mac = join(dir, 'Library/LaunchAgents');
    mkdirSync(mac, { recursive: true });
    writeFileSync(join(mac, label + '.plist'), plist);
    expect(serviceRuntime(dir, 'darwin')).toBe(existing);
    expect(serviceRuntime(dir, 'linux', dir)).toBe(existing);
    writeFileSync(join(dir, 'node-config.json'), '{}');
    writeFileSync(join(dir, 'node-service.json'), JSON.stringify({ state: 'online', pid: 42 }));
    await linuxService('restart', dir, '/new', () => '42', dir);
    expect(readFileSync(join(linux, unit), 'utf8')).toBe(systemdUnit(dir, '/new', existing).content);
    rmSync(existing);
    expect(serviceRuntime(dir, 'darwin')).toBe(newer);
    vi.stubEnv('PATH', dirname(old));
    expect(() => serviceRuntime(dir, 'linux', dir)).toThrow('Node.js 24');
    const nvm = stub(join(dir, '.nvm/versions/node/v24.14.0/bin'), 24);
    expect(serviceRuntime(dir, 'linux', dir)).toBe(nvm);
  } finally {
    Object.defineProperty(process.versions, 'node', { value: version });
    rmSync(dir, { recursive: true, force: true });
  }
});
