import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { grantTrust, nodeEndpoint, nodeFetch } from './lib/node-lan.js';
import { runNodeJoinWizard } from './lib/node-join-wizard.js';
import { upgradeNode } from './lib/node-upgrade.js';

it('TC-PLATFORM-067 accepts a LAN address without sending plaintext requests or writing a join plan', async () => {
  const ip = [192, 168, 1, 8].join('.');
  const expected = 'https://' + ip + ':17012';
  for (const raw of [ip + ':17012', 'http://' + ip + ':17012', expected]) {
    const plan = await runNodeJoinWizard({ controlPlaneUrl: raw, planOnly: true });
    expect(plan.connectivityCheck.endpointsChecked[0]).toBe(expected + '/healthz');
    expect(plan.writesPerformed).toEqual([]);
  }
  expect(nodeEndpoint('http://127.0.0.1:17012').protocol).toBe('http:');
  await expect(runNodeJoinWizard({ controlPlaneUrl: 'http://control.example.org', confirm: true })).rejects.toThrow(
    'HTTPS',
  );
});

it('TC-ENVIRONMENT-002 verifies the issuer before sending the grant, blocks redirects, and trusts the saved CA on upgrade', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lan-'));
  const script = fileURLToPath(new URL('../../../tools/init-local-node-ca.sh', import.meta.url));
  for (const file of ['certs', 'other']) execFileSync('sh', [script, join(dir, file)], { stdio: 'pipe' });
  const pem = (name: string) => readFileSync(join(dir, 'certs', name));
  const grant =
    'frn_join_' + 'x'.repeat(43) + '.' + new X509Certificate(pem('ca.crt')).raw.toString('base64url') + '.localhost';
  const trust = grantTrust(grant)!;
  let hits = 0;
  const server = createServer({ cert: pem('server.crt'), key: pem('server.key') }, (req, res) => {
    hits++;
    if (req.method === 'POST') res.writeHead(307, { location: '/elsewhere' }).end();
    else
      res.end(
        JSON.stringify({
          nodeVersionPolicy: {
            minSupportedVersion: '0.1.0',
            recommendedVersion: '0.1.0',
            maxSupportedVersion: '1.0.0',
          },
          channels: {},
        }),
      );
  });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw Error();
    const base = 'https://127.0.0.1:' + addr.port;
    const post = { method: 'POST', headers: { authorization: 'Bearer ' + grant } };
    const other = readFileSync(join(dir, 'other', 'ca.crt'), 'utf8');
    await expect(nodeFetch(base, { ...trust, ca: other })(base, post)).rejects.toThrow('无法验证');
    await expect(nodeFetch(base, { ...trust, name: 'other.invalid' })(base, post)).rejects.toThrow('无法验证');
    await expect(nodeFetch(base, trust)('http://127.0.0.1', post)).rejects.toThrow('地址');
    expect(hits).toBe(0);
    await expect(nodeFetch(base, trust)(base, post)).rejects.toThrow('重定向');
    writeFileSync(
      join(dir, 'node-config.json'),
      JSON.stringify({ controlPlaneUrl: base, lanServerName: trust.name, nodeVersion: '0.1.0' }),
    );
    await expect(upgradeNode({ outputDir: dir, check: true })).resolves.toMatchObject({
      compatible: true,
      updated: false,
    });
    expect(hits).toBe(2);
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
