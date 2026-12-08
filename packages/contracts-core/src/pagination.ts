// Opaque cursor encoding and decoding for keyset pagination (SF-5 D-1, R-entry-001).
import { ErrorCodes, FasrunError } from './errors.js';

export interface CursorPayload {
  /** ISO-8601 UTC timestamp of the last item on the current page. */
  createdAt: string;
  /** Prefixed ULID of the last item on the current page. */
  id: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function fromBase64Url(encoded: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Invalid cursor encoding');
  }
  const padded = encoded.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (encoded.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** Encodes a keyset cursor payload into an opaque URL-safe string. */
export function encodeCursor(payload: CursorPayload): string {
  if (!payload.id || typeof payload.id !== 'string' || !ISO_DATE_RE.test(payload.createdAt)) {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Invalid cursor payload', { payload });
  }
  return toBase64Url(JSON.stringify({ c: payload.createdAt, i: payload.id }));
}

/** Decodes an opaque cursor string back into `{ createdAt, id }`, throwing VALIDATION_FAILED if malformed. */
export function decodeCursor(cursor: string): CursorPayload {
  if (typeof cursor !== 'string' || cursor.length === 0 || cursor.length > 512) {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Invalid cursor');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(fromBase64Url(cursor));
  } catch (error) {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Malformed cursor', {}, { cause: error });
  }
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('c' in parsed) ||
    !('i' in parsed) ||
    typeof parsed.c !== 'string' ||
    typeof parsed.i !== 'string' ||
    parsed.i.length === 0 ||
    !ISO_DATE_RE.test(parsed.c)
  ) {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Invalid cursor fields');
  }
  return { createdAt: parsed.c, id: parsed.i };
}
