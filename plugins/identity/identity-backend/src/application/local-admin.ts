// Emergency local platform-admin login with scrypt password hashing and mandatory RFC 6238 TOTP MFA (SF-5 T003, D-2, R-identity-001.S3).
import { createCipheriv, createDecipheriv, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, PLATFORM_ORG_ID } from '@fasrun/contracts-core';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Decode(encoded: string): Buffer {
  const clean = encoded.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** Generates a 6-digit RFC 6238 TOTP code for a Base32-encoded secret at `timestampMs`. */
export function generateTotpCode(base32Secret: string, timestampMs: number = Date.now(), stepSeconds = 30): string {
  const key = base32Decode(base32Secret);
  const counter = BigInt(Math.floor(timestampMs / 1000 / stepSeconds));
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(counter, 0);
  const digest = createHmac('sha1', key).update(counterBuf).digest();
  const offset = (digest[digest.length - 1] ?? 0) & 0x0f;
  const binary =
    (((digest[offset] ?? 0) & 0x7f) << 24) |
    (((digest[offset + 1] ?? 0) & 0xff) << 16) |
    (((digest[offset + 2] ?? 0) & 0xff) << 8) |
    ((digest[offset + 3] ?? 0) & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

/** Verifies a 6-digit TOTP code allowing ±window step skew using constant-time comparison. */
export function verifyTotpCode(
  base32Secret: string,
  code: string,
  timestampMs: number = Date.now(),
  window = 1,
): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  const candidate = Buffer.from(code, 'utf8');
  for (let delta = -window; delta <= window; delta++) {
    const expected = Buffer.from(generateTotpCode(base32Secret, timestampMs + delta * 30_000), 'utf8');
    if (candidate.length === expected.length && timingSafeEqual(candidate, expected)) {
      return true;
    }
  }
  return false;
}

/** Hashes a password with random 16-byte salt using scrypt. */
export function hashLocalPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

/** Constant-time verification of a password against a stored `scrypt:<salt>:<hex>` hash. */
export function verifyLocalPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hex] = parts;
  if (!salt || !hex) return false;
  const expected = Buffer.from(hex, 'hex');
  const actual = scryptSync(password, salt, expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Encrypts a TOTP secret using AES-256-GCM envelope format. */
export function encryptTotpSecret(base32Secret: string, masterKey32: Buffer): string {
  if (masterKey32.length !== 32) {
    throw new FasrunError(ErrorCodes.CONFIG_INVALID, 'TOTP encryption master key must be 32 bytes');
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', masterKey32, iv);
  const ciphertext = Buffer.concat([cipher.update(base32Secret, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return JSON.stringify({
    v: 1,
    iv: iv.toString('base64'),
    tag: authTag.toString('base64'),
    ct: ciphertext.toString('base64'),
  });
}

/** Decrypts a stored AES-256-GCM TOTP secret envelope. */
export function decryptTotpSecret(envelopeJson: string, masterKey32: Buffer): string {
  const parsed = JSON.parse(envelopeJson) as { v: number; iv: string; tag: string; ct: string };
  const decipher = createDecipheriv('aes-256-gcm', masterKey32, Buffer.from(parsed.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(parsed.tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(parsed.ct, 'base64')), decipher.final()]).toString('utf8');
}

export interface LocalAdminRecord {
  readonly id: string;
  readonly username: string;
  readonly passwordHash: string;
  readonly totpSecretEncrypted: string;
  readonly deactivatedAt: string | null;
}

export interface LocalAdminRepository {
  findByUsername(username: string): Promise<LocalAdminRecord | undefined>;
}

export interface EmergencyLoginResult {
  readonly adminId: string;
  readonly username: string;
  readonly orgId: string;
  readonly authenticatedAt: string;
}

export interface EmergencyAuthService {
  login(input: {
    username: string;
    password: string;
    totpCode?: string;
    requestId: string;
    nowMs?: number;
  }): Promise<EmergencyLoginResult>;
}

/** Enforces password + mandatory TOTP MFA for emergency local admins, logging every attempt to the platform audit chain. */
export function createEmergencyAuthService(options: {
  repository: LocalAdminRepository;
  audit: AuditService;
  masterKey32: Buffer;
}): EmergencyAuthService {
  return {
    async login(input): Promise<EmergencyLoginResult> {
      const fail = async (reason: string): Promise<never> => {
        await options.audit.record(
          { orgId: PLATFORM_ORG_ID, actorId: `local_admin:${input.username}`, requestId: input.requestId },
          'auth.emergency_login_failed',
          { username: input.username, reason },
        );
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, `Emergency admin login failed: ${reason}`, {
          problemCode: 'identity.emergency_login_failed',
        });
      };

      const account = await options.repository.findByUsername(input.username);
      if (!account || account.deactivatedAt !== null) {
        return fail('invalid_account');
      }
      if (!verifyLocalPassword(input.password, account.passwordHash)) {
        return fail('invalid_password');
      }
      if (!input.totpCode) {
        return fail('totp_required');
      }
      const totpSecret = decryptTotpSecret(account.totpSecretEncrypted, options.masterKey32);
      if (!verifyTotpCode(totpSecret, input.totpCode, input.nowMs)) {
        return fail('invalid_totp');
      }

      const authenticatedAt = new Date(input.nowMs ?? Date.now()).toISOString();
      await options.audit.record(
        { orgId: PLATFORM_ORG_ID, actorId: account.id, requestId: input.requestId },
        'auth.emergency_login_succeeded',
        { username: account.username, mfa: 'totp' },
      );

      return {
        adminId: account.id,
        username: account.username,
        orgId: PLATFORM_ORG_ID,
        authenticatedAt,
      };
    },
  };
}
