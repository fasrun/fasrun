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
          .filter(([k]) => ![...policies].some((p) => rules[p].test(k.replace(/[^a-z0-9]/gi, '').toLowerCase())))
          .map(([k, item]) => [k, visit(item)]),
      );
    } finally {
      seen.delete(v);
    }
  }
  return policies.size ? visit(payload) : payload;
}
