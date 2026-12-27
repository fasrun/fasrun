import { randomBytes, sign, X509Certificate, type KeyObject } from 'node:crypto';

// DER for the fixed enrollment profile. No caller-supplied extensions or distinguished names.
export function der(tag: number, ...parts: Buffer[]) {
  const body = Buffer.concat(parts);
  const n = body.length;
  if (n > 65535) throw new Error('Certificate field too large');
  const length = n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255];
  return Buffer.concat([Buffer.from([tag, ...length]), body]);
}
const hex = (value: string) => Buffer.from(value, 'hex');
const seq = (...parts: Buffer[]) => der(0x30, ...parts);

// Preserve the exact DER Name, including multi-valued RDNs and string encodings.
// X509Certificate has already validated the CA. Walk just the top-level TBS fields.
function issuerName(ca: X509Certificate) {
  const raw = ca.raw;
  function field(start: number) {
    const size = raw[start + 1]!;
    const count = size < 128 ? 0 : size & 127;
    if (size === 128 || count > 4 || start + 2 + count > raw.length) throw Error('Invalid CA encoding');
    const content = start + 2 + count;
    const end = content + (count ? raw.readUIntBE(start + 2, count) : size);
    if (end > raw.length) throw Error('Invalid CA field');
    return { content, end };
  }
  let pos = field(field(0).content).content;
  if (raw[pos] === 0xa0) pos = field(pos).end;
  // serialNumber, signature, issuer, validity
  for (let i = 0; i < 4; i++) pos = field(pos).end;
  if (raw[pos] !== 0x30) throw Error('Invalid CA subject');
  return raw.subarray(pos, field(pos).end);
}
function time(ms: number) {
  const date = new Date(ms);
  const generalized = date.getUTCFullYear() >= 2050;
  const digits = date
    .toISOString()
    .slice(generalized ? 0 : 2, 19)
    .replace(/[-:T]/g, '');
  return der(generalized ? 0x18 : 0x17, Buffer.from(digits + 'Z'));
}
function attribute(oid: string, value: string) {
  return der(0x31, seq(der(6, hex(oid)), der(12, Buffer.from(value))));
}
export function signatureAlgorithm(key: KeyObject) {
  if (key.asymmetricKeyType === 'ed25519') return { id: hex('300506032b6570'), digest: null };
  if (key.asymmetricKeyType === 'ec') {
    switch (key.asymmetricKeyDetails?.namedCurve) {
      case 'prime256v1':
        return { id: hex('300a06082a8648ce3d040302'), digest: 'sha256' };
      case 'secp384r1':
        return { id: hex('300a06082a8648ce3d040303'), digest: 'sha384' };
      case 'secp521r1':
        return { id: hex('300a06082a8648ce3d040304'), digest: 'sha512' };
    }
  }
  if (key.asymmetricKeyType === 'rsa') return { id: hex('300d06092a864886f70d01010b0500'), digest: 'sha256' };
  throw Error('Unsupported enrollment CA key');
}
export function signNodeCertificate(ca: X509Certificate, caKey: KeyObject, publicKey: KeyObject, orgId: string) {
  const algorithm = signatureAlgorithm(caKey);
  const serial = randomBytes(16);
  // Positive, minimally encoded INTEGER with 126 random bits.
  serial[0] = (serial[0]! & 0x3f) | 0x40;
  const subject = seq(attribute('550403', 'frn-join-' + serial.toString('hex')), attribute('55040b', orgId));
  const now = Date.now();
  const extensions = seq(
    hex('300c0603551d130101ff04023000'), // critical basicConstraints: CA defaults to false
    hex('300e0603551d0f0101ff040403020780'), // critical keyUsage: digitalSignature
    hex('30130603551d25040c300a06082b06010505070302'), // extendedKeyUsage: clientAuth
  );
  const tbs = seq(
    hex('a003020102'),
    der(2, serial),
    algorithm.id,
    issuerName(ca),
    seq(time(now - 300_000), time(now + 90 * 86400000)),
    subject,
    publicKey.export({ type: 'spki', format: 'der' }),
    der(0xa3, extensions),
  );
  const signature = sign(algorithm.digest, tbs, caKey);
  const certificate = new X509Certificate(seq(tbs, algorithm.id, der(3, Buffer.of(0), signature)));
  if (!certificate.verify(ca.publicKey)) throw Error('Unexpected node issuer');
  return certificate;
}
