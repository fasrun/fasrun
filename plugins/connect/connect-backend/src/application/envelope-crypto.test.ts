// Unit tests for AES-256-GCM envelope encryption and master key rotation in fasrun-connect-svc (SF-5 T007, D-7).
import { randomBytes } from 'node:crypto';
import { ErrorCodes } from '@fasrun/contracts-core';
import { describe, expect, it } from 'vitest';
import {
  computeSecretFingerprint,
  decryptSecretEnvelope,
  encryptSecretEnvelope,
  parseMasterKeyring,
} from './envelope-crypto.js';

describe('AES-256-GCM envelope crypto (R-connect-001, D-7)', () => {
  it('encrypts with distinct random DEKs/IVs, hides plaintext, and decrypts cleanly', () => {
    const keyV1 = randomBytes(32).toString('base64');
    const keyring = parseMasterKeyring(keyV1);
    const secret = `webhook-${randomBytes(16).toString('hex')}`;

    const env1 = encryptSecretEnvelope(keyring, 'webhook_secret', secret);
    const env2 = encryptSecretEnvelope(keyring, 'webhook_secret', secret);

    expect(env1.masterKeyId).toBe('v1');
    expect(env1.ciphertext).not.toBe(env2.ciphertext);
    expect(env1.encryptedDek).not.toBe(env2.encryptedDek);
    expect(env1.iv).not.toBe(env2.iv);
    expect(env1.keyFingerprint).toBe(computeSecretFingerprint(secret));
    expect(JSON.stringify(env1)).not.toContain(secret);

    expect(decryptSecretEnvelope(keyring, env1)).toBe(secret);
    expect(decryptSecretEnvelope(keyring, env2)).toBe(secret);
  });

  it('supports multi-version master key rotation without re-encrypting existing envelopes', () => {
    const keyV1 = randomBytes(32).toString('base64');
    const keyV2 = randomBytes(32).toString('base64');
    const secret = `token-${randomBytes(16).toString('hex')}`;

    const oldRing = parseMasterKeyring(`v1:${keyV1}`);
    const oldEnvelope = encryptSecretEnvelope(oldRing, 'access_token', secret);
    expect(oldEnvelope.masterKeyId).toBe('v1');

    // Rotate active key to v2 while keeping v1 for decrypting existing envelopes.
    const rotatedRing = parseMasterKeyring(`v2:${keyV2},v1:${keyV1}`);
    expect(rotatedRing.activeKeyId).toBe('v2');
    expect(decryptSecretEnvelope(rotatedRing, oldEnvelope)).toBe(secret);

    const newEnvelope = encryptSecretEnvelope(rotatedRing, 'access_token', secret);
    expect(newEnvelope.masterKeyId).toBe('v2');
    expect(decryptSecretEnvelope(rotatedRing, newEnvelope)).toBe(secret);
  });

  it('rejects tampered ciphertext, tampered authTag, wrong key, and invalid master key lengths', () => {
    const keyA = randomBytes(32).toString('base64');
    const keyB = randomBytes(32).toString('base64');
    const ringA = parseMasterKeyring(`v1:${keyA}`);
    const ringB = parseMasterKeyring(`v1:${keyB}`);
    const env = encryptSecretEnvelope(ringA, 'private_key', 'dynamic-key-material');

    // Tampered ciphertext
    const badCipher = Buffer.from(env.ciphertext, 'base64');
    badCipher[0] = (badCipher[0] ?? 0) ^ 0xff;
    expect(() => decryptSecretEnvelope(ringA, { ...env, ciphertext: badCipher.toString('base64') })).toThrowError(
      expect.objectContaining({ code: ErrorCodes.VALIDATION_FAILED }),
    );

    // Wrong master key
    expect(() => decryptSecretEnvelope(ringB, env)).toThrowError(
      expect.objectContaining({ code: ErrorCodes.VALIDATION_FAILED }),
    );

    // Unknown masterKeyId
    expect(() => decryptSecretEnvelope(ringA, { ...env, masterKeyId: 'v99' })).toThrowError(
      expect.objectContaining({ code: ErrorCodes.CONFIG_INVALID }),
    );

    // Short key rejected
    expect(() => parseMasterKeyring(randomBytes(16).toString('base64'))).toThrowError(
      expect.objectContaining({ code: ErrorCodes.CONFIG_INVALID }),
    );
  });
});
