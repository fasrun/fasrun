// Prefixed ULID identifiers (tech plan 2.4, SF-1 D-7): <prefix>_<26 Crockford Base32 chars>.
const CROCKFORD_BASE32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const MAX_TIMESTAMP = 0xffff_ffff_ffff;
const ID_PREFIX_PATTERN = /^[a-z][a-z0-9]*$/;

export const ULID_LENGTH = 26;
export const ULID_PATTERN = '[0-9A-HJKMNP-TV-Z]{26}';

function assertValidPrefix(prefix: string): void {
  if (!ID_PREFIX_PATTERN.test(prefix)) {
    throw new RangeError(`Invalid identifier prefix "${prefix}": expected /^[a-z][a-z0-9]*$/`);
  }
}

/** Regular expression string (anchored) matching identifiers with the given prefix. */
export function idPattern(prefix: string): string {
  assertValidPrefix(prefix);
  return `^${prefix}_${ULID_PATTERN}$`;
}

function encodeTime(timestamp: number): string {
  if (!Number.isInteger(timestamp) || timestamp < 0 || timestamp > MAX_TIMESTAMP) {
    throw new RangeError(`Invalid ULID timestamp: ${String(timestamp)}`);
  }
  const chars = new Array<string>(10);
  let remaining = timestamp;
  for (let i = 9; i >= 0; i--) {
    chars[i] = CROCKFORD_BASE32.charAt(remaining % 32);
    remaining = Math.floor(remaining / 32);
  }
  return chars.join('');
}

function encodeRandom(): string {
  const bytes = new Uint8Array(10);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (let offset = 0; offset < 10; offset += 5) {
    const b0 = bytes[offset] ?? 0;
    const b1 = bytes[offset + 1] ?? 0;
    const b2 = bytes[offset + 2] ?? 0;
    const b3 = bytes[offset + 3] ?? 0;
    const b4 = bytes[offset + 4] ?? 0;
    out +=
      CROCKFORD_BASE32.charAt((b0 >>> 3) & 31) +
      CROCKFORD_BASE32.charAt(((b0 & 7) << 2) | (b1 >>> 6)) +
      CROCKFORD_BASE32.charAt((b1 >>> 1) & 31) +
      CROCKFORD_BASE32.charAt(((b1 & 1) << 4) | (b2 >>> 4)) +
      CROCKFORD_BASE32.charAt(((b2 & 15) << 1) | (b3 >>> 7)) +
      CROCKFORD_BASE32.charAt((b3 >>> 2) & 31) +
      CROCKFORD_BASE32.charAt(((b3 & 3) << 3) | (b4 >>> 5)) +
      CROCKFORD_BASE32.charAt(b4 & 31);
  }
  return out;
}

/** Generates a prefixed ULID such as `org_01J...` using 48-bit UTC milliseconds and 80 bits of CSPRNG. */
export function newId(prefix: string, timestamp: number = Date.now()): string {
  assertValidPrefix(prefix);
  return `${prefix}_${encodeTime(timestamp)}${encodeRandom()}`;
}

/** Checks that `value` is a string matching the prefixed ULID format for `prefix`. */
export function isId(prefix: string, value: unknown): boolean {
  if (!ID_PREFIX_PATTERN.test(prefix) || typeof value !== 'string') return false;
  return new RegExp(idPattern(prefix)).test(value);
}
