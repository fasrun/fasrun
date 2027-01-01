import { redactSecretString } from '@fasrun/contracts-core';
import type { FieldRedactionPolicy } from '@fasrun/backend-plugin-api';
export type { FieldRedactionPolicy } from '@fasrun/backend-plugin-api';
const rules = {
  cost_money:
    /(usd|cny|money|price|fee|cost|amount|monthlylimit|currency|rateper|spend|billed|charge|unitrate|^eur$|^rmb$)/,
  pii_email: /(email|phone|mobile|mailaddress|contactnumber)/,
  secret_material:
    /(secret|password|passwd|token|apikey|accesskey|authorization|cookie|privatekey|credential|ciphertext|encrypteddek|authtag|envelope|masterkey|totp|passphrase|signingkey|sessionid|^iv$|^dek|^jwt$|^auth$)/,
};
// Preserve only the public, typed credential summary used by the connector inventory.
function publicMetadata(key: string, value: unknown) {
  if (key === 'secretConfigured') return typeof value === 'boolean';
  if (key === 'gatewaySecretsCount' || key === 'executorSecretsCount') return Number.isSafeInteger(value);
  if (key !== 'credentials' || !Array.isArray(value)) return false;
  return value.every((row: unknown) => {
    if (!row || typeof row !== 'object') return false;
    const info = row as Record<string, unknown>;
    return (
      Object.keys(row).length === 3 &&
      Object.hasOwn(info, 'secretKind') &&
      Object.hasOwn(info, 'keyFingerprint') &&
      Object.hasOwn(info, 'lastRotatedAt') &&
      typeof info['secretKind'] === 'string' &&
      /^(access_token|app_secret|webhook_secret|private_key|verification_token|encrypt_key|test_account)$/.test(
        info['secretKind'],
      ) &&
      typeof info['keyFingerprint'] === 'string' &&
      /^sha256:[a-f0-9]{16}$/.test(info['keyFingerprint']) &&
      (info['lastRotatedAt'] === null ||
        (typeof info['lastRotatedAt'] === 'string' &&
          /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(info['lastRotatedAt'])))
    );
  });
}
export function applyFieldRedaction(payload: unknown, activePolicies: readonly FieldRedactionPolicy[]): unknown {
  const policies = new Set(activePolicies);
  const seen = new WeakSet<object>();
  function visit(v: unknown): unknown {
    if (typeof v === 'string') {
      let text = policies.has('secret_material') ? redactSecretString(v) : v;
      if (
        policies.has('secret_material') &&
        /(?:password|secret|api[_-]?key|token|authorization|cookie)\s*[:=]|sk-[\w-]{12,}|PRIVATE KEY-----/i.test(text)
      )
        return '[REDACTED]';
      if (policies.has('pii_email')) text = text.replace(/[^\s@]+@[^\s@]+|\+?\d[\d -]{8,}\d/g, '[REDACTED]');
      return text;
    }
    if (!v || typeof v !== 'object' || v instanceof Date) return v;
    if (seen.has(v)) return '[REDACTED]';
    seen.add(v);
    try {
      if (Array.isArray(v)) return v.map(visit);
      return Object.fromEntries(
        Object.entries(v)
          .filter(
            ([k, item]) =>
              ![...policies].some((p) => {
                if (p === 'secret_material' && publicMetadata(k, item)) return false;
                if (p === 'cost_money' && /^(?:(?:org|(?:default|effective|inherits)?team)?max)?concurrency$/i.test(k))
                  return false;
                return rules[p].test(k.replace(/[^a-z0-9]/gi, '').toLowerCase());
              }),
          )
          .map(([k, item]) => [k, k === 'credentials' && policies.has('secret_material') ? item : visit(item)]),
      );
    } finally {
      seen.delete(v);
    }
  }
  return policies.size ? visit(payload) : payload;
}
