import { generateKeyPairSync, sign, X509Certificate, type KeyObject } from 'node:crypto';
import fastify from 'fastify';
import { it, expect, vi } from 'vitest';
import { NODE_ENROLL_PATH } from '@fasrun/plugin-environment-common';
import { createNodeEnrollment } from './node-enrollment.js';
import { der } from './node-certificate.js';

function selfSigned(key: KeyObject, pub: KeyObject, algorithm: string, digest: string | null, isCa = true) {
  const id = Buffer.from(algorithm, 'hex');
  const rdn = (oid: string, name: string) => der(0x31, der(0x30, Buffer.from(oid, 'hex'), der(12, Buffer.from(name))));
  const subject = der(0x30, rdn('060355040a', 'Fasrun'), rdn('0603550403', 'Test, Root'));
  const tbs = der(
    0x30,
    Buffer.from('a003020102020101', 'hex'),
    id,
    subject,
    der(0x30, der(23, Buffer.from('240101000000Z')), der(23, Buffer.from('491231235959Z'))),
    subject,
    pub.export({ format: 'der', type: 'spki' }),
    isCa ? Buffer.from('a3133011300f0603551d130101ff040530030101ff', 'hex') : Buffer.alloc(0),
  );
  const signature = sign(digest, tbs, key);
  return new X509Certificate(der(0x30, tbs, id, der(3, Buffer.of(0), signature)));
}
it.each([
  ['ed25519', '300506032b6570', null],
  ['prime256v1', '300a06082a8648ce3d040302', 'sha256'],
  ['secp384r1', '300a06082a8648ce3d040303', 'sha384'],
  ['secp521r1', '300a06082a8648ce3d040304', 'sha512'],
  ['rsa', '300d06092a864886f70d01010b0500', 'sha256'],
] as const)('enrolls a P-256 client with an in-memory %s issuer', async (type, algorithm, digest) => {
  const { privateKey, publicKey } =
    type === 'rsa'
      ? generateKeyPairSync('rsa', { modulusLength: 2048 })
      : type === 'ed25519'
        ? generateKeyPairSync('ed25519')
        : generateKeyPairSync('ec', { namedCurve: type });
  const ca = selfSigned(privateKey, publicKey, algorithm, digest);
  expect(ca.ca).toBe(true);
  const server = fastify();
  const options = {
    repository: { upsertNodeByCertFingerprint: vi.fn().mockResolvedValue({ id: 'node' }) },
    audit: { record: vi.fn() },
    versionPolicy: { minSupportedVersion: '0.1.0', maxSupportedVersion: '1.0.0' },
    caPem: ca.toString(),
    caKeyPem: privateKey.export({ format: 'pem', type: 'pkcs8' }),
    port: () => 7015,
    allowedTeams: () => Promise.resolve([]),
  };
  try {
    const enrollment = createNodeEnrollment(server, options as unknown as Parameters<typeof createNodeEnrollment>[1]);
    const grant = enrollment.issue('org_demo', 'mem_owner', []);
    const node = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const before = Date.now();
    const response = await server.inject({
      method: 'POST',
      url: NODE_ENROLL_PATH,
      headers: { authorization: 'Bearer ' + grant.token },
      payload: {
        publicKey: node.publicKey.export({ type: 'spki', format: 'pem' }),
        declaration: {
          name: 'test-machine',
          nodeVersion: '0.5.0',
          executors: [{ executor: 'codex', version: '1.0.0' }],
          enabledCallModes: ['team_api'],
        },
      },
    });
    expect(response.statusCode, response.body).toBe(200);
    const cert = new X509Certificate(response.json<{ certificate: string }>().certificate);
    expect(cert.verify(ca.publicKey)).toBe(true);
    expect(cert.checkPrivateKey(node.privateKey)).toBe(true);
    expect(cert.issuer).toBe(ca.subject);
    expect(cert.subject).toBe('CN=frn-join-' + cert.serialNumber.toLowerCase() + '\nOU=org_demo');
    expect(cert.ca).toBe(false);
    expect(cert.keyUsage).toEqual(['1.3.6.1.5.5.7.3.2']);
    expect(cert.raw.includes(Buffer.from('0603551d0f0101ff040403020780', 'hex'))).toBe(true);
    expect(cert.raw.includes(Buffer.from(algorithm, 'hex'))).toBe(true);
    // DER timestamps have one-second precision.
    expect(cert.validFromDate.getTime()).toBeGreaterThanOrEqual(Math.floor(before / 1000) * 1000 - 300_000);
    expect(cert.validFromDate.getTime()).toBeLessThanOrEqual(Date.now() - 300_000);
    expect(cert.validToDate.getTime() - cert.validFromDate.getTime()).toBe(90 * 86400000 + 300_000);
  } finally {
    await server.close();
  }
});

it.each([
  ['secp256k1', true, 'Unsupported enrollment CA key'],
  ['prime256v1', false, 'Enrollment certificate is not a CA'],
] as const)('rejects invalid %s signing credentials before registering enrollment', async (namedCurve, isCa, error) => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve });
  const ca = selfSigned(privateKey, publicKey, '300a06082a8648ce3d040302', 'sha256', isCa);
  const server = fastify();
  try {
    expect(() =>
      createNodeEnrollment(server, {
        caPem: ca.toString(),
        caKeyPem: privateKey.export({ format: 'pem', type: 'pkcs8' }),
      } as Parameters<typeof createNodeEnrollment>[1]),
    ).toThrow(error);
    expect(server.hasRoute({ method: 'POST', url: NODE_ENROLL_PATH })).toBe(false);
  } finally {
    await server.close();
  }
});
