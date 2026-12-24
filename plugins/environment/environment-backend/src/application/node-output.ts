import { redactSecretString } from '@fasrun/contracts-core';

// Apply on both sides of the stream. Only text from the approved fields is persisted.
export function redactNodeText(input: unknown, limit = 4096) {
  if (typeof input !== 'string') return '';
  return redactSecretString(input)
    .replace(/\bBearer\s+[^\s,;]+/gi, 'Bearer [REDACTED]')
    .replace(
      /(\b(?:password|passwd|api[_-]?key|secret|access[_-]?token|refresh[_-]?token|token|authorization|cookie)\b["']?\s*[:=]\s*)[^\r\n]+/gi,
      '$1[REDACTED]',
    )
    .replace(/\b(?:sk-|gh[pousr]_|github_pat_|AKIA)[\w-]{8,}/g, '[REDACTED]')
    .replace(/(https?:\/\/)[^/\s]+@/gi, '$1[REDACTED]@')
    .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*/g, '[REDACTED]')
    .slice(0, limit);
}
