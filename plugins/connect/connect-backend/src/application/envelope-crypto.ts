// AES-256-GCM envelope encryption for external integration credentials in fasrun-connect-svc (SF-5 T007, D-7, R-connect-001).
// Master keys live ONLY in the connect gateway process (FASRUN_CONNECT_MASTER_KEY) and never enter PostgreSQL or fasrun-core-svc.
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { EncryptedSecretEnvelopePayload, IntegrationSecretKind } from '@fasrun/plugin-connect-common';

const AES_256_GCM = 'aes-256-gcm';
const KEY_BYTES = 32;
const IV_BYTES = 12;
const DEFAULT_MASTER_KEY_ID = 'v1';

export interface MasterKeyring {
  /** Active key ID used for encrypting new DEKs. */
  readonly activeKeyId: string;
  /** Map of keyId -> 32-byte raw master key for encryption and multi-version decryption (key rotation). */
  readonly keys: ReadonlyMap<string, Buffer>;
}

/**
 * Parses `FASRUN_CONNECT_MASTER_KEY`.
 * Accepts either a single base64 32-byte key (assigned id `"v1"`) or comma-separated `"<keyId>:<base64>"` pairs
 * where the first entry is the active encryption key and remaining entries remain valid for decrypting older envelopes.
 */
export function parseMasterKeyring(raw: string): MasterKeyring {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new FasrunError(ErrorCodes.CONFIG_INVALID, 'FASRUN_CONNECT_MASTER_KEY must be non-empty', {
      problemCode: 'connect.master_key_missing',
    });
  }

  const keys = new Map<string, Buffer>();
  let activeKeyId: string | undefined;

  for (const part of trimmed.split(',')) {
    const entry = part.trim();
    if (!entry) continue;
    const colon = entry.indexOf(':');
    const keyId = colon === -1 ? DEFAULT_MASTER_KEY_ID : entry.slice(0, colon).trim();
    const b64 = colon === -1 ? entry : entry.slice(colon + 1).trim();
    if (!keyId || !/^[a-zA-Z0-9._-]{1,32}$/.test(keyId)) {
      throw new FasrunError(ErrorCodes.CONFIG_INVALID, `Invalid master key identifier "${keyId}"`, {
        problemCode: 'connect.master_key_invalid',
      });
    }
    const buf = Buffer.from(b64, 'base64');
    if (buf.byteLength !== KEY_BYTES) {
      throw new FasrunError(
        ErrorCodes.CONFIG_INVALID,
        `Master key "${keyId}" must decode to exactly ${String(KEY_BYTES)} bytes`,
        { problemCode: 'connect.master_key_invalid' },
      );
    }
    if (keys.has(keyId)) {
      throw new FasrunError(ErrorCodes.CONFIG_INVALID, `Duplicate master key identifier "${keyId}"`, {
        problemCode: 'connect.master_key_invalid',
      });
    }
    keys.set(keyId, buf);
    activeKeyId ??= keyId;
  }

  if (!activeKeyId || keys.size === 0) {
    throw new FasrunError(ErrorCodes.CONFIG_INVALID, 'FASRUN_CONNECT_MASTER_KEY contains no valid keys', {
      problemCode: 'connect.master_key_invalid',
    });
  }

  return { activeKeyId, keys };
}

/** Generates a safe non-reversible SHA-256 fingerprint prefix suitable for API responses and audit logs. */
export function computeSecretFingerprint(plaintext: string): string {
  const digest = createHash('sha256').update(plaintext, 'utf8').digest('hex');
  return `sha256:${digest.slice(0, 16)}`;
}

// No fallback to the integration key. Legacy envelopes must be re-sealed by their owner.
const runtimeDomain = 'fasrun.connect.runtime_variable.v1';
function wrappingKey(master: Buffer, runtime: boolean) {
  return runtime ? Buffer.from(hkdfSync('sha256', master, Buffer.alloc(0), runtimeDomain, KEY_BYTES)) : master;
}
export function sealRuntimeEnvelope(keyring: MasterKeyring, value: string) {
  return encrypt(keyring, 'app_secret', value, true);
}
export function unsealRuntimeEnvelope(keyring: MasterKeyring, envelope: EncryptedSecretEnvelopePayload) {
  if (envelope.secretKind !== 'app_secret')
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Invalid runtime envelope');
  return decrypt(keyring, envelope, true);
}
/** Encrypts a credential plaintext into an AES-256-GCM envelope with a fresh random 256-bit DEK. */
export function encryptSecretEnvelope(
  keyring: MasterKeyring,
  secretKind: IntegrationSecretKind,
  plaintext: string,
): EncryptedSecretEnvelopePayload {
  return encrypt(keyring, secretKind, plaintext, false);
}
function encrypt(
  keyring: MasterKeyring,
  secretKind: IntegrationSecretKind,
  plaintext: string,
  runtime: boolean,
): EncryptedSecretEnvelopePayload {
  if (!plaintext) {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Secret "${secretKind}" must be non-empty`, {
      problemCode: 'connect.secret_empty',
    });
  }
  const masterKey = keyring.keys.get(keyring.activeKeyId);
  if (!masterKey) {
    throw new FasrunError(ErrorCodes.CONFIG_INVALID, `Active master key "${keyring.activeKeyId}" not found`, {
      problemCode: 'connect.master_key_missing',
    });
  }

  const dek = randomBytes(KEY_BYTES);
  const dataIv = randomBytes(IV_BYTES);
  const dataCipher = createCipheriv(AES_256_GCM, dek, dataIv);
  if (runtime) dataCipher.setAAD(Buffer.from(runtimeDomain));
  const ciphertext = Buffer.concat([dataCipher.update(plaintext, 'utf8'), dataCipher.final()]);
  const authTag = dataCipher.getAuthTag();

  const dekIv = randomBytes(IV_BYTES);
  const dekCipher = createCipheriv(AES_256_GCM, wrappingKey(masterKey, runtime), dekIv);
  if (runtime) dekCipher.setAAD(Buffer.from(runtimeDomain));
  const encryptedDek = Buffer.concat([dekCipher.update(dek), dekCipher.final()]);
  const dekAuthTag = dekCipher.getAuthTag();

  // Zero out ephemeral DEK buffer after wrapping.
  dek.fill(0);

  return {
    secretKind,
    masterKeyId: keyring.activeKeyId,
    encryptedDek: encryptedDek.toString('base64'),
    dekIv: dekIv.toString('base64'),
    dekAuthTag: dekAuthTag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
    iv: dataIv.toString('base64'),
    authTag: authTag.toString('base64'),
    keyFingerprint: computeSecretFingerprint(plaintext),
  };
}

/** Decrypts an AES-256-GCM envelope locally in fasrun-connect-svc using the matching master key version. */
export function decryptSecretEnvelope(keyring: MasterKeyring, envelope: EncryptedSecretEnvelopePayload): string {
  return decrypt(keyring, envelope, false);
}
function decrypt(keyring: MasterKeyring, envelope: EncryptedSecretEnvelopePayload, runtime: boolean) {
  const masterKey = keyring.keys.get(envelope.masterKeyId);
  if (!masterKey) {
    throw new FasrunError(ErrorCodes.CONFIG_INVALID, `Unknown master key version "${envelope.masterKeyId}"`, {
      problemCode: 'connect.master_key_unknown',
    });
  }

  let dek: Buffer;
  try {
    const dekDecipher = createDecipheriv(
      AES_256_GCM,
      wrappingKey(masterKey, runtime),
      Buffer.from(envelope.dekIv, 'base64'),
    );
    if (runtime) dekDecipher.setAAD(Buffer.from(runtimeDomain));
    dekDecipher.setAuthTag(Buffer.from(envelope.dekAuthTag, 'base64'));
    dek = Buffer.concat([dekDecipher.update(Buffer.from(envelope.encryptedDek, 'base64')), dekDecipher.final()]);
  } catch (err) {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Failed to unwrap encrypted DEK', {
      problemCode: 'connect.envelope_decrypt_failed',
      cause: err,
    });
  }

  try {
    const dataDecipher = createDecipheriv(AES_256_GCM, dek, Buffer.from(envelope.iv, 'base64'));
    if (runtime) dataDecipher.setAAD(Buffer.from(runtimeDomain));
    dataDecipher.setAuthTag(Buffer.from(envelope.authTag, 'base64'));
    const plaintext = Buffer.concat([
      dataDecipher.update(Buffer.from(envelope.ciphertext, 'base64')),
      dataDecipher.final(),
    ]);
    return plaintext.toString('utf8');
  } catch (err) {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Failed to decrypt credential ciphertext', {
      problemCode: 'connect.envelope_decrypt_failed',
      cause: err,
    });
  } finally {
    dek.fill(0);
  }
}
