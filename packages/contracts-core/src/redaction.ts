// Secret and credential redaction for logs and audit records (SF-5 D-1, R-connect-001, R-identity-005).
export const REDACTED_PLACEHOLDER = '[REDACTED]';

const SENSITIVE_KEY_PATTERNS = [
  'password',
  'passwd',
  'secret',
  'token',
  'private_key',
  'privatekey',
  'api_key',
  'apikey',
  'access_key',
  'accesskey',
  'authorization',
  'credential',
  'master_key',
  'masterkey',
  'encrypted_dek',
  'dek',
  'totp',
  'cookie',
  'jwt',
] as const;

const PEM_BLOCK_RE = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi;
const GITHUB_TOKEN_RE = /\b(?:ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{20,}\b/g;

function isSensitiveKey(key: string): boolean {
  const lower = key.toLowerCase();
  return SENSITIVE_KEY_PATTERNS.some((pattern) => lower.includes(pattern));
}

/** Redacts inline secrets (PEM private keys, Bearer tokens, GitHub PATs) in a string. */
export function redactSecretString(value: string): string {
  return value
    .replace(PEM_BLOCK_RE, REDACTED_PLACEHOLDER)
    .replace(BEARER_RE, `Bearer ${REDACTED_PLACEHOLDER}`)
    .replace(GITHUB_TOKEN_RE, REDACTED_PLACEHOLDER);
}

/** Deep-clones an arbitrary value while replacing sensitive keys and secret string patterns with `[REDACTED]`. */
export function redactSecrets<T>(value: T, seen = new WeakSet<object>()): T {
  if (typeof value === 'string') return redactSecretString(value) as T;
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return new Date(value.getTime()) as T;
  if (seen.has(value)) return '[Circular]' as T;
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item: unknown): unknown => redactSecrets(item, seen)) as T;
  }

  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (isSensitiveKey(key)) {
      out[key] = REDACTED_PLACEHOLDER;
    } else {
      out[key] = redactSecrets(entry, seen);
    }
  }
  return out as T;
}
