import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Fastify from 'fastify';
import { expect, it } from 'vitest';
import { CLI_MANIFEST_PATH, DEFAULT_NODE_VERSION_POLICY, type CliManifest } from '@fasrun/plugin-environment-common';
import { registerCliDistribution } from './cli-distribution.js';

it('TC-ENVIRONMENT-002 serves only hosted bundles and a portable read-only installation plan', async () => {
  const root = mkdtempSync(join(tmpdir(), 'frn-dist-'));
  const dir = join(root, 'files');
  const app = Fastify();
  const bare = Fastify();
  try {
    mkdirSync(dir);
    const filename = 'fasrun-cli-0.10.0.tgz';
    const bytes = Buffer.from([0, 1, 2, 128, 255]);
    writeFileSync(join(dir, filename), bytes);
    writeFileSync(join(dir, 'fasrun-cli-0.9.0.tar.gz'), 'old');
    writeFileSync(join(root, 'outside.tgz'), 'outside');
    symlinkSync(join(root, 'outside.tgz'), join(dir, 'escape.tgz'));
    registerCliDistribution(
      app,
      {
        FASRUN_CLI_DIST_DIR: dir,
        FASRUN_CLI_NPM_PACKAGE: '@test/cli',
        FASRUN_CLI_NPM_REGISTRY: 'https://npm.example.org',
      },
      DEFAULT_NODE_VERSION_POLICY,
      '1.0.0',
    );
    registerCliDistribution(bare, {}, DEFAULT_NODE_VERSION_POLICY);
    const url = await app.listen({ host: '127.0.0.1', port: 0 });
    const guide = await fetch(url + '/join/JOIN.md', { headers: { Origin: 'https://portal.example.org' } });
    expect(guide.headers.get('access-control-allow-origin')).toBe('*');
    expect(guide.headers.has('access-control-allow-credentials')).toBe(false);
    expect(guide.headers.get('content-type')).toContain('text/markdown');
    const content = await guide.text();
    expect(content).toContain(url + '/install.sh');
    const preview = await fetch(url + '/api/environment/v1/cli/JOIN.md');
    expect(preview.headers.get('content-type')).toContain('text/markdown');
    expect(await preview.text()).toBe(content);
    const manifest = (await (await fetch(url + CLI_MANIFEST_PATH)).json()) as CliManifest;
    expect(manifest).toMatchObject({
      controlPlaneVersion: '1.0.0',
      nodeVersionPolicy: { recommendedVersion: '0.10.0' },
      channels: {
        npm: { package: '@test/cli', registry: 'https://npm.example.org' },
        tarball: {
          filename,
          url: url + '/downloads/cli/' + filename,
          sha256: createHash('sha256').update(bytes).digest('hex'),
        },
      },
    });
    expect(Buffer.from(await (await fetch(manifest.channels.tarball!.url)).arrayBuffer())).toEqual(bytes);
    for (const path of ['..%2foutside.tgz', 'escape.tgz', '..%5coutside.tgz', 'bad.txt', '%2e%2e%2Foutside.tgz']) {
      expect([400, 404]).toContain((await app.inject('/downloads/cli/' + path)).statusCode);
    }
    expect((await bare.inject('/downloads/cli/' + filename)).statusCode).toBe(404);
    const defaults = (await bare.inject(CLI_MANIFEST_PATH)).json<CliManifest>().channels;
    expect(defaults.tarball).toBeUndefined();
    expect(defaults.npm.package).toBe('@fasrun/cli');
    const script = await fetch(manifest.installScriptUrl);
    expect(script.headers.get('content-type')).toContain('text/x-shellscript');
    const path = join(root, 'install.sh');
    writeFileSync(path, await script.text());
    const dest = join(root, 'new machine');
    const result = await promisify(execFile)('sh', [path, '--prefix', dest, '--upgrade', '--dry-run']);
    expect(result.stdout).toContain(manifest.channels.tarball!.sha256);
    expect(existsSync(dest)).toBe(false);
  } finally {
    await app.close();
    await bare.close();
    rmSync(root, { recursive: true, force: true });
  }
});
