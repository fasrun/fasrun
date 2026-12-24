import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { computePemCertFingerprint256 } from '@fasrun/plugin-environment-backend';
export function generateEphemeralMtlsCerts(tempDirs: string[]) {
  const dir = mkdtempSync(join(tmpdir(), 'fasrun-obs-mtls-'));
  tempDirs.push(dir);
  const openssl = (args: string[]) => execFileSync('openssl', args, { cwd: dir, stdio: 'pipe' });

  openssl([
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    'ca.key',
    '-out',
    'ca.crt',
    '-days',
    '1',
    '-subj',
    '/CN=fasrun-obs-test-ca',
  ]);
  writeFileSync(join(dir, 'server.ext'), 'subjectAltName=DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth\n');
  openssl([
    'req',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    'server.key',
    '-out',
    'server.csr',
    '-subj',
    '/CN=localhost',
  ]);
  openssl([
    'x509',
    '-req',
    '-in',
    'server.csr',
    '-CA',
    'ca.crt',
    '-CAkey',
    'ca.key',
    '-CAcreateserial',
    '-out',
    'server.crt',
    '-days',
    '1',
    '-extfile',
    join(dir, 'server.ext'),
  ]);
  writeFileSync(join(dir, 'client.ext'), 'extendedKeyUsage=clientAuth\n');
  openssl([
    'req',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    'client.key',
    '-out',
    'client.csr',
    '-subj',
    '/CN=obs-node-1',
  ]);
  openssl([
    'x509',
    '-req',
    '-in',
    'client.csr',
    '-CA',
    'ca.crt',
    '-CAkey',
    'ca.key',
    '-CAcreateserial',
    '-out',
    'client.crt',
    '-days',
    '1',
    '-extfile',
    join(dir, 'client.ext'),
  ]);

  const caCertPem = readFileSync(join(dir, 'ca.crt'));
  const serverCertPem = readFileSync(join(dir, 'server.crt'));
  const serverKeyPem = readFileSync(join(dir, 'server.key'));
  const clientCertPem = readFileSync(join(dir, 'client.crt'));
  const clientKeyPem = readFileSync(join(dir, 'client.key'));
  return {
    caCertPem,
    serverCertPem,
    serverKeyPem,
    clientCertPem,
    clientKeyPem,
    clientFingerprint: computePemCertFingerprint256(clientCertPem),
  };
}
