import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { get } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import { expect, it } from 'vitest';
import {
  CLI_MANIFEST_PATH,
  DEFAULT_NODE_VERSION_POLICY,
  isPrivateIPv4,
  NODE_ENROLL_PATH,
} from '@fasrun/plugin-environment-common';
import { registerCliDistribution } from './cli-distribution.js';
import { nodeLanListener } from './node-lan.js';

it('TC-ENVIRONMENT-002 limits the additional TLS listener to node routes and a single private interface', async () => {
  for (const first of [
    [10, 0],
    [172, 16],
    [172, 31],
    [192, 168],
  ])
    expect(isPrivateIPv4([...first, 1, 2].join('.'))).toBe(true);
  for (const first of [
    [0, 0],
    [172, 15],
    [172, 32],
    [192, 169],
    [127, 0],
  ])
    expect(isPrivateIPv4([...first, 1, 2].join('.'))).toBe(false);
  const root = mkdtempSync(join(tmpdir(), 'lan-core-'));
  const dir = join(root, 'ca');
  execFileSync('sh', [fileURLToPath(new URL('../../../tools/init-local-node-ca.sh', import.meta.url)), dir], {
    stdio: 'pipe',
  });
  const pem = (name: string) => readFileSync(join(dir, name));
  const app = Fastify();
  registerCliDistribution(app, {}, DEFAULT_NODE_VERSION_POLICY);
  app.get('/private', () => 'private');
  app.post(NODE_ENROLL_PATH, (_req, reply) => reply.code(401).send());
  await app.ready();
  const lan = nodeLanListener(app, { key: pem('server.key'), cert: pem('server.crt') });
  try {
    await expect(lan.start('0.0.0.0', 0)).rejects.toThrow('内网');
    const base = await lan.start('127.0.0.1', 0);
    const call = (path: string, method = 'GET') =>
      new Promise<{ code: number; body: string }>((resolve, reject) => {
        get(
          base + path,
          { ca: pem('ca.crt'), servername: 'localhost', method, headers: { host: 'foreign.invalid' } },
          (res) => {
            let body = '';
            res.setEncoding('utf8');
            res.on('data', (chunk) => {
              body += String(chunk);
            });
            res.on('end', () => resolve({ code: res.statusCode!, body }));
          },
        ).on('error', reject);
      });
    expect((await call(CLI_MANIFEST_PATH)).body).toContain(base);
    expect((await call(NODE_ENROLL_PATH, 'POST')).code).toBe(401);
    for (const path of [
      '/private',
      '/api/environment/v1/machines/join-token',
      '/downloads/cli/../private',
      '/install.sh',
      NODE_ENROLL_PATH,
    ])
      expect((await call(path)).code).toBe(404);
  } finally {
    await lan.stop();
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});
