import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  symlinkSync,
  readdirSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
  existsSync,
  readlinkSync,
} from 'node:fs';
import { hostname, homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { upgradeNode } from './lib/node-upgrade.js';
import { runNodeJoinWizard } from './lib/node-join-wizard.js';
import { systemdUnit, linuxService } from './lib/node-service.js';

it('TC-PLATFORM-067 defaults node name and state directory without requiring team labels', async () => {
  const plan = await runNodeJoinWizard({ controlPlaneUrl: 'https://control.example.org', planOnly: true });
  expect(plan.configFile).toBe(join(homedir(), '.fasrun/node/node-config.json'));
  expect(plan.questions.find((x) => x.field === 'nodeName')?.defaultValue).toBe(hostname());
  expect(plan.writesPerformed).toEqual([]);
});

it('TC-ENVIRONMENT-002 checks without writes, verifies the archive before switching and preserves identity through rollback', async () => {
  const root = mkdtempSync(join(tmpdir(), 'upgrade-'));
  const prefix = join(root, 'install');
  const dir = join(root, 'node');
  const file = join(dir, 'node-config.json');
  const cert = join(dir, 'certs', 'node.crt');
  try {
    mkdirSync(join(dir, 'certs'), { recursive: true });
    writeFileSync(cert, 'unchanged');
    const config = {
      controlPlaneUrl: 'https://control.example.org',
      nodeVersion: '0.1.0',
      connection: { nodeId: 'node', declaration: { nodeVersion: '0.1.0' } },
    };
    writeFileSync(file, JSON.stringify(config));
    mkdirSync(join(root, 'package/bin'), { recursive: true });
    writeFileSync(join(root, 'package/bin/run.js'), 'process.exitCode=0', { mode: 0o755 });
    writeFileSync(join(root, 'package/package.json'), JSON.stringify({ version: '0.2.0' }));
    const archive = execFileSync('tar', ['-czf', '-', '-C', root, 'package'], {
      env: { ...process.env, COPYFILE_DISABLE: '1' },
    });
    const sha256 = createHash('sha256').update(archive).digest('hex');
    let tamper = true;
    const fetcher: typeof fetch = (url) =>
      Promise.resolve(
        typeof url === 'string' && url.endsWith('/manifest')
          ? Response.json({
              nodeVersionPolicy: {
                minSupportedVersion: '0.1.1',
                maxSupportedVersion: '1.0.0',
                recommendedVersion: '0.2.0',
              },
              channels: { tarball: { url: config.controlPlaneUrl + '/a.tgz', version: '0.2.0', sha256 } },
            })
          : new Response(tamper ? 'tampered' : new Uint8Array(archive)),
      );
    const service = vi.fn(() =>
      Promise.resolve({ state: 'online' as const, pid: 42, nodeId: 'node', version: '0.2.0' }),
    );
    const opts = { outputDir: dir, prefix, fetcher, service, confirm: true };
    await expect(upgradeNode({ ...opts, check: true })).resolves.toMatchObject({
      sha256,
      compatible: false,
      updated: false,
    });
    expect(existsSync(prefix)).toBe(false);
    await expect(upgradeNode(opts)).rejects.toThrow('SHA-256');
    expect(existsSync(prefix)).toBe(false);
    expect(readFileSync(file, 'utf8')).toBe(JSON.stringify(config));
    expect(service).not.toHaveBeenCalled();
    tamper = false;
    // A CLI launched by Node 22 must use a compatible runtime even for the release smoke check.
    const current = process.versions.node;
    const runtime = join(root, 'runtime');
    mkdirSync(runtime);
    writeFileSync(
      join(runtime, 'node'),
      [
        '#!/bin/sh',
        'if [ "$1" = --version ]; then echo v24.14.0; exit; fi',
        'echo "$2 $3 $4" > "$0.probe"',
        'exec "' + process.execPath + '" "$@"',
      ].join('\n'),
      { mode: 0o700 },
    );
    try {
      Object.defineProperty(process.versions, 'node', { value: '22.0.0' });
      vi.stubEnv('PATH', runtime + ':' + process.env.PATH);
      await expect(upgradeNode(opts)).resolves.toMatchObject({ updated: true });
      expect(readFileSync(join(runtime, 'node.probe'), 'utf8').trim()).toBe('node join --help');
    } finally {
      vi.unstubAllEnvs();
      Object.defineProperty(process.versions, 'node', { value: current });
    }
    expect(service).toHaveBeenCalledWith('restart', dir);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({
      nodeVersion: '0.2.0',
      connection: { nodeId: 'node', declaration: { nodeVersion: '0.2.0' } },
    });
    const first = readlinkSync(join(prefix, 'cli'));
    const expired = join(prefix, '.release-expired');
    mkdirSync(join(expired, 'package/bin'), { recursive: true });
    writeFileSync(join(expired, 'package/bin/run.js'), '');
    symlinkSync(dir, join(prefix, '.release-outside'));
    writeFileSync(file, JSON.stringify(config));
    await upgradeNode(opts);
    expect(existsSync(first)).toBe(true);
    expect(existsSync(expired)).toBe(false);
    expect(
      readdirSync(prefix, { withFileTypes: true }).filter((d) => d.name.startsWith('.release-') && d.isDirectory()),
    ).toHaveLength(2);
    const previous = readlinkSync(join(prefix, 'cli'));
    writeFileSync(file, JSON.stringify(config));
    service
      .mockResolvedValueOnce({ state: 'online', pid: 42, nodeId: 'node', version: '0.1.0' })
      .mockRejectedValueOnce(Error('restart failed'));
    await expect(upgradeNode(opts)).rejects.toThrow('restart failed');
    expect(readlinkSync(join(prefix, 'cli'))).toBe(previous);
    expect(existsSync(first)).toBe(true);
    expect(readFileSync(file, 'utf8')).toBe(JSON.stringify(config));
    expect(readFileSync(cert, 'utf8')).toBe('unchanged');
    await expect(upgradeNode({ ...opts, controlPlane: 'http://control.example.org' })).rejects.toThrow('HTTPS');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it('TC-PLATFORM-067 manages per-user Linux unit and leaves credentials on uninstall', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'linux unit-'));
  const entry = '/opt/Fasrun %x/bin/run.js';
  const { unit, content } = systemdUnit(dir, entry);
  expect(content).toContain('Restart=on-failure\nRestartSec=15');
  expect(content).toContain('Fasrun %%x');
  const ctl = vi.fn((args: string[]) => (args[0] === 'show' ? '42' : ''));
  try {
    writeFileSync(join(dir, 'node-config.json'), '{}');
    writeFileSync(join(dir, 'node-service.json'), JSON.stringify({ state: 'online', pid: 42 }));
    for (const action of ['start', 'status', 'restart', 'stop', 'uninstall'] as const)
      await linuxService(action, dir, entry, ctl, dir);
    expect(ctl.mock.calls.map(([args]) => args.join(' '))).toEqual([
      'daemon-reload',
      'enable ' + unit,
      'restart ' + unit,
      'show --property=MainPID --value ' + unit,
      'show --property=MainPID --value ' + unit,
      'enable ' + unit,
      'restart ' + unit,
      'show --property=MainPID --value ' + unit,
      'disable --now ' + unit,
      'disable --now ' + unit,
      'daemon-reload',
    ]);
    expect(existsSync(join(dir, 'systemd/user', unit))).toBe(false);
    expect(existsSync(join(dir, 'node-config.json'))).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
